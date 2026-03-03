#!/usr/bin/env node
// ============================================================
// AGENT TOOLKIT — Standalone Runner
// Run any individual agent without the full factory stack.
// No database, no Redis, no server required.
//
// Usage:
//   npx ts-node run.ts --agent visionary --idea "A task manager for devs"
//   npx ts-node run.ts --agent architect --context ./output/my-project/context.json
//   npx ts-node run.ts --list
// ============================================================

import "dotenv/config";
import * as fs from "fs";
import * as path from "path";
import { AgentRegistry } from "./agents/registry";
import { SimpleMemory } from "./memory/simple";
import {
  AgentRole,
  FactoryPhase,
  ProductContext,
  Task,
  TaskStatus,
} from "./shared/types";
import { generateId, generateSlug } from "./shared/utils/helpers";

// ─── CLI arg parsing ─────────────────────────────────────────

const args = process.argv.slice(2);
const get = (flag: string) => {
  const i = args.indexOf(flag);
  return i !== -1 ? args[i + 1] : undefined;
};
const has = (flag: string) => args.includes(flag);

const agentArg    = get("--agent");
const ideaArg     = get("--idea");
const nameArg     = get("--name");
const contextFile = get("--context");
const outputDir   = get("--output") ?? "./output";
const listAgents  = has("--list");
const help        = has("--help") || has("-h");

if (help) {
  console.log(`
Agent Toolkit — Standalone Runner

USAGE
  npx ts-node run.ts [flags]

FLAGS
  --agent <role>       Agent to run (see --list for all roles)
  --idea  <text>       Raw product idea (creates minimal context automatically)
  --name  <text>       Optional product name
  --context <file>     Load ProductContext from a JSON file (for later pipeline stages)
  --output <dir>       Directory to save artifacts (default: ./output)
  --list               Print all available agent roles
  --help               Show this help message

EXAMPLES
  # Start fresh — Visionary creates the PRD from a raw idea
  npx ts-node run.ts --agent visionary --idea "A Pomodoro timer for remote teams"

  # Resume from a saved context (e.g., after reviewing the PRD)
  npx ts-node run.ts --agent architect --context ./output/pomodoro/context.json

  # Run trend discovery
  npx ts-node run.ts --agent trend_search --idea "developer productivity tools"

PIPELINE ORDER
  1. trend_search   → Validates idea against market signals
  2. visionary      → Creates PRD
  3. product        → Breaks down into epics + sprints
  4. architect      → Designs tech stack + services
  5. backend_dev    → Generates backend code
  6. frontend_dev   → Generates frontend code
  7. qa             → Writes + runs tests
  8. security       → Security audit
  9. copywriter     → Landing page + copy
  10. marketing     → GTM strategy
  11. sales         → Pricing + sales playbook
  12. devops        → K8s + CI/CD + monitoring
  13. budget_manager → Financial projections
  14. lawyer        → Legal risk review
  15. accountant    → Tax + compliance calendar
`);
  process.exit(0);
}

if (listAgents) {
  const roles = Object.values(AgentRole).filter(r => r !== AgentRole.ORCHESTRATOR && r !== AgentRole.MEMORY);
  console.log("\nAvailable agents:\n");
  roles.forEach(r => console.log(`  ${r}`));
  console.log();
  process.exit(0);
}

if (!agentArg) {
  console.error("Error: --agent <role> is required. Run with --list to see all agents.");
  process.exit(1);
}

if (!ideaArg && !contextFile) {
  console.error("Error: provide --idea <text> or --context <file>");
  process.exit(1);
}

// ─── Build or load context ───────────────────────────────────

function buildMinimalContext(idea: string, name?: string): ProductContext {
  const productId = generateId();
  const productName = name || idea.split(" ").slice(0, 4).map(w => w[0]?.toUpperCase() + w.slice(1)).join(" ");

  return {
    product: {
      id: productId,
      name: productName,
      slug: generateSlug(productName),
      description: idea,
      idea,
      phase: FactoryPhase.DISCOVERY,
      createdAt: new Date(),
      updatedAt: new Date(),
      metadata: {},
    },
    tasks: [],
    artifacts: [],
    decisions: [],
    humanGates: [],
    agentLogs: [],
  };
}

function loadContext(filePath: string): ProductContext {
  const raw = fs.readFileSync(path.resolve(filePath), "utf8");
  return JSON.parse(raw) as ProductContext;
}

// ─── Main ────────────────────────────────────────────────────

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("Error: ANTHROPIC_API_KEY not set. Add it to .env or export it.");
    process.exit(1);
  }

  const role = agentArg as AgentRole;
  const memory = new SimpleMemory(outputDir);
  const registry = new AgentRegistry(memory);

  if (!registry.has(role)) {
    console.error(`Error: Unknown agent role "${role}". Run with --list.`);
    process.exit(1);
  }

  const context: ProductContext = contextFile
    ? loadContext(contextFile)
    : buildMinimalContext(ideaArg!, nameArg);

  const task: Task = {
    id: generateId(),
    productId: context.product.id,
    assignedAgent: role,
    title: `Run ${role}`,
    description: context.product.idea,
    status: TaskStatus.IN_PROGRESS,
    priority: 1,
    dependsOn: [],
    input: { idea: context.product.idea },
    retryCount: 0,
    maxRetries: 3,
    createdAt: new Date(),
    startedAt: new Date(),
  };

  const agent = registry.get(role)!;

  console.log(`\n[run] Starting agent: ${role}`);
  console.log(`[run] Product: ${context.product.name} (${context.product.id})`);
  console.log(`[run] Output:  ${path.resolve(outputDir)}/${context.product.id}\n`);

  const result = await agent.execute(task, context);

  if (!result.success) {
    console.error(`\n[run] Agent failed: ${result.error}`);
    process.exit(1);
  }

  // Save artifacts
  const dir = path.resolve(outputDir, context.product.id);
  fs.mkdirSync(dir, { recursive: true });

  if (result.artifacts) {
    for (const artifact of result.artifacts) {
      const safeName = artifact.title.replace(/[^a-z0-9_\-]/gi, "_").toLowerCase();
      const ext = artifact.content.trimStart().startsWith("{") ? ".json" : ".md";
      const filePath = path.join(dir, `${artifact.type}__${safeName}${ext}`);
      fs.writeFileSync(filePath, artifact.content, "utf8");
      console.log(`[run] Artifact saved: ${filePath}`);
    }
  }

  // Save updated context (so next agent can pick up where this one left off)
  const updatedContext: ProductContext = {
    ...context,
    artifacts: [
      ...context.artifacts,
      ...(result.artifacts ?? []).map(a => ({ ...a, id: generateId(), createdAt: new Date() })),
    ],
    decisions: [
      ...context.decisions,
      ...(result.decisions ?? []).map(d => ({ ...d, id: generateId(), createdAt: new Date() })),
    ],
  };

  const contextPath = path.join(dir, "context.json");
  fs.writeFileSync(contextPath, JSON.stringify(updatedContext, null, 2), "utf8");
  console.log(`\n[run] Context saved: ${contextPath}`);
  console.log(`[run] Done! Pass this context to the next agent:\n`);
  console.log(`  npx ts-node run.ts --agent <next-agent> --context ${contextPath}\n`);
}

main().catch(err => {
  console.error("[run] Fatal error:", err);
  process.exit(1);
});
