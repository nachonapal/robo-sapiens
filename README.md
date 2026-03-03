# Robo-Sapiens

Autonomous AI Software Factory. 14 agents take your idea to a built, tested, marketed product.

## Quick Start

    npm install
    cp .env.example .env   # then set ANTHROPIC_API_KEY=sk-ant-...
    npm run docker:up
    npm run db:migrate
    npm run dev
    # open http://localhost:3001 or dashboard/index.html

## CLI

    npm run cli -- submit "Your idea here"
    npm run cli -- list
    npm run cli -- watch <product-id>
    npm run cli -- approve <gate-id>
    npm run cli -- reject <gate-id> "feedback"
    npm run cli -- artifacts <product-id>

## Agents

  01 Visionary      PRD generation
  02 Architect      System design + tech stack
  03 Backend Dev    Fastify + TypeScript API
  04 Frontend Dev   Next.js 14 UI
  05 QA             Tests + auto-fix
  06 Security       OWASP scan + threat model
  07 DevOps         K8s + CI/CD + monitoring
  08 Product        Sprint plan + backlog + roadmap
  09 Copywriter     Landing page + emails
  10 Marketing      Launch strategy + campaigns
  11 Sales          Pricing + playbook + outreach
  12 Budget Manager 12-month financial projections
  13 Accountant     Tax + compliance calendar
  14 Lawyer         Legal risk + required documents

## Human Gates (pipeline pauses here for your review)

  1. PRD Signoff         - after Visionary
  2. Architecture Review - after Architect
  3. Launch Approval     - after all agents

  Approve: npm run cli -- approve <gate-id>
  Or use the dashboard UI at http://localhost:3001

## REST API

  POST /api/products              Submit idea
  GET  /api/products              List all
  GET  /api/products/:id          Full context
  GET  /api/products/:id/artifacts
  GET  /api/products/:id/logs
  GET  /api/gates                 Pending gates
  POST /api/gates/:id/resolve     { approved, feedback }

## WebSocket (ws://localhost:3001)

  task:started  task:completed  phase:changed
  gate:created  gate:resolved   product:failed

## Prerequisites

  - Node.js 20+  https://nodejs.org
  - Docker Desktop  https://docker.com/products/docker-desktop
  - Anthropic API key  https://console.anthropic.com

## License

MIT