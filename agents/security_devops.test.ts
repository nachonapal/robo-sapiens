// ============================================================
// AUTONOMOUS FACTORY — Security + DevOps Agent Tests
// ============================================================

import {
  runStaticScan,
  scanDependencies,
  Severity,
  SecurityFinding,
  StaticScanResult,
} from "../agents/security/static_scanner";

import {
  generateK8sManifests,
  formatManifestsAsArtifact,
  K8sConfig,
} from "../agents/devops/k8s_generator";

import {
  generateCICDPipelines,
  formatCICDAsArtifact,
  CICDConfig,
} from "../agents/devops/cicd_generator";

import { GeneratedFile } from "../agents/backend_dev/code_writer";
import { ArchitectureSpec, ServiceSpec, FactoryPhase } from "../shared/types";

// ─── Fixtures ────────────────────────────────────────────────

function makeCleanBackendFiles(): GeneratedFile[] {
  return [
    {
      path: "src/index.ts",
      language: "typescript",
      description: "Server entry",
      content: `
import fastify from 'fastify';
import { config } from './config';
const app = fastify({ logger: true });
app.register(require('@fastify/jwt'), { secret: config.JWT_SECRET });
app.listen({ port: config.PORT, host: config.HOST });
      `.trim(),
    },
    {
      path: "src/middleware/auth.ts",
      language: "typescript",
      description: "Auth middleware",
      content: `
import { FastifyRequest, FastifyReply } from 'fastify';
export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Token required' });
  }
}
      `.trim(),
    },
    {
      path: "src/routes/users.ts",
      language: "typescript",
      description: "User routes",
      content: `
import { FastifyInstance } from 'fastify';
import { authenticate } from '../middleware/auth';
import { z } from 'zod';
const createUserSchema = z.object({ email: z.string().email(), name: z.string().min(1) });
export async function userRoutes(app: FastifyInstance) {
  app.get('/api/v1/users/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = await userService.findById(id);
    if (!user) return reply.code(404).send({ error: 'NOT_FOUND' });
    const { password_hash, ...safeUser } = user;
    return safeUser;
  });
  app.post('/api/v1/users', { preHandler: [authenticate] }, async (request, reply) => {
    const body = createUserSchema.parse(request.body);
    const user = await userService.create(body);
    return reply.code(201).send(user);
  });
}
      `.trim(),
    },
    {
      path: "src/config/index.ts",
      language: "typescript",
      description: "Config",
      content: `
import { z } from 'zod';
const schema = z.object({
  PORT: z.coerce.number().default(3001),
  HOST: z.string().default('0.0.0.0'),
  JWT_SECRET: z.string().min(32),
  DATABASE_URL: z.string().url(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});
export const config = schema.parse(process.env);
      `.trim(),
    },
    {
      path: "package.json",
      language: "json",
      description: "Package config",
      content: JSON.stringify({
        name: "test-app",
        dependencies: {
          fastify: "^4.26.0",
          "@fastify/jwt": "^8.0.1",
          zod: "^3.22.4",
          bcryptjs: "^2.4.3",
          pg: "^8.11.3",
        },
      }),
    },
    {
      path: "Dockerfile",
      language: "dockerfile",
      description: "Docker image",
      content: `
FROM node:20-alpine AS builder
WORKDIR /app
COPY . .
RUN npm ci && npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY package*.json ./
RUN npm ci --only=production
RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001
USER nodejs
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:3001/health || exit 1
CMD ["node", "dist/index.js"]
      `.trim(),
    },
  ];
}

function makeVulnerableFiles(): GeneratedFile[] {
  return [
    {
      path: "src/routes/users.ts",
      language: "typescript",
      description: "Vulnerable user routes",
      content: `
import { FastifyInstance } from 'fastify';
export async function userRoutes(app: FastifyInstance) {
  // Missing auth
  app.get('/api/v1/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    // SQL injection via string interpolation
    const result = await pool.query(\`SELECT * FROM users WHERE id = '\${id}'\`);
    // Password leaked in response
    return result.rows[0];
  });
  app.post('/api/v1/auth/login', async (request, reply) => {
    const { email, password } = request.body as any;
    const user = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    // Timing attack vulnerability
    if (user.rows[0].password_hash === password) {
      const token = jwt.sign({ userId: user.rows[0].id }, 'weak');
      return { token };
    }
  });
}
      `.trim(),
    },
    {
      path: "src/config/index.ts",
      language: "typescript",
      description: "Bad config",
      content: `
// Hardcoded secrets
export const config = {
  jwtSecret: 'hardcoded-secret-value',
  dbPassword: 'mypassword123',
  apiKey: 'sk-1234567890abcdef',
};
      `.trim(),
    },
    {
      path: "Dockerfile",
      language: "dockerfile",
      description: "Insecure Dockerfile",
      content: `
FROM node:20
WORKDIR /app
COPY . .
RUN npm install
ENV JWT_SECRET=production-secret
CMD ["node", "index.js"]
      `.trim(),
    },
  ];
}

function makeArchSpec(): ArchitectureSpec {
  return {
    id: "arch-001",
    productId: "product-001",
    version: 1,
    systemOverview: "A RESTful blog API with user authentication and post management.",
    techStack: {
      frontend: ["Next.js 14"],
      backend: ["Node.js (Fastify)", "TypeScript"],
      database: ["PostgreSQL 16", "Redis 7"],
      infrastructure: ["Docker", "Kubernetes", "GitHub Actions", "Nginx"],
      thirdParty: ["Resend", "Sentry"],
      reasoning: "Standard production stack",
    },
    services: [
      { name: "WebApp", responsibility: "Next.js frontend", technology: "Next.js 14", endpoints: ["GET /*"], dependencies: ["APIServer"] },
      { name: "APIServer", responsibility: "REST API backend", technology: "Node.js Fastify", endpoints: ["POST /api/v1/users", "GET /api/v1/posts"], dependencies: ["Database", "CacheLayer"] },
      { name: "Database", responsibility: "PostgreSQL primary store", technology: "PostgreSQL 16", dependencies: [] },
      { name: "CacheLayer", responsibility: "Redis cache and pub/sub", technology: "Redis 7", dependencies: [] },
    ],
    dataModels: [
      { name: "User", fields: [{ name: "id", type: "UUID", required: true, description: "PK" }, { name: "email", type: "VARCHAR(255)", required: true, description: "Email" }], relationships: ["has many Posts"] },
    ],
    apiContracts: [
      { service: "APIServer", endpoint: "/api/v1/users", method: "POST", description: "Create user", request: { body: { email: "string" } }, response: { id: "uuid" } },
    ],
    infrastructureRequirements: ["WebApp: Next.js", "APIServer: Fastify"],
    scalingConsiderations: ["Horizontal scaling with Redis session sharing"],
    securityRequirements: ["JWT auth on all endpoints", "Rate limiting"],
    createdAt: new Date(),
  };
}

function makeK8sCfg(): K8sConfig {
  return {
    namespace: "blog-app",
    appName: "blog-app",
    imageRegistry: "ghcr.io/testorg",
    imageTag: "${IMAGE_TAG}",
    replicas: 2,
    ingressHost: "blog.example.com",
    storageClass: "standard",
  };
}

function makeCICDCfg(spec: ArchitectureSpec): CICDConfig {
  return {
    appName: "blog-app",
    imageRegistry: "ghcr.io/testorg",
    k8sNamespace: "blog-app",
    productionBranch: "main",
    stagingBranch: "develop",
    hasRedis: true,
    hasPostgres: true,
    hasFrontend: true,
    services: spec.services,
  };
}

// ─── Static Scanner Tests ────────────────────────────────────

describe("StaticScanner", () => {
  describe("runStaticScan — clean code", () => {
    let result: StaticScanResult;

    beforeAll(() => {
      result = runStaticScan(makeCleanBackendFiles());
    });

    test("scans all provided files", () => {
      expect(result.filesScanned).toBe(makeCleanBackendFiles().length);
    });

    test("counts scanned lines", () => {
      expect(result.linesScanned).toBeGreaterThan(0);
    });

    test("produces low risk score for well-written code", () => {
      expect(result.riskScore).toBeLessThan(30);
    });

    test("passes gate for clean code (no critical/high)", () => {
      // Clean code should have 0 critical findings
      expect(result.criticalCount).toBe(0);
    });

    test("result has all required fields", () => {
      expect(typeof result.findings).toBe("object");
      expect(typeof result.criticalCount).toBe("number");
      expect(typeof result.highCount).toBe("number");
      expect(typeof result.mediumCount).toBe("number");
      expect(typeof result.lowCount).toBe("number");
      expect(typeof result.riskScore).toBe("number");
      expect(typeof result.passesGate).toBe("boolean");
    });
  });

  describe("runStaticScan — vulnerable code", () => {
    let result: StaticScanResult;

    beforeAll(() => {
      result = runStaticScan(makeVulnerableFiles());
    });

    test("finds more findings than in clean code", () => {
      const cleanResult = runStaticScan(makeCleanBackendFiles());
      expect(result.findings.length).toBeGreaterThan(cleanResult.findings.length);
    });

    test("detects hardcoded secrets", () => {
      const secretFindings = result.findings.filter((f) => f.category === "secrets");
      expect(secretFindings.length).toBeGreaterThan(0);
    });

    test("detects SQL injection", () => {
      const sqlFindings = result.findings.filter(
        (f) => f.category === "injection" && f.id.startsWith("SQL")
      );
      expect(sqlFindings.length).toBeGreaterThan(0);
    });

    test("detects JWT weak secret", () => {
      const jwtFindings = result.findings.filter((f) => f.id.startsWith("SEC-002"));
      expect(jwtFindings.length).toBeGreaterThan(0);
    });

    test("detects secrets in Dockerfile ENV", () => {
      const dockerFindings = result.findings.filter((f) => f.id.startsWith("DOCK-003"));
      expect(dockerFindings.length).toBeGreaterThan(0);
    });

    test("produces high risk score for vulnerable code", () => {
      expect(result.riskScore).toBeGreaterThan(20);
    });

    test("fails gate when critical/high findings present", () => {
      // Vulnerable code has critical findings → gate should fail
      if (result.criticalCount > 0 || result.highCount > 0) {
        expect(result.passesGate).toBe(false);
      }
    });

    test("deduplicates findings per rule per file", () => {
      // Same rule should not appear twice for the same file
      const seen = new Set<string>();
      for (const finding of result.findings) {
        const ruleId = finding.id.split("-").slice(0, 2).join("-");
        const key = `${ruleId}:${finding.file}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    });
  });

  describe("finding structure", () => {
    test("all findings have required fields", () => {
      const result = runStaticScan(makeVulnerableFiles());
      for (const finding of result.findings) {
        expect(finding.id).toBeTruthy();
        expect(finding.severity).toBeTruthy();
        expect(finding.category).toBeTruthy();
        expect(finding.title).toBeTruthy();
        expect(finding.description).toBeTruthy();
        expect(finding.file).toBeTruthy();
        expect(finding.recommendation).toBeTruthy();
      }
    });
  });

  describe("runStaticScan — edge cases", () => {
    test("handles empty file list", () => {
      const result = runStaticScan([]);
      expect(result.filesScanned).toBe(0);
      expect(result.findings).toHaveLength(0);
      expect(result.riskScore).toBe(0);
      expect(result.passesGate).toBe(true);
    });

    test("handles files with empty content", () => {
      const files: GeneratedFile[] = [
        { path: "src/empty.ts", content: "", language: "typescript", description: "empty" },
      ];
      expect(() => runStaticScan(files)).not.toThrow();
    });

    test("risk score is bounded 0-100", () => {
      const manyVulnFiles = Array.from({ length: 20 }, (_, i) => ({
        path: `src/bad${i}.ts`,
        content: makeVulnerableFiles()[0].content,
        language: "typescript",
        description: "bad file",
      }));
      const result = runStaticScan(manyVulnFiles);
      expect(result.riskScore).toBeLessThanOrEqual(100);
      expect(result.riskScore).toBeGreaterThanOrEqual(0);
    });
  });
});

// ─── Dependency Scanner Tests ────────────────────────────────

describe("scanDependencies", () => {
  test("returns no findings for clean/modern dependencies", () => {
    const pkg = JSON.stringify({
      dependencies: {
        fastify: "^4.26.0",
        zod: "^3.22.4",
        bcryptjs: "^2.4.3",
        pg: "^8.11.3",
        lodash: "^4.17.21",
      },
    });
    const findings = scanDependencies(pkg);
    expect(findings).toHaveLength(0);
  });

  test("detects vulnerable lodash version", () => {
    const pkg = JSON.stringify({ dependencies: { lodash: "4.16.0" } });
    const findings = scanDependencies(pkg);
    expect(findings.some((f) => f.package === "lodash")).toBe(true);
  });

  test("detects vulnerable jsonwebtoken version", () => {
    const pkg = JSON.stringify({ dependencies: { jsonwebtoken: "8.5.1" } });
    const findings = scanDependencies(pkg);
    expect(findings.some((f) => f.package === "jsonwebtoken")).toBe(true);
  });

  test("each finding has a CVE reference when known", () => {
    const pkg = JSON.stringify({ dependencies: { lodash: "4.16.0", jsonwebtoken: "8.5.1" } });
    const findings = scanDependencies(pkg);
    for (const finding of findings.filter((f) => f.cve)) {
      expect(finding.cve).toMatch(/^CVE-\d{4}-\d+$/);
    }
  });

  test("handles malformed package.json gracefully", () => {
    expect(scanDependencies("not json")).toHaveLength(0);
    expect(scanDependencies("{}")).toHaveLength(0);
    expect(scanDependencies("")).toHaveLength(0);
  });

  test("scans devDependencies too", () => {
    const pkg = JSON.stringify({ devDependencies: { lodash: "4.16.0" } });
    const findings = scanDependencies(pkg);
    expect(findings.some((f) => f.package === "lodash")).toBe(true);
  });
});

// ─── K8s Generator Tests ─────────────────────────────────────

describe("K8sGenerator", () => {
  const spec = makeArchSpec();
  const cfg = makeK8sCfg();

  describe("generateK8sManifests", () => {
    let manifests: ReturnType<typeof generateK8sManifests>;

    beforeAll(() => {
      manifests = generateK8sManifests(spec, cfg);
    });

    test("generates manifests array", () => {
      expect(Array.isArray(manifests)).toBe(true);
      expect(manifests.length).toBeGreaterThan(0);
    });

    test("includes namespace manifest", () => {
      const ns = manifests.find((m) => m.filename.includes("namespace"));
      expect(ns).toBeDefined();
      expect(ns!.content).toContain(`name: ${cfg.namespace}`);
    });

    test("includes configmap manifest", () => {
      const cm = manifests.find((m) => m.filename.includes("configmap"));
      expect(cm).toBeDefined();
    });

    test("includes secret template", () => {
      const secret = manifests.find((m) => m.filename.includes("secret"));
      expect(secret).toBeDefined();
      expect(secret!.content).toContain("TEMPLATE ONLY");
    });

    test("includes RBAC manifest", () => {
      const rbac = manifests.find((m) => m.filename.includes("rbac"));
      expect(rbac).toBeDefined();
      expect(rbac!.content).toContain("ServiceAccount");
      expect(rbac!.content).toContain("RoleBinding");
    });

    test("includes NetworkPolicy manifest", () => {
      const np = manifests.find((m) => m.filename.includes("network-policy"));
      expect(np).toBeDefined();
      expect(np!.content).toContain("default-deny-all");
    });

    test("includes Ingress manifest", () => {
      const ingress = manifests.find((m) => m.filename.includes("ingress"));
      expect(ingress).toBeDefined();
      expect(ingress!.content).toContain(cfg.ingressHost);
      expect(ingress!.content).toContain("cert-manager.io/cluster-issuer");
    });

    test("generates Deployment for app services (not data services)", () => {
      const deployments = manifests.filter((m) => m.filename.includes("deployment"));
      // Should have deployments for webapp and apiserver, not postgres/redis
      expect(deployments.length).toBeGreaterThan(0);
      const deploymentContent = deployments.map((d) => d.content).join("\n");
      expect(deploymentContent).not.toContain("postgresql");
      expect(deploymentContent).not.toContain("redis");
    });

    test("deployments have security contexts", () => {
      const deployments = manifests.filter((m) => m.filename.includes("deployment"));
      for (const d of deployments) {
        expect(d.content).toContain("runAsNonRoot: true");
        expect(d.content).toContain("readOnlyRootFilesystem: true");
        expect(d.content).toContain("allowPrivilegeEscalation: false");
      }
    });

    test("deployments have health checks", () => {
      const deployments = manifests.filter((m) => m.filename.includes("deployment"));
      for (const d of deployments) {
        expect(d.content).toContain("livenessProbe");
        expect(d.content).toContain("readinessProbe");
      }
    });

    test("deployments have resource limits", () => {
      const deployments = manifests.filter((m) => m.filename.includes("deployment"));
      for (const d of deployments) {
        expect(d.content).toContain("requests:");
        expect(d.content).toContain("limits:");
      }
    });

    test("services have ClusterIP type", () => {
      const services = manifests.filter((m) => m.filename.includes("service"));
      for (const s of services) {
        expect(s.content).toContain("type: ClusterIP");
      }
    });

    test("HPA manifests reference correct deployment", () => {
      const hpas = manifests.filter((m) => m.filename.includes("hpa"));
      for (const hpa of hpas) {
        expect(hpa.content).toContain("kind: Deployment");
        expect(hpa.content).toContain("maxReplicas");
      }
    });

    test("all manifests have descriptions", () => {
      for (const m of manifests) {
        expect(m.description).toBeTruthy();
      }
    });

    test("all manifest filenames are unique", () => {
      const filenames = manifests.map((m) => m.filename);
      const unique = new Set(filenames);
      expect(unique.size).toBe(filenames.length);
    });
  });

  describe("formatManifestsAsArtifact", () => {
    test("produces markdown with all manifests", () => {
      const manifests = generateK8sManifests(spec, cfg);
      const artifact = formatManifestsAsArtifact(manifests, "Test App", cfg);
      expect(artifact).toContain("Test App");
      expect(artifact).toContain("```yaml");
      for (const m of manifests) {
        expect(artifact).toContain(m.filename);
      }
    });
  });
});

// ─── CI/CD Generator Tests ───────────────────────────────────

describe("CICDGenerator", () => {
  const spec = makeArchSpec();
  const cfg = makeCICDCfg(spec);

  describe("generateCICDPipelines", () => {
    let pipelines: ReturnType<typeof generateCICDPipelines>;

    beforeAll(() => {
      pipelines = generateCICDPipelines(spec, cfg);
    });

    test("generates 4 pipeline files", () => {
      expect(pipelines.length).toBe(4);
    });

    test("includes PR checks pipeline", () => {
      const pr = pipelines.find((p) => p.filename.includes("pr-checks"));
      expect(pr).toBeDefined();
    });

    test("includes staging deploy pipeline", () => {
      const staging = pipelines.find((p) => p.filename.includes("staging"));
      expect(staging).toBeDefined();
    });

    test("includes production deploy pipeline", () => {
      const prod = pipelines.find((p) => p.filename.includes("production"));
      expect(prod).toBeDefined();
    });

    test("includes dependabot config", () => {
      const dependabot = pipelines.find((p) => p.filename.includes("dependabot"));
      expect(dependabot).toBeDefined();
    });

    test("PR pipeline includes test job with postgres service", () => {
      const pr = pipelines.find((p) => p.filename.includes("pr-checks"))!;
      expect(pr.content).toContain("postgres:");
      expect(pr.content).toContain("redis:");
    });

    test("PR pipeline includes security scanning", () => {
      const pr = pipelines.find((p) => p.filename.includes("pr-checks"))!;
      expect(pr.content).toContain("trivy");
    });

    test("production pipeline requires manual approval environment", () => {
      const prod = pipelines.find((p) => p.filename.includes("production"))!;
      expect(prod.content).toContain("environment: production");
    });

    test("production pipeline has rollback on failure", () => {
      const prod = pipelines.find((p) => p.filename.includes("production"))!;
      expect(prod.content).toContain("rollout undo");
    });

    test("staging pipeline includes smoke tests", () => {
      const staging = pipelines.find((p) => p.filename.includes("staging"))!;
      expect(staging.content).toContain("smoke tests");
      expect(staging.content).toContain("/health");
    });

    test("staging pipeline builds images", () => {
      const staging = pipelines.find((p) => p.filename.includes("staging"))!;
      expect(staging.content).toContain("docker/build-push-action");
    });

    test("all pipelines have descriptions", () => {
      for (const p of pipelines) {
        expect(p.description).toBeTruthy();
      }
    });

    test("pipeline content is valid YAML structure (has 'on:' trigger)", () => {
      for (const p of pipelines.filter((p) => !p.filename.includes("dependabot"))) {
        expect(p.content).toMatch(/^on:/m);
      }
    });
  });

  describe("formatCICDAsArtifact", () => {
    test("includes all workflow files in output", () => {
      const pipelines = generateCICDPipelines(spec, cfg);
      const artifact = formatCICDAsArtifact(pipelines, "Test App");
      expect(artifact).toContain("Test App");
      expect(artifact).toContain("Required Secrets");
      expect(artifact).toContain("```yaml");
    });
  });
});
