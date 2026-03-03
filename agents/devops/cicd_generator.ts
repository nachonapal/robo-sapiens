// ============================================================
// AUTONOMOUS FACTORY — CI/CD Pipeline Generator
// Produces GitHub Actions workflows from architecture context.
// Three pipelines: PR checks, staging deploy, production deploy.
// ============================================================

import { ArchitectureSpec, ServiceSpec } from "../../shared/types";

export interface CICDFile {
  filename: string;   // path relative to .github/workflows/
  content: string;
  description: string;
}

export interface CICDConfig {
  appName: string;
  imageRegistry: string;     // e.g. "ghcr.io/org"
  k8sNamespace: string;
  productionBranch: string;  // e.g. "main"
  stagingBranch: string;     // e.g. "develop"
  hasRedis: boolean;
  hasPostgres: boolean;
  hasFrontend: boolean;
  services: ServiceSpec[];
}

// ─── PR Checks workflow ──────────────────────────────────────

function genPRChecks(cfg: CICDConfig): CICDFile {
  return {
    filename: "pr-checks.yml",
    description: "Runs on every PR: lint, type-check, tests, security scan",
    content: `name: PR Checks

on:
  pull_request:
    branches: [${cfg.productionBranch}, ${cfg.stagingBranch}]
  push:
    branches: [${cfg.stagingBranch}]

concurrency:
  group: pr-checks-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  # ── Lint & Type Check ──────────────────────────────────────
  lint-typecheck:
    name: Lint & Type Check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: backend/package-lock.json

      - name: Install dependencies
        run: npm ci
        working-directory: backend

      - name: Type check
        run: npx tsc --noEmit
        working-directory: backend

      - name: Lint
        run: npm run lint
        working-directory: backend

  # ── Unit & Integration Tests ───────────────────────────────
  test:
    name: Tests
    runs-on: ubuntu-latest
    services:
${cfg.hasPostgres ? `      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: test
          POSTGRES_PASSWORD: test
          POSTGRES_DB: test
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5` : ""}
${cfg.hasRedis ? `      redis:
        image: redis:7-alpine
        ports:
          - 6379:6379
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5` : ""}
    env:
      NODE_ENV: test
      JWT_SECRET: test-secret-that-is-at-least-32-characters
      DATABASE_URL: postgresql://test:test@localhost:5432/test
${cfg.hasRedis ? "      REDIS_URL: redis://localhost:6379" : ""}

    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Install dependencies
        run: npm ci
        working-directory: backend

      - name: Run migrations
        run: node -e "require('./dist/db/migrate').runMigrations()" || true
        working-directory: backend

      - name: Run tests with coverage
        run: npm run test:coverage
        working-directory: backend

      - name: Upload coverage to Codecov
        uses: codecov/codecov-action@v4
        with:
          files: backend/coverage/lcov.info
          fail_ci_if_error: false

  # ── Security Scanning ──────────────────────────────────────
  security-scan:
    name: Security Scan
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Run npm audit
        run: npm audit --audit-level=high
        working-directory: backend
        continue-on-error: true

      - name: Run Trivy vulnerability scanner (code)
        uses: aquasecurity/trivy-action@master
        with:
          scan-type: 'fs'
          scan-ref: './backend'
          format: 'sarif'
          output: 'trivy-results.sarif'
          severity: 'CRITICAL,HIGH'

      - name: Upload Trivy results to GitHub Security
        uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: 'trivy-results.sarif'

  # ── Build Docker Image (dry-run) ───────────────────────────
  docker-build:
    name: Docker Build Check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Build backend image (no push)
        uses: docker/build-push-action@v5
        with:
          context: backend
          push: false
          cache-from: type=gha
          cache-to: type=gha,mode=max
          tags: ${cfg.imageRegistry}/${cfg.appName}-backend:pr-\${{ github.sha }}
`,
  };
}

// ─── Staging Deploy workflow ─────────────────────────────────

function genStagingDeploy(cfg: CICDConfig): CICDFile {
  const serviceNames = cfg.services
    .filter(
      (s) =>
        !s.technology.toLowerCase().includes("postgresql") &&
        !s.technology.toLowerCase().includes("redis")
    )
    .map((s) => s.name.toLowerCase());

  return {
    filename: "deploy-staging.yml",
    description: "Auto-deploys to staging on merge to develop branch",
    content: `name: Deploy to Staging

on:
  push:
    branches: [${cfg.stagingBranch}]

concurrency:
  group: deploy-staging
  cancel-in-progress: false   # Don't cancel — always complete deploys

env:
  REGISTRY: ${cfg.imageRegistry}
  IMAGE_TAG: \${{ github.sha }}

jobs:
  # ── Build & Push Images ────────────────────────────────────
  build-push:
    name: Build & Push Docker Images
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write

    steps:
      - uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to Container Registry
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}

${serviceNames
  .map(
    (svc) => `      - name: Build & push ${svc}
        uses: docker/build-push-action@v5
        with:
          context: ${svc.includes("front") || svc.includes("web") ? "frontend" : "backend"}
          push: true
          tags: |
            \${{ env.REGISTRY }}/${cfg.appName}-${svc}:\${{ env.IMAGE_TAG }}
            \${{ env.REGISTRY }}/${cfg.appName}-${svc}:staging-latest
          cache-from: type=gha
          cache-to: type=gha,mode=max`
  )
  .join("\n\n")}

  # ── Scan Images for CVEs ───────────────────────────────────
  scan-images:
    name: Scan Container Images
    runs-on: ubuntu-latest
    needs: build-push
    steps:
      - name: Scan backend image
        uses: aquasecurity/trivy-action@master
        with:
          image-ref: \${{ env.REGISTRY }}/${cfg.appName}-backend:\${{ env.IMAGE_TAG }}
          format: 'table'
          severity: 'CRITICAL'
          exit-code: '1'

  # ── Deploy to Staging K8s ──────────────────────────────────
  deploy-staging:
    name: Deploy to Staging
    runs-on: ubuntu-latest
    needs: [build-push, scan-images]
    environment: staging

    steps:
      - uses: actions/checkout@v4

      - name: Set up kubectl
        uses: azure/setup-kubectl@v3
        with:
          version: 'v1.28.0'

      - name: Configure kubeconfig
        run: |
          mkdir -p ~/.kube
          echo "\${{ secrets.STAGING_KUBECONFIG }}" | base64 -d > ~/.kube/config

      - name: Update image tags in manifests
        run: |
          find k8s/ -name "*.yaml" -exec sed -i \\
            "s|IMAGE_TAG|$IMAGE_TAG|g" {} \\;

      - name: Apply K8s manifests
        run: |
          kubectl apply -f k8s/00-namespace.yaml
          kubectl apply -f k8s/01-configmap.yaml
          kubectl apply -f k8s/ --namespace=${cfg.k8sNamespace}-staging

      - name: Wait for rollout
        run: |
${serviceNames
  .map(
    (svc) => `          kubectl rollout status deployment/${cfg.appName}-${svc} \\
            --namespace=${cfg.k8sNamespace}-staging \\
            --timeout=300s`
  )
  .join("\n")}

      - name: Run smoke tests
        run: |
          STAGING_URL=https://staging-api.\${{ secrets.STAGING_DOMAIN }}
          curl -f "$STAGING_URL/health" || exit 1
          echo "✅ Staging health check passed"

      - name: Notify on failure
        if: failure()
        run: |
          echo "::error::Staging deployment failed"
          # Add Slack notification here if configured
`,
  };
}

// ─── Production Deploy workflow ──────────────────────────────

function genProductionDeploy(cfg: CICDConfig): CICDFile {
  const serviceNames = cfg.services
    .filter(
      (s) =>
        !s.technology.toLowerCase().includes("postgresql") &&
        !s.technology.toLowerCase().includes("redis")
    )
    .map((s) => s.name.toLowerCase());

  return {
    filename: "deploy-production.yml",
    description: "Manual gate deploy to production — requires approval",
    content: `name: Deploy to Production

on:
  push:
    branches: [${cfg.productionBranch}]
  workflow_dispatch:
    inputs:
      image_tag:
        description: 'Image tag to deploy (default: latest staging)'
        required: false

env:
  REGISTRY: ${cfg.imageRegistry}

jobs:
  # ── Pre-deploy Validation ──────────────────────────────────
  pre-deploy-checks:
    name: Pre-deploy Validation
    runs-on: ubuntu-latest
    outputs:
      image_tag: \${{ steps.resolve-tag.outputs.tag }}
    steps:
      - uses: actions/checkout@v4

      - name: Resolve image tag
        id: resolve-tag
        run: |
          TAG=\${{ github.event.inputs.image_tag || github.sha }}
          echo "tag=$TAG" >> $GITHUB_OUTPUT
          echo "Deploying tag: $TAG"

      - name: Verify images exist in registry
        run: |
          docker manifest inspect ${cfg.imageRegistry}/${cfg.appName}-backend:\${{ steps.resolve-tag.outputs.tag }}

  # ── Manual approval gate ───────────────────────────────────
  # GitHub Environment protection rules enforce this
  # Configure in: Settings → Environments → production → Required reviewers

  # ── Production Deploy ──────────────────────────────────────
  deploy-production:
    name: Deploy to Production
    runs-on: ubuntu-latest
    needs: pre-deploy-checks
    environment: production    # ← Requires manual approval

    steps:
      - uses: actions/checkout@v4

      - name: Set up kubectl
        uses: azure/setup-kubectl@v3
        with:
          version: 'v1.28.0'

      - name: Configure kubeconfig
        run: |
          mkdir -p ~/.kube
          echo "\${{ secrets.PROD_KUBECONFIG }}" | base64 -d > ~/.kube/config

      - name: Update image tags
        run: |
          IMAGE_TAG=\${{ needs.pre-deploy-checks.outputs.image_tag }}
          find k8s/ -name "*.yaml" -exec sed -i "s|IMAGE_TAG|$IMAGE_TAG|g" {} \\;

      - name: Apply manifests
        run: |
          kubectl apply -f k8s/00-namespace.yaml
          kubectl apply -f k8s/01-configmap.yaml
          kubectl apply -f k8s/ --namespace=${cfg.k8sNamespace}

      - name: Wait for rollout (with rollback on failure)
        run: |
${serviceNames
  .map(
    (svc) => `          kubectl rollout status deployment/${cfg.appName}-${svc} \\
            --namespace=${cfg.k8sNamespace} --timeout=300s || \\
          kubectl rollout undo deployment/${cfg.appName}-${svc} \\
            --namespace=${cfg.k8sNamespace}`
  )
  .join("\n")}

      - name: Production smoke tests
        run: |
          PROD_URL=https://api.\${{ secrets.PRODUCTION_DOMAIN }}
          curl -f "$PROD_URL/health" || exit 1
          echo "✅ Production health check passed"

      - name: Tag release in git
        run: |
          git config user.name "factory-bot"
          git config user.email "factory-bot@github.com"
          git tag "release-\$(date +%Y%m%d-%H%M%S)" \${{ github.sha }}
          git push origin --tags

      - name: Create GitHub Release
        uses: softprops/action-gh-release@v1
        if: success()
        with:
          tag_name: "release-\${{ github.run_number }}"
          name: "Release \${{ github.run_number }}"
          generate_release_notes: true
`,
  };
}

// ─── Dependabot config ───────────────────────────────────────

function genDependabot(cfg: CICDConfig): CICDFile {
  return {
    filename: "../dependabot.yml",  // Goes in .github/
    description: "Dependabot configuration for automated dependency updates",
    content: `version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/backend"
    schedule:
      interval: "weekly"
      day: "monday"
      time: "09:00"
    open-pull-requests-limit: 5
    groups:
      minor-and-patch:
        update-types:
          - "minor"
          - "patch"
    ignore:
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]

  - package-ecosystem: "docker"
    directory: "/backend"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 3

  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
`,
  };
}

// ─── Main export ─────────────────────────────────────────────

export function generateCICDPipelines(
  spec: ArchitectureSpec,
  cfg: CICDConfig
): CICDFile[] {
  return [
    genPRChecks(cfg),
    genStagingDeploy(cfg),
    genProductionDeploy(cfg),
    genDependabot(cfg),
  ];
}

export function formatCICDAsArtifact(
  files: CICDFile[],
  productName: string
): string {
  return `# CI/CD Pipelines — ${productName}

> GitHub Actions workflows for automated testing, security scanning, and deployment.

## Pipelines

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| \`pr-checks.yml\` | Pull Request | Lint, type-check, tests, security scan, Docker build check |
| \`deploy-staging.yml\` | Push to develop | Build images, scan, deploy to staging, smoke tests |
| \`deploy-production.yml\` | Push to main + Manual approval | Verified production deploy with auto-rollback |
| \`dependabot.yml\` | Weekly | Automated dependency security updates |

## Required Secrets

Configure these in **GitHub → Settings → Secrets and variables → Actions**:

| Secret | Description |
|--------|-------------|
| \`STAGING_KUBECONFIG\` | Base64-encoded kubeconfig for staging cluster |
| \`PROD_KUBECONFIG\` | Base64-encoded kubeconfig for production cluster |
| \`STAGING_DOMAIN\` | Staging domain (e.g. staging.example.com) |
| \`PRODUCTION_DOMAIN\` | Production domain (e.g. example.com) |

## Required GitHub Environments

1. **staging** — Auto-deploy, no approval required
2. **production** — Requires 1 reviewer approval before deploy

---

${files
  .map(
    (f) => `## \`.github/${f.filename.startsWith("../") ? f.filename.slice(3) : "workflows/" + f.filename}\`
> ${f.description}

\`\`\`yaml
${f.content}
\`\`\``
  )
  .join("\n\n---\n\n")}

---
*Generated by DevOps Agent — Autonomous Software Factory*`;
}
