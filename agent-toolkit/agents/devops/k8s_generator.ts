// ============================================================
// AUTONOMOUS FACTORY — Kubernetes Manifest Generator
// Produces production-ready K8s YAML from an ArchitectureSpec.
// Called by the DevOps Agent before LLM enrichment.
// ============================================================

import { ArchitectureSpec, ServiceSpec } from "../../shared/types";

export interface K8sManifest {
  filename: string;
  content: string;
  description: string;
}

export interface K8sConfig {
  namespace: string;
  appName: string;
  imageRegistry: string;    // e.g. "ghcr.io/org"
  imageTag: string;         // e.g. "${IMAGE_TAG}"
  replicas: number;
  ingressHost: string;      // e.g. "app.example.com"
  storageClass: string;
}

// ─── Namespace ───────────────────────────────────────────────

function genNamespace(cfg: K8sConfig): K8sManifest {
  return {
    filename: "00-namespace.yaml",
    description: "Kubernetes namespace for the application",
    content: `apiVersion: v1
kind: Namespace
metadata:
  name: ${cfg.namespace}
  labels:
    app.kubernetes.io/managed-by: factory
    app.kubernetes.io/name: ${cfg.appName}
`,
  };
}

// ─── ConfigMap ───────────────────────────────────────────────

function genConfigMap(cfg: K8sConfig, spec: ArchitectureSpec): K8sManifest {
  const envVars = [
    "NODE_ENV=production",
    "PORT=3001",
    "HOST=0.0.0.0",
    "LOG_LEVEL=info",
  ];

  return {
    filename: "01-configmap.yaml",
    description: "Non-sensitive environment configuration",
    content: `apiVersion: v1
kind: ConfigMap
metadata:
  name: ${cfg.appName}-config
  namespace: ${cfg.namespace}
  labels:
    app: ${cfg.appName}
data:
${envVars.map((e) => `  ${e.split("=")[0]}: "${e.split("=")[1]}"`).join("\n")}
`,
  };
}

// ─── Secret (template) ───────────────────────────────────────

function genSecretTemplate(cfg: K8sConfig, spec: ArchitectureSpec): K8sManifest {
  const hasRedis = spec.techStack.database.some((d) => d.toLowerCase().includes("redis"));

  return {
    filename: "02-secret.yaml",
    description: "Secret template — values must be base64-encoded before applying",
    content: `# ⚠️  TEMPLATE ONLY — Replace placeholder values before applying
# Encode values with: echo -n 'value' | base64
apiVersion: v1
kind: Secret
metadata:
  name: ${cfg.appName}-secrets
  namespace: ${cfg.namespace}
  labels:
    app: ${cfg.appName}
type: Opaque
data:
  DATABASE_URL: <base64-encoded-postgresql-url>
  JWT_SECRET: <base64-encoded-jwt-secret-min-32-chars>
${hasRedis ? "  REDIS_URL: <base64-encoded-redis-url>" : ""}
  # Add additional secrets as needed
`,
  };
}

// ─── Deployment ──────────────────────────────────────────────

function genDeployment(cfg: K8sConfig, service: ServiceSpec, port: number): K8sManifest {
  const isBackend = service.name.toLowerCase().includes("api") ||
    service.name.toLowerCase().includes("backend") ||
    service.name.toLowerCase().includes("server");

  return {
    filename: `03-deployment-${service.name.toLowerCase()}.yaml`,
    description: `Deployment for ${service.name}`,
    content: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${cfg.appName}-${service.name.toLowerCase()}
  namespace: ${cfg.namespace}
  labels:
    app: ${cfg.appName}
    component: ${service.name.toLowerCase()}
  annotations:
    deployment.kubernetes.io/revision: "1"
spec:
  replicas: ${cfg.replicas}
  selector:
    matchLabels:
      app: ${cfg.appName}
      component: ${service.name.toLowerCase()}
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0      # Zero-downtime deploys
  template:
    metadata:
      labels:
        app: ${cfg.appName}
        component: ${service.name.toLowerCase()}
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "${port}"
        prometheus.io/path: "/metrics"
    spec:
      serviceAccountName: ${cfg.appName}-sa
      securityContext:
        runAsNonRoot: true
        runAsUser: 1001
        fsGroup: 1001
      terminationGracePeriodSeconds: 30
      containers:
        - name: ${service.name.toLowerCase()}
          image: ${cfg.imageRegistry}/${cfg.appName}-${service.name.toLowerCase()}:${cfg.imageTag}
          imagePullPolicy: Always
          ports:
            - name: http
              containerPort: ${port}
              protocol: TCP
          envFrom:
            - configMapRef:
                name: ${cfg.appName}-config
            - secretRef:
                name: ${cfg.appName}-secrets
          resources:
            requests:
              cpu: "100m"
              memory: "128Mi"
            limits:
              cpu: "500m"
              memory: "512Mi"
          livenessProbe:
            httpGet:
              path: /health
              port: http
            initialDelaySeconds: 15
            periodSeconds: 20
            timeoutSeconds: 5
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: /health
              port: http
            initialDelaySeconds: 5
            periodSeconds: 10
            timeoutSeconds: 3
            failureThreshold: 3
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop:
                - ALL
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
      affinity:
        podAntiAffinity:
          preferredDuringSchedulingIgnoredDuringExecution:
            - weight: 100
              podAffinityTerm:
                labelSelector:
                  matchLabels:
                    app: ${cfg.appName}
                    component: ${service.name.toLowerCase()}
                topologyKey: kubernetes.io/hostname
`,
  };
}

// ─── Service ─────────────────────────────────────────────────

function genService(cfg: K8sConfig, service: ServiceSpec, port: number): K8sManifest {
  return {
    filename: `04-service-${service.name.toLowerCase()}.yaml`,
    description: `ClusterIP service for ${service.name}`,
    content: `apiVersion: v1
kind: Service
metadata:
  name: ${cfg.appName}-${service.name.toLowerCase()}
  namespace: ${cfg.namespace}
  labels:
    app: ${cfg.appName}
    component: ${service.name.toLowerCase()}
spec:
  type: ClusterIP
  selector:
    app: ${cfg.appName}
    component: ${service.name.toLowerCase()}
  ports:
    - name: http
      port: 80
      targetPort: http
      protocol: TCP
`,
  };
}

// ─── HPA ────────────────────────────────────────────────────

function genHPA(cfg: K8sConfig, service: ServiceSpec): K8sManifest {
  return {
    filename: `05-hpa-${service.name.toLowerCase()}.yaml`,
    description: `Horizontal Pod Autoscaler for ${service.name}`,
    content: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ${cfg.appName}-${service.name.toLowerCase()}-hpa
  namespace: ${cfg.namespace}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: ${cfg.appName}-${service.name.toLowerCase()}
  minReplicas: ${cfg.replicas}
  maxReplicas: ${cfg.replicas * 4}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 80
`,
  };
}

// ─── Ingress ─────────────────────────────────────────────────

function genIngress(cfg: K8sConfig, spec: ArchitectureSpec): K8sManifest {
  const apiService = spec.services.find(
    (s) => s.name.toLowerCase().includes("api") || s.name.toLowerCase().includes("backend")
  ) ?? spec.services[0];

  const frontendService = spec.services.find(
    (s) => s.name.toLowerCase().includes("web") || s.name.toLowerCase().includes("frontend")
  );

  return {
    filename: "06-ingress.yaml",
    description: "Nginx Ingress with TLS termination",
    content: `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ${cfg.appName}-ingress
  namespace: ${cfg.namespace}
  labels:
    app: ${cfg.appName}
  annotations:
    kubernetes.io/ingress.class: "nginx"
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/use-regex: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"
    nginx.ingress.kubernetes.io/rate-limit: "100"
    nginx.ingress.kubernetes.io/rate-limit-window: "1m"
    nginx.ingress.kubernetes.io/configuration-snippet: |
      more_set_headers "X-Frame-Options: DENY";
      more_set_headers "X-Content-Type-Options: nosniff";
      more_set_headers "X-XSS-Protection: 1; mode=block";
      more_set_headers "Referrer-Policy: strict-origin-when-cross-origin";
      more_set_headers "Permissions-Policy: camera=(), microphone=(), geolocation=()";
spec:
  tls:
    - hosts:
        - ${cfg.ingressHost}
        - api.${cfg.ingressHost}
      secretName: ${cfg.appName}-tls
  rules:
    - host: api.${cfg.ingressHost}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: ${cfg.appName}-${(apiService?.name ?? "api").toLowerCase()}
                port:
                  name: http
${frontendService ? `    - host: ${cfg.ingressHost}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: ${cfg.appName}-${frontendService.name.toLowerCase()}
                port:
                  name: http` : ""}
`,
  };
}

// ─── ServiceAccount + RBAC ───────────────────────────────────

function genRBAC(cfg: K8sConfig): K8sManifest {
  return {
    filename: "07-rbac.yaml",
    description: "ServiceAccount and minimal RBAC permissions",
    content: `apiVersion: v1
kind: ServiceAccount
metadata:
  name: ${cfg.appName}-sa
  namespace: ${cfg.namespace}
  labels:
    app: ${cfg.appName}
automountServiceAccountToken: false
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: ${cfg.appName}-role
  namespace: ${cfg.namespace}
rules:
  - apiGroups: [""]
    resources: ["configmaps"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: ${cfg.appName}-rolebinding
  namespace: ${cfg.namespace}
subjects:
  - kind: ServiceAccount
    name: ${cfg.appName}-sa
    namespace: ${cfg.namespace}
roleRef:
  kind: Role
  apiVersion: rbac.authorization.k8s.io/v1
  name: ${cfg.appName}-role
`,
  };
}

// ─── NetworkPolicy ───────────────────────────────────────────

function genNetworkPolicy(cfg: K8sConfig): K8sManifest {
  return {
    filename: "08-network-policy.yaml",
    description: "Default-deny NetworkPolicy with explicit allow rules",
    content: `# Default deny all ingress/egress
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-all
  namespace: ${cfg.namespace}
spec:
  podSelector: {}
  policyTypes:
    - Ingress
    - Egress
---
# Allow ingress from ingress controller
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-ingress-controller
  namespace: ${cfg.namespace}
spec:
  podSelector:
    matchLabels:
      app: ${cfg.appName}
  policyTypes:
    - Ingress
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: ingress-nginx
---
# Allow intra-namespace traffic between app services
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-intra-app
  namespace: ${cfg.namespace}
spec:
  podSelector:
    matchLabels:
      app: ${cfg.appName}
  policyTypes:
    - Ingress
    - Egress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: ${cfg.appName}
  egress:
    - to:
        - podSelector:
            matchLabels:
              app: ${cfg.appName}
    # Allow DNS
    - ports:
        - port: 53
          protocol: UDP
        - port: 53
          protocol: TCP
    # Allow external HTTPS (for third-party APIs)
    - ports:
        - port: 443
          protocol: TCP
`,
  };
}

// ─── PodDisruptionBudget ─────────────────────────────────────

function genPDB(cfg: K8sConfig, service: ServiceSpec): K8sManifest {
  return {
    filename: `09-pdb-${service.name.toLowerCase()}.yaml`,
    description: `PodDisruptionBudget for ${service.name} — ensures availability during maintenance`,
    content: `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: ${cfg.appName}-${service.name.toLowerCase()}-pdb
  namespace: ${cfg.namespace}
spec:
  minAvailable: 1
  selector:
    matchLabels:
      app: ${cfg.appName}
      component: ${service.name.toLowerCase()}
`,
  };
}

// ─── Main export ─────────────────────────────────────────────

export function generateK8sManifests(
  spec: ArchitectureSpec,
  cfg: K8sConfig
): K8sManifest[] {
  const manifests: K8sManifest[] = [];

  // Core infrastructure
  manifests.push(genNamespace(cfg));
  manifests.push(genConfigMap(cfg, spec));
  manifests.push(genSecretTemplate(cfg, spec));
  manifests.push(genRBAC(cfg));
  manifests.push(genNetworkPolicy(cfg));
  manifests.push(genIngress(cfg, spec));

  // Per-service resources (skip pure data services like postgres/redis — those use StatefulSets)
  const appServices = spec.services.filter(
    (s) =>
      !s.technology.toLowerCase().includes("postgresql") &&
      !s.technology.toLowerCase().includes("redis") &&
      !s.name.toLowerCase().includes("database") &&
      !s.name.toLowerCase().includes("cache")
  );

  for (const service of appServices) {
    const port = service.name.toLowerCase().includes("frontend") || service.name.toLowerCase().includes("web") ? 3000 : 3001;
    manifests.push(genDeployment(cfg, service, port));
    manifests.push(genService(cfg, service, port));
    manifests.push(genHPA(cfg, service));
    if (cfg.replicas > 1) manifests.push(genPDB(cfg, service));
  }

  return manifests;
}

// ─── Format manifests as a single YAML file ──────────────────

export function formatManifestsAsArtifact(
  manifests: K8sManifest[],
  productName: string,
  cfg: K8sConfig
): string {
  return `# Kubernetes Manifests — ${productName}
# Namespace: ${cfg.namespace}
# Generated by DevOps Agent — Autonomous Software Factory
#
# Apply with:
#   kubectl apply -k k8s/
# Or individually:
#   kubectl apply -f k8s/00-namespace.yaml
#   kubectl apply -f k8s/

${manifests
  .map(
    (m) => `## ${m.filename}
> ${m.description}

\`\`\`yaml
${m.content}
\`\`\``
  )
  .join("\n---\n\n")}`;
}
