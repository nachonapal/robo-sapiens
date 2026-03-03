// ============================================================
// AUTONOMOUS FACTORY — Orchestrator
// The master coordinator. Routes tasks, manages pipeline state,
// triggers human gates, and keeps the factory running.
// ============================================================

import EventEmitter from "events";
import {
  FactoryPhase,
  AgentRole,
  HumanGateType,
  HumanGateStatus,
  TaskStatus,
  Product,
  ProductContext,
  Task,
  HumanGate,
  CreateProductRequest,
} from "../shared/types";
import { MemoryStore } from "../memory/store";
import { HumanGateEngine } from "../human_gates/engine";
import { Logger } from "../shared/utils/logger";
import { AgentRegistry } from "../agents/registry";
import { generateSlug, generateId } from "../shared/utils/helpers";

// ─── Phase → Agents mapping ──────────────────────────────────
const PHASE_PIPELINE: Record<FactoryPhase, AgentRole[]> = {
  [FactoryPhase.DISCOVERY]: [AgentRole.TREND_SEARCH, AgentRole.VISIONARY],
  [FactoryPhase.PLANNING]: [AgentRole.PRODUCT],
  [FactoryPhase.ARCHITECTURE]: [AgentRole.ARCHITECT],
  [FactoryPhase.BUILD]: [
    AgentRole.BACKEND_DEV,
    AgentRole.FRONTEND_DEV,
  ],
  [FactoryPhase.QA]: [AgentRole.QA],
  [FactoryPhase.SECURITY]: [AgentRole.SECURITY],
  [FactoryPhase.GTM]: [
    AgentRole.COPYWRITER,
    AgentRole.MARKETING,
    AgentRole.SALES,
  ],
  [FactoryPhase.DEPLOYMENT]: [AgentRole.DEVOPS],
  [FactoryPhase.LIVE]: [],
  [FactoryPhase.PAUSED]: [],
  [FactoryPhase.FAILED]: [],
};

// ─── Which phases require human approval before proceeding ──
const PHASE_GATES: Partial<Record<FactoryPhase, HumanGateType>> = {
  [FactoryPhase.PLANNING]: HumanGateType.PRD_SIGNOFF,
  [FactoryPhase.BUILD]: HumanGateType.ARCHITECTURE_REVIEW,
  [FactoryPhase.DEPLOYMENT]: HumanGateType.LAUNCH_APPROVAL,
};

// ─── Phase transitions ───────────────────────────────────────
const NEXT_PHASE: Partial<Record<FactoryPhase, FactoryPhase>> = {
  [FactoryPhase.DISCOVERY]: FactoryPhase.PLANNING,
  [FactoryPhase.PLANNING]: FactoryPhase.ARCHITECTURE,
  [FactoryPhase.ARCHITECTURE]: FactoryPhase.BUILD,
  [FactoryPhase.BUILD]: FactoryPhase.QA,
  [FactoryPhase.QA]: FactoryPhase.SECURITY,
  [FactoryPhase.SECURITY]: FactoryPhase.GTM,
  [FactoryPhase.GTM]: FactoryPhase.DEPLOYMENT,
  [FactoryPhase.DEPLOYMENT]: FactoryPhase.LIVE,
};

export class Orchestrator extends EventEmitter {
  private memory: MemoryStore;
  private gateEngine: HumanGateEngine;
  private agents: AgentRegistry;
  private logger: Logger;
  private runningProducts: Set<string> = new Set();

  constructor(
    memory: MemoryStore,
    gateEngine: HumanGateEngine,
    agents: AgentRegistry
  ) {
    super();
    this.memory = memory;
    this.gateEngine = gateEngine;
    this.agents = agents;
    this.logger = new Logger("orchestrator");
  }

  // ─── Start a new product build ──────────────────────────
  async createProduct(request: CreateProductRequest): Promise<Product> {
    this.logger.info("Creating new product", { idea: request.idea });

    const product: Product = {
      id: generateId(),
      name: request.name ?? "Unnamed Product",
      slug: generateSlug(request.name ?? request.idea),
      description: "",
      idea: request.idea,
      phase: FactoryPhase.DISCOVERY,
      createdAt: new Date(),
      updatedAt: new Date(),
      metadata: {
        additionalContext: request.additionalContext,
      },
    };

    await this.memory.saveProduct(product);
    this.emit("product:created", product);

    // Kick off the pipeline asynchronously
    this.runPipeline(product.id).catch((err) => {
      this.logger.error("Pipeline crashed", { productId: product.id, error: String(err), stack: (err as Error).stack });
      this.emit("product:failed", { productId: product.id, error: String(err) });
    });

    return product;
  }

  // ─── Main pipeline loop ─────────────────────────────────
  private async runPipeline(productId: string): Promise<void> {
    if (this.runningProducts.has(productId)) {
      this.logger.warn("Pipeline already running for product", { productId });
      return;
    }

    this.runningProducts.add(productId);
    this.logger.info("Pipeline started", { productId });

    try {
      while (true) {
        const context = await this.memory.getProductContext(productId);
        const { product } = context;

        // Terminal states
        if (
          product.phase === FactoryPhase.LIVE ||
          product.phase === FactoryPhase.FAILED
        ) {
          break;
        }

        // Paused - waiting for human gate
        if (product.phase === FactoryPhase.PAUSED) {
          await this.waitForGate(productId);
          continue;
        }

        this.logger.info(`Running phase: ${product.phase}`, { productId });
        this.emit("phase:started", { productId, phase: product.phase });

        // Run all agents for the current phase
        await this.runPhaseAgents(context);

        // Check if we need a human gate before moving forward
        const gateType = PHASE_GATES[product.phase as FactoryPhase];
        if (gateType) {
          await this.createHumanGate(context, gateType);
          await this.updateProductPhase(productId, FactoryPhase.PAUSED);
          await this.waitForGate(productId);

          // Re-fetch context after gate resolution
          const freshContext = await this.memory.getProductContext(productId);
          const gate = freshContext.humanGates.find(
            (g) => g.type === gateType && g.status !== HumanGateStatus.PENDING
          );

          if (gate?.status === HumanGateStatus.REJECTED) {
            this.logger.info("Gate rejected, entering pivot flow", { productId });
            await this.handleRejection(context, gate);
            continue;
          }
        }

        // Advance to next phase
        const nextPhase = NEXT_PHASE[product.phase as FactoryPhase];
        if (nextPhase) {
          await this.updateProductPhase(productId, nextPhase);
          this.emit("phase:completed", { productId, phase: product.phase, nextPhase });
        } else {
          break;
        }
      }
    } finally {
      this.runningProducts.delete(productId);
    }
  }

  // ─── Run all agents assigned to a phase ─────────────────
  private async runPhaseAgents(context: ProductContext): Promise<void> {
    const { product } = context;
    const agentRoles = PHASE_PIPELINE[product.phase as FactoryPhase] ?? [];

    if (agentRoles.length === 0) return;

    // Create tasks for each agent in this phase
    const tasks: Task[] = agentRoles.map((role) => ({
      id: generateId(),
      productId: product.id,
      assignedAgent: role,
      title: `${role} — ${product.phase} phase`,
      description: `Execute ${role} responsibilities for the ${product.phase} phase`,
      status: TaskStatus.QUEUED,
      priority: 5,
      dependsOn: [],
      input: { context: this.summarizePhaseInput(context, role) },
      retryCount: 0,
      maxRetries: 3,
      createdAt: new Date(),
    }));

    for (const task of tasks) {
      await this.memory.saveTask(task);
    }

    // Run agents (serially within a phase for now; can parallelize later)
    for (const task of tasks) {
      await this.runAgentTask(task, context);
    }
  }

  // ─── Execute a single agent task ────────────────────────
  private async runAgentTask(task: Task, context: ProductContext): Promise<void> {
    const agent = this.agents.get(task.assignedAgent);
    if (!agent) {
      this.logger.error("No agent found for role", { role: task.assignedAgent });
      await this.memory.updateTaskStatus(task.id, TaskStatus.FAILED, {
        error: `No agent registered for role: ${task.assignedAgent}`,
      });
      return;
    }

    await this.memory.updateTaskStatus(task.id, TaskStatus.IN_PROGRESS);
    this.emit("task:started", { taskId: task.id, agent: task.assignedAgent });

    try {
      const freshContext = await this.memory.getProductContext(context.product.id);
      const result = await agent.execute(task, freshContext);

      if (result.success) {
        // Persist artifacts
        if (result.artifacts) {
          for (const artifact of result.artifacts) {
            await this.memory.saveArtifact(artifact);
          }
        }
        // Persist decisions
        if (result.decisions) {
          for (const decision of result.decisions) {
            await this.memory.saveDecision(decision);
          }
        }
        // Queue follow-up tasks
        if (result.nextTasks) {
          for (const nextTask of result.nextTasks) {
            await this.memory.saveTask({ ...nextTask, id: generateId(), createdAt: new Date() });
          }
        }

        await this.memory.updateTaskStatus(task.id, TaskStatus.COMPLETED, {
          output: result.output,
        });
        this.emit("task:completed", { taskId: task.id, agent: task.assignedAgent });
      } else {
        throw new Error(result.error ?? "Agent returned failure without error message");
      }
    } catch (error) {
      const newRetryCount = task.retryCount + 1;

      if (newRetryCount <= task.maxRetries) {
        this.logger.warn("Task failed, will retry", {
          taskId: task.id,
          attempt: newRetryCount,
          error: String(error),
        });
        await this.memory.updateTask(task.id, {
          status: TaskStatus.QUEUED,
          retryCount: newRetryCount,
          error: String(error),
        });
        // Exponential backoff
        await new Promise((r) => setTimeout(r, 2000 * newRetryCount));
        await this.runAgentTask({ ...task, retryCount: newRetryCount }, context);
      } else {
        await this.memory.updateTaskStatus(task.id, TaskStatus.FAILED, {
          error: String(error),
        });
        this.emit("task:failed", { taskId: task.id, error: String(error) });
        throw error;
      }
    }
  }

  // ─── Human Gate management ───────────────────────────────
  private async createHumanGate(
    context: ProductContext,
    type: HumanGateType
  ): Promise<HumanGate> {
    const gate = await this.gateEngine.createGate(context, type);
    await this.memory.saveHumanGate(gate);
    this.emit("gate:created", { gateId: gate.id, type, productId: context.product.id });
    this.logger.info(`Human gate created: ${type}`, { gateId: gate.id });
    return gate;
  }

  private async waitForGate(productId: string): Promise<void> {
    this.logger.info("Waiting for human gate resolution...", { productId });

    return new Promise((resolve) => {
      const checkInterval = setInterval(async () => {
        const context = await this.memory.getProductContext(productId);
        const pendingGate = context.humanGates.find(
          (g) => g.status === HumanGateStatus.PENDING
        );

        if (!pendingGate) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 10_000); // Check every 10 seconds
    });
  }

  // ─── Handle gate rejection / pivots ─────────────────────
  private async handleRejection(
    context: ProductContext,
    gate: HumanGate
  ): Promise<void> {
    this.logger.info("Handling rejection, creating pivot gate", {
      productId: context.product.id,
    });

    // Log the pivot decision
    await this.memory.saveDecision({
      productId: context.product.id,
      madeBy: "human",
      title: `Rejection at ${gate.type}`,
      context: `Human reviewer rejected the ${gate.type} gate`,
      decision: "Pivot required",
      rationale: gate.response?.feedback ?? "No feedback provided",
      alternatives: [],
    });

    // Create a pivot approval gate before reworking
    const pivotGate = await this.gateEngine.createPivotGate(context, gate);
    await this.memory.saveHumanGate(pivotGate);
    await this.memory.updateProductPhase(context.product.id, FactoryPhase.PAUSED);
  }

  // ─── Phase transitions ───────────────────────────────────
  private async updateProductPhase(
    productId: string,
    phase: FactoryPhase
  ): Promise<void> {
    await this.memory.updateProductPhase(productId, phase);
    this.emit("product:phase_changed", { productId, phase });
  }

  // ─── Context summarization per agent role ────────────────
  private summarizePhaseInput(context: ProductContext, role: AgentRole): string {
    const { product, prd, architecture } = context;
    return JSON.stringify({
      productIdea: product.idea,
      productName: product.name,
      currentPhase: product.phase,
      prdSummary: prd ? { vision: prd.vision, features: prd.coreFeatures.length } : null,
      architectureSummary: architecture
        ? { overview: architecture.systemOverview, services: architecture.services.length }
        : null,
    });
  }

  // ─── Public control API ──────────────────────────────────
  async pauseProduct(productId: string): Promise<void> {
    await this.updateProductPhase(productId, FactoryPhase.PAUSED);
  }

  async resumeProduct(productId: string): Promise<void> {
    const context = await this.memory.getProductContext(productId);
    // Determine where to resume from
    const lastPhase = context.product.metadata.lastActivePhase as FactoryPhase;
    await this.updateProductPhase(productId, lastPhase ?? FactoryPhase.DISCOVERY);
    this.runPipeline(productId);
  }

  async resolveGate(
    gateId: string,
    approved: boolean,
    feedback?: string,
    respondedBy?: string
  ): Promise<void> {
    await this.gateEngine.resolveGate(gateId, approved, feedback, respondedBy);
    this.emit("gate:resolved", { gateId, approved });
  }

  isRunning(productId: string): boolean {
    return this.runningProducts.has(productId);
  }
}
