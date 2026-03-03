// ============================================================
// AUTONOMOUS FACTORY — Base Agent
// Every specialized agent extends this class.
// Handles: LLM communication, logging, artifact creation,
//          decision recording, and error recovery.
// ============================================================

import Anthropic from "@anthropic-ai/sdk";
import {
  AgentRole,
  AgentExecutionResult,
  AgentLog,
  Artifact,
  ArtifactType,
  Decision,
  ProductContext,
  Task,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import { Logger } from "../../shared/utils/logger";

export interface AgentConfig {
  role: AgentRole;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

export abstract class BaseAgent {
  protected role: AgentRole;
  protected client: Anthropic;
  protected memory: MemoryStore;
  protected logger: Logger;
  protected model: string;
  protected maxTokens: number;

  constructor(config: AgentConfig, memory: MemoryStore) {
    this.role = config.role;
    this.model = config.model ?? "claude-opus-4-5";
    this.maxTokens = config.maxTokens ?? 8192;
    this.memory = memory;
    this.logger = new Logger(config.role);
    this.client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });
  }

  // ─── Abstract interface every agent must implement ──────
  abstract getSystemPrompt(context: ProductContext): string;
  abstract execute(task: Task, context: ProductContext): Promise<AgentExecutionResult>;

  // ─── Core LLM interaction ────────────────────────────────
  protected async think(
    systemPrompt: string,
    userMessage: string,
    context?: ProductContext
  ): Promise<string> {
    const messages: Anthropic.MessageParam[] = [
      { role: "user", content: userMessage },
    ];

    await this.log(context?.product.id, "info", `Starting LLM call`, {
      messageLength: userMessage.length,
    });

    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system: systemPrompt,
        messages,
      });

      const content = response.content[0];
      if (content.type !== "text") {
        throw new Error("Unexpected response type from LLM");
      }

      await this.log(context?.product.id, "info", `LLM call completed`, {
        tokensUsed: response.usage.input_tokens + response.usage.output_tokens,
        outputLength: content.text.length,
      });

      return content.text;
    } catch (error) {
      await this.log(context?.product.id, "error", `LLM call failed`, {
        error: String(error),
      });
      throw error;
    }
  }

  // ─── Multi-turn conversation ─────────────────────────────
  protected async converse(
    systemPrompt: string,
    turns: { role: "user" | "assistant"; content: string }[],
    context?: ProductContext
  ): Promise<string> {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: this.maxTokens,
      system: systemPrompt,
      messages: turns,
    });

    const content = response.content[0];
    if (content.type !== "text") {
      throw new Error("Unexpected response type");
    }

    return content.text;
  }

  // ─── JSON-enforced LLM call ──────────────────────────────
  protected async thinkJSON<T>(
    systemPrompt: string,
    userMessage: string,
    context?: ProductContext
  ): Promise<T> {
    const enhancedMessage = `${userMessage}

IMPORTANT: Respond ONLY with valid JSON. No markdown, no explanation, no code blocks. Pure JSON only.`;

    const raw = await this.think(systemPrompt, enhancedMessage, context);

    try {
      // Strip any accidental markdown fences
      const cleaned = raw
        .replace(/^```json\s*/m, "")
        .replace(/^```\s*/m, "")
        .replace(/```\s*$/m, "")
        .trim();

      return JSON.parse(cleaned) as T;
    } catch (error) {
      await this.log(context?.product.id, "error", "Failed to parse JSON response", {
        raw: raw.substring(0, 500),
        error: String(error),
      });
      throw new Error(`Agent ${this.role} returned invalid JSON: ${String(error)}`);
    }
  }

  // ─── Artifact helpers ────────────────────────────────────
  protected buildArtifact(
    productId: string,
    type: ArtifactType,
    title: string,
    content: string,
    metadata: Record<string, unknown> = {}
  ): Omit<Artifact, "id" | "createdAt"> {
    return {
      productId,
      type,
      title,
      content,
      version: 1,
      createdBy: this.role,
      metadata,
    };
  }

  // ─── Decision helpers ────────────────────────────────────
  protected buildDecision(
    productId: string,
    title: string,
    context: string,
    decision: string,
    rationale: string,
    alternatives: string[] = []
  ): Omit<Decision, "id" | "createdAt"> {
    return {
      productId,
      madeBy: this.role,
      title,
      context,
      decision,
      rationale,
      alternatives,
    };
  }

  // ─── Logging ─────────────────────────────────────────────
  protected async log(
    productId: string | undefined,
    level: AgentLog["level"],
    message: string,
    data?: Record<string, unknown>
  ): Promise<void> {
    this.logger.log(level, message, data);

    if (productId) {
      await this.memory.addLog({
        productId,
        agent: this.role,
        level,
        message,
        data,
        timestamp: new Date(),
      });
    }
  }

  // ─── Error recovery ──────────────────────────────────────
  protected async withRetry<T>(
    fn: () => Promise<T>,
    maxAttempts: number = 3,
    delayMs: number = 2000
  ): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;
        if (attempt < maxAttempts) {
          await this.log(undefined, "warn", `Attempt ${attempt} failed, retrying...`, {
            error: String(error),
            nextAttemptIn: delayMs,
          });
          await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
        }
      }
    }

    throw lastError;
  }

  // ─── Context summarization ───────────────────────────────
  protected summarizeContext(context: ProductContext): string {
    const { product, prd, architecture, tasks, artifacts, decisions } = context;

    const completedTasks = tasks.filter((t) => t.status === "completed");
    const recentDecisions = decisions.slice(-5);

    return `
## Current Product: ${product.name}
**Phase**: ${product.phase}
**Description**: ${product.description || "Not yet defined"}

## PRD Status: ${prd ? "Approved ✓" : "Not created yet"}
${prd ? `Vision: ${prd.vision}` : ""}

## Architecture Status: ${architecture ? "Approved ✓" : "Not created yet"}
${architecture ? `Overview: ${architecture.systemOverview}` : ""}

## Progress
- Completed tasks: ${completedTasks.length}/${tasks.length}
- Artifacts created: ${artifacts.length}
- Decisions logged: ${decisions.length}

## Recent Decisions
${recentDecisions.map((d) => `- [${d.madeBy}] ${d.title}: ${d.decision}`).join("\n") || "None yet"}
    `.trim();
  }
}
