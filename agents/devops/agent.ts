// ============================================================
// AUTONOMOUS FACTORY — DevOps Agent
//
// Produces the full deployment stack from approved architecture.
// Everything needed to take code from repo to running product.
//
// Execution phases:
//   1. Infrastructure analysis  — Understand what needs deploying
//   2. K8s manifests            — Deployments, Services, Ingress, HPA, RBAC
//   3. CI/CD pipelines          — GitHub Actions: PR checks, staging, prod
//   4. Nginx configuration      — Reverse proxy, SSL, rate limiting, headers
//   5. Monitoring stack         — Prometheus rules, Grafana dashboards
//   6. Runbook                  — Operational guide for humans
//   7. Environment setup        — .env templates, secret rotation guide
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import {
  generateK8sManifests,
  formatManifestsAsArtifact,
  K8sConfig,
} from "./k8s_generator";
import {
  generateCICDPipelines,
  formatCICDAsArtifact,
  CICDConfig,
} from "./cicd_generator";

// ─── LLM output shapes ──────────────────────────────────────

interface NginxConfig {
  mainConfig: string;
  siteConfig: string;
  description: string;
}

interface MonitoringConfig {
  prometheusRules: string;
  grafanaDashboard: string;
  alertRules: string;
}

interface RunbookOutput {
  content: string;
}

interface EnvSetupOutput {
  prodEnvTemplate: string;
  secretRotationGuide: string;
  firstDeployChecklist: string;
}

// ─── Agent ──────────────────────────────────────────────────

export class DevOpsAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.DEVOPS, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture!;
    return `You are the DevOps Agent in an autonomous software factory. You produce the complete deployment infrastructure for software products.

Your configurations must be:
- Production-ready from day one, not "good enough for now"
- Secure by default: no root containers, minimal permissions, secrets never in plain text
- Observable: every service emits metrics, logs are structured JSON, traces are captured
- Resilient: health checks, auto-restart, graceful shutdown, zero-downtime deploys
- Cost-conscious: appropriate resource requests/limits, autoscaling configured

## Product: ${context.product.name}
${context.product.description}

## Architecture
${arch.systemOverview}

## Tech Stack
Frontend: ${arch.techStack.frontend.join(", ")}
Backend: ${arch.techStack.backend.join(", ")}
Database: ${arch.techStack.database.join(", ")}
Infrastructure: ${arch.techStack.infrastructure.join(", ")}

## Services to Deploy
${arch.services.map((s) => `- ${s.name} (${s.technology}): ${s.responsibility}`).join("\n")}

## Scaling Considerations
${arch.scalingConsiderations.join("\n")}`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, architecture: arch } = context;

    if (!arch) {
      return { success: false, output: {}, error: "No architecture spec found." };
    }

    await this.log(product.id, "info", "DevOps Agent starting deployment stack generation...");

    try {
      const productSlug = product.name.toLowerCase().replace(/\s+/g, "-");
      const hasRedis = arch.techStack.database.some((d) => d.toLowerCase().includes("redis"));
      const hasPostgres = arch.techStack.database.some((d) => d.toLowerCase().includes("postgres"));
      const hasFrontend = arch.services.some(
        (s) =>
          s.name.toLowerCase().includes("web") ||
          s.name.toLowerCase().includes("frontend") ||
          s.technology.toLowerCase().includes("next")
      );

      // ── Phase 1: Build configs ──────────────────────────────
      const k8sCfg: K8sConfig = {
        namespace: productSlug,
        appName: productSlug,
        imageRegistry: `ghcr.io/\${GITHUB_ORG}`,
        imageTag: "${IMAGE_TAG}",
        replicas: 2,
        ingressHost: `\${DOMAIN}`,
        storageClass: "standard",
      };

      const cicdCfg: CICDConfig = {
        appName: productSlug,
        imageRegistry: `ghcr.io/\${GITHUB_ORG}`,
        k8sNamespace: productSlug,
        productionBranch: "main",
        stagingBranch: "develop",
        hasRedis,
        hasPostgres,
        hasFrontend,
        services: arch.services,
      };

      // ── Phase 2: K8s manifests ──────────────────────────────
      await this.log(product.id, "info", "Phase 2: Generating Kubernetes manifests...");
      const k8sManifests = generateK8sManifests(arch, k8sCfg);
      const k8sArtifact = formatManifestsAsArtifact(k8sManifests, product.name, k8sCfg);

      await this.log(product.id, "info", `Generated ${k8sManifests.length} K8s manifests`);

      // ── Phase 3: CI/CD pipelines ────────────────────────────
      await this.log(product.id, "info", "Phase 3: Generating CI/CD pipelines...");
      const cicdFiles = generateCICDPipelines(arch, cicdCfg);
      const cicdArtifact = formatCICDAsArtifact(cicdFiles, product.name);

      await this.log(product.id, "info", `Generated ${cicdFiles.length} CI/CD workflow files`);

      // ── Phase 4: Nginx configuration ────────────────────────
      await this.log(product.id, "info", "Phase 4: Generating Nginx configuration...");
      const nginxConfig = await this.generateNginxConfig(context);

      // ── Phase 5: Monitoring stack ───────────────────────────
      await this.log(product.id, "info", "Phase 5: Generating monitoring configuration...");
      const monitoring = await this.generateMonitoringStack(context);

      // ── Phase 6: Runbook ─────────────────────────────────────
      await this.log(product.id, "info", "Phase 6: Writing operational runbook...");
      const runbook = await this.generateRunbook(context, k8sCfg, cicdCfg);

      // ── Phase 7: Environment setup ──────────────────────────
      await this.log(product.id, "info", "Phase 7: Generating environment setup guide...");
      const envSetup = await this.generateEnvSetup(context, k8sCfg);

      await this.log(product.id, "info", "DevOps Agent complete ✓", {
        k8sManifests: k8sManifests.length,
        cicdWorkflows: cicdFiles.length,
      });

      return {
        success: true,
        output: {
          k8sManifestsCount: k8sManifests.length,
          cicdWorkflowsCount: cicdFiles.length,
          namespace: k8sCfg.namespace,
          hasMonitoring: true,
          hasRunbook: true,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `Kubernetes Manifests — ${product.name}`,
            k8sArtifact,
            { type: "kubernetes", namespace: k8sCfg.namespace, manifestCount: k8sManifests.length }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `CI/CD Pipelines — ${product.name}`,
            cicdArtifact,
            { type: "cicd", provider: "github-actions" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `Nginx Configuration — ${product.name}`,
            this.formatNginxArtifact(nginxConfig, product.name),
            { type: "nginx" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `Monitoring Stack — ${product.name}`,
            this.formatMonitoringArtifact(monitoring, product.name),
            { type: "monitoring" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `Operations Runbook — ${product.name}`,
            runbook.content,
            { type: "runbook" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `Environment Setup Guide — ${product.name}`,
            this.formatEnvSetupArtifact(envSetup, product.name),
            { type: "env_setup" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Deployment Platform",
            `${arch.services.length} services, ${arch.techStack.infrastructure.join(", ")}`,
            "Kubernetes (k8s) with GitHub Actions CI/CD and Nginx ingress",
            "Kubernetes provides robust autoscaling, zero-downtime deploys, and self-healing. GitHub Actions integrates natively with GHCR for image storage. This combination is the most widely understood and supported in the industry.",
            [
              "Docker Swarm (rejected: less mature autoscaling, smaller community)",
              "ECS (rejected: AWS vendor lock-in)",
              "Fly.io (rejected: insufficient control for enterprise-grade deployments)",
            ]
          ),
          this.buildDecision(
            product.id,
            "Monitoring Stack",
            "Need observability for production operations",
            "Prometheus + Grafana + structured Pino logging",
            "Standard cloud-native observability stack. Prometheus scrapes metrics automatically from pods via annotations. Grafana provides dashboards. Pino JSON logs are collected by the cluster log aggregator.",
            ["Datadog (rejected: cost)", "New Relic (rejected: cost)"]
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "DevOps Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 4: Nginx config ───────────────────────────────

  private async generateNginxConfig(context: ProductContext): Promise<NginxConfig> {
    const arch = context.architecture!;
    const productSlug = context.product.name.toLowerCase().replace(/\s+/g, "-");

    const prompt = `Generate production Nginx configuration for this application.

Services:
${arch.services.map((s) => `- ${s.name}: ${s.responsibility} (${s.technology})`).join("\n")}

API contracts: ${arch.apiContracts.length} endpoints

Requirements:
- SSL/TLS termination (certificates managed by cert-manager, referenced by path)
- Rate limiting: 100 req/min general, 10 req/min on auth endpoints  
- Security headers: HSTS, X-Frame-Options, CSP, X-Content-Type-Options
- Gzip compression for text content
- WebSocket proxying if real-time features detected
- Request timeout: 30s general, 60s for file uploads
- Upstream health checks with passive monitoring
- Access logging in JSON format

Return JSON:
{
  "mainConfig": "string — nginx.conf content",
  "siteConfig": "string — /etc/nginx/sites-available/${productSlug}.conf content",
  "description": "string — what this config does"
}`;

    return this.thinkJSON<NginxConfig>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 5: Monitoring stack ───────────────────────────

  private async generateMonitoringStack(context: ProductContext): Promise<MonitoringConfig> {
    const arch = context.architecture!;
    const productSlug = context.product.name.toLowerCase().replace(/\s+/g, "-");

    const prompt = `Generate monitoring configuration for this application.

Services: ${arch.services.map((s) => s.name).join(", ")}
API endpoints: ${arch.apiContracts.length}
Success metrics from PRD: ${context.prd?.successMetrics.join(", ") ?? "not specified"}

Generate:
1. Prometheus recording rules and alerting rules (PrometheusRule CRD format)
   - Alert on: high error rate (>1%), p95 latency >500ms, pod restarts, DB connection pool exhaustion
2. Grafana dashboard JSON for the main application overview
   - Panels: request rate, error rate, p50/p95/p99 latency, active pods, DB query time
3. Alert routing rules for PagerDuty/Slack

Return JSON:
{
  "prometheusRules": "string — PrometheusRule YAML",
  "grafanaDashboard": "string — Grafana dashboard JSON",
  "alertRules": "string — alertmanager routing config YAML"
}`;

    return this.thinkJSON<MonitoringConfig>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 6: Runbook ────────────────────────────────────

  private async generateRunbook(
    context: ProductContext,
    k8sCfg: K8sConfig,
    cicdCfg: CICDConfig
  ): Promise<RunbookOutput> {
    const arch = context.architecture!;

    const prompt = `Write a comprehensive operations runbook for this application.

Product: ${context.product.name}
Namespace: ${k8sCfg.namespace}
Services: ${arch.services.map((s) => s.name).join(", ")}
Database: ${arch.techStack.database.join(", ")}

The runbook must cover:
1. **First Deploy** — Step-by-step guide for the very first deployment
2. **Routine Operations** — How to scale, update config, rotate secrets
3. **Incident Response** — Procedures for: high error rate, DB connection issues, OOM kills, pod crash loops
4. **Rollback Procedure** — How to quickly roll back a bad deploy
5. **Database Operations** — Backup, restore, running migrations safely
6. **Useful kubectl commands** — Pre-written commands for common tasks
7. **Escalation Matrix** — Who to contact for what kind of incident

Write in clear markdown with exact commands for kubectl, helm, etc.
Include concrete kubectl commands for the namespace ${k8sCfg.namespace}.

Return JSON: { "content": "full markdown runbook" }`;

    return this.thinkJSON<RunbookOutput>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 7: Env setup ──────────────────────────────────

  private async generateEnvSetup(
    context: ProductContext,
    k8sCfg: K8sConfig
  ): Promise<EnvSetupOutput> {
    const arch = context.architecture!;
    const hasRedis = arch.techStack.database.some((d) => d.toLowerCase().includes("redis"));
    const hasPostgres = arch.techStack.database.some((d) => d.toLowerCase().includes("postgres"));

    const prompt = `Generate environment setup documentation for this application.

Services: ${arch.services.map((s) => s.name).join(", ")}
Tech stack: ${arch.techStack.backend.join(", ")} + ${arch.techStack.database.join(", ")}
Has PostgreSQL: ${hasPostgres}
Has Redis: ${hasRedis}
K8s namespace: ${k8sCfg.namespace}

Generate three documents:
1. Production .env template with all required variables and descriptions
2. Secret rotation guide (how often, how to rotate without downtime)
3. First-deploy checklist (ordered steps from zero to live)

Return JSON:
{
  "prodEnvTemplate": "string — .env.production.example content",
  "secretRotationGuide": "string — markdown guide for rotating each secret",
  "firstDeployChecklist": "string — numbered markdown checklist"
}`;

    return this.thinkJSON<EnvSetupOutput>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Artifact formatters ─────────────────────────────────

  private formatNginxArtifact(config: NginxConfig, productName: string): string {
    return `# Nginx Configuration — ${productName}

> ${config.description}

## nginx.conf

\`\`\`nginx
${config.mainConfig}
\`\`\`

---

## Site Configuration

\`\`\`nginx
${config.siteConfig}
\`\`\`

---
*Generated by DevOps Agent — Autonomous Software Factory*`;
  }

  private formatMonitoringArtifact(config: MonitoringConfig, productName: string): string {
    return `# Monitoring Stack — ${productName}

## Prometheus Rules

\`\`\`yaml
${config.prometheusRules}
\`\`\`

---

## Alert Routing

\`\`\`yaml
${config.alertRules}
\`\`\`

---

## Grafana Dashboard

\`\`\`json
${config.grafanaDashboard}
\`\`\`

### Dashboard Import
1. Open Grafana → Dashboards → Import
2. Paste the JSON above
3. Select your Prometheus data source
4. Click Import

---
*Generated by DevOps Agent — Autonomous Software Factory*`;
  }

  private formatEnvSetupArtifact(setup: EnvSetupOutput, productName: string): string {
    return `# Environment Setup Guide — ${productName}

## Production Environment Template

\`\`\`bash
${setup.prodEnvTemplate}
\`\`\`

---

## First Deploy Checklist

${setup.firstDeployChecklist}

---

## Secret Rotation Guide

${setup.secretRotationGuide}

---
*Generated by DevOps Agent — Autonomous Software Factory*`;
  }
}
