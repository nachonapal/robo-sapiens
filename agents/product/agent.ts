// ============================================================
// AUTONOMOUS FACTORY — Product Agent
//
// Bridges strategy → execution. Takes the approved PRD +
// Architecture spec and produces everything an engineering
// team needs to start shipping: a prioritized backlog, epic
// breakdown, sprint plan, product roadmap, and changelog
// template.
//
// Execution phases:
//   1. Feature analysis    — Parse PRD features into epics
//   2. Story decomposition — Break epics into sized user stories
//   3. Backlog prioritization — RICE-score & order all stories
//   4. Sprint planning     — Pack stories into 2-week sprints
//   5. Roadmap             — Quarter-by-quarter milestone view
//   6. Definition of done  — Team-wide quality standards
//   7. Changelog template  — Versioned release notes skeleton
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
  Feature,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";

// ─── LLM output shapes ──────────────────────────────────────

interface EpicBreakdown {
  epics: Array<{
    id: string;
    title: string;
    description: string;
    featureRef: string;
    goal: string;
    successMetric: string;
    stories: RawStory[];
  }>;
}

interface RawStory {
  id: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  points: number;
  priority: number;
  epic: string;
  tags: string[];
  techNotes?: string;
}

interface BacklogPrioritization {
  scoredStories: Array<{
    storyId: string;
    riceScore: number;
    reach: number;
    impact: number;
    confidence: number;
    effort: number;
    rationale: string;
  }>;
  prioritizedOrder: string[];
}

interface SprintPlan {
  teamVelocity: number;
  sprints: Array<{
    number: number;
    goal: string;
    startDate: string;
    endDate: string;
    stories: string[];
    totalPoints: number;
    risks: string[];
    dependencies: string[];
  }>;
}

interface RoadmapOutput {
  vision: string;
  quarters: Array<{
    label: string;
    theme: string;
    milestones: Array<{
      name: string;
      description: string;
      successMetric: string;
      deliverables: string[];
    }>;
    epicsDelivered: string[];
  }>;
}

interface DefinitionOfDone {
  categories: Array<{
    name: string;
    items: Array<{
      criterion: string;
      mandatory: boolean;
      notes?: string;
    }>;
  }>;
}

// ─── Pure-logic helpers ──────────────────────────────────────

function estimateVelocity(featureCount: number, complexity: "low" | "medium" | "high"): number {
  const base = { low: 30, medium: 24, high: 18 };
  return base[complexity];
}

function inferComplexity(context: ProductContext): "low" | "medium" | "high" {
  const apiCount = context.architecture?.apiContracts.length ?? 0;
  const serviceCount = context.architecture?.services.length ?? 0;
  if (apiCount > 15 || serviceCount > 5) return "high";
  if (apiCount > 7 || serviceCount > 3) return "medium";
  return "low";
}

// ─── Agent ──────────────────────────────────────────────────

export class ProductAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.PRODUCT, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture;
    return `You are the Product Agent in an autonomous software factory. You translate approved strategy into precise execution plans.

## Product: ${context.product.name}
${context.product.description}

## PRD Summary
Vision: ${context.prd?.vision}
Target users: ${context.prd?.targetUsers.join(", ")}
Must-have features: ${context.prd?.coreFeatures.filter((f) => f.priority === "must_have").map((f) => f.title).join(", ")}
Success metrics: ${context.prd?.successMetrics.join("; ")}

## Architecture Context
${arch ? `Services: ${arch.services.map((s) => s.name).join(", ")}
Data models: ${arch.dataModels.map((m) => m.name).join(", ")}
API contracts: ${arch.apiContracts.length} endpoints` : "Architecture not yet available"}

## Product Management Principles
- Stories must be independently valuable and deployable
- Acceptance criteria are testable, not aspirational
- Points measure complexity, not time
- Sprint goals are outcomes, not task lists
- Roadmap themes > feature lists — align work to user value
- Backlog ordering is ruthlessly prioritized: ship the highest-value thing first
- Technical debt and infrastructure work belong in the backlog too
- Definition of Done prevents "done but not really done"

## Story Writing Rules
- Format: "As a [specific user type], I want [action], so that [measurable outcome]"
- Acceptance criteria: Given/When/Then format
- Never more than 8 points per story — split anything larger
- Include technical stories for: auth, data migrations, infra, monitoring`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd, architecture: arch } = context;

    if (!prd) {
      return { success: false, output: {}, error: "PRD is required for product planning." };
    }

    await this.log(product.id, "info", "Product Agent starting...", {
      features: prd.coreFeatures.length,
      mustHave: prd.coreFeatures.filter((f) => f.priority === "must_have").length,
    });

    try {
      // ── Phase 1 & 2: Epics + story decomposition ───────────
      await this.log(product.id, "info", "Phase 1–2: Decomposing features into epics and stories...");
      const epicBreakdown = await this.decomposeIntoEpicsAndStories(context);
      const allStories = epicBreakdown.epics.flatMap((e) => e.stories);
      await this.log(product.id, "info", `Decomposed: ${epicBreakdown.epics.length} epics, ${allStories.length} stories`);

      // ── Phase 3: Backlog prioritization ───────────────────
      await this.log(product.id, "info", "Phase 3: Prioritizing backlog with RICE scoring...");
      const prioritization = await this.prioritizeBacklog(epicBreakdown, context);

      // ── Phase 4: Sprint planning ───────────────────────────
      await this.log(product.id, "info", "Phase 4: Planning sprints...");
      const complexity = inferComplexity(context);
      const velocity = estimateVelocity(prd.coreFeatures.length, complexity);
      const sprintPlan = await this.planSprints(epicBreakdown, prioritization, velocity, context);

      // ── Phase 5: Roadmap ───────────────────────────────────
      await this.log(product.id, "info", "Phase 5: Building product roadmap...");
      const roadmap = await this.buildRoadmap(epicBreakdown, sprintPlan, context);

      // ── Phase 6: Definition of Done ────────────────────────
      await this.log(product.id, "info", "Phase 6: Writing Definition of Done...");
      const dod = await this.writeDefinitionOfDone(context);

      // ── Phase 7: Changelog template ────────────────────────
      await this.log(product.id, "info", "Phase 7: Generating changelog template...");
      const changelog = this.generateChangelogTemplate(sprintPlan, epicBreakdown, product.name);

      const totalPoints = allStories.reduce((s, st) => s + st.points, 0);
      const estimatedWeeks = Math.ceil((totalPoints / velocity) * 2);

      await this.log(product.id, "info", "Product Agent complete ✓", {
        epics: epicBreakdown.epics.length,
        stories: allStories.length,
        sprints: sprintPlan.sprints.length,
        totalPoints,
        estimatedWeeks,
      });

      return {
        success: true,
        output: { epicCount: epicBreakdown.epics.length, storyCount: allStories.length, totalPoints, sprintCount: sprintPlan.sprints.length, estimatedWeeks, velocity, complexity },
        artifacts: [
          this.buildArtifact(product.id, ArtifactType.PRODUCT_BACKLOG, `Product Backlog — ${product.name}`,
            this.formatBacklogArtifact(epicBreakdown, prioritization, product.name),
            { type: "backlog", epicCount: epicBreakdown.epics.length, storyCount: allStories.length }),
          this.buildArtifact(product.id, ArtifactType.PRODUCT_BACKLOG, `Sprint Plan — ${product.name}`,
            this.formatSprintPlanArtifact(sprintPlan, epicBreakdown, product.name),
            { type: "sprint_plan", sprints: sprintPlan.sprints.length, velocity }),
          this.buildArtifact(product.id, ArtifactType.PRODUCT_BACKLOG, `Product Roadmap — ${product.name}`,
            this.formatRoadmapArtifact(roadmap, product.name),
            { type: "roadmap", quarters: roadmap.quarters.length }),
          this.buildArtifact(product.id, ArtifactType.PRODUCT_BACKLOG, `Definition of Done — ${product.name}`,
            this.formatDoDAndChangelog(dod, changelog, product.name),
            { type: "dod_changelog" }),
        ],
        decisions: [
          this.buildDecision(product.id, "Sprint Velocity",
            `${prd.coreFeatures.length} features, complexity: ${complexity}`,
            `${velocity} story points per 2-week sprint`,
            `${complexity} complexity (${arch?.apiContracts.length ?? 0} endpoints, ${arch?.services.length ?? 0} services). Conservative to account for ramp-up, meetings, unexpected debt. Adjust after Sprint 1 retro.`,
            ["Higher velocity (rejected: overestimates, leads to missed sprints)"]),
          this.buildDecision(product.id, "Backlog Prioritization Framework",
            `${allStories.length} stories to order`,
            "RICE scoring (Reach × Impact × Confidence / Effort)",
            "Quantitative priority balancing user impact against effort. Prevents HiPPO-driven ordering.",
            ["MoSCoW only (rejected: no effort dimension)"]),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Product Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  private async decomposeIntoEpicsAndStories(context: ProductContext): Promise<EpicBreakdown> {
    const { prd, architecture: arch } = context;
    const prompt = `Decompose these product features into epics and user stories.

Features:
${prd!.coreFeatures.map((f) => `### ${f.title} [${f.priority}]\n${f.description}\nUser stories: ${f.userStories.join(" | ")}\nAC: ${f.acceptanceCriteria.join(" | ")}`).join("\n\n")}

Architecture:
- Services: ${arch?.services.map((s) => `${s.name}(${s.technology})`).join(", ") ?? "N/A"}
- Models: ${arch?.dataModels.map((m) => m.name).join(", ") ?? "N/A"}
- Endpoints: ${arch?.apiContracts.map((c) => `${c.method} ${c.endpoint}`).join(", ") ?? "N/A"}

Also create these mandatory technical epics: Project Setup (repo/CI/CD/envs), Authentication & Authorization.

For each epic write 4–8 user stories with: "As a X I want Y so that Z", Given/When/Then AC, points (1/2/3/5/8/13), priority 1–10, tags.

Return JSON:
{
  "epics": [
    {
      "id": "epic-001",
      "title": "string",
      "description": "string",
      "featureRef": "feature-id or 'technical'",
      "goal": "string",
      "successMetric": "string",
      "stories": [
        {
          "id": "epic-001-S001",
          "title": "string",
          "description": "As a X, I want Y, so that Z",
          "acceptanceCriteria": ["Given/When/Then"],
          "points": 3,
          "priority": 1,
          "epic": "epic-001",
          "tags": ["backend"],
          "techNotes": "optional"
        }
      ]
    }
  ]
}`;
    return this.thinkJSON<EpicBreakdown>(this.getSystemPrompt(context), prompt, context);
  }

  private async prioritizeBacklog(epics: EpicBreakdown, context: ProductContext): Promise<BacklogPrioritization> {
    const allStories = epics.epics.flatMap((e) => e.stories);
    const prompt = `Prioritize this backlog using RICE scoring (Reach × Impact × Confidence / Effort).

Stories: ${allStories.map((s) => `[${s.id}] "${s.title}" ${s.points}pts`).join("\n")}
Technical epics (foundation, score highest): ${epics.epics.filter((e) => e.featureRef === "technical").map((e) => e.id).join(", ")}

Rules: Setup stories score highest (block everything). Auth before authenticated features. Must-have > should-have > nice-to-have.

Return JSON:
{
  "scoredStories": [{ "storyId": "id", "riceScore": 150.0, "reach": 80, "impact": 3, "confidence": 90, "effort": 3, "rationale": "why" }],
  "prioritizedOrder": ["story-id-1", "story-id-2"]
}`;
    return this.thinkJSON<BacklogPrioritization>(this.getSystemPrompt(context), prompt, context);
  }

  private async planSprints(epics: EpicBreakdown, prioritization: BacklogPrioritization, velocity: number, context: ProductContext): Promise<SprintPlan> {
    const allStories = epics.epics.flatMap((e) => e.stories);
    const totalPoints = allStories.reduce((s, st) => s + st.points, 0);
    const startDate = new Date();
    startDate.setDate(startDate.getDate() + ((1 + 7 - startDate.getDay()) % 7 || 7));

    const prompt = `Create a sprint plan. Velocity: ${velocity}pts/sprint. Total: ${totalPoints}pts. Start: ${startDate.toISOString().split("T")[0]}.

Prioritized stories: ${prioritization.prioritizedOrder.map((id) => { const s = allStories.find((st) => st.id === id); return s ? `[${id}] "${s.title}" ${s.points}pts` : ""; }).join("\n")}

Rules: Sprint 1 goal = "Working skeleton deployable to staging". Don't exceed velocity (leave 10% buffer). Respect dependencies. Last sprint = launch prep.

Return JSON:
{
  "teamVelocity": ${velocity},
  "sprints": [{ "number": 1, "goal": "string", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "stories": ["id"], "totalPoints": 22, "risks": ["risk"], "dependencies": ["dep"] }]
}`;
    return this.thinkJSON<SprintPlan>(this.getSystemPrompt(context), prompt, context);
  }

  private async buildRoadmap(epics: EpicBreakdown, sprintPlan: SprintPlan, context: ProductContext): Promise<RoadmapOutput> {
    const quarterCount = Math.max(Math.ceil(sprintPlan.sprints.length / 6), 2);
    const prompt = `Build a ${quarterCount}-quarter product roadmap for ${context.product.name}.

Vision: ${context.prd!.vision}
Epics: ${epics.epics.map((e) => `${e.id}: "${e.title}" — ${e.goal}`).join("\n")}
Success metrics: ${context.prd!.successMetrics.join("; ")}

Each quarter: theme (outcome-focused), 2–3 milestones with success metrics, epics delivered.

Return JSON:
{
  "vision": "one sentence",
  "quarters": [{ "label": "Q1 2025", "theme": "string", "milestones": [{ "name": "string", "description": "string", "successMetric": "string", "deliverables": ["string"] }], "epicsDelivered": ["epic-001"] }]
}`;
    return this.thinkJSON<RoadmapOutput>(this.getSystemPrompt(context), prompt, context);
  }

  private async writeDefinitionOfDone(context: ProductContext): Promise<DefinitionOfDone> {
    const prompt = `Write a Definition of Done for ${context.product.name}.
Stack: ${context.architecture?.techStack.backend.join(", ")} / ${context.architecture?.techStack.frontend.join(", ") ?? "API only"}
Security requirements: ${context.architecture?.securityRequirements.slice(0, 3).join("; ") ?? "standard"}

Categories: Code Quality, Testing, Security, Performance, Documentation, Deployment${(context.architecture?.techStack.frontend.length ?? 0) > 0 ? ", Accessibility" : ""}.
Mark each item mandatory (blocks merge) or recommended.

Return JSON:
{
  "categories": [{ "name": "string", "items": [{ "criterion": "specific verifiable criterion", "mandatory": true, "notes": "optional" }] }]
}`;
    return this.thinkJSON<DefinitionOfDone>(this.getSystemPrompt(context), prompt, context);
  }

  private generateChangelogTemplate(sprintPlan: SprintPlan, epics: EpicBreakdown, productName: string): string {
    const allStories = epics.epics.flatMap((e) => e.stories);
    const entries = sprintPlan.sprints.slice(0, 3).map((sprint, i) => {
      const epicIds = [...new Set(sprint.stories.map((sid) => allStories.find((s) => s.id === sid)?.epic).filter(Boolean))];
      return `## [0.${i + 1}.0] — Sprint ${sprint.number} (${sprint.endDate})\n\n### 🎯 Sprint Goal\n${sprint.goal}\n\n### ✨ Added\n${epicIds.map((eid) => { const e = epics.epics.find((ep) => ep.id === eid); return e ? `- **${e.title}**: ${e.description}` : ""; }).filter(Boolean).join("\n")}\n\n### 🔧 Changed\n- _Document here_\n\n### 🐛 Fixed\n- _Document here_\n`;
    });
    return `# Changelog — ${productName}\n\nFormat: [Keep a Changelog](https://keepachangelog.com). Versioning: [SemVer](https://semver.org).\n\n---\n\n${entries.join("\n---\n\n")}\n---\n\n## [Unreleased]\n\n### Added\n### Changed\n### Deprecated\n### Removed\n### Fixed\n### Security\n`;
  }

  private formatBacklogArtifact(epics: EpicBreakdown, prioritization: BacklogPrioritization, productName: string): string {
    const allStories = epics.epics.flatMap((e) => e.stories);
    const totalPoints = allStories.reduce((s, st) => s + st.points, 0);
    const scoreMap = new Map(prioritization.scoredStories.map((s) => [s.storyId, s.riceScore]));
    return `# Product Backlog — ${productName}\n\n**Stories**: ${allStories.length} | **Points**: ${totalPoints} | **Epics**: ${epics.epics.length}\n\n---\n\n## Epics\n\n| Epic | Goal | Stories | Points |\n|------|------|---------|--------|\n${epics.epics.map((e) => `| **${e.title}** | ${e.goal} | ${e.stories.length} | ${e.stories.reduce((s, st) => s + st.points, 0)} |`).join("\n")}\n\n---\n\n## Prioritized Backlog\n\n${prioritization.prioritizedOrder.map((id, i) => { const s = allStories.find((st) => st.id === id); if (!s) return ""; const epic = epics.epics.find((e) => e.id === s.epic); return `### ${i + 1}. ${s.title} \`${s.id}\`\n> **Epic**: ${epic?.title ?? s.epic} | **${s.points}pts** | **RICE**: ${scoreMap.get(id)?.toFixed(0) ?? "—"}\n\n${s.description}\n\n${s.acceptanceCriteria.map((ac) => `- ${ac}`).join("\n")}\n${s.techNotes ? `\n*Tech: ${s.techNotes}*` : ""}\n`; }).filter(Boolean).join("\n")}\n\n---\n*Generated by Product Agent — Autonomous Software Factory*`;
  }

  private formatSprintPlanArtifact(sprintPlan: SprintPlan, epics: EpicBreakdown, productName: string): string {
    const allStories = epics.epics.flatMap((e) => e.stories);
    const storyMap = new Map(allStories.map((s) => [s.id, s]));
    return `# Sprint Plan — ${productName}\n\n**Velocity**: ${sprintPlan.teamVelocity}pts | **Sprints**: ${sprintPlan.sprints.length} | **~${sprintPlan.sprints.length * 2} weeks**\n\n---\n\n${sprintPlan.sprints.map((sprint) => { const stories = sprint.stories.map((id) => storyMap.get(id)).filter(Boolean) as RawStory[]; return `## Sprint ${sprint.number}: ${sprint.goal}\n📅 ${sprint.startDate} → ${sprint.endDate} | 🎯 ${sprint.totalPoints}/${sprintPlan.teamVelocity}pts\n${sprint.risks.length ? `\n**Risks**: ${sprint.risks.join("; ")}` : ""}${sprint.dependencies.length ? `\n**Deps**: ${sprint.dependencies.join("; ")}` : ""}\n\n| Story | Pts | Tags |\n|-------|-----|------|\n${stories.map((s) => `| \`${s.id}\` ${s.title} | ${s.points} | ${s.tags.join(", ")} |`).join("\n")}\n`; }).join("\n---\n\n")}\n---\n*Generated by Product Agent — Autonomous Software Factory*`;
  }

  private formatRoadmapArtifact(roadmap: RoadmapOutput, productName: string): string {
    return `# Product Roadmap — ${productName}\n\n> ${roadmap.vision}\n\n---\n\n${roadmap.quarters.map((q) => `## ${q.label}: *${q.theme}*\n\n${q.milestones.map((m) => `### 🏁 ${m.name}\n${m.description}\n\n**Metric**: ${m.successMetric}\n\nDeliverables: ${m.deliverables.map((d) => `\n- ${d}`).join("")}`).join("\n\n")}\n\n**Epics**: ${q.epicsDelivered.join(", ")}`).join("\n\n---\n\n")}\n\n---\n*Generated by Product Agent — Autonomous Software Factory*`;
  }

  private formatDoDAndChangelog(dod: DefinitionOfDone, changelog: string, productName: string): string {
    return `# Definition of Done — ${productName}\n\nA story is **Done** only when ALL mandatory criteria are met.\n\n${dod.categories.map((cat) => `## ${cat.name}\n\n| Criterion | Required | Notes |\n|-----------|----------|-------|\n${cat.items.map((item) => `| ${item.criterion} | ${item.mandatory ? "✅ Mandatory" : "💡 Recommended"} | ${item.notes ?? ""} |`).join("\n")}\n`).join("\n")}\n---\n\n${changelog}\n---\n*Generated by Product Agent — Autonomous Software Factory*`;
  }
}
