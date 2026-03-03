// ============================================================
// AUTONOMOUS FACTORY — Marketing Agent
//
// Builds the complete go-to-market launch strategy and
// all campaign assets needed to drive awareness and signups.
//
// Execution phases:
//   1. GTM context         — Build market intelligence baseline
//   2. Launch strategy     — Tiered launch plan with milestones
//   3. Channel playbooks   — Detailed tactics per channel
//   4. Content calendar    — 90-day content plan
//   5. Campaign briefs     — Paid, organic, partnership briefs
//   6. Analytics plan      — KPIs, funnel metrics, dashboards
//   7. Marketing brief     — Consolidated artifact
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import { buildGTMContext, GTMContext } from "../gtm/market_intelligence";

// ─── LLM output shapes ──────────────────────────────────────

interface LaunchStrategy {
  overview: string;
  phases: Array<{
    name: string;
    duration: string;
    goal: string;
    successMetric: string;
    keyActivities: string[];
    budget: string;
  }>;
  launchDayChecklist: string[];
  riskMitigation: Array<{ risk: string; mitigation: string }>;
}

interface ChannelPlaybook {
  channels: Array<{
    name: string;
    priority: "primary" | "secondary" | "experimental";
    goal: string;
    audience: string;
    tactics: string[];
    kpis: string[];
    monthlyBudget: string;
    timeToResults: string;
    examples: string[];
  }>;
}

interface ContentCalendar {
  themes: Array<{ month: string; theme: string; rationale: string }>;
  contentTypes: Array<{
    type: string;
    frequency: string;
    purpose: string;
    topics: string[];
  }>;
  weekOnePlan: Array<{
    day: string;
    content: string;
    channel: string;
    goal: string;
  }>;
}

interface CampaignBriefs {
  campaigns: Array<{
    name: string;
    type: "paid_search" | "paid_social" | "content" | "partnership" | "product_led";
    objective: string;
    targetAudience: string;
    keyMessage: string;
    creativeDirection: string;
    budget: string;
    duration: string;
    expectedOutcome: string;
    successMetrics: Array<{ metric: string; target: string }>;
  }>;
}

interface AnalyticsPlan {
  funnelStages: Array<{
    stage: string;
    metrics: string[];
    tools: string[];
    target: string;
  }>;
  northStarMetric: { metric: string; definition: string; target: string };
  weeklyReportTemplate: string[];
  dashboards: Array<{ name: string; metrics: string[]; audience: string }>;
  experimentFramework: {
    hypothesis: string;
    testingVelocity: string;
    decisionCriteria: string;
  };
}

// ─── Agent ──────────────────────────────────────────────────

export class MarketingAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.MARKETING, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const gtm = buildGTMContext(context.prd!, context.product.name);
    return `You are the Marketing Agent in an autonomous software factory. You build data-driven, realistic go-to-market strategies.

## Product: ${context.product.name}
${context.product.description}

## Market Position
${gtm.positioning.fullStatement}

## ICP
${gtm.icp.segment} — ${gtm.icp.jobTitles.join(", ")}
Company size: ${gtm.icp.companySize}
Channels: ${gtm.icp.channels.join(", ")}
Budget: ${gtm.icp.budget}

## Launch Tier: ${gtm.launchTier.toUpperCase()}
${gtm.launchTier === "indie" ? "Solo or small team. Bootstrapped. Focus on organic and community." : ""}
${gtm.launchTier === "startup" ? "Early-stage. Focus on product-led growth and one scalable channel." : ""}
${gtm.launchTier === "growth" ? "Series A/B. Multi-channel. Sales-assisted motion." : ""}
${gtm.launchTier === "enterprise" ? "Enterprise GTM. Outbound-led with long sales cycles." : ""}

## Success Metrics from PRD
${context.prd?.successMetrics.join("\n")}

## Marketing Principles
- Start with the channel where your ICP already lives
- Nail one channel before adding another
- Content compounds; ads stop when budget stops
- Product-led growth works when the product delivers value fast
- Every tactic must be traceable to revenue`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd } = context;

    if (!prd) {
      return { success: false, output: {}, error: "PRD is required for marketing strategy." };
    }

    await this.log(product.id, "info", "Marketing Agent starting...");

    try {
      // ── Phase 1: GTM context ───────────────────────────────
      await this.log(product.id, "info", "Phase 1: Building GTM context...");
      const gtm = buildGTMContext(prd, product.name);

      // ── Phase 2: Launch strategy ───────────────────────────
      await this.log(product.id, "info", "Phase 2: Building launch strategy...");
      const launchStrategy = await this.buildLaunchStrategy(gtm, context);

      // ── Phase 3: Channel playbooks ─────────────────────────
      await this.log(product.id, "info", "Phase 3: Building channel playbooks...");
      const channels = await this.buildChannelPlaybooks(gtm, context);

      // ── Phase 4: Content calendar ──────────────────────────
      await this.log(product.id, "info", "Phase 4: Building 90-day content calendar...");
      const contentCalendar = await this.buildContentCalendar(gtm, context);

      // ── Phase 5: Campaign briefs ───────────────────────────
      await this.log(product.id, "info", "Phase 5: Writing campaign briefs...");
      const campaigns = await this.writeCampaignBriefs(gtm, context);

      // ── Phase 6: Analytics plan ────────────────────────────
      await this.log(product.id, "info", "Phase 6: Building analytics plan...");
      const analytics = await this.buildAnalyticsPlan(gtm, context);

      await this.log(product.id, "info", "Marketing Agent complete ✓", {
        launchPhases: launchStrategy.phases.length,
        channels: channels.channels.length,
        campaigns: campaigns.campaigns.length,
      });

      const brief = this.formatMarketingBrief(
        gtm, launchStrategy, channels, contentCalendar, campaigns, analytics, product.name
      );

      return {
        success: true,
        output: {
          launchTier: gtm.launchTier,
          launchPhases: launchStrategy.phases.length,
          primaryChannels: channels.channels.filter((c) => c.priority === "primary").length,
          campaigns: campaigns.campaigns.length,
          northStarMetric: analytics.northStarMetric.metric,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.MARKETING_BRIEF,
            `Marketing Strategy — ${product.name}`,
            brief,
            {
              type: "marketing_strategy",
              launchTier: gtm.launchTier,
              channelCount: channels.channels.length,
            }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "GTM Motion",
            `Launch tier: ${gtm.launchTier}, ICP: ${gtm.icp.segment}`,
            channels.channels.filter((c) => c.priority === "primary").map((c) => c.name).join(" + "),
            `For a ${gtm.launchTier} product targeting ${gtm.icp.segment}, the highest-leverage channels are ${gtm.icp.channels.slice(0, 2).join(" and ")}. These reach the ICP where they already are and align with the available resources.`,
            ["Spray-and-pray multi-channel (rejected: dilutes focus, wastes early budget)", "Paid only (rejected: no compounding return, stops when budget stops)"]
          ),
          this.buildDecision(
            product.id,
            "North Star Metric",
            `${prd.successMetrics.join(", ")}`,
            analytics.northStarMetric.metric,
            analytics.northStarMetric.definition,
            []
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Marketing Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 2: Launch strategy ────────────────────────────

  private async buildLaunchStrategy(gtm: GTMContext, context: ProductContext): Promise<LaunchStrategy> {
    const prompt = `Build a realistic launch strategy for ${context.product.name}.

Launch tier: ${gtm.launchTier}
ICP: ${gtm.icp.segment}
Channels: ${gtm.icp.channels.join(", ")}
Value prop: ${gtm.valueProposition}
Success metrics: ${context.prd!.successMetrics.join(", ")}

Design a 3-phase launch strategy: pre-launch (building audience), launch (activation week), and post-launch (growth and iteration).

Return JSON:
{
  "overview": "2-3 sentence summary of the overall launch approach",
  "phases": [
    {
      "name": "Phase name",
      "duration": "e.g. '4 weeks'",
      "goal": "Single primary goal",
      "successMetric": "How you measure success",
      "keyActivities": ["specific activity with owner and timing"],
      "budget": "Budget estimate"
    }
  ],
  "launchDayChecklist": ["specific checklist item with time"],
  "riskMitigation": [
    { "risk": "Specific launch risk", "mitigation": "Specific mitigation action" }
  ]
}`;

    return this.thinkJSON<LaunchStrategy>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 3: Channel playbooks ──────────────────────────

  private async buildChannelPlaybooks(gtm: GTMContext, context: ProductContext): Promise<ChannelPlaybook> {
    const prompt = `Build channel playbooks for ${context.product.name}.

ICP channels: ${gtm.icp.channels.join(", ")}
Launch tier: ${gtm.launchTier}
Budget hint: ${gtm.icp.budget}

Return JSON with detailed playbooks for 4-5 channels:
{
  "channels": [
    {
      "name": "Channel name",
      "priority": "primary|secondary|experimental",
      "goal": "What this channel achieves",
      "audience": "Specific audience segment on this channel",
      "tactics": ["Specific, actionable tactic with enough detail to execute"],
      "kpis": ["Metric: target"],
      "monthlyBudget": "$ range",
      "timeToResults": "e.g. '2-4 weeks' or '3-6 months'",
      "examples": ["Concrete content example or campaign example"]
    }
  ]
}`;

    return this.thinkJSON<ChannelPlaybook>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 4: Content calendar ───────────────────────────

  private async buildContentCalendar(gtm: GTMContext, context: ProductContext): Promise<ContentCalendar> {
    const prompt = `Build a 90-day content calendar for ${context.product.name}.

Messaging pillars: ${gtm.messagingPillars.join("; ")}
ICP: ${gtm.icp.segment} — ${gtm.icp.jobTitles.join(", ")}
Channels: ${gtm.icp.channels.join(", ")}

Return JSON:
{
  "themes": [
    { "month": "Month 1", "theme": "Monthly content theme", "rationale": "Why this theme this month" }
  ],
  "contentTypes": [
    {
      "type": "Blog post|LinkedIn|Twitter|Video|Email|etc",
      "frequency": "e.g. '2x/week'",
      "purpose": "What this content type achieves in the funnel",
      "topics": ["Specific topic ideas tied to messaging pillars"]
    }
  ],
  "weekOnePlan": [
    {
      "day": "Monday",
      "content": "Specific content piece title and description",
      "channel": "Where to publish",
      "goal": "Awareness|Consideration|Conversion"
    }
  ]
}`;

    return this.thinkJSON<ContentCalendar>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 5: Campaign briefs ────────────────────────────

  private async writeCampaignBriefs(gtm: GTMContext, context: ProductContext): Promise<CampaignBriefs> {
    const prompt = `Write campaign briefs for ${context.product.name}.

Launch tier: ${gtm.launchTier}
Primary channels: ${gtm.icp.channels.slice(0, 2).join(", ")}
ICP: ${gtm.icp.segment}
Key message: ${gtm.valueProposition}
Differentiators: ${context.prd!.marketContext.differentiators.join("; ")}

Write 3-4 campaign briefs appropriate for the launch tier:
{
  "campaigns": [
    {
      "name": "Campaign name",
      "type": "paid_search|paid_social|content|partnership|product_led",
      "objective": "Single measurable objective",
      "targetAudience": "Specific audience definition with targeting parameters",
      "keyMessage": "The one thing this campaign communicates",
      "creativeDirection": "Visual and copy direction for creative team",
      "budget": "Total budget",
      "duration": "Campaign duration",
      "expectedOutcome": "What success looks like",
      "successMetrics": [{ "metric": "Metric name", "target": "Target value" }]
    }
  ]
}`;

    return this.thinkJSON<CampaignBriefs>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 6: Analytics plan ─────────────────────────────

  private async buildAnalyticsPlan(gtm: GTMContext, context: ProductContext): Promise<AnalyticsPlan> {
    const prompt = `Build an analytics and measurement plan for ${context.product.name}.

Success metrics from PRD: ${context.prd!.successMetrics.join(", ")}
Launch tier: ${gtm.launchTier}
ICP: ${gtm.icp.segment}

Return JSON:
{
  "funnelStages": [
    {
      "stage": "Awareness|Acquisition|Activation|Retention|Revenue|Referral",
      "metrics": ["Specific metric names"],
      "tools": ["Analytics tools to use"],
      "target": "Benchmark or target value for this stage"
    }
  ],
  "northStarMetric": {
    "metric": "The single metric that best captures product value delivered",
    "definition": "Exact definition — what counts, what doesn't",
    "target": "Target for month 3 post-launch"
  },
  "weeklyReportTemplate": ["Key question this report answers"],
  "dashboards": [
    {
      "name": "Dashboard name",
      "metrics": ["Metrics included"],
      "audience": "Who reviews this dashboard"
    }
  ],
  "experimentFramework": {
    "hypothesis": "Template for writing experiment hypotheses",
    "testingVelocity": "How many experiments per month at this stage",
    "decisionCriteria": "How to decide to ship, iterate, or kill an experiment"
  }
}`;

    return this.thinkJSON<AnalyticsPlan>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Report formatter ────────────────────────────────────

  private formatMarketingBrief(
    gtm: GTMContext,
    launch: LaunchStrategy,
    channels: ChannelPlaybook,
    calendar: ContentCalendar,
    campaigns: CampaignBriefs,
    analytics: AnalyticsPlan,
    productName: string
  ): string {
    return `# Marketing Strategy — ${productName}

## Executive Summary
${launch.overview}

**Launch Tier**: ${gtm.launchTier.toUpperCase()}
**ICP**: ${gtm.icp.segment} (${gtm.icp.jobTitles.join(", ")})
**Value Proposition**: ${gtm.valueProposition}
**North Star Metric**: ${analytics.northStarMetric.metric} — ${analytics.northStarMetric.target}

---

## Positioning
> ${gtm.positioning.fullStatement}

### Message Pillars
${gtm.messagingPillars.map((p, i) => `${i + 1}. **${p}**`).join("\n")}

---

## Launch Strategy
${launch.phases.map((p) => `### Phase: ${p.name} (${p.duration})
**Goal**: ${p.goal}
**Success metric**: ${p.successMetric}
**Budget**: ${p.budget}

${p.keyActivities.map((a) => `- ${a}`).join("\n")}`).join("\n\n")}

### Launch Day Checklist
${launch.launchDayChecklist.map((item) => `- [ ] ${item}`).join("\n")}

### Risk Mitigation
${launch.riskMitigation.map((r) => `- **${r.risk}** → ${r.mitigation}`).join("\n")}

---

## Channel Playbooks

${channels.channels.map((c) => `### ${c.name} [${c.priority.toUpperCase()}]
**Goal**: ${c.goal}
**Audience**: ${c.audience}
**Budget**: ${c.monthlyBudget}/month | **Time to results**: ${c.timeToResults}

**Tactics**:
${c.tactics.map((t) => `- ${t}`).join("\n")}

**KPIs**: ${c.kpis.join(", ")}

**Examples**:
${c.examples.map((e) => `- ${e}`).join("\n")}`).join("\n\n---\n\n")}

---

## 90-Day Content Calendar

${calendar.themes.map((t) => `### ${t.month}: *${t.theme}*
${t.rationale}`).join("\n\n")}

### Content Types
${calendar.contentTypes.map((ct) => `- **${ct.type}** (${ct.frequency}): ${ct.purpose}
  Topics: ${ct.topics.slice(0, 3).join(", ")}`).join("\n")}

### Week 1 Execution Plan
| Day | Content | Channel | Goal |
|-----|---------|---------|------|
${calendar.weekOnePlan.map((d) => `| ${d.day} | ${d.content} | ${d.channel} | ${d.goal} |`).join("\n")}

---

## Campaign Briefs

${campaigns.campaigns.map((c) => `### ${c.name}
**Type**: ${c.type} | **Duration**: ${c.duration} | **Budget**: ${c.budget}
**Objective**: ${c.objective}
**Target**: ${c.targetAudience}
**Message**: ${c.keyMessage}
**Creative direction**: ${c.creativeDirection}
**Expected outcome**: ${c.expectedOutcome}

Success metrics:
${c.successMetrics.map((m) => `- ${m.metric}: **${m.target}**`).join("\n")}`).join("\n\n---\n\n")}

---

## Analytics & Measurement

### North Star Metric
**${analytics.northStarMetric.metric}**
${analytics.northStarMetric.definition}
*Target: ${analytics.northStarMetric.target}*

### Funnel Metrics
${analytics.funnelStages.map((s) => `#### ${s.stage}
- Metrics: ${s.metrics.join(", ")}
- Tools: ${s.tools.join(", ")}
- Target: ${s.target}`).join("\n\n")}

### Dashboards
${analytics.dashboards.map((d) => `- **${d.name}** (${d.audience}): ${d.metrics.join(", ")}`).join("\n")}

### Experiment Framework
- **Hypothesis template**: ${analytics.experimentFramework.hypothesis}
- **Velocity**: ${analytics.experimentFramework.testingVelocity}
- **Decision criteria**: ${analytics.experimentFramework.decisionCriteria}

---
*Generated by Marketing Agent — Autonomous Software Factory*`;
  }
}
