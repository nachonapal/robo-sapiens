// ============================================================
// AUTONOMOUS FACTORY — Agent Registry
// ============================================================

import { AgentRole, AgentExecutionResult, ProductContext, Task, ArtifactType } from "../shared/types";
import { BaseAgent } from "./base/agent";
import { SimpleMemory } from "../memory/simple";
import { VisionaryAgent } from "./visionary/agent";
import { ArchitectAgent } from "./architect/agent";
import { BackendDevAgent } from "./backend_dev/agent";
import { QAAgent } from "./qa/agent";
import { SecurityAgent } from "./security/agent";
import { DevOpsAgent } from "./devops/agent";
import { FrontendDevAgent } from "./frontend_dev/agent";
import { CopywriterAgent } from "./copywriter/agent";
import { MarketingAgent } from "./marketing/agent";
import { SalesAgent } from "./sales/agent";
import { ProductAgent } from "./product/agent";
import { BudgetManagerAgent } from "./budget_manager/agent";
import { AccountantAgent } from "./accountant/agent";
import { LawyerAgent } from "./lawyer/agent";
import { TrendSearchAgent } from "./trend_search/agent";
import { DeployerAgent } from "./deployer/agent";

class StubAgent extends BaseAgent {
  private agentName: string;
  constructor(role: AgentRole, memory: SimpleMemory) {
    super({ role, maxTokens: 1024 }, memory);
    this.agentName = role;
  }
  getSystemPrompt(_context: ProductContext): string {
    return `You are the ${this.agentName} agent. Produce a brief stub output.`;
  }
  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    await this.log(context.product.id, "info", `[STUB] ${this.agentName} — not yet implemented`, { taskId: task.id });
    return {
      success: true,
      output: { stub: true, agent: this.agentName },
      artifacts: [this.buildArtifact(context.product.id, ArtifactType.DECISION_LOG, `[STUB] ${this.agentName} — ${context.product.name}`, `# ${this.agentName} (stub)\n\n> Not yet implemented.\n\n*Autonomous Software Factory*`, { stub: true })],
      decisions: [this.buildDecision(context.product.id, `${this.agentName} (stub)`, "Not implemented", "Stub output", "Allows pipeline to continue", [])],
    };
  }
}

export class AgentRegistry {
  private agents: Map<AgentRole, BaseAgent> = new Map();

  constructor(memory: SimpleMemory) {
    this.registerAll(memory);
  }

  private registerAll(memory: SimpleMemory): void {
    // ── All fully implemented agents ────────────────────────
    this.agents.set(AgentRole.VISIONARY,       new VisionaryAgent(memory));
    this.agents.set(AgentRole.ARCHITECT,       new ArchitectAgent(memory));
    this.agents.set(AgentRole.BACKEND_DEV,     new BackendDevAgent(memory));
    this.agents.set(AgentRole.QA,              new QAAgent(memory));
    this.agents.set(AgentRole.SECURITY,        new SecurityAgent(memory));
    this.agents.set(AgentRole.DEVOPS,          new DevOpsAgent(memory));
    this.agents.set(AgentRole.FRONTEND_DEV,    new FrontendDevAgent(memory));
    this.agents.set(AgentRole.COPYWRITER,      new CopywriterAgent(memory));
    this.agents.set(AgentRole.MARKETING,       new MarketingAgent(memory));
    this.agents.set(AgentRole.SALES,           new SalesAgent(memory));
    this.agents.set(AgentRole.PRODUCT,         new ProductAgent(memory));
    this.agents.set(AgentRole.BUDGET_MANAGER,  new BudgetManagerAgent(memory));
    this.agents.set(AgentRole.ACCOUNTANT,      new AccountantAgent(memory));
    this.agents.set(AgentRole.LAWYER,          new LawyerAgent(memory));
    this.agents.set(AgentRole.TREND_SEARCH,    new TrendSearchAgent(memory));
    this.agents.set(AgentRole.DEVOPS,          new DeployerAgent(memory));   // enhanced with static deploy

    // ── No remaining stubs ─────────────────────────────────
    const implemented = this.agents.size;
    console.log(`[agent-registry] ${implemented}/${Object.keys(AgentRole).length - 1} agents implemented:`, Array.from(this.agents.keys()).join(", "));
  }

  get(role: AgentRole): BaseAgent | undefined { return this.agents.get(role); }
  has(role: AgentRole): boolean { return this.agents.has(role); }
  list(): AgentRole[] { return Array.from(this.agents.keys()); }
  isStub(role: AgentRole): boolean { return this.agents.get(role) instanceof StubAgent; }
  getImplementationStatus(): Record<string, boolean> {
    const status: Record<string, boolean> = {};
    for (const [role, agent] of this.agents.entries()) status[role] = !(agent instanceof StubAgent);
    return status;
  }
}
