// ============================================================
// AUTONOMOUS FACTORY — Sales Agent
//
// Builds the complete sales system: pricing strategy, ideal
// customer profile scoring, outbound sequences, objection
// handling guides, and the sales playbook.
//
// Execution phases:
//   1. GTM context         — Build market intelligence baseline
//   2. Pricing strategy    — Model, tiers, psychology, rationale
//   3. Sales playbook      — Qualification, discovery, demo scripts
//   4. Outreach sequences  — Cold email, LinkedIn, follow-up cadences
//   5. Objection handling  — Response guides for top 10 objections
//   6. Sales collateral    — One-pager, ROI calculator template
//   7. CRM setup guide     — Pipeline stages, fields, automations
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

interface PricingStrategy {
  model: string;               // e.g. "Per-seat SaaS"
  rationale: string;
  tiers: Array<{
    name: string;
    monthlyPrice: string;
    annualPrice: string;
    annualDiscount: string;
    targetCustomer: string;
    features: string[];
    limits: Record<string, string>;  // e.g. { "seats": "up to 5" }
    highlighted: boolean;
    cta: string;
  }>;
  freeTrialStrategy: {
    offerTrial: boolean;
    durationDays: number;
    creditCard: boolean;
    trialFeatures: string;
  };
  discountPolicy: {
    annual: string;
    nonprofit: string;
    startup: string;
    enterprise: string;
  };
  expansionRevenue: string[];  // How to grow revenue per account
  competitivePricing: Array<{
    competitor: string;
    theirPrice: string;
    ourPosition: string;
  }>;
}

interface SalesPlaybook {
  qualificationFramework: {
    name: string;              // e.g. "MEDDIC" or custom
    criteria: Array<{ label: string; question: string; greenFlag: string; redFlag: string }>;
    disqualifiers: string[];
  };
  discoveryQuestions: Array<{
    category: string;
    questions: string[];
    idealAnswers: string;
  }>;
  demoScript: {
    opening: string;
    agenda: string[];
    keyDemoMoments: Array<{ moment: string; what: string; why: string }>;
    closingQuestion: string;
  };
  closingTechniques: Array<{ technique: string; when: string; script: string }>;
  dealStages: Array<{
    stage: string;
    definition: string;
    exitCriteria: string;
    typicalDuration: string;
  }>;
}

interface OutreachSequences {
  sequences: Array<{
    name: string;
    target: string;
    touchpoints: Array<{
      day: number;
      channel: "email" | "linkedin" | "phone" | "video";
      subject?: string;
      message: string;
      purpose: string;
    }>;
    notes: string;
  }>;
}

interface ObjectionHandling {
  objections: Array<{
    objection: string;
    category: "price" | "timing" | "competition" | "authority" | "need" | "trust";
    rootCause: string;
    response: string;
    proofPoint: string;
    followUpQuestion: string;
  }>;
}

interface SalesCollateral {
  onePager: {
    title: string;
    headline: string;
    problemSection: string;
    solutionSection: string;
    proofPoints: string[];
    featuresTable: Array<{ feature: string; benefit: string }>;
    callToAction: string;
    contactInfo: string;
  };
  roiCalculator: {
    inputs: Array<{ label: string; unit: string; example: string }>;
    calculations: Array<{ label: string; formula: string }>;
    outputMetrics: Array<{ label: string; format: string }>;
  };
  caseStudyTemplate: {
    sections: Array<{ section: string; questions: string[] }>;
  };
}

interface CRMSetup {
  pipelineStages: Array<{
    stage: string;
    probability: number;
    definition: string;
    requiredFields: string[];
    automations: string[];
    exitCriteria?: string;
  }>;
  leadFields: Array<{ field: string; type: string; purpose: string }>;
  scoringModel: Array<{ signal: string; points: number; reason: string }>;
  reportingCadence: Array<{ report: string; frequency: string; audience: string; metrics: string[] }>;
}

// ─── Agent ──────────────────────────────────────────────────

export class SalesAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.SALES, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const gtm = buildGTMContext(context.prd!, context.product.name);
    return `You are the Sales Agent in an autonomous software factory. You build practical sales systems that close deals.

## Product: ${context.product.name}
${context.product.description}

## ICP (Ideal Customer Profile)
Segment: ${gtm.icp.segment}
Titles: ${gtm.icp.jobTitles.join(", ")}
Company size: ${gtm.icp.companySize}
Budget: ${gtm.icp.budget}
Pain points: ${gtm.icp.painPoints.join("; ")}
Common objections: ${gtm.icp.objections.join("; ")}

## Competitive Positioning
${gtm.positioning.fullStatement}
Our advantages: ${context.prd?.marketContext.differentiators.join("; ")}
Primary competitor: ${context.prd?.marketContext.topCompetitors[0]}

## Sales Principles
- Qualify early — time is the scarcest resource in sales
- Discovery before demo — understand pain before showing product
- Champions close deals — find the internal champion, arm them with tools
- Objections are buying signals — address them, don't avoid them
- Specificity wins — generic pitches lose, personalized ones close
- Price is rarely the real objection — uncover what's underneath`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd } = context;

    if (!prd) {
      return { success: false, output: {}, error: "PRD is required for sales strategy." };
    }

    await this.log(product.id, "info", "Sales Agent starting...");

    try {
      // ── Phase 1: GTM context ───────────────────────────────
      await this.log(product.id, "info", "Phase 1: Building GTM context...");
      const gtm = buildGTMContext(prd, product.name);

      // ── Phase 2: Pricing strategy ──────────────────────────
      await this.log(product.id, "info", "Phase 2: Designing pricing strategy...");
      const pricing = await this.designPricing(gtm, context);

      // ── Phase 3: Sales playbook ────────────────────────────
      await this.log(product.id, "info", "Phase 3: Writing sales playbook...");
      const playbook = await this.writeSalesPlaybook(gtm, context);

      // ── Phase 4: Outreach sequences ────────────────────────
      await this.log(product.id, "info", "Phase 4: Writing outreach sequences...");
      const outreach = await this.writeOutreachSequences(gtm, context);

      // ── Phase 5: Objection handling ────────────────────────
      await this.log(product.id, "info", "Phase 5: Building objection handling guide...");
      const objections = await this.buildObjectionHandling(gtm, context);

      // ── Phase 6: Sales collateral ──────────────────────────
      await this.log(product.id, "info", "Phase 6: Creating sales collateral...");
      const collateral = await this.createSalesCollateral(gtm, context);

      // ── Phase 7: CRM setup ────────────────────────────────
      await this.log(product.id, "info", "Phase 7: Designing CRM setup...");
      const crm = await this.designCRMSetup(gtm, context);

      await this.log(product.id, "info", "Sales Agent complete ✓", {
        pricingTiers: pricing.tiers.length,
        outreachSequences: outreach.sequences.length,
        objections: objections.objections.length,
        dealStages: playbook.dealStages.length,
      });

      return {
        success: true,
        output: {
          pricingModel: pricing.model,
          pricingTiers: pricing.tiers.length,
          hasFreeTriall: pricing.freeTrialStrategy.offerTrial,
          outreachSequences: outreach.sequences.length,
          objectionsCovered: objections.objections.length,
          dealStages: playbook.dealStages.length,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.SALES_PLAYBOOK,
            `Sales Playbook — ${product.name}`,
            this.formatSalesPlaybook(gtm, pricing, playbook, objections, context),
            { type: "sales_playbook" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.SALES_PLAYBOOK,
            `Outreach Sequences — ${product.name}`,
            this.formatOutreachArtifact(outreach, product.name),
            { type: "outreach" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.SALES_PLAYBOOK,
            `Sales Collateral — ${product.name}`,
            this.formatCollateralArtifact(collateral, product.name),
            { type: "collateral" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.SALES_PLAYBOOK,
            `CRM & Pipeline Setup — ${product.name}`,
            this.formatCRMArtifact(crm, product.name),
            { type: "crm_setup" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Pricing Model",
            `ICP budget: ${gtm.icp.budget}, competitors: ${prd.marketContext.topCompetitors.join(", ")}`,
            `${pricing.model} — ${pricing.tiers.length} tiers`,
            pricing.rationale,
            ["Usage-based (considered)", "Flat monthly (considered)", "Freemium (considered)"]
          ),
          this.buildDecision(
            product.id,
            "Free Trial Strategy",
            `ICP buying behavior: ${gtm.icp.companySize}`,
            pricing.freeTrialStrategy.offerTrial
              ? `${pricing.freeTrialStrategy.durationDays}-day trial, ${pricing.freeTrialStrategy.creditCard ? "credit card required" : "no credit card required"}`
              : "No free trial — demo-led sales motion",
            pricing.freeTrialStrategy.offerTrial
              ? "Self-serve trial reduces friction for SMB buyers and shortens sales cycles"
              : "Enterprise buyers prefer guided demos over self-serve trials",
            []
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Sales Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 2: Pricing ────────────────────────────────────

  private async designPricing(gtm: GTMContext, context: ProductContext): Promise<PricingStrategy> {
    const prompt = `Design the pricing strategy for ${context.product.name}.

ICP budget range: ${gtm.icp.budget}
ICP company size: ${gtm.icp.companySize}
Launch tier: ${gtm.launchTier}
Competitors: ${context.prd!.marketContext.topCompetitors.join(", ")}
Key differentiators: ${context.prd!.marketContext.differentiators.join("; ")}
Core features: ${context.prd!.coreFeatures.filter((f) => f.priority === "must_have").map((f) => f.title).join(", ")}

Design pricing that:
- Anchors on value, not cost
- Creates a clear upgrade path
- Has a compelling free or entry tier for PLG
- Positions against competitors without mentioning their prices directly

Return JSON:
{
  "model": "Pricing model name e.g. 'Per-seat SaaS' or 'Usage-based' or 'Flat-rate'",
  "rationale": "2-3 sentences explaining why this model fits this product and customer",
  "tiers": [
    {
      "name": "Tier name",
      "monthlyPrice": "$X/mo billed monthly",
      "annualPrice": "$X/mo billed annually",
      "annualDiscount": "XX% off",
      "targetCustomer": "Who this tier is for",
      "features": ["Feature included"],
      "limits": { "key": "value e.g. 'seats: up to 5'" },
      "highlighted": false,
      "cta": "CTA button text"
    }
  ],
  "freeTrialStrategy": {
    "offerTrial": true,
    "durationDays": 14,
    "creditCard": false,
    "trialFeatures": "What's included in the trial"
  },
  "discountPolicy": {
    "annual": "20% off for annual commitment",
    "nonprofit": "30% off for registered nonprofits",
    "startup": "50% off for companies < 2 years old",
    "enterprise": "Custom pricing on request"
  },
  "expansionRevenue": ["How to grow revenue per account over time"],
  "competitivePricing": [
    { "competitor": "name", "theirPrice": "approximate", "ourPosition": "how we compare" }
  ]
}`;

    return this.thinkJSON<PricingStrategy>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 3: Sales playbook ──────────────────────────────

  private async writeSalesPlaybook(gtm: GTMContext, context: ProductContext): Promise<SalesPlaybook> {
    const prompt = `Write the sales playbook for ${context.product.name}.

ICP: ${gtm.icp.segment} — ${gtm.icp.jobTitles.join(", ")}
Pain points: ${gtm.icp.painPoints.join("; ")}
Key objections: ${gtm.icp.objections.join("; ")}
Launch tier: ${gtm.launchTier}

Return JSON:
{
  "qualificationFramework": {
    "name": "Framework name",
    "criteria": [
      {
        "label": "Criterion name",
        "question": "Discovery question to uncover this",
        "greenFlag": "Answer that indicates good fit",
        "redFlag": "Answer that indicates poor fit or risk"
      }
    ],
    "disqualifiers": ["Hard disqualifier — stop pursuing if true"]
  },
  "discoveryQuestions": [
    {
      "category": "Question category",
      "questions": ["Open-ended discovery question"],
      "idealAnswers": "What a qualified prospect sounds like here"
    }
  ],
  "demoScript": {
    "opening": "How to open the demo call (first 2 minutes)",
    "agenda": ["Agenda item"],
    "keyDemoMoments": [
      {
        "moment": "Moment name e.g. 'The Aha Moment'",
        "what": "What to show/say",
        "why": "Why this lands"
      }
    ],
    "closingQuestion": "The question to ask at end of demo to advance the deal"
  },
  "closingTechniques": [
    {
      "technique": "Technique name",
      "when": "When to use this technique",
      "script": "Exact words to say"
    }
  ],
  "dealStages": [
    {
      "stage": "Stage name",
      "definition": "What it means to be in this stage",
      "exitCriteria": "What must happen to move to next stage",
      "typicalDuration": "e.g. '1-3 days'"
    }
  ]
}`;

    return this.thinkJSON<SalesPlaybook>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 4: Outreach sequences ─────────────────────────

  private async writeOutreachSequences(gtm: GTMContext, context: ProductContext): Promise<OutreachSequences> {
    const prompt = `Write outbound outreach sequences for ${context.product.name}.

ICP job titles: ${gtm.icp.jobTitles.join(", ")}
Pain points: ${gtm.icp.painPoints.join("; ")}
Value prop: ${gtm.valueProposition}
Differentiator: ${context.prd!.marketContext.differentiators[0]}

Write 3 sequences: cold outreach (7 touchpoints over 3 weeks), inbound follow-up (4 touchpoints over 1 week), and lost deal re-engage (3 touchpoints over 6 weeks).

Return JSON:
{
  "sequences": [
    {
      "name": "Sequence name",
      "target": "Who receives this sequence",
      "touchpoints": [
        {
          "day": 0,
          "channel": "email|linkedin|phone|video",
          "subject": "Email subject if applicable",
          "message": "Full message text. Personalization tokens: {{first_name}}, {{company}}, {{pain_point}}. Max 150 words for cold email. Be specific, not generic.",
          "purpose": "What this touchpoint achieves"
        }
      ],
      "notes": "Key notes for the rep executing this sequence"
    }
  ]
}`;

    return this.thinkJSON<OutreachSequences>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 5: Objection handling ─────────────────────────

  private async buildObjectionHandling(gtm: GTMContext, context: ProductContext): Promise<ObjectionHandling> {
    const prompt = `Build a comprehensive objection handling guide for ${context.product.name}.

Common objections: ${gtm.icp.objections.join("; ")}
Key differentiators: ${context.prd!.marketContext.differentiators.join("; ")}
Competitors: ${context.prd!.marketContext.topCompetitors.join(", ")}

Return JSON with top 10 objections:
{
  "objections": [
    {
      "objection": "Exact words the prospect uses",
      "category": "price|timing|competition|authority|need|trust",
      "rootCause": "What they're really saying underneath",
      "response": "Your response — empathize first, then reframe. 3-5 sentences. Give them a reason to reconsider.",
      "proofPoint": "Specific evidence or example that supports your response",
      "followUpQuestion": "Question to ask after your response to advance the conversation"
    }
  ]
}`;

    return this.thinkJSON<ObjectionHandling>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 6: Sales collateral ────────────────────────────

  private async createSalesCollateral(gtm: GTMContext, context: ProductContext): Promise<SalesCollateral> {
    const prompt = `Create sales collateral templates for ${context.product.name}.

Value prop: ${gtm.valueProposition}
Features: ${context.prd!.coreFeatures.filter((f) => f.priority === "must_have").map((f) => f.title).join(", ")}
ICP: ${gtm.icp.segment}

Return JSON:
{
  "onePager": {
    "title": "Document title",
    "headline": "One-sentence value statement",
    "problemSection": "2-3 sentences describing the problem",
    "solutionSection": "2-3 sentences describing our solution",
    "proofPoints": ["Specific proof point with numbers"],
    "featuresTable": [{ "feature": "Feature name", "benefit": "Business benefit" }],
    "callToAction": "CTA text",
    "contactInfo": "{{sales_rep_name}} | {{email}} | {{phone}}"
  },
  "roiCalculator": {
    "inputs": [
      { "label": "Input label", "unit": "hours/month or $/year", "example": "Example value" }
    ],
    "calculations": [
      { "label": "Calculation label", "formula": "Formula description using input labels" }
    ],
    "outputMetrics": [
      { "label": "ROI metric", "format": "$X or X%" }
    ]
  },
  "caseStudyTemplate": {
    "sections": [
      { "section": "Section name", "questions": ["Question to answer in this section"] }
    ]
  }
}`;

    return this.thinkJSON<SalesCollateral>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 7: CRM setup ───────────────────────────────────

  private async designCRMSetup(gtm: GTMContext, context: ProductContext): Promise<CRMSetup> {
    const prompt = `Design the CRM and pipeline setup for ${context.product.name}.

Sales motion: ${gtm.launchTier === "enterprise" ? "outbound enterprise" : gtm.launchTier === "growth" ? "sales-assisted PLG" : "product-led with sales overlay"}
ICP: ${gtm.icp.segment}

Return JSON:
{
  "pipelineStages": [
    {
      "stage": "Stage name",
      "probability": 10,
      "definition": "What it means to be here",
      "requiredFields": ["Field that must be filled in CRM"],
      "automations": ["Automation to trigger when deal enters this stage"]
    }
  ],
  "leadFields": [
    { "field": "Field name", "type": "text|number|dropdown|date|boolean", "purpose": "Why we track this" }
  ],
  "scoringModel": [
    { "signal": "Lead signal", "points": 10, "reason": "Why this signal matters" }
  ],
  "reportingCadence": [
    {
      "report": "Report name",
      "frequency": "Daily|Weekly|Monthly",
      "audience": "Who receives it",
      "metrics": ["Metrics included"]
    }
  ]
}`;

    return this.thinkJSON<CRMSetup>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Artifact formatters ─────────────────────────────────

  private formatSalesPlaybook(
    gtm: GTMContext,
    pricing: PricingStrategy,
    playbook: SalesPlaybook,
    objections: ObjectionHandling,
    context: ProductContext
  ): string {
    return `# Sales Playbook — ${context.product.name}

## Product Summary
${context.product.description}

**Positioning**: ${gtm.positioning.fullStatement}
**ICP**: ${gtm.icp.segment} — ${gtm.icp.jobTitles.join(", ")}
**Budget**: ${gtm.icp.budget}

---

## Pricing

**Model**: ${pricing.model}
${pricing.rationale}

${pricing.tiers.map((t) => `### ${t.highlighted ? "⭐ " : ""}${t.name}
- Monthly: **${t.monthlyPrice}** | Annual: **${t.annualPrice}** (${t.annualDiscount})
- For: ${t.targetCustomer}
- Limits: ${Object.entries(t.limits).map(([k, v]) => `${k}: ${v}`).join(", ")}
- Includes: ${t.features.slice(0, 4).join(", ")}
- CTA: **${t.cta}**`).join("\n\n")}

**Free Trial**: ${pricing.freeTrialStrategy.offerTrial
  ? `${pricing.freeTrialStrategy.durationDays} days, ${pricing.freeTrialStrategy.creditCard ? "credit card required" : "no credit card"} — ${pricing.freeTrialStrategy.trialFeatures}`
  : "No free trial"}

**Discount Policy**:
- Annual: ${pricing.discountPolicy.annual}
- Nonprofits: ${pricing.discountPolicy.nonprofit}
- Startups: ${pricing.discountPolicy.startup}
- Enterprise: ${pricing.discountPolicy.enterprise}

---

## Qualification Framework: ${playbook.qualificationFramework.name}

${playbook.qualificationFramework.criteria.map((c) => `### ${c.label}
**Ask**: "${c.question}"
✅ Green flag: ${c.greenFlag}
🚩 Red flag: ${c.redFlag}`).join("\n\n")}

**Hard disqualifiers** — stop pursuing if:
${playbook.qualificationFramework.disqualifiers.map((d) => `- ${d}`).join("\n")}

---

## Discovery Questions

${playbook.discoveryQuestions.map((cat) => `### ${cat.category}
${cat.questions.map((q) => `- "${q}"`).join("\n")}
*Ideal answer: ${cat.idealAnswers}*`).join("\n\n")}

---

## Demo Script

**Opening**: ${playbook.demoScript.opening}

**Agenda**:
${playbook.demoScript.agenda.map((a, i) => `${i + 1}. ${a}`).join("\n")}

**Key moments**:
${playbook.demoScript.keyDemoMoments.map((m) => `#### ${m.moment}
- What: ${m.what}
- Why it lands: ${m.why}`).join("\n\n")}

**Closing question**: "${playbook.demoScript.closingQuestion}"

---

## Closing Techniques

${playbook.closingTechniques.map((t) => `### ${t.technique}
*When*: ${t.when}
*Script*: "${t.script}"`).join("\n\n")}

---

## Deal Stages

| Stage | Definition | Exit Criteria | Typical Duration |
|-------|-----------|---------------|-----------------|
${playbook.dealStages.map((s) => `| **${s.stage}** | ${s.definition} | ${s.exitCriteria} | ${s.typicalDuration} |`).join("\n")}

---

## Objection Handling Guide

${objections.objections.map((o) => `### "${o.objection}"
**Category**: ${o.category} | **Root cause**: ${o.rootCause}

**Response**:
${o.response}

**Proof point**: ${o.proofPoint}
**Follow-up**: "${o.followUpQuestion}"`).join("\n\n---\n\n")}

---
*Generated by Sales Agent — Autonomous Software Factory*`;
  }

  private formatOutreachArtifact(outreach: OutreachSequences, productName: string): string {
    return `# Outreach Sequences — ${productName}

${outreach.sequences.map((seq) => `## ${seq.name}
**Target**: ${seq.target}
*${seq.notes}*

${seq.touchpoints.map((tp) => `### Day ${tp.day} — ${tp.channel.toUpperCase()}
${tp.subject ? `**Subject**: ${tp.subject}\n` : ""}**Purpose**: ${tp.purpose}

${tp.message}`).join("\n\n---\n\n")}`).join("\n\n═══════════════════════════════════\n\n")}

---
*Generated by Sales Agent — Autonomous Software Factory*`;
  }

  private formatCollateralArtifact(collateral: SalesCollateral, productName: string): string {
    return `# Sales Collateral — ${productName}

## One-Pager Template

### ${collateral.onePager.title}
**${collateral.onePager.headline}**

**The Problem**
${collateral.onePager.problemSection}

**The Solution**
${collateral.onePager.solutionSection}

**Why It Works**
${collateral.onePager.proofPoints.map((p) => `- ${p}`).join("\n")}

**Key Capabilities**
| Feature | Business Benefit |
|---------|-----------------|
${collateral.onePager.featuresTable.map((f) => `| ${f.feature} | ${f.benefit} |`).join("\n")}

**${collateral.onePager.callToAction}**
${collateral.onePager.contactInfo}

---

## ROI Calculator Template

### Inputs
${collateral.roiCalculator.inputs.map((i) => `- **${i.label}** (${i.unit}) — e.g. ${i.example}`).join("\n")}

### Calculations
${collateral.roiCalculator.calculations.map((c) => `- **${c.label}**: ${c.formula}`).join("\n")}

### Output Metrics
${collateral.roiCalculator.outputMetrics.map((o) => `- **${o.label}**: formatted as ${o.format}`).join("\n")}

---

## Case Study Template

${collateral.caseStudyTemplate.sections.map((s) => `### ${s.section}
${s.questions.map((q) => `- ${q}`).join("\n")}`).join("\n\n")}

---
*Generated by Sales Agent — Autonomous Software Factory*`;
  }

  private formatCRMArtifact(crm: CRMSetup, productName: string): string {
    return `# CRM & Pipeline Setup — ${productName}

## Pipeline Stages

${crm.pipelineStages.map((s) => `### ${s.stage} (${s.probability}% probability)
**Definition**: ${s.definition}
**Exit criteria**: ${s.exitCriteria}
**Required fields**: ${s.requiredFields.join(", ")}
**Automations**:
${s.automations.map((a) => `- ${a}`).join("\n")}`).join("\n\n")}

---

## Lead Fields

| Field | Type | Purpose |
|-------|------|---------|
${crm.leadFields.map((f) => `| ${f.field} | ${f.type} | ${f.purpose} |`).join("\n")}

---

## Lead Scoring Model

| Signal | Points | Reason |
|--------|--------|--------|
${crm.scoringModel.map((s) => `| ${s.signal} | +${s.points} | ${s.reason} |`).join("\n")}

---

## Reporting Cadence

${crm.reportingCadence.map((r) => `### ${r.report} (${r.frequency})
**Audience**: ${r.audience}
**Metrics**: ${r.metrics.join(", ")}`).join("\n\n")}

---
*Generated by Sales Agent — Autonomous Software Factory*`;
  }
}
