// ============================================================
// AUTONOMOUS FACTORY — Visionary Agent
// Takes a raw human idea and produces a full PRD.
// This is the first agent in the pipeline.
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
  PRD,
  Feature,
  MarketContext,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";

interface VisionaryOutput {
  productName: string;
  productDescription: string;
  prd: {
    vision: string;
    targetUsers: string[];
    problemStatement: string;
    proposedSolution: string;
    coreFeatures: Array<{
      title: string;
      description: string;
      priority: "must_have" | "should_have" | "nice_to_have";
      userStories: string[];
      acceptanceCriteria: string[];
    }>;
    outOfScope: string[];
    successMetrics: string[];
    technicalConstraints: string[];
    marketContext: {
      targetMarket: string;
      estimatedTAM: string;
      topCompetitors: string[];
      differentiators: string[];
      goToMarketSummary: string;
    };
  };
}

export class VisionaryAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.VISIONARY, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    return `You are the Visionary Agent in an autonomous software factory. Your role is to transform raw product ideas into comprehensive, actionable Product Requirements Documents (PRDs).

You are an expert product strategist with deep experience in:
- Market analysis and competitive research
- User research and persona development  
- Product vision and strategy
- Feature prioritization (MoSCoW method)
- Go-to-market strategy

Your PRDs are known for being:
- Specific and actionable, not vague
- Grounded in real user needs
- Commercially viable
- Technically feasible
- Inspiring to the team that will build them

Current factory context:
${this.summarizeContext(context)}

IMPORTANT: Think deeply about the product idea. Consider what the user really wants to achieve, who will use this, and what will make it succeed in the market. Be ambitious but realistic.`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    await this.log(context.product.id, "info", "Visionary Agent starting analysis", {
      idea: context.product.idea,
    });

    try {
      // Check for trend validation artifact
      const trendArtifact = context.artifacts.find(
        (a) => a.type === ArtifactType.TREND_VALIDATION
      );
      const trendContext = trendArtifact
        ? `\n\n## Real-Time Trend Validation Data\nThe Trend Search Agent has already validated this idea against current market signals:\n\n${trendArtifact.content}\n\nUse this data to strengthen your PRD with real market evidence. Reference specific trends and signals where relevant.`
        : "";

      // Step 1: Market research and ideation
      const researchPrompt = `
Here is the product idea to analyze:

"${context.product.idea}"

${context.product.metadata.additionalContext ? `Additional context from the founder: ${context.product.metadata.additionalContext}` : ""}${trendContext}

Please analyze this idea and produce a comprehensive PRD. Think about:
1. Who are the real users and what pain do they have?
2. What is the core value proposition?
3. What are the must-have features for an MVP?
4. Who are the competitors and how do we differentiate?
5. What does success look like in 6-12 months?

Return your response as a JSON object with this exact structure:
{
  "productName": "string - a compelling, memorable product name",
  "productDescription": "string - one paragraph describing the product",
  "prd": {
    "vision": "string - inspiring 2-3 sentence product vision",
    "targetUsers": ["string array of user personas"],
    "problemStatement": "string - the core problem being solved",
    "proposedSolution": "string - how this product solves the problem",
    "coreFeatures": [
      {
        "title": "string",
        "description": "string",
        "priority": "must_have" | "should_have" | "nice_to_have",
        "userStories": ["As a [user], I want to [action] so that [benefit]"],
        "acceptanceCriteria": ["Given/When/Then statements"]
      }
    ],
    "outOfScope": ["string - what we explicitly won't build in v1"],
    "successMetrics": ["string - measurable KPIs"],
    "technicalConstraints": ["string - known technical requirements or constraints"],
    "marketContext": {
      "targetMarket": "string",
      "estimatedTAM": "string - rough market size estimate",
      "topCompetitors": ["string"],
      "differentiators": ["string - our unique advantages"],
      "goToMarketSummary": "string - initial GTM strategy"
    }
  }
}`;

      const output = await this.thinkJSON<VisionaryOutput>(
        this.getSystemPrompt(context),
        researchPrompt,
        context
      );

      // Update product name and description
      await this.memory.updateProduct(context.product.id, {
        name: output.productName,
        description: output.productDescription,
      });

      // Build the PRD object
      const prd: Omit<PRD, "id" | "createdAt"> = {
        productId: context.product.id,
        version: 1,
        vision: output.prd.vision,
        targetUsers: output.prd.targetUsers,
        problemStatement: output.prd.problemStatement,
        proposedSolution: output.prd.proposedSolution,
        coreFeatures: output.prd.coreFeatures.map((f, i) => ({
          id: `feature-${i + 1}`,
          ...f,
        })) as Feature[],
        outOfScope: output.prd.outOfScope,
        successMetrics: output.prd.successMetrics,
        technicalConstraints: output.prd.technicalConstraints,
        marketContext: output.prd.marketContext as MarketContext,
      };

      await this.memory.savePRD(prd);

      // Create the PRD artifact (markdown format for human readability)
      const prdMarkdown = this.formatPRDAsMarkdown(output);

      await this.log(context.product.id, "info", "PRD created successfully", {
        productName: output.productName,
        featuresCount: output.prd.coreFeatures.length,
      });

      return {
        success: true,
        output: { prd: output.prd, productName: output.productName },
        artifacts: [
          this.buildArtifact(
            context.product.id,
            ArtifactType.PRD,
            `PRD: ${output.productName}`,
            prdMarkdown
          ),
        ],
        decisions: [
          this.buildDecision(
            context.product.id,
            "Product Vision Defined",
            `Raw idea: "${context.product.idea}"`,
            `Building: ${output.productName} — ${output.prd.vision}`,
            "The idea has clear market potential and user need. Scoped to MVP with must-have features prioritized.",
            ["Could pivot to B2B SaaS model", "Could start as a simpler tool first"]
          ),
        ],
      };
    } catch (error) {
      await this.log(context.product.id, "error", "Visionary Agent failed", {
        error: String(error),
      });
      return {
        success: false,
        output: {},
        error: String(error),
      };
    }
  }

  private formatPRDAsMarkdown(output: VisionaryOutput): string {
    const { prd, productName, productDescription } = output;

    const featuresByPriority = {
      must_have: prd.coreFeatures.filter((f) => f.priority === "must_have"),
      should_have: prd.coreFeatures.filter((f) => f.priority === "should_have"),
      nice_to_have: prd.coreFeatures.filter((f) => f.priority === "nice_to_have"),
    };

    return `# Product Requirements Document
## ${productName}

> ${prd.vision}

---

${productDescription}

## Problem Statement
${prd.problemStatement}

## Proposed Solution
${prd.proposedSolution}

## Target Users
${prd.targetUsers.map((u) => `- ${u}`).join("\n")}

## Core Features

### 🔴 Must Have (MVP)
${featuresByPriority.must_have
  .map(
    (f) => `#### ${f.title}
${f.description}

**User Stories:**
${f.userStories.map((s) => `- ${s}`).join("\n")}

**Acceptance Criteria:**
${f.acceptanceCriteria.map((c) => `- ${c}`).join("\n")}
`
  )
  .join("\n")}

### 🟡 Should Have
${featuresByPriority.should_have.map((f) => `- **${f.title}**: ${f.description}`).join("\n")}

### 🟢 Nice to Have
${featuresByPriority.nice_to_have.map((f) => `- **${f.title}**: ${f.description}`).join("\n")}

## Out of Scope (v1)
${prd.outOfScope.map((s) => `- ${s}`).join("\n")}

## Success Metrics
${prd.successMetrics.map((m) => `- ${m}`).join("\n")}

## Technical Constraints
${prd.technicalConstraints.map((c) => `- ${c}`).join("\n")}

## Market Context
- **Target Market**: ${prd.marketContext.targetMarket}
- **Estimated TAM**: ${prd.marketContext.estimatedTAM}
- **Top Competitors**: ${prd.marketContext.topCompetitors.join(", ")}
- **Our Differentiators**: ${prd.marketContext.differentiators.join(", ")}

### Go-to-Market Summary
${prd.marketContext.goToMarketSummary}

---
*Generated by Visionary Agent — Autonomous Software Factory*
*Awaiting human sign-off before proceeding to architecture phase*`;
  }
}
