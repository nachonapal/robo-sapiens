// ============================================================
// AGENT TOOLKIT — Deployer Agent
//
// Generates all deployment infrastructure for a static site
// produced by the Frontend Dev agent. Supports:
//   - GitHub Pages  (via GitHub Actions)
//   - Vercel        (config + CLI instructions)
//   - Netlify       (config + drag-and-drop or CLI)
//   - VPS           (Nginx/Caddy + systemd + deploy.sh via SSH)
//
// Run after frontend_dev:
//   npx ts-node run.ts --agent deployer --context ./output/<id>/context.json
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
} from "../../shared/types";
import { SimpleMemory } from "../../memory/simple";

// ─── Output shape from LLM ───────────────────────────────────

interface DeployerOutput {
  siteTitle: string;
  siteDescription: string;
  buildCommand: string | null;   // null if pure static (no build step)
  outputDirectory: string;       // e.g. "." for single-file, "dist" for built
  nodeVersion: string;
  environment: {
    production: Record<string, string>;  // env var name → description
    preview: Record<string, string>;
  };
  headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  redirects: Array<{ from: string; to: string; status: number }>;
  deploymentNotes: string;
}

// ─── Agent ──────────────────────────────────────────────────

export class DeployerAgent extends BaseAgent {
  constructor(memory: SimpleMemory) {
    super({ role: AgentRole.DEVOPS, maxTokens: 4096 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    return `You are the Deployer Agent in an autonomous software factory. Your specialty is deploying static websites and frontend applications to cloud platforms.

You have deep expertise in:
- GitHub Pages (static file hosting via gh-pages branch or Actions)
- Vercel (serverless + static hosting, edge network)
- Netlify (JAMstack hosting, form handling, edge functions)
- CI/CD pipelines with GitHub Actions
- Static site optimization (caching headers, security headers, redirects)
- Environment variable management per platform

Product being deployed: ${context.product.name}
${context.product.description}

When generating configs:
- Always include security headers (X-Frame-Options, CSP, HSTS, etc.)
- Optimize caching: static assets 1 year, HTML 0 (revalidate)
- Redirect www → non-www and HTTP → HTTPS
- Set proper Content-Type for all file types
- Keep configs minimal and readable — no unnecessary complexity`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product } = context;

    await this.log(product.id, "info", "Deployer Agent starting...", {
      product: product.name,
    });

    try {
      // ── Step 1: Analyze the output to determine deployment config ──
      const codeArtifacts = context.artifacts.filter(
        (a) => a.type === ArtifactType.CODE_FILE || a.type === ArtifactType.ARCHITECTURE_DOC
      );

      const hasNextJs = codeArtifacts.some(
        (a) => a.content.includes("next.config") || a.content.includes("Next.js")
      );
      const hasBuildStep = hasNextJs || codeArtifacts.some(
        (a) => a.content.includes("npm run build") || a.content.includes("vite build")
      );

      const deploymentConfig = await this.thinkJSON<DeployerOutput>(
        this.getSystemPrompt(context),
        `
Analyze this product and determine the optimal deployment configuration.

Product: "${product.name}"
Description: "${product.description}"
Has Next.js: ${hasNextJs}
Has build step: ${hasBuildStep}
Output files in context: ${codeArtifacts.map(a => a.title).join(", ") || "Single HTML file (pure static)"}

Generate a deployment config JSON:
{
  "siteTitle": "string — SEO page title",
  "siteDescription": "string — meta description",
  "buildCommand": ${hasBuildStep ? '"npm run build"' : 'null'},
  "outputDirectory": "${hasBuildStep ? (hasNextJs ? ".next" : "dist") : "."}",
  "nodeVersion": "20",
  "environment": {
    "production": { "NEXT_PUBLIC_SITE_URL": "your production URL here" },
    "preview": {}
  },
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
      ]
    },
    {
      "source": "/static/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    }
  ],
  "redirects": [
    { "from": "/index.html", "to": "/", "status": 301 }
  ],
  "deploymentNotes": "string — any special notes about this deployment"
}`,
        context
      );

      await this.log(product.id, "info", "Deployment config analyzed", {
        buildCommand: deploymentConfig.buildCommand,
        outputDir: deploymentConfig.outputDirectory,
      });

      // ── Step 2: Generate all config files and docs ────────────────
      const slug = product.name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");

      const artifacts = [
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `Vercel Config — ${product.name}`,
          generateVercelConfig(deploymentConfig, product.name)
        ),
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `Netlify Config — ${product.name}`,
          generateNetlifyToml(deploymentConfig)
        ),
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `GitHub Actions — Deploy ${product.name}`,
          generateGitHubActionsWorkflow(slug, deploymentConfig, product.name)
        ),
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `Nginx Config — ${product.name}`,
          generateNginxConfig(slug, deploymentConfig)
        ),
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `Caddy Config — ${product.name}`,
          generateCaddyfile(slug, deploymentConfig)
        ),
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `VPS Deploy Script — ${product.name}`,
          generateVpsDeployScript(slug, deploymentConfig, product.name)
        ),
        this.buildArtifact(
          product.id,
          ArtifactType.DEPLOYMENT_CONFIG,
          `Deployment Guide — ${product.name}`,
          generateDeploymentGuide(product.name, slug, deploymentConfig)
        ),
      ];

      await this.log(product.id, "info", "Deployer Agent complete ✓", {
        artifactsGenerated: artifacts.length,
        platforms: ["GitHub Pages", "Vercel", "Netlify"],
      });

      return {
        success: true,
        output: {
          buildCommand: deploymentConfig.buildCommand,
          outputDirectory: deploymentConfig.outputDirectory,
          platforms: ["github-pages", "vercel", "netlify", "vps"],
          configFilesGenerated: [
            "vercel.json",
            "netlify.toml",
            ".github/workflows/deploy.yml",
            "nginx.conf",
            "Caddyfile",
            "deploy.sh",
          ],
        },
        artifacts,
        decisions: [
          this.buildDecision(
            product.id,
            "Deployment platforms",
            `Static site: ${!deploymentConfig.buildCommand ? "yes" : "no"}`,
            "Generate configs for GitHub Pages, Vercel, Netlify, and VPS (Nginx + Caddy)",
            "Covering all four deployment targets gives maximum flexibility: managed PaaS for zero-ops teams, and VPS configs for teams that need custom server control or cost at scale.",
            ["AWS S3 + CloudFront (viable but more setup complexity)", "Firebase Hosting (limited redirects/headers on free tier)"]
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Deployer Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }
}

// ─── Config generators ───────────────────────────────────────

function generateVercelConfig(config: DeployerOutput, productName: string): string {
  const json: Record<string, unknown> = {
    name: productName.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, ""),
    ...(config.buildCommand && {
      buildCommand: config.buildCommand,
      outputDirectory: config.outputDirectory,
      framework: config.buildCommand.includes("next") ? "nextjs" : null,
    }),
    headers: config.headers,
    redirects: config.redirects.map(r => ({
      source: r.from,
      destination: r.to,
      permanent: r.status === 301,
    })),
    cleanUrls: true,
    trailingSlash: false,
  };

  return `// vercel.json
// Deploy: vercel --prod
// Docs: https://vercel.com/docs/projects/project-configuration
${JSON.stringify(json, null, 2)}`;
}

function generateNetlifyToml(config: DeployerOutput): string {
  const buildSection = config.buildCommand
    ? `[build]
  command   = "${config.buildCommand}"
  publish   = "${config.outputDirectory}"
  node_version = "${config.nodeVersion}"`
    : `[build]
  publish   = "${config.outputDirectory}"`;

  const headers = config.headers
    .map(rule => `
[[headers]]
  for = "${rule.source}"
  [headers.values]
${rule.headers.map(h => `    ${h.key} = "${h.value}"`).join("\n")}`)
    .join("\n");

  const redirects = config.redirects
    .map(r => `
[[redirects]]
  from   = "${r.from}"
  to     = "${r.to}"
  status = ${r.status}`)
    .join("\n");

  return `# netlify.toml
# Deploy: drag-and-drop the folder at app.netlify.com/drop
# Or CLI: netlify deploy --prod --dir ${config.outputDirectory}
# Docs: https://docs.netlify.com/configure-builds/file-based-configuration/

${buildSection}

[build.environment]
  NODE_VERSION = "${config.nodeVersion}"
${headers}
${redirects}

[[plugins]]
  # Optional: enable Netlify Analytics
  # package = "@netlify/plugin-lighthouse"
`;
}

function generateGitHubActionsWorkflow(
  slug: string,
  config: DeployerOutput,
  productName: string
): string {
  const buildStep = config.buildCommand
    ? `
      - name: Install dependencies
        run: npm ci

      - name: Build
        run: ${config.buildCommand}
`
    : "";

  const publishDir = config.buildCommand ? config.outputDirectory : ".";

  return `# .github/workflows/deploy-${slug}.yml
# Deploys ${productName} to GitHub Pages on every push to main.
# Enable GitHub Pages: Settings → Pages → Source = GitHub Actions

name: Deploy ${productName}

on:
  push:
    branches: [main]
    paths:
      - 'agent-toolkit/output/${slug}/**'
  workflow_dispatch:   # allow manual trigger from Actions UI

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '${config.nodeVersion}'
          cache: 'npm'
          cache-dependency-path: agent-toolkit/output/${slug}/package-lock.json
${buildStep}
      - name: Setup Pages
        uses: actions/configure-pages@v5

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: agent-toolkit/output/${slug}/${publishDir}

      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`;
}

function generateNginxConfig(slug: string, config: DeployerOutput): string {
  const securityHeaders = config.headers
    .find(h => h.source === "/(.*)")
    ?.headers.map(h => `    add_header ${h.key} "${h.value}" always;`)
    .join("\n") ?? "";

  return `# nginx.conf — ${slug}
# Place at: /etc/nginx/sites-available/${slug}
# Symlink:  ln -s /etc/nginx/sites-available/${slug} /etc/nginx/sites-enabled/
# Test:     nginx -t
# Reload:   systemctl reload nginx

server {
    listen 80;
    listen [::]:80;
    server_name example.com www.example.com;

    # Redirect HTTP → HTTPS
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name example.com www.example.com;

    # TLS — managed by Certbot (run: certbot --nginx -d example.com -d www.example.com)
    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
    include             /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam         /etc/letsencrypt/ssl-dhparams.pem;

    # Redirect www → non-www
    if (\$host = www.example.com) {
        return 301 https://example.com\$request_uri;
    }

    # Document root
    root /var/www/${slug};
    index index.html;

    # Security headers
${securityHeaders}
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;

    # Compression
    gzip on;
    gzip_vary on;
    gzip_types text/plain text/css text/javascript application/javascript application/json image/svg+xml;
    gzip_min_length 256;

    # Static assets — cache 1 year
    location ~* \\.(css|js|woff2|woff|ttf|otf|eot|ico|jpg|jpeg|png|gif|svg|webp)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    # HTML — always revalidate
    location ~* \\.html$ {
        expires -1;
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    # SPA fallback: route all paths to index.html
    location / {
        try_files \$uri \$uri/ /index.html;
    }

    # Deny hidden files
    location ~ /\\. {
        deny all;
    }

    # Custom error pages
    error_page 404 /index.html;
}
`;
}

function generateCaddyfile(slug: string, config: DeployerOutput): string {
  const securityHeaders = config.headers
    .find(h => h.source === "/(.*)")
    ?.headers.map(h => `\t\t${h.key} ${h.value}`)
    .join("\n") ?? "";

  return `# Caddyfile — ${slug}
# Install: https://caddyserver.com/docs/install
# Place at: /etc/caddy/Caddyfile  (or import from main Caddyfile)
# Reload:   systemctl reload caddy
#
# Caddy automatically provisions and renews TLS certificates via Let's Encrypt.
# Just point your DNS A record to this server's IP.

example.com, www.example.com {
    # Redirect www → apex
    @www host www.example.com
    redir @www https://example.com{uri} permanent

    # Document root
    root * /var/www/${slug}

    # Compression
    encode gzip zstd

    # Security headers
    header {
${securityHeaders}
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        # Remove server fingerprint headers
        -Server
        -X-Powered-By
    }

    # Static asset caching
    @static {
        path *.css *.js *.woff2 *.woff *.ttf *.ico *.jpg *.jpeg *.png *.gif *.svg *.webp
    }
    header @static Cache-Control "public, max-age=31536000, immutable"

    # HTML — no cache
    @html {
        path *.html
    }
    header @html Cache-Control "no-cache, no-store, must-revalidate"

    # SPA fallback
    try_files {path} {path}/ /index.html

    # File server
    file_server

    # Deny hidden files
    @hidden path /.*
    respond @hidden 404
}
`;
}

function generateVpsDeployScript(
  slug: string,
  config: DeployerOutput,
  productName: string
): string {
  const buildSteps = config.buildCommand
    ? `
# Build the project
echo "Building..."
${config.buildCommand}
DEPLOY_DIR="${config.outputDirectory}"
`
    : `
# Pure static — no build step
DEPLOY_DIR="."
`;

  return `#!/usr/bin/env bash
# deploy.sh — Deploy ${productName} to a VPS via SSH + rsync
#
# USAGE
#   chmod +x deploy.sh
#   ./deploy.sh
#
# ENVIRONMENT VARIABLES (set in .env or export before running)
#   VPS_HOST    — server IP or hostname (e.g. 123.456.789.0 or myserver.com)
#   VPS_USER    — SSH user (e.g. deploy or ubuntu)
#   VPS_PORT    — SSH port (default: 22)
#   SSH_KEY     — path to private key (default: ~/.ssh/id_rsa)
#
# FIRST-TIME SERVER SETUP (run once on the VPS)
#   sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
#   sudo mkdir -p /var/www/${slug}
#   sudo chown -R \$USER:\$USER /var/www/${slug}
#   # Then copy nginx.conf to /etc/nginx/sites-available/${slug} and enable it
#   # Then run: certbot --nginx -d yourdomain.com

set -euo pipefail

# ── Config ────────────────────────────────────────────────────
VPS_HOST="\${VPS_HOST:?Set VPS_HOST}"
VPS_USER="\${VPS_USER:-deploy}"
VPS_PORT="\${VPS_PORT:-22}"
SSH_KEY="\${SSH_KEY:-~/.ssh/id_rsa}"
REMOTE_DIR="/var/www/${slug}"
LOCAL_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")

echo "╔══════════════════════════════════════════╗"
echo "║  Deploying: ${productName.padEnd(28)}║"
echo "║  Target:    \$VPS_USER@\$VPS_HOST:\$VPS_PORT  ║"
echo "╚══════════════════════════════════════════╝"

cd "\$LOCAL_DIR"
${buildSteps}
# ── Pre-deploy checks ─────────────────────────────────────────
echo "[1/5] Verifying SSH connection..."
ssh -i "\$SSH_KEY" -p "\$VPS_PORT" -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new \\
    "\$VPS_USER@\$VPS_HOST" "echo OK" || { echo "SSH connection failed"; exit 1; }

# ── Backup current deployment ─────────────────────────────────
echo "[2/5] Backing up current deployment..."
ssh -i "\$SSH_KEY" -p "\$VPS_PORT" "\$VPS_USER@\$VPS_HOST" \\
    "[ -d \$REMOTE_DIR ] && cp -r \$REMOTE_DIR \${REMOTE_DIR}.bak.\$TIMESTAMP || true"

# ── Upload files ──────────────────────────────────────────────
echo "[3/5] Uploading files via rsync..."
rsync -avz --delete \\
    --exclude='.git' \\
    --exclude='node_modules' \\
    --exclude='.env' \\
    --exclude='deploy.sh' \\
    -e "ssh -i \$SSH_KEY -p \$VPS_PORT" \\
    "\$DEPLOY_DIR/" \\
    "\$VPS_USER@\$VPS_HOST:\$REMOTE_DIR/"

# ── Reload web server ─────────────────────────────────────────
echo "[4/5] Reloading web server..."
ssh -i "\$SSH_KEY" -p "\$VPS_PORT" "\$VPS_USER@\$VPS_HOST" \\
    "sudo systemctl reload nginx 2>/dev/null || sudo systemctl reload caddy 2>/dev/null || true"

# ── Smoke test ────────────────────────────────────────────────
echo "[5/5] Running smoke test..."
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "https://\$VPS_HOST/" || echo "000")
if [ "\$HTTP_STATUS" = "200" ]; then
    echo "✅ Smoke test passed (HTTP \$HTTP_STATUS)"
else
    echo "⚠️  Smoke test returned HTTP \$HTTP_STATUS — check server logs"
    echo "   → ssh \$VPS_USER@\$VPS_HOST 'sudo tail -50 /var/log/nginx/error.log'"
fi

echo ""
echo "✅ Deployment complete!"
echo "   URL: https://\$VPS_HOST"
echo "   Backup saved at: \${REMOTE_DIR}.bak.\$TIMESTAMP"
`;
}

function generateDeploymentGuide(
  productName: string,
  slug: string,
  config: DeployerOutput
): string {
  return `# Deployment Guide — ${productName}

Generated by the Deployer Agent. Choose any of the four platforms below.

---

## Option A: GitHub Pages (free, automatic)

**Best for:** open-source projects, simple static sites, no backend needed.

### Setup (one time)
1. Push this repo to GitHub
2. Go to **Settings → Pages → Source** → select **"GitHub Actions"**
3. The workflow \`.github/workflows/deploy-${slug}.yml\` will run automatically

### What happens on every push to \`main\`
\`\`\`
push to main → GitHub Actions triggers → uploads ./output/${slug}/ → live on Pages
\`\`\`

### Your URL
\`\`\`
https://<your-github-username>.github.io/<repo-name>/
\`\`\`

### Manual trigger
Go to **Actions → Deploy ${productName} → Run workflow**

---

## Option B: Vercel (free tier, fastest CDN)

**Best for:** teams that want preview deployments on every PR, analytics, and edge network.

### One-time setup
\`\`\`bash
npm i -g vercel
vercel login
\`\`\`

### Deploy
\`\`\`bash
cd agent-toolkit/output/${slug}
${config.buildCommand ? `${config.buildCommand}\nvercel --prod` : "vercel --prod"}
\`\`\`

### From the Vercel dashboard
1. Go to [vercel.com/new](https://vercel.com/new)
2. Import your GitHub repo
3. Set **Root Directory** to \`agent-toolkit/output/${slug}\`
${config.buildCommand ? `4. Build command: \`${config.buildCommand}\`\n5. Output directory: \`${config.outputDirectory}\`` : "4. Framework Preset: **Other** (no build step)"}

### Config file
\`vercel.json\` is already generated in the output folder.

---

## Option C: Netlify (free tier, drag-and-drop)

**Best for:** quickest first deploy, form handling, split testing.

### Drag-and-drop (no account needed for a test)
1. Go to [app.netlify.com/drop](https://app.netlify.com/drop)
2. Drag the folder \`agent-toolkit/output/${slug}/\` into the browser
3. Get a live URL in seconds

### CLI deploy
\`\`\`bash
npm i -g netlify-cli
netlify login
cd agent-toolkit/output/${slug}
netlify deploy --prod ${config.buildCommand ? `--build` : `--dir .`}
\`\`\`

### Config file
\`netlify.toml\` is already generated in the output folder.

---

## Option D: VPS — Nginx or Caddy (full control)

**Best for:** production workloads, custom server config, cost-sensitive at scale, Node.js backends on the same server.

### Pre-requisites (run once on a fresh Ubuntu/Debian VPS)
\`\`\`bash
# On the VPS
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx rsync
sudo mkdir -p /var/www/${slug}
sudo chown -R $USER:$USER /var/www/${slug}
\`\`\`

### Option D1: Nginx
\`\`\`bash
# Upload the Nginx config
scp nginx.conf user@your-vps:/etc/nginx/sites-available/${slug}
ssh user@your-vps "
  ln -sf /etc/nginx/sites-available/${slug} /etc/nginx/sites-enabled/ &&
  nginx -t && systemctl reload nginx
"

# Provision TLS certificate (free, auto-renews)
ssh user@your-vps "certbot --nginx -d yourdomain.com -d www.yourdomain.com"
\`\`\`

### Option D2: Caddy (easier TLS)
\`\`\`bash
# Install Caddy
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy.list
sudo apt update && sudo apt install caddy

# Upload Caddyfile and reload
scp Caddyfile user@your-vps:/etc/caddy/Caddyfile
ssh user@your-vps "systemctl reload caddy"
# Caddy handles TLS automatically — no certbot needed
\`\`\`

### Deploy files (automated script)
\`\`\`bash
# Configure once
export VPS_HOST="your-server-ip-or-domain"
export VPS_USER="deploy"          # SSH user
export SSH_KEY="~/.ssh/id_rsa"    # path to your SSH private key

# Deploy (any time you want to push updates)
chmod +x deploy.sh
./deploy.sh
\`\`\`

The script: connects via SSH → backs up current files → rsync uploads → reloads web server → runs HTTP smoke test.

### GitHub Actions auto-deploy to VPS
Add these secrets to your GitHub repo (**Settings → Secrets → Actions**):
- \`VPS_HOST\` — server IP or hostname
- \`VPS_USER\` — SSH user
- \`VPS_SSH_KEY\` — contents of your private key (\`cat ~/.ssh/id_rsa\`)

Then add this step to the workflow:
\`\`\`yaml
      - name: Deploy to VPS
        env:
          VPS_HOST: \${{ secrets.VPS_HOST }}
          VPS_USER: \${{ secrets.VPS_USER }}
        run: |
          echo "\${{ secrets.VPS_SSH_KEY }}" > /tmp/deploy_key
          chmod 600 /tmp/deploy_key
          export SSH_KEY=/tmp/deploy_key
          ./agent-toolkit/output/${slug}/deploy.sh
\`\`\`

---

## Custom domain (all platforms)

1. Buy a domain at Namecheap, Cloudflare, or GoDaddy
2. In your platform dashboard, add it under **Domains** or **Custom domains**
3. Add a CNAME record pointing to your platform's URL:
   - Vercel: \`cname.vercel-dns.com\`
   - Netlify: \`<your-site>.netlify.app\`
   - GitHub Pages: \`<username>.github.io\`
4. SSL certificates are issued automatically (Let's Encrypt)

---

## Security headers applied

${config.headers.flatMap(h => h.headers).map(h => `- \`${h.key}: ${h.value}\``).join("\n")}

---

## Deployment notes

${config.deploymentNotes}

---
*Generated by Deployer Agent — Autonomous Agent Toolkit*`;
}
