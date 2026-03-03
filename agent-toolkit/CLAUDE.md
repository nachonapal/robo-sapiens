# Agent Toolkit — Claude Code Guide

This repo is a standalone extraction of the **Autonomous Software Factory** agents from [robo-sapiens](https://github.com/nachonapal/robo-sapiens). Use it in Claude Code to manually orchestrate a 16-agent pipeline that takes a raw product idea from concept to deployed product.

No database, no Redis, no server. Just an API key and `ts-node`.

---

## Setup

```bash
cp .env.example .env
# Add your ANTHROPIC_API_KEY to .env
npm install
```

---

## Running Agents

Each agent is run individually. The context is saved to disk after each step so the next agent can pick up where the last one left off.

```bash
# Run an agent with a fresh idea
npm run run -- --agent <role> --idea "Your product idea here"

# Continue from a previous agent's output
npm run run -- --agent <role> --context ./output/<product-id>/context.json

# See all available agents
npm run list

# Full help
npm run run -- --help
```

---

## The Pipeline

Run these agents in order. Each builds on the previous one's artifacts.

| Step | Agent | `--agent` value | What it produces |
|------|-------|-----------------|-----------------|
| 1 | Trend Search | `trend_search` | Market signal report + validated idea |
| 2 | Visionary | `visionary` | Full PRD (vision, features, success metrics) |
| 3 | Product | `product` | Epics, user stories, sprint plan, roadmap |
| 4 | Architect | `architect` | Tech stack, service design, data models, API contracts |
| 5 | Backend Dev | `backend_dev` | Node.js/Fastify backend scaffold (full codebase) |
| 6 | Frontend Dev | `frontend_dev` | Next.js 14 frontend (pages, components, auth) |
| 7 | QA | `qa` | Test suites (unit, integration, E2E), coverage report |
| 8 | Security | `security` | Security audit, CVE scan, threat model, remediation plan |
| 9 | Copywriter | `copywriter` | Landing page copy, email sequences, UI microcopy |
| 10 | Marketing | `marketing` | GTM strategy, channel playbooks, 90-day content calendar |
| 11 | Sales | `sales` | Pricing tiers, sales playbook, outreach sequences |
| 12 | DevOps | `devops` | Kubernetes manifests, GitHub Actions CI/CD, monitoring |
| 13 | **Deployer** | **`deployer`** | **vercel.json · netlify.toml · nginx.conf · Caddyfile · deploy.sh (SSH+rsync) · GitHub Actions** |
| 14 | Budget Manager | `budget_manager` | 12-month financial projections, cash flow |
| 14 | Lawyer | `lawyer` | Legal risk review, required documents checklist |
| 15 | Accountant | `accountant` | Tax compliance calendar, financial reporting framework |

### Human checkpoints

After **step 2** (Visionary): Review the PRD before continuing. Edit `context.json` to add your approval or notes.

After **step 4** (Architect): Review the tech stack and service design before writing code.

After **step 12** (DevOps): Final launch approval before running the sales/legal/financial agents.

---

## Example: Full Manual Run

```bash
# Step 1 — Validate your idea against market trends
npm run run -- --agent trend_search --idea "A Pomodoro timer built for async remote teams"

# Note the product ID from the output, e.g. "abc123-..."
PRODUCT_ID=abc123-...

# Step 2 — Create the PRD
npm run run -- --agent visionary --context ./output/$PRODUCT_ID/context.json

# Review ./output/$PRODUCT_ID/prd__*.md before continuing

# Step 3 — Product breakdown
npm run run -- --agent product --context ./output/$PRODUCT_ID/context.json

# Step 4 — Architecture design
npm run run -- --agent architect --context ./output/$PRODUCT_ID/context.json

# Review ./output/$PRODUCT_ID/architecture_doc__*.md before continuing

# Step 5 — Backend code
npm run run -- --agent backend_dev --context ./output/$PRODUCT_ID/context.json

# Step 6 — Frontend code
npm run run -- --agent frontend_dev --context ./output/$PRODUCT_ID/context.json

# Step 7 — Tests
npm run run -- --agent qa --context ./output/$PRODUCT_ID/context.json

# Step 8 — Security audit
npm run run -- --agent security --context ./output/$PRODUCT_ID/context.json

# Step 9-11 — Go to market
npm run run -- --agent copywriter --context ./output/$PRODUCT_ID/context.json
npm run run -- --agent marketing  --context ./output/$PRODUCT_ID/context.json
npm run run -- --agent sales      --context ./output/$PRODUCT_ID/context.json

# Step 12-15 — Ops, legal, finance
npm run run -- --agent devops          --context ./output/$PRODUCT_ID/context.json
npm run run -- --agent budget_manager  --context ./output/$PRODUCT_ID/context.json
npm run run -- --agent lawyer          --context ./output/$PRODUCT_ID/context.json
npm run run -- --agent accountant      --context ./output/$PRODUCT_ID/context.json
```

---

## Output Structure

After running agents, artifacts are saved here:

```
output/
└── <product-id>/
    ├── context.json                    ← Pass this to the next agent
    ├── prd__*.md                       ← PRD from Visionary
    ├── architecture_doc__*.md          ← Architecture from Architect
    ├── code_file__*.md                 ← Code from Backend/Frontend Dev
    ├── test_results__*.md              ← QA report
    ├── security_report__*.md           ← Security audit
    ├── marketing_brief__*.md           ← GTM strategy
    ├── sales_playbook__*.md            ← Sales materials
    ├── deployment_config__*.md         ← K8s + CI/CD
    ├── budget_plan__*.md               ← Financial projections
    └── legal_review__*.md              ← Legal analysis
```

---

## Agent Details

### trend_search
Searches the web (10–15 queries) to validate your idea against real market signals. Clusters signals into trends and generates project proposals with estimated demand.

**Requires:** `--idea`
**Produces:** `trend_report`, `trend_validation`

---

### visionary
Transforms a raw idea into a comprehensive PRD. Analyzes market context, defines target users, extracts core features (MoSCoW), sets success metrics, and identifies technical constraints.

**Requires:** context from `trend_search` (or just `--idea`)
**Produces:** `prd` artifact + structured `PRD` object in context

---

### product
Decomposes the PRD into epics, user stories, and sprint plans. Uses RICE scoring for prioritization. Generates a 2-week sprint plan and product roadmap.

**Requires:** context with `prd`
**Produces:** `product_backlog`

---

### architect
Designs the complete technical architecture. Selects the tech stack with reasoning, designs services, defines data models, specifies API contracts, and outputs a Docker Compose config.

**Requires:** context with `prd`
**Produces:** `architecture_doc` + structured `ArchitectureSpec` in context

---

### backend_dev
Generates a production Node.js + Fastify backend. Outputs: project scaffold, database layer (migrations, queries), domain types, service layer, route handlers, auth middleware, and server bootstrap.

**Requires:** context with `prd` + `architecture`
**Produces:** multiple `code_file` artifacts

---

### frontend_dev
Generates a Next.js 14 frontend. Outputs: design system, page plan, component primitives, layout shells, API client, auth system, and feature pages.

**Requires:** context with `prd` + `architecture`
**Produces:** multiple `code_file` artifacts

---

### qa
Writes comprehensive test suites (unit, integration, E2E). Defines test strategy, generates test files, and produces a QA report with coverage targets.

**Requires:** context with `prd` + `architecture` + code artifacts
**Produces:** `test_results`

---

### security
Multi-layer security review: static code scanning, dependency CVE audit, LLM contextual review, architecture security audit, threat modeling (STRIDE), and a remediation plan.

**Requires:** context with `architecture` + code artifacts
**Produces:** `security_report`

---

### copywriter
Writes all product copy: landing page (hero, features, benefits, FAQs, CTA), email sequences (welcome, onboarding, re-engagement), UI microcopy, help docs, and SEO metadata.

**Requires:** context with `prd`
**Produces:** multiple copy artifacts

---

### marketing
Builds a full go-to-market strategy: launch phases, channel playbooks (content, paid, partnerships), 90-day content calendar, campaign briefs, and analytics plan with North Star metric.

**Requires:** context with `prd`
**Produces:** `marketing_brief`

---

### sales
Creates the complete sales system: pricing tiers (free/pro/enterprise), sales playbook (qualification, discovery, demos, closing), outreach sequences, objection handling, and CRM pipeline setup.

**Requires:** context with `prd`
**Produces:** `sales_playbook`

---

### devops
Generates deployment infrastructure: Kubernetes manifests (Deployment, Service, Ingress, HPA, ConfigMap, Secrets), GitHub Actions CI/CD pipeline, Nginx config, Prometheus + Grafana monitoring, and operational runbook.

**Requires:** context with `architecture`
**Produces:** `deployment_config`

---

### deployer ⭐ new
Generates all static-site deployment infrastructure for **4 platforms** in one shot:

| Platform | Files generated | Notes |
|---|---|---|
| **GitHub Pages** | `.github/workflows/deploy-<slug>.yml` | Auto-deploys on push to `main` |
| **Vercel** | `vercel.json` | `vercel --prod` or connect repo |
| **Netlify** | `netlify.toml` | Drag-and-drop or `netlify deploy` |
| **VPS** | `nginx.conf`, `Caddyfile`, `deploy.sh` | SSH + rsync, auto TLS with Certbot/Caddy |

The `deploy.sh` script: SSH connects → backs up current files → rsync uploads → reloads Nginx/Caddy → HTTP smoke test.

**Requires:** context with `prd` + any `code_file` artifacts
**Produces:** `deployment_config` × 6 (one per platform + guide)

**Requires:** context with `architecture`
**Produces:** `deployment_config`

---

### budget_manager
Generates 12-month financial projections with month-by-month cash flow analysis, infrastructure cost breakdown, and runway calculations.

**Requires:** context with `prd` + `architecture`
**Produces:** `budget_plan`

---

### lawyer
Identifies legal risks, generates a required documents checklist (Privacy Policy, ToS, DPA, etc.), and produces a compliance calendar.

**Requires:** context with `prd`
**Produces:** `legal_review`

---

### accountant
Creates a tax compliance calendar and financial reporting framework tailored to your product type and jurisdiction.

**Requires:** context with `prd` + `budget_plan`
**Produces:** `financial_report`

---

## Key Types

The `ProductContext` object is the backbone. It's passed to every agent and grows with each step:

```typescript
interface ProductContext {
  product: Product;           // Name, ID, idea, current phase
  prd?: PRD;                  // Set after visionary runs
  architecture?: ArchitectureSpec;  // Set after architect runs
  tasks: Task[];
  artifacts: Artifact[];      // Grows with each agent
  decisions: Decision[];      // Every agent logs its choices
  humanGates: HumanGate[];
  agentLogs: AgentLog[];
}
```

See `shared/types/index.ts` for all type definitions.

---

## Customizing Agents

Each agent is in `agents/<name>/agent.ts`. The two methods to look at:

- `getSystemPrompt(context)` — The LLM system prompt. Edit this to change the agent's persona, constraints, or output format.
- `execute(task, context)` — The main logic. Edit this to add steps, change what artifacts are produced, or wire in additional tool calls.

The base class (`agents/base/agent.ts`) provides:
- `this.think(systemPrompt, message)` — Single LLM call
- `this.thinkJSON<T>(systemPrompt, message)` — LLM call with JSON parsing
- `this.thinkWithTools(systemPrompt, message, tools, handler)` — Agentic loop with tool use
- `this.buildArtifact(...)` — Create a saved artifact
- `this.withRetry(fn)` — Auto-retry wrapper
