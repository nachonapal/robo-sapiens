// ============================================================
// AUTONOMOUS FACTORY — Budget Manager Agent
//
// Models infrastructure, tooling, personnel, and marketing
// costs from the architecture spec and PRD. Produces a
// detailed budget plan + 12-month financial projections.
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole, ArtifactType, AgentExecutionResult,
  ProductContext, Task, BudgetPlan, BudgetCategory,
  BudgetLineItem, BudgetRisk, FinancialProjection,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";

interface InfrastructureCosts {
  provider: string;
  services: Array<{ name: string; tier: string; monthlyMin: number; monthlyMax: number; notes: string }>;
  totalMonthlyMin: number;
  totalMonthlyMax: number;
  scalingNotes: string;
}
interface ToolingCosts {
  tools: Array<{ name: string; category: string; monthlyPerSeat: number; seats: number; monthlyTotal: number; notes: string }>;
  totalMonthly: number;
}
interface PersonnelCosts {
  approach: "in-house" | "contractors" | "hybrid";
  rationale: string;
  roles: Array<{ title: string; type: "full-time" | "part-time" | "contractor"; monthlyCost: number; startMonth: number; notes: string }>;
  totalMonthlyByMonth: Record<number, number>;
}
interface MarketingBudget {
  totalMonthly: number;
  channels: Array<{ channel: string; monthlyBudget: number; rationale: string; expectedROI: string }>;
}
interface FinancialModel {
  assumptions: Record<string, string>;
  projections: FinancialProjection[];
  breakEvenMonth: number | null;
  totalFundingRequired: number;
  recommendedRunway: number;
  keyRisks: Array<{ scenario: string; impact: string; probability: "low" | "medium" | "high" }>;
}

function estimateScale(ctx: ProductContext): "minimal" | "standard" | "growth" {
  const s = ctx.architecture?.services.length ?? 0;
  const a = ctx.architecture?.apiContracts.length ?? 0;
  if (s > 5 || a > 20) return "growth";
  if (s > 2 || a > 8) return "standard";
  return "minimal";
}
function inferProvider(ctx: ProductContext): string {
  const infra = ctx.architecture?.techStack.infrastructure ?? [];
  if (infra.some((i) => /aws/i.test(i))) return "AWS";
  if (infra.some((i) => /gcp|google/i.test(i))) return "GCP";
  if (infra.some((i) => /azure/i.test(i))) return "Azure";
  if (infra.some((i) => /vercel/i.test(i))) return "Vercel";
  return "AWS";
}

export class BudgetManagerAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.BUDGET_MANAGER, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture;
    return `You are the Budget Manager Agent in an autonomous software factory. Produce accurate, conservative financial plans.

Product: ${context.product.name}
Stack: ${arch?.techStack.backend.join(", ")} / ${arch?.techStack.frontend.join(", ") ?? "API only"}
Infrastructure: ${arch?.techStack.infrastructure.join(", ") ?? "TBD"}
Services: ${arch?.services.length ?? 0} | Scale: ${estimateScale(context)}
Market: ${context.prd?.marketContext.targetMarket} (TAM: ${context.prd?.marketContext.estimatedTAM})

Rules: Use real vendor pricing. Show min/max ranges. Reserve 15% contingency. Personnel = 60-70% of costs. Never under-budget marketing.`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd, architecture: arch } = context;
    if (!prd || !arch) return { success: false, output: {}, error: "PRD and Architecture required." };
    await this.log(product.id, "info", "Budget Manager Agent starting...");
    try {
      const scale = estimateScale(context);
      const provider = inferProvider(context);
      await this.log(product.id, "info", `Scale: ${scale}, provider: ${provider}`);

      const infra = await this.modelInfra(scale, provider, context);
      const tooling = await this.modelTooling(context);
      const personnel = await this.modelPersonnel(scale, context);
      const marketing = await this.modelMarketing(context);
      const financial = await this.buildFinancialModel(infra, tooling, personnel, marketing, context);
      const budget = this.assemblePlan(infra, tooling, personnel, marketing, financial, product.id);

      const totalAnnual = financial.projections.reduce((s, p) => s + p.costs, 0);
      await this.log(product.id, "info", "Budget Manager complete ✓", { totalAnnual, breakEven: financial.breakEvenMonth });

      return {
        success: true,
        output: { totalAnnualBudget: totalAnnual, monthlyBurn: Math.round(totalAnnual / 12), breakEvenMonth: financial.breakEvenMonth, fundingRequired: financial.totalFundingRequired, runway: financial.recommendedRunway },
        artifacts: [
          this.buildArtifact(product.id, ArtifactType.BUDGET_PLAN, `Budget Plan — ${product.name}`, this.fmtBudget(budget, financial, infra, tooling, personnel, marketing, product.name), { type: "budget_plan" }),
          this.buildArtifact(product.id, ArtifactType.FINANCIAL_REPORT, `Financial Projections — ${product.name}`, this.fmtProjections(financial, product.name), { type: "projections" }),
        ],
        decisions: [
          this.buildDecision(product.id, "Infrastructure Strategy", `Scale: ${scale}`, `${provider} managed services, ${scale} tier`, "Managed services reduce ops overhead. Optimize costs once usage patterns are known.", ["Self-hosted (rejected: ops overhead)", "Multi-cloud (rejected: premature)"]),
          this.buildDecision(product.id, "Personnel Strategy", `Scale: ${scale}`, personnel.approach, personnel.rationale, []),
        ],
      };
    } catch (e) {
      return { success: false, output: {}, error: String(e) };
    }
  }

  private async modelInfra(scale: string, provider: string, ctx: ProductContext): Promise<InfrastructureCosts> {
    return this.thinkJSON<InfrastructureCosts>(this.getSystemPrompt(ctx), `Model ${provider} infrastructure costs for ${ctx.product.name}.
Scale: ${scale}. Services: ${ctx.architecture!.services.map((s) => `${s.name}(${s.technology})`).join(", ")}.
Stack: ${ctx.architecture!.techStack.backend.join(", ")} + ${ctx.architecture!.techStack.database.join(", ")}.
Use real ${provider} pricing for ${scale} tier. Include: compute, DB, storage, CDN, monitoring, bandwidth.
Return JSON: { "provider": "${provider}", "services": [{ "name": "...", "tier": "...", "monthlyMin": 0, "monthlyMax": 0, "notes": "..." }], "totalMonthlyMin": 0, "totalMonthlyMax": 0, "scalingNotes": "..." }`, ctx);
  }

  private async modelTooling(ctx: ProductContext): Promise<ToolingCosts> {
    return this.thinkJSON<ToolingCosts>(this.getSystemPrompt(ctx), `List all SaaS tooling costs for ${ctx.product.name} (3-5 person team).
Stack: ${ctx.architecture!.techStack.backend.join(", ")}. Third-party: ${ctx.architecture!.techStack.thirdParty.join(", ")}.
Include: GitHub, CI/CD, Sentry, PostHog, email (SendGrid), payments (Stripe), Linear, Figma, Slack, Notion, customer support.
Return JSON: { "tools": [{ "name": "...", "category": "...", "monthlyPerSeat": 0, "seats": 5, "monthlyTotal": 0, "notes": "..." }], "totalMonthly": 0 }`, ctx);
  }

  private async modelPersonnel(scale: string, ctx: ProductContext): Promise<PersonnelCosts> {
    return this.thinkJSON<PersonnelCosts>(this.getSystemPrompt(ctx), `Model lean personnel costs for ${ctx.product.name} (${scale} complexity).
Features: ${ctx.prd!.coreFeatures.filter((f) => f.priority === "must_have").length} must-have. Frontend: ${ctx.architecture!.techStack.frontend.length > 0}.
Recommend in-house/contractor/hybrid. Realistic US market rates. Show which roles start month 1 vs 3 vs 6.
Return JSON: { "approach": "hybrid", "rationale": "...", "roles": [{ "title": "...", "type": "full-time", "monthlyCost": 0, "startMonth": 1, "notes": "..." }], "totalMonthlyByMonth": { "1": 0, "3": 0, "6": 0, "9": 0, "12": 0 } }`, ctx);
  }

  private async modelMarketing(ctx: ProductContext): Promise<MarketingBudget> {
    return this.thinkJSON<MarketingBudget>(this.getSystemPrompt(ctx), `Plan marketing budget for ${ctx.product.name}.
GTM: ${ctx.prd!.marketContext.goToMarketSummary}. Target: ${ctx.prd!.marketContext.targetMarket}.
Allocate across: content/SEO, paid ads, community, events, tools. Match to GTM motion.
Return JSON: { "totalMonthly": 0, "channels": [{ "channel": "...", "monthlyBudget": 0, "rationale": "...", "expectedROI": "..." }] }`, ctx);
  }

  private async buildFinancialModel(infra: InfrastructureCosts, tooling: ToolingCosts, personnel: PersonnelCosts, marketing: MarketingBudget, ctx: ProductContext): Promise<FinancialModel> {
    const m1Cost = infra.totalMonthlyMin + tooling.totalMonthly + (personnel.totalMonthlyByMonth[1] ?? 0) + marketing.totalMonthly;
    return this.thinkJSON<FinancialModel>(this.getSystemPrompt(ctx), `Build 12-month financial model for ${ctx.product.name}.
Launch monthly costs: infra $${infra.totalMonthlyMin}-${infra.totalMonthlyMax}, tooling $${tooling.totalMonthly}, personnel $${personnel.totalMonthlyByMonth[1] ?? 0}, marketing $${marketing.totalMonthly}. Total M1: ~$${m1Cost}.
GTM: ${ctx.prd!.marketContext.goToMarketSummary}. Success metrics: ${ctx.prd!.successMetrics.join("; ")}.
Assume revenue starts month 4-5. Slow growth (15-30% MoM), costs grow with revenue.
Return JSON: { "assumptions": { "key": "value" }, "projections": [{ "month": 1, "revenue": 0, "costs": 0, "grossProfit": 0, "burnRate": 0, "runway": 18, "mrr": 0, "customers": 0 }], "breakEvenMonth": null, "totalFundingRequired": 0, "recommendedRunway": 18, "keyRisks": [{ "scenario": "...", "impact": "...", "probability": "medium" }] }`, ctx);
  }

  private assemblePlan(infra: InfrastructureCosts, tooling: ToolingCosts, personnel: PersonnelCosts, marketing: MarketingBudget, financial: FinancialModel, productId: string): BudgetPlan {
    const categories: BudgetCategory[] = [
      { name: "Infrastructure", description: "Cloud, DB, CDN, monitoring", type: "infrastructure", monthlyAmount: infra.totalMonthlyMin, annualAmount: infra.totalMonthlyMin * 12, items: infra.services.map((s): BudgetLineItem => ({ name: s.name, vendor: infra.provider, monthlyAmount: s.monthlyMin, notes: s.notes })) },
      { name: "Tooling", description: "SaaS tools and licenses", type: "tooling", monthlyAmount: tooling.totalMonthly, annualAmount: tooling.totalMonthly * 12, items: tooling.tools.map((t): BudgetLineItem => ({ name: t.name, vendor: t.name, monthlyAmount: t.monthlyTotal, notes: t.notes })) },
      { name: "Personnel", description: "Salaries and contractors", type: "personnel", monthlyAmount: personnel.totalMonthlyByMonth[1] ?? 0, annualAmount: Object.values(personnel.totalMonthlyByMonth).reduce((s, v) => s + v, 0), items: personnel.roles.map((r): BudgetLineItem => ({ name: r.title, monthlyAmount: r.monthlyCost, notes: `${r.type}, M${r.startMonth}` })) },
      { name: "Marketing", description: "Acquisition, content, events", type: "marketing", monthlyAmount: marketing.totalMonthly, annualAmount: marketing.totalMonthly * 12, items: marketing.channels.map((c): BudgetLineItem => ({ name: c.channel, monthlyAmount: c.monthlyBudget, notes: c.rationale })) },
    ];
    return { productId, version: 1, totalBudget: financial.totalFundingRequired, currency: "USD", period: "Annual", categories, contingency: Math.round(financial.totalFundingRequired * 0.15), assumptions: Object.entries(financial.assumptions).map(([k, v]) => `${k}: ${v}`), risks: financial.keyRisks.map((r): BudgetRisk => ({ description: r.scenario, likelihood: r.probability, impact: 0, mitigation: r.impact })), approvalRequired: financial.totalFundingRequired > 100000, approvalThreshold: 100000, createdAt: new Date() };
  }

  private fmtBudget(budget: BudgetPlan, financial: FinancialModel, infra: InfrastructureCosts, tooling: ToolingCosts, personnel: PersonnelCosts, marketing: MarketingBudget, productName: string): string {
    const burn = budget.categories.reduce((s, c) => s + c.monthlyAmount, 0);
    return `# Budget Plan — ${productName}\n\n## Summary\n| Metric | Value |\n|--------|-------|\n| Funding required | **$${financial.totalFundingRequired.toLocaleString()}** |\n| Monthly burn (launch) | **$${burn.toLocaleString()}** |\n| Runway | **${financial.recommendedRunway} months** |\n| Break-even | **Month ${financial.breakEvenMonth ?? "TBD"}** |\n| Contingency (15%) | **$${budget.contingency.toLocaleString()}** |\n\n---\n\n## Infrastructure: ${infra.provider}\n*${infra.scalingNotes}*\n\n| Service | Tier | Min/mo | Max/mo |\n|---------|------|--------|--------|\n${infra.services.map((s) => `| ${s.name} | ${s.tier} | $${s.monthlyMin} | $${s.monthlyMax} |`).join("\n")}\n| **Total** | | **$${infra.totalMonthlyMin}** | **$${infra.totalMonthlyMax}** |\n\n---\n\n## Tooling — $${tooling.totalMonthly}/mo\n\n| Tool | Category | Cost/mo |\n|------|----------|---------|\n${tooling.tools.map((t) => `| ${t.name} | ${t.category} | $${t.monthlyTotal} |`).join("\n")}\n\n---\n\n## Personnel — ${personnel.approach}\n${personnel.rationale}\n\n| Role | Type | Monthly | Start |\n|------|------|---------|-------|\n${personnel.roles.map((r) => `| ${r.title} | ${r.type} | $${r.monthlyCost.toLocaleString()} | M${r.startMonth} |`).join("\n")}\n\n**Ramp**: ${Object.entries(personnel.totalMonthlyByMonth).map(([m, v]) => `M${m}: $${Number(v).toLocaleString()}`).join(" → ")}\n\n---\n\n## Marketing — $${marketing.totalMonthly}/mo\n\n| Channel | Budget | Expected ROI |\n|---------|--------|-------------|\n${marketing.channels.map((c) => `| ${c.channel} | $${c.monthlyBudget} | ${c.expectedROI} |`).join("\n")}\n\n---\n\n## Assumptions\n${Object.entries(financial.assumptions).map(([k, v]) => `- **${k}**: ${v}`).join("\n")}\n\n## Risks\n${budget.risks.map((r) => `- **[${r.likelihood.toUpperCase()}]** ${r.description} → ${r.mitigation}`).join("\n")}\n\n---\n*Generated by Budget Manager Agent*\n> ⚠️ Planning estimate only. Validate with actual quotes and a qualified financial advisor.`;
  }

  private fmtProjections(model: FinancialModel, productName: string): string {
    return `# Financial Projections — ${productName}\n\n| Month | Revenue | Costs | Profit | MRR | Customers |\n|-------|---------|-------|--------|-----|-----------|\n${model.projections.map((p) => `| M${p.month} | $${p.revenue.toLocaleString()} | $${p.costs.toLocaleString()} | $${p.grossProfit.toLocaleString()} | $${p.mrr.toLocaleString()} | ${p.customers} |`).join("\n")}\n\n**Break-even**: Month ${model.breakEvenMonth ?? "Not in 12 months"} | **Funding needed**: $${model.totalFundingRequired.toLocaleString()} | **Runway**: ${model.recommendedRunway}mo\n\n## Assumptions\n${Object.entries(model.assumptions).map(([k, v]) => `- **${k}**: ${v}`).join("\n")}\n\n## Risk Scenarios\n| Scenario | Probability | Impact |\n|----------|-------------|--------|\n${model.keyRisks.map((r) => `| ${r.scenario} | ${r.probability} | ${r.impact} |`).join("\n")}\n\n---\n*Generated by Budget Manager Agent*\n> ⚠️ Estimates only. Consult a qualified financial advisor.`;
  }
}
