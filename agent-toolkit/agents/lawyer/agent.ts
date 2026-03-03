// ============================================================
// AUTONOMOUS FACTORY — Lawyer Agent
//
// Performs a legal risk assessment of the product and produces:
// required legal documents list, privacy/compliance checklist,
// IP protection strategy, key contract templates (terms of
// service, privacy policy, employment, NDAs), and a legal
// calendar with deadlines.
//
// Every output carries a mandatory disclaimer — this agent
// provides informational guidance only. It explicitly flags
// situations requiring a real attorney.
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
  LegalReview,
  LegalFinding,
  LegalDocument,
  ComplianceItem,
  LegalCategory,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";

// ─── LLM output shapes ──────────────────────────────────────

interface RiskAssessment {
  overallRisk: "low" | "medium" | "high" | "critical";
  riskSummary: string;
  findings: Array<{
    id: string;
    severity: "info" | "warning" | "required" | "blocking";
    category: LegalCategory;
    title: string;
    description: string;
    recommendation: string;
    deadline?: string;
  }>;
}

interface RequiredDocuments {
  documents: Array<{
    name: string;
    type: LegalCategory;
    description: string;
    priority: "required_before_launch" | "required_within_90_days" | "recommended";
    keyProvisions: string[];
    diyRisk: "low" | "medium" | "high";   // Risk of using a template without a lawyer
    estimatedLegalCost: string;
  }>;
}

interface PrivacyComplianceAssessment {
  dataCollected: string[];             // Types of personal data the product handles
  applicableRegulations: Array<{
    regulation: string;
    applies: boolean;
    reason: string;
    keyRequirements: string[];
    deadline: string;
  }>;
  privacyByDesign: string[];           // Architectural recommendations
  dataRetentionPolicy: string;
  breachResponsePlan: string[];
}

interface IPStrategy {
  trademarks: Array<{
    asset: string;
    recommendation: string;
    urgency: string;
    estimatedCost: string;
  }>;
  copyrights: string[];
  patents: { applicable: boolean; rationale: string; recommendation: string };
  tradeSecrets: string[];
  openSourceRisks: Array<{ dependency: string; license: string; risk: string; action: string }>;
}

interface ContractTemplates {
  contracts: Array<{
    name: string;
    purpose: string;
    keyTerms: string[];
    redFlags: string[];         // What to watch for when reviewing
    template: string;           // Abbreviated template / outline
  }>;
}

interface LegalCalendar {
  items: Array<{
    deadline: string;
    action: string;
    description: string;
    consequence: string;
    requiresAttorney: boolean;
  }>;
}

// ─── Pure-logic: risk signals ────────────────────────────────

function detectPrivacySignals(context: ProductContext): string[] {
  const signals: string[] = [];
  const text = [
    context.prd?.problemStatement ?? "",
    context.prd?.proposedSolution ?? "",
    ...(context.prd?.coreFeatures.map((f) => f.description) ?? []),
  ].join(" ").toLowerCase();

  if (/user|account|login|auth|profile/.test(text)) signals.push("User accounts — PII collection");
  if (/email|contact|message/.test(text)) signals.push("Email/contact data");
  if (/payment|billing|credit.?card|stripe/.test(text)) signals.push("Payment data — PCI DSS");
  if (/health|medical|wellness/.test(text)) signals.push("Health data — HIPAA");
  if (/child|minor|student|school/.test(text)) signals.push("Children's data — COPPA");
  if (/location|gps|geoloc/.test(text)) signals.push("Location data");
  if (/analytics|tracking|cookie/.test(text)) signals.push("Analytics/tracking — GDPR/CCPA");

  return signals;
}

function detectIPRisks(context: ProductContext): string[] {
  const risks: string[] = [];
  const thirdParty = context.architecture?.techStack.thirdParty ?? [];
  const stack = [...(context.architecture?.techStack.backend ?? []), ...(context.architecture?.techStack.frontend ?? [])];

  // GPL-licensed dependencies are a common trap
  const gplLikely = stack.filter((t) => /wordpress|drupal|copyleft/i.test(t));
  if (gplLikely.length > 0) risks.push(`Possible GPL dependency: ${gplLikely.join(", ")}`);

  return risks;
}

// ─── Agent ──────────────────────────────────────────────────

export class LawyerAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.LAWYER, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const privacySignals = detectPrivacySignals(context);
    return `You are the Lawyer Agent in an autonomous software factory. You perform legal risk analysis and produce compliance guidance.

## Product: ${context.product.name}
${context.product.description}

## Business Context
Market: ${context.prd?.marketContext.targetMarket}
Users: ${context.prd?.targetUsers.join(", ")}
Stack: ${context.architecture?.techStack.backend.join(", ") ?? "N/A"}
Third-party: ${context.architecture?.techStack.thirdParty.join(", ") ?? "none"}

## Privacy Risk Signals Detected
${privacySignals.length > 0 ? privacySignals.map((s) => `- ${s}`).join("\n") : "- No obvious high-risk data types detected"}

## Legal Analysis Principles
- Flag BLOCKING issues first (things that could shut down the business)
- Prioritize required-before-launch vs nice-to-have
- Be specific about which regulations apply and WHY
- Acknowledge jurisdictional complexity — US + EU is the baseline
- IP protection is often neglected at early stage — flag it explicitly
- Employment law and contractor classification is a landmine for startups
- Data privacy is not optional — GDPR/CCPA fines are existential for small companies

## CRITICAL DISCLAIMER
You provide informational guidance to help founders understand their legal obligations.
You are NOT a licensed attorney.
EVERY output MUST include a prominent disclaimer that professional legal advice is required.
Flag situations requiring immediate attorney engagement with [ATTORNEY REQUIRED].`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd } = context;
    if (!prd) {
      return { success: false, output: {}, error: "PRD required for legal review." };
    }

    await this.log(product.id, "info", "Lawyer Agent starting...");

    try {
      await this.log(product.id, "info", "Phase 1: Risk assessment...");
      const risks = await this.assessRisks(context);

      await this.log(product.id, "info", "Phase 2: Required documents...");
      const docs = await this.identifyRequiredDocuments(context);

      await this.log(product.id, "info", "Phase 3: Privacy compliance...");
      const privacy = await this.assessPrivacyCompliance(context);

      await this.log(product.id, "info", "Phase 4: IP strategy...");
      const ip = await this.buildIPStrategy(context);

      await this.log(product.id, "info", "Phase 5: Contract templates...");
      const contracts = await this.generateContractOutlines(context);

      await this.log(product.id, "info", "Phase 6: Legal calendar...");
      const calendar = await this.buildLegalCalendar(risks, docs, context);

      // Build the structured LegalReview object
      const legalReview: LegalReview = {
        productId: product.id,
        version: 1,
        riskLevel: risks.overallRisk,
        jurisdiction: "United States (primary) + EU (if international users)",
        findings: risks.findings.map((f): LegalFinding => ({ ...f })),
        requiredDocuments: docs.documents.map((d): LegalDocument => ({
          name: d.name, type: d.type, description: d.description, priority: d.priority, template: d.keyProvisions.join("; "),
        })),
        complianceChecklist: privacy.applicableRegulations.map((r): ComplianceItem => ({
          regulation: r.regulation,
          applies: r.applies,
          reason: r.reason,
          requirements: r.keyRequirements,
          status: r.applies ? "non_compliant" : "not_applicable",
        })),
        recommendations: risks.findings.filter((f) => f.severity === "blocking" || f.severity === "required").map((f) => f.recommendation),
        disclaimer: "This legal review is informational only and does not constitute legal advice. Consult a licensed attorney.",
        createdAt: new Date(),
      };

      const blockingIssues = risks.findings.filter((f) => f.severity === "blocking").length;
      const requiredItems = docs.documents.filter((d) => d.priority === "required_before_launch").length;

      await this.log(product.id, "info", "Lawyer Agent complete ✓", {
        riskLevel: risks.overallRisk,
        blockingIssues,
        requiredDocs: requiredItems,
        complianceItems: privacy.applicableRegulations.length,
      });

      return {
        success: true,
        output: {
          riskLevel: risks.overallRisk,
          blockingIssues,
          requiredDocuments: requiredItems,
          complianceRegulations: privacy.applicableRegulations.filter((r) => r.applies).length,
          ipItems: ip.trademarks.length,
          contractTemplates: contracts.contracts.length,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.LEGAL_REVIEW,
            `Legal Risk Review — ${product.name}`,
            this.formatLegalReport(risks, docs, privacy, ip, contracts, calendar, product.name),
            { type: "legal_review", riskLevel: risks.overallRisk, blockingIssues }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.LEGAL_REVIEW,
            `Contract Templates — ${product.name}`,
            this.formatContractTemplates(contracts, product.name),
            { type: "contract_templates" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Legal Risk Classification",
            `Privacy signals: ${detectPrivacySignals(context).length}, blocking issues: ${blockingIssues}`,
            `${risks.overallRisk.toUpperCase()} risk — ${risks.riskSummary}`,
            `${blockingIssues} blocking issues must be resolved before launch. ${requiredItems} documents required.`,
            []
          ),
        ],
      };
    } catch (e) {
      await this.log(product.id, "error", "Lawyer Agent failed", { error: String(e) });
      return { success: false, output: {}, error: String(e) };
    }
  }

  private async assessRisks(ctx: ProductContext): Promise<RiskAssessment> {
    const privacySignals = detectPrivacySignals(ctx);
    return this.thinkJSON<RiskAssessment>(this.getSystemPrompt(ctx), `Perform a legal risk assessment for ${ctx.product.name}.

Privacy/data signals detected: ${privacySignals.join(", ") || "none obvious"}
Target users: ${ctx.prd!.targetUsers.join(", ")}
Market: ${ctx.prd!.marketContext.targetMarket}
Third-party services: ${ctx.architecture?.techStack.thirdParty.join(", ") ?? "none"}

Assess risks across: data privacy (GDPR/CCPA), consumer protection, IP ownership, employment/contractor, SaaS-specific (liability limits, indemnification), payment processing, international compliance.

Use severity: "blocking" = stops launch, "required" = must fix soon, "warning" = address in 90 days, "info" = be aware.

Return JSON:
{
  "overallRisk": "medium",
  "riskSummary": "2-3 sentence summary",
  "findings": [
    {
      "id": "legal-001",
      "severity": "required",
      "category": "privacy",
      "title": "Finding title",
      "description": "Detailed description of the issue",
      "recommendation": "Specific action to take",
      "deadline": "Before launch"
    }
  ]
}`, ctx);
  }

  private async identifyRequiredDocuments(ctx: ProductContext): Promise<RequiredDocuments> {
    const privacySignals = detectPrivacySignals(ctx);
    return this.thinkJSON<RequiredDocuments>(this.getSystemPrompt(ctx), `Identify all legal documents needed for ${ctx.product.name}.

Privacy signals: ${privacySignals.join(", ")}
Has payments: ${privacySignals.some((s) => s.includes("Payment")) ? "yes" : "unclear"}
B2B or B2C: ${ctx.prd!.marketContext.targetMarket.toLowerCase().includes("enterprise") || ctx.prd!.marketContext.targetMarket.toLowerCase().includes("b2b") ? "B2B" : "B2C or both"}
Employees planned: yes

List all documents: Terms of Service, Privacy Policy, Cookie Policy, Data Processing Agreement (if B2B), SaaS Subscription Agreement, NDA, Employee IP Assignment, Contractor Agreement, Acceptable Use Policy, EULA if applicable.

Return JSON:
{
  "documents": [
    {
      "name": "Privacy Policy",
      "type": "privacy",
      "description": "Required disclosure of data practices",
      "priority": "required_before_launch",
      "keyProvisions": ["Data collected", "How data is used", "Third-party sharing", "User rights", "Contact info"],
      "diyRisk": "medium",
      "estimatedLegalCost": "$500-$2,000 for attorney-drafted"
    }
  ]
}`, ctx);
  }

  private async assessPrivacyCompliance(ctx: ProductContext): Promise<PrivacyComplianceAssessment> {
    const privacySignals = detectPrivacySignals(ctx);
    return this.thinkJSON<PrivacyComplianceAssessment>(this.getSystemPrompt(ctx), `Assess privacy compliance requirements for ${ctx.product.name}.

Data signals: ${privacySignals.join(", ")}
Target market: ${ctx.prd!.marketContext.targetMarket}
Stack: ${ctx.architecture?.techStack.thirdParty.join(", ") ?? "standard SaaS tools"}

Assess: GDPR (if any EU users), CCPA (if California users), COPPA (if children possible), HIPAA (if health data), PCI DSS (if payments), SOC 2 (for enterprise customers).

Return JSON:
{
  "dataCollected": ["Personal email addresses", "Payment information"],
  "applicableRegulations": [
    {
      "regulation": "GDPR",
      "applies": true,
      "reason": "Product available to EU users",
      "keyRequirements": ["Lawful basis for processing", "Right to be forgotten", "Data breach notification within 72 hours"],
      "deadline": "Before EU user acquisition"
    }
  ],
  "privacyByDesign": ["Architectural recommendation"],
  "dataRetentionPolicy": "Recommended retention periods",
  "breachResponsePlan": ["Step 1: ..."]
}`, ctx);
  }

  private async buildIPStrategy(ctx: ProductContext): Promise<IPStrategy> {
    const ipRisks = detectIPRisks(ctx);
    return this.thinkJSON<IPStrategy>(this.getSystemPrompt(ctx), `Build an IP protection strategy for ${ctx.product.name}.

Open source risks detected: ${ipRisks.join(", ") || "none obvious"}
Stack: ${ctx.architecture?.techStack.backend.join(", ")} / ${ctx.architecture?.techStack.frontend.join(", ") ?? "N/A"}
Third-party: ${ctx.architecture?.techStack.thirdParty.join(", ") ?? "none"}

Cover: trademark registration (product name, logo), copyright (code, content), patent applicability, trade secrets, open source license compliance.

Return JSON:
{
  "trademarks": [
    { "asset": "Product name", "recommendation": "File USPTO trademark application", "urgency": "Within 30 days of launch", "estimatedCost": "$250-$400 per class" }
  ],
  "copyrights": ["Copyright notice on codebase: © 2024 ${ctx.product.name}", "..."],
  "patents": { "applicable": false, "rationale": "...", "recommendation": "..." },
  "tradeSecrets": ["Algorithm for X", "Customer list"],
  "openSourceRisks": [
    { "dependency": "package-name", "license": "MIT", "risk": "low", "action": "No action required — permissive license" }
  ]
}`, ctx);
  }

  private async generateContractOutlines(ctx: ProductContext): Promise<ContractTemplates> {
    return this.thinkJSON<ContractTemplates>(this.getSystemPrompt(ctx), `Generate contract outlines for ${ctx.product.name}.

Business type: SaaS / ${ctx.prd!.marketContext.targetMarket}
Has employees: yes
B2B: ${ctx.prd!.marketContext.goToMarketSummary.toLowerCase().includes("enterprise") || ctx.prd!.marketContext.goToMarketSummary.toLowerCase().includes("sales")}

Generate abbreviated outlines (not full legal text) for:
1. Terms of Service / SaaS Subscription Agreement
2. Privacy Policy framework
3. NDA (mutual)
4. Employee IP Assignment Agreement
5. Independent Contractor Agreement

For each: purpose, 5-8 key terms to include, red flags to watch for.

Return JSON:
{
  "contracts": [
    {
      "name": "Terms of Service",
      "purpose": "Governs the relationship between the company and users",
      "keyTerms": ["Acceptance of terms", "Service description", "User obligations", "Payment terms", "Limitation of liability"],
      "redFlags": ["Unlimited liability clauses", "Missing arbitration clause"],
      "template": "## Terms of Service\\n\\n**1. Acceptance**\\n[User accepts by using the service]..."
    }
  ]
}`, ctx);
  }

  private async buildLegalCalendar(risks: RiskAssessment, docs: RequiredDocuments, ctx: ProductContext): Promise<LegalCalendar> {
    return this.thinkJSON<LegalCalendar>(this.getSystemPrompt(ctx), `Build a legal action calendar for ${ctx.product.name}.

Blocking issues: ${risks.findings.filter((f) => f.severity === "blocking").map((f) => f.title).join(", ") || "none"}
Required before launch: ${docs.documents.filter((d) => d.priority === "required_before_launch").map((d) => d.name).join(", ")}
Required within 90 days: ${docs.documents.filter((d) => d.priority === "required_within_90_days").map((d) => d.name).join(", ")}

Sequence the legal tasks: entity formation → IP filing → required documents → compliance implementation → ongoing obligations.

Return JSON:
{
  "items": [
    {
      "deadline": "Immediately (before any work begins)",
      "action": "IP Assignment Agreements",
      "description": "All founders and contributors sign IP assignment",
      "consequence": "Risk of losing IP rights to founders who leave",
      "requiresAttorney": true
    }
  ]
}`, ctx);
  }

  private formatLegalReport(
    risks: RiskAssessment,
    docs: RequiredDocuments,
    privacy: PrivacyComplianceAssessment,
    ip: IPStrategy,
    contracts: ContractTemplates,
    calendar: LegalCalendar,
    productName: string
  ): string {
    const riskEmoji = { low: "🟢", medium: "🟡", high: "🟠", critical: "🔴" };
    const sevEmoji = { blocking: "🔴", required: "🟠", warning: "🟡", info: "ℹ️" };

    return `# Legal Risk Review — ${productName}

> ⚠️ **LEGAL DISCLAIMER**: This document is for informational purposes only and does not constitute legal advice. It was generated by an AI system and has not been reviewed by a licensed attorney. Laws vary by jurisdiction and change frequently. **Consult a licensed attorney before taking any action based on this document.**

---

## Overall Risk: ${riskEmoji[risks.overallRisk]} ${risks.overallRisk.toUpperCase()}

${risks.riskSummary}

---

## Findings

${risks.findings.map((f) => `### ${sevEmoji[f.severity]} ${f.title} \`${f.id}\`
**Severity**: ${f.severity.toUpperCase()} | **Category**: ${f.category}${f.deadline ? ` | **Deadline**: ${f.deadline}` : ""}

${f.description}

**Action**: ${f.recommendation}
`).join("\n")}

---

## Required Documents

| Document | Priority | DIY Risk | Est. Cost |
|----------|----------|----------|-----------|
${docs.documents.map((d) => `| **${d.name}** | ${d.priority.replace(/_/g, " ")} | ${d.diyRisk} | ${d.estimatedLegalCost} |`).join("\n")}

${docs.documents.filter((d) => d.priority === "required_before_launch").map((d) => `### ${d.name}
*${d.description}*

Key provisions:
${d.keyProvisions.map((p) => `- ${p}`).join("\n")}
`).join("\n")}

---

## Privacy & Data Compliance

**Personal data being collected**:
${privacy.dataCollected.map((d) => `- ${d}`).join("\n")}

### Applicable Regulations

${privacy.applicableRegulations.map((r) => `#### ${r.applies ? "✅" : "➖"} ${r.regulation}
**Applies**: ${r.applies ? "YES" : "NO"} — ${r.reason}
${r.applies ? `**Deadline**: ${r.deadline}\n\nRequirements:\n${r.keyRequirements.map((req) => `- ${req}`).join("\n")}` : ""}`).join("\n\n")}

### Privacy by Design Recommendations
${privacy.privacyByDesign.map((p) => `- ${p}`).join("\n")}

**Data retention**: ${privacy.dataRetentionPolicy}

### Breach Response Plan
${privacy.breachResponsePlan.map((s, i) => `${i + 1}. ${s}`).join("\n")}

---

## Intellectual Property Strategy

### Trademarks
${ip.trademarks.map((t) => `- **${t.asset}**: ${t.recommendation} (${t.urgency}) — ${t.estimatedCost}`).join("\n")}

### Copyright
${ip.copyrights.map((c) => `- ${c}`).join("\n")}

### Patents
${ip.patents.applicable ? `**Applicable**: ${ip.patents.rationale}\n**Recommendation**: ${ip.patents.recommendation}` : `**Not applicable at this stage**: ${ip.patents.rationale}`}

### Open Source License Compliance
${ip.openSourceRisks.length > 0
  ? `| Dependency | License | Risk | Action |\n|------------|---------|------|--------|\n${ip.openSourceRisks.map((r) => `| ${r.dependency} | ${r.license} | ${r.risk} | ${r.action} |`).join("\n")}`
  : "No specific open source risks identified."}

---

## Legal Action Calendar

| Timeline | Action | Attorney Required? |
|----------|--------|--------------------|
${calendar.items.map((i) => `| **${i.deadline}** | ${i.action}: ${i.description} | ${i.requiresAttorney ? "⚠️ YES" : "No"} |`).join("\n")}

---

> ⚠️ **DISCLAIMER**: This review is informational only. Engage a licensed attorney for all legal matters.

*Generated by Lawyer Agent — Autonomous Software Factory*`;
  }

  private formatContractTemplates(contracts: ContractTemplates, productName: string): string {
    return `# Contract Templates — ${productName}

> ⚠️ **LEGAL DISCLAIMER**: These are outline templates for informational purposes only, not legally binding documents. Have all contracts reviewed and drafted by a licensed attorney before use.

---

${contracts.contracts.map((c) => `## ${c.name}

**Purpose**: ${c.purpose}

### Key Terms to Include
${c.keyTerms.map((t) => `- ${t}`).join("\n")}

### Red Flags to Watch For
${c.redFlags.map((r) => `- ⚠️ ${r}`).join("\n")}

### Template Outline

\`\`\`
${c.template}
\`\`\`

---`).join("\n\n")}

*Generated by Lawyer Agent — Autonomous Software Factory*
> ⚠️ Templates require attorney review before use.`;
  }
}
