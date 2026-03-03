// ============================================================
// AUTONOMOUS FACTORY — Trend Search Agent
// Dual-mode agent:
//   1. Standalone Discovery — search for trends and propose ideas
//   2. Pipeline Validation — validate a human idea against trends
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
  TrendSignal,
  TrendCluster,
  ProjectProposal,
  TrendReport,
  TrendValidation,
  TrendDiscoveryRequest,
  TrendValidationRequest,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import { WEB_SEARCH_TOOL, WebSearchClient } from "./web_search";

// ─── JSON shapes returned by LLM clustering / validation ────

interface ClusteringOutput {
  clusters: Array<{
    name: string;
    description: string;
    signalIndices: number[];
    strength: "strong" | "moderate" | "emerging";
    businessOpportunity: string;
  }>;
  proposals: Array<{
    title: string;
    description: string;
    problemStatement: string;
    targetAudience: string;
    supportingTrends: string[];
    estimatedDemand: "high" | "medium" | "low";
    competitiveAdvantage: string;
  }>;
}

interface ValidationOutput {
  verdict: "strong_match" | "partial_match" | "weak_match" | "no_match";
  confidenceScore: number;
  supportingClusters: Array<{
    name: string;
    description: string;
    signalIndices: number[];
    strength: "strong" | "moderate" | "emerging";
    businessOpportunity: string;
  }>;
  opposingSignalIndices: number[];
  marketContext: string;
  suggestedPivots: string[];
  summary: string;
}

export class TrendSearchAgent extends BaseAgent {
  private searchClient: WebSearchClient;

  constructor(memory: MemoryStore) {
    super({ role: AgentRole.TREND_SEARCH, maxTokens: 8192 }, memory);
    this.searchClient = new WebSearchClient();
  }

  getSystemPrompt(_context: ProductContext): string {
    return this.getDiscoverySystemPrompt();
  }

  // ─── Pipeline mode (execute) ──────────────────────────────

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    await this.log(context.product.id, "info", "Trend Search Agent starting validation", {
      idea: context.product.idea,
    });

    try {
      const validation = await this.validateIdea({
        idea: context.product.idea,
        additionalContext: context.product.metadata.additionalContext as string | undefined,
      }, context.product.id);

      const markdown = this.formatValidationMarkdown(validation);

      await this.log(context.product.id, "info", "Trend validation complete", {
        verdict: validation.verdict,
        confidence: validation.confidenceScore,
        supportingTrends: validation.supportingTrends.length,
      });

      return {
        success: true,
        output: { validation },
        artifacts: [
          this.buildArtifact(
            context.product.id,
            ArtifactType.TREND_VALIDATION,
            `Trend Validation: ${context.product.idea.slice(0, 60)}`,
            markdown,
            { verdict: validation.verdict, confidenceScore: validation.confidenceScore }
          ),
        ],
        decisions: [
          this.buildDecision(
            context.product.id,
            "Trend Validation Result",
            `Validated idea "${context.product.idea}" against real-time market trends`,
            `Verdict: ${validation.verdict} (confidence: ${validation.confidenceScore}/100)`,
            validation.summary,
            validation.suggestedPivots
          ),
        ],
      };
    } catch (error) {
      await this.log(context.product.id, "error", "Trend Search Agent failed", {
        error: String(error),
      });
      return {
        success: false,
        output: {},
        error: String(error),
      };
    }
  }

  // ─── Standalone Discovery ─────────────────────────────────

  async discoverTrends(request: TrendDiscoveryRequest): Promise<TrendReport> {
    const { domain, platforms, maxProposals = 5 } = request;

    const allPlatforms = platforms ?? ["reddit", "twitter", "hackernews", "producthunt", "web"];

    // Step 1: Use thinkWithTools to search across platforms
    const allSignals: TrendSignal[] = [];

    const searchPrompt = `You are a trend research analyst. Your task is to discover business pain points, emerging needs, and market opportunities in the domain: "${domain}".

Search across these platforms: ${allPlatforms.join(", ")}

Strategy:
- Use 15-25 searches total
- For Reddit: search "site:reddit.com ${domain} pain point", "site:reddit.com ${domain} wish there was", "site:reddit.com ${domain} frustrating"
- For Twitter/X: search "site:twitter.com ${domain} need", "site:twitter.com ${domain} problem"
- For Hacker News: search "site:news.ycombinator.com ${domain}"
- For Product Hunt: search "site:producthunt.com ${domain}"
- For general web: search "${domain} market trends 2025", "${domain} business opportunity", "${domain} startup ideas"
- Vary your queries to cover different angles: problems, wishes, complaints, trends, opportunities

After completing all searches, provide a summary of what you found. Include the number of useful signals discovered.`;

    const searchSummary = await this.thinkWithTools(
      this.getDiscoverySystemPrompt(),
      searchPrompt,
      [WEB_SEARCH_TOOL],
      async (name, input) => {
        if (name !== "web_search") return "Unknown tool";
        const results = await this.searchClient.search(
          input.query as string,
          (input.num_results as number) ?? 10
        );
        // Collect signals
        for (const r of results) {
          allSignals.push({
            title: r.title,
            url: r.url,
            snippet: r.snippet,
            source: r.source,
            platform: this.detectPlatform(r.url),
            relevanceScore: 0,
          });
        }
        return JSON.stringify(results, null, 2);
      }
    );

    // Step 2: Cluster signals and generate proposals
    const clusterPrompt = `You have gathered ${allSignals.length} signals from web searches about "${domain}".

Here are all the signals:
${JSON.stringify(allSignals.map((s, i) => ({ index: i, title: s.title, snippet: s.snippet, platform: s.platform })), null, 2)}

Your tasks:
1. Cluster these signals into meaningful trend groups (3-8 clusters)
2. Rate each cluster's strength: "strong" (many clear signals), "moderate" (some signals), "emerging" (few but promising)
3. Generate up to ${maxProposals} concrete project proposals based on the strongest trends

Return JSON:
{
  "clusters": [
    {
      "name": "cluster name",
      "description": "what this trend is about",
      "signalIndices": [0, 3, 7],
      "strength": "strong",
      "businessOpportunity": "why this is an opportunity"
    }
  ],
  "proposals": [
    {
      "title": "project name",
      "description": "what to build",
      "problemStatement": "the core problem",
      "targetAudience": "who needs this",
      "supportingTrends": ["cluster name 1"],
      "estimatedDemand": "high",
      "competitiveAdvantage": "why this could win"
    }
  ]
}`;

    const clustering = await this.thinkJSON<ClusteringOutput>(
      this.getDiscoverySystemPrompt(),
      clusterPrompt
    );

    // Map indices back to signals
    const clusters: TrendCluster[] = clustering.clusters.map((c) => ({
      name: c.name,
      description: c.description,
      signals: c.signalIndices
        .filter((i) => i < allSignals.length)
        .map((i) => allSignals[i]),
      strength: c.strength,
      businessOpportunity: c.businessOpportunity,
    }));

    const proposals: ProjectProposal[] = clustering.proposals.slice(0, maxProposals);

    return {
      domain,
      clusters,
      proposals,
      methodology: searchSummary.slice(0, 500),
      searchQueries: [], // Could track these if needed
      totalSignals: allSignals.length,
      createdAt: new Date(),
    };
  }

  // ─── Idea Validation ──────────────────────────────────────

  async validateIdea(request: TrendValidationRequest, productId?: string): Promise<TrendValidation> {
    const { idea, additionalContext } = request;

    const allSignals: TrendSignal[] = [];

    const searchPrompt = `You are validating a product idea against real market trends.

The idea: "${idea}"
${additionalContext ? `Additional context: ${additionalContext}` : ""}

Your task: Search for evidence that supports OR opposes this idea. Look for:
1. People expressing the problem this idea solves (supporting)
2. Existing solutions or competitors (context)
3. Market trends that align or conflict (supporting/opposing)
4. Community discussions about this space (signals)

Use 10-15 searches across Reddit, Twitter/X, Hacker News, and general web.
Vary queries: search for the problem, the solution space, competitors, and user complaints.

After searching, summarize what you found.`;

    const searchSummary = await this.thinkWithTools(
      this.getValidationSystemPrompt(),
      searchPrompt,
      [WEB_SEARCH_TOOL],
      async (name, input) => {
        if (name !== "web_search") return "Unknown tool";
        const results = await this.searchClient.search(
          input.query as string,
          (input.num_results as number) ?? 10
        );
        for (const r of results) {
          allSignals.push({
            title: r.title,
            url: r.url,
            snippet: r.snippet,
            source: r.source,
            platform: this.detectPlatform(r.url),
            relevanceScore: 0,
          });
        }
        return JSON.stringify(results, null, 2);
      },
      productId ? undefined : undefined
    );

    // Analyze signals and produce validation
    const validationPrompt = `You validated the idea "${idea}" and found ${allSignals.length} signals.

Signals:
${JSON.stringify(allSignals.map((s, i) => ({ index: i, title: s.title, snippet: s.snippet, platform: s.platform })), null, 2)}

Search summary: ${searchSummary}

Analyze the signals and return JSON:
{
  "verdict": "strong_match" | "partial_match" | "weak_match" | "no_match",
  "confidenceScore": 0-100,
  "supportingClusters": [
    {
      "name": "trend name",
      "description": "how it supports the idea",
      "signalIndices": [0, 2],
      "strength": "strong",
      "businessOpportunity": "why this validates the idea"
    }
  ],
  "opposingSignalIndices": [5, 8],
  "marketContext": "paragraph about the current market landscape",
  "suggestedPivots": ["pivot idea 1", "pivot idea 2"],
  "summary": "2-3 sentence overall assessment"
}`;

    const output = await this.thinkJSON<ValidationOutput>(
      this.getValidationSystemPrompt(),
      validationPrompt
    );

    // Map indices to full signals
    const supportingTrends: TrendCluster[] = output.supportingClusters.map((c) => ({
      name: c.name,
      description: c.description,
      signals: c.signalIndices
        .filter((i) => i < allSignals.length)
        .map((i) => allSignals[i]),
      strength: c.strength,
      businessOpportunity: c.businessOpportunity,
    }));

    const opposingSignals: TrendSignal[] = output.opposingSignalIndices
      .filter((i) => i < allSignals.length)
      .map((i) => allSignals[i]);

    return {
      idea,
      verdict: output.verdict,
      confidenceScore: output.confidenceScore,
      supportingTrends,
      opposingSignals,
      marketContext: output.marketContext,
      suggestedPivots: output.suggestedPivots,
      summary: output.summary,
    };
  }

  // ─── System Prompts ───────────────────────────────────────

  private getDiscoverySystemPrompt(): string {
    return `You are the Trend Search Agent in an autonomous software factory. Your role is to discover business pain points and emerging market opportunities by searching the web and social media.

You are an expert at:
- Identifying patterns across social media signals (Reddit, Twitter/X, Hacker News, Product Hunt)
- Clustering related discussions into meaningful business trends
- Translating user complaints and wishes into viable product ideas
- Assessing market demand and competitive landscape from online signals

Be thorough in your searches. Cast a wide net, then synthesize findings into actionable insights.`;
  }

  private getValidationSystemPrompt(): string {
    return `You are the Trend Search Agent validating a product idea against real market data. Your role is to objectively assess whether real-world signals support or oppose the idea.

You are an expert at:
- Finding evidence for and against product ideas in online discussions
- Identifying existing competitors and market saturation
- Assessing genuine user demand from social media signals
- Suggesting pivots or improvements based on market data

Be honest and balanced. Report both supporting and opposing evidence. The goal is to help founders make informed decisions, not to confirm their biases.`;
  }

  // ─── Helpers ──────────────────────────────────────────────

  private detectPlatform(url: string): string {
    if (url.includes("reddit.com")) return "reddit";
    if (url.includes("twitter.com") || url.includes("x.com")) return "twitter";
    if (url.includes("news.ycombinator.com")) return "hackernews";
    if (url.includes("producthunt.com")) return "producthunt";
    if (url.includes("instagram.com")) return "instagram";
    if (url.includes("facebook.com")) return "facebook";
    return "web";
  }

  private formatValidationMarkdown(v: TrendValidation): string {
    const verdictEmoji: Record<string, string> = {
      strong_match: "🟢",
      partial_match: "🟡",
      weak_match: "🟠",
      no_match: "🔴",
    };

    return `# Trend Validation Report

## Idea
> ${v.idea}

## Verdict: ${verdictEmoji[v.verdict] ?? "❓"} ${v.verdict.replace(/_/g, " ").toUpperCase()}
**Confidence**: ${v.confidenceScore}/100

## Summary
${v.summary}

## Market Context
${v.marketContext}

## Supporting Trends
${v.supportingTrends.map((t) => `### ${t.name} (${t.strength})
${t.description}
- **Business Opportunity**: ${t.businessOpportunity}
- **Signals**: ${t.signals.length} found
${t.signals.map((s) => `  - [${s.title}](${s.url}) — ${s.platform}`).join("\n")}
`).join("\n")}

## Opposing Signals
${v.opposingSignals.length > 0
  ? v.opposingSignals.map((s) => `- [${s.title}](${s.url}) — ${s.snippet.slice(0, 100)}`).join("\n")
  : "No significant opposing signals found."}

## Suggested Pivots
${v.suggestedPivots.length > 0
  ? v.suggestedPivots.map((p) => `- ${p}`).join("\n")
  : "No pivots suggested — the idea aligns well with market signals."}

---
*Generated by Trend Search Agent — Autonomous Software Factory*`;
  }
}
