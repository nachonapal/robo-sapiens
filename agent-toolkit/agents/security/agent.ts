// ============================================================
// AUTONOMOUS FACTORY — Security Agent
//
// The last line of defense before the product ships.
// Performs a multi-layer security review of all generated
// artifacts and produces a risk-scored report.
//
// Execution phases:
//   1. Static scan           — Rule-based pattern matching (instant)
//   2. Dependency audit      — CVE check against package.json
//   3. LLM deep review       — Contextual security analysis per layer
//   4. Architecture audit    — Security posture of the overall design
//   5. Threat modeling       — Top threats for this product type
//   6. Remediation planning  — Auto-fix suggestions for each finding
//   7. Report generation     — Structured security report artifact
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
import { parseProjectArtifact, GeneratedFile } from "../backend_dev/code_writer";
import {
  runStaticScan,
  scanDependencies,
  StaticScanResult,
  DependencyFinding,
  SecurityFinding,
  Severity,
} from "./static_scanner";

// ─── LLM output shapes ──────────────────────────────────────

interface LLMSecurityReview {
  findings: Array<{
    severity: "critical" | "high" | "medium" | "low" | "info";
    category: string;
    title: string;
    description: string;
    file?: string;
    code?: string;
    recommendation: string;
    effort: "trivial" | "low" | "medium" | "high";
  }>;
  positives: string[];  // Security measures that are correctly implemented
  summary: string;
}

interface ThreatModel {
  threats: Array<{
    name: string;
    likelihood: "low" | "medium" | "high";
    impact: "low" | "medium" | "high";
    description: string;
    mitigation: string;
    mitigated: boolean;  // Is it already addressed in the code?
  }>;
  attackSurface: string[];
  trustBoundaries: string[];
}

interface RemediationPlan {
  immediate: RemediationItem[];   // Fix before launch (critical/high)
  shortTerm: RemediationItem[];   // Fix in next sprint (medium)
  longTerm: RemediationItem[];    // Good to have (low/info)
}

interface RemediationItem {
  findingId: string;
  title: string;
  effort: string;
  fix: string;
  codeExample?: string;
}

// ─── Agent ──────────────────────────────────────────────────

export class SecurityAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.SECURITY, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture!;
    return `You are the Security Agent in an autonomous software factory. You are a senior application security engineer conducting a comprehensive security review of AI-generated code before it ships to production.

Your job is to find real, exploitable vulnerabilities — not theoretical or academic ones. Think like an attacker.

## Product: ${context.product.name}
${context.product.description}

## Tech Stack
${arch.techStack.backend.join(", ")} | ${arch.techStack.database.join(", ")} | ${arch.techStack.infrastructure.join(", ")}

## Architecture
${arch.systemOverview}

## Security Requirements from Architect
${arch.securityRequirements.join("\n")}

## Your review philosophy
- Every finding must have a concrete, actionable recommendation
- Rate findings by real exploitability, not just theoretical risk
- AI-generated code has specific failure patterns: hardcoded values, missing validation, over-permissive CORS
- Be specific: reference actual file names and code snippets where possible
- Recognize and reward good security practices already in the code`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, architecture: arch, prd } = context;

    if (!arch) {
      return { success: false, output: {}, error: "No architecture spec found." };
    }

    await this.log(product.id, "info", "Security Agent starting comprehensive review...");

    try {
      // ── Phase 1: Extract source files ─────────────────────
      await this.log(product.id, "info", "Phase 1: Extracting source artifacts...");

      const backendArtifact = context.artifacts.find(
        (a) => a.type === ArtifactType.CODE_FILE && a.metadata?.type === "backend"
      );
      const backendFiles = backendArtifact ? parseProjectArtifact(backendArtifact.content) : [];

      const packageJson = backendFiles.find((f) => f.path === "package.json");
      const dockerfiles = backendFiles.filter((f) => f.path.includes("Dockerfile"));
      const sourceFiles = backendFiles.filter(
        (f) => f.path.endsWith(".ts") && !f.path.endsWith(".test.ts")
      );

      await this.log(product.id, "info", `Scanning ${backendFiles.length} files`, {
        sourceFiles: sourceFiles.length,
        dockerfiles: dockerfiles.length,
      });

      // ── Phase 2: Static scan ───────────────────────────────
      await this.log(product.id, "info", "Phase 2: Running static security scan...");
      const staticScan = runStaticScan(backendFiles);

      await this.log(product.id, "info", "Static scan complete", {
        findings: staticScan.findings.length,
        critical: staticScan.criticalCount,
        high: staticScan.highCount,
        riskScore: staticScan.riskScore,
      });

      // ── Phase 3: Dependency audit ──────────────────────────
      await this.log(product.id, "info", "Phase 3: Auditing dependencies for CVEs...");
      const depFindings = packageJson ? scanDependencies(packageJson.content) : [];

      // ── Phase 4: LLM deep review ───────────────────────────
      await this.log(product.id, "info", "Phase 4: LLM contextual security review...");
      const llmReview = await this.conductLLMReview(sourceFiles, staticScan, context);

      // ── Phase 5: Architecture security audit ───────────────
      await this.log(product.id, "info", "Phase 5: Auditing architecture security posture...");
      const archAudit = await this.auditArchitecture(context);

      // ── Phase 6: Threat modeling ───────────────────────────
      await this.log(product.id, "info", "Phase 6: Building threat model...");
      const threatModel = await this.buildThreatModel(context);

      // ── Phase 7: Remediation plan ──────────────────────────
      await this.log(product.id, "info", "Phase 7: Generating remediation plan...");
      const allFindings = [...staticScan.findings, ...this.convertLLMFindings(llmReview, product.id)];
      const remediationPlan = await this.buildRemediationPlan(allFindings, context);

      // ── Determine gate outcome ────────────────────────────
      const totalCritical = staticScan.criticalCount +
        llmReview.findings.filter((f) => f.severity === "critical").length;
      const totalHigh = staticScan.highCount +
        llmReview.findings.filter((f) => f.severity === "high").length;
      const criticalDepFindings = depFindings.filter((f) => f.severity === Severity.CRITICAL).length;

      const passesGate = (totalCritical + criticalDepFindings) === 0;
      const overallRisk = this.calculateOverallRisk(staticScan, llmReview, depFindings);

      await this.log(
        product.id,
        passesGate ? "info" : "warn",
        `Security review complete — Gate: ${passesGate ? "PASS" : "FAIL"} | Risk: ${overallRisk}`,
        { totalCritical, totalHigh, riskScore: staticScan.riskScore }
      );

      // ── Generate report ───────────────────────────────────
      const report = this.generateReport(
        staticScan,
        depFindings,
        llmReview,
        archAudit,
        threatModel,
        remediationPlan,
        overallRisk,
        passesGate,
        context
      );

      return {
        success: true,
        output: {
          passesGate,
          overallRisk,
          riskScore: staticScan.riskScore,
          totalCritical,
          totalHigh,
          mediumCount: staticScan.mediumCount + llmReview.findings.filter((f) => f.severity === "medium").length,
          vulnerableDeps: depFindings.length,
          threatsModeled: threatModel.threats.length,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.SECURITY_REPORT,
            `Security Report — ${product.name}`,
            report,
            {
              passesGate,
              overallRisk,
              riskScore: staticScan.riskScore,
              criticalCount: totalCritical,
              highCount: totalHigh,
            }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Security Gate Decision",
            `${allFindings.length} total findings, ${depFindings.length} vulnerable dependencies`,
            passesGate
              ? `PASS — No critical vulnerabilities. Risk level: ${overallRisk}`
              : `FAIL — ${totalCritical} critical finding(s) must be resolved before deployment`,
            passesGate
              ? "No blocking issues found. Remaining findings are medium/low priority and can be addressed post-launch."
              : "Critical vulnerabilities present. These must be fixed before the product is safe to deploy.",
            []
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Security Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 4: LLM contextual review ─────────────────────

  private async conductLLMReview(
    sourceFiles: GeneratedFile[],
    staticScan: StaticScanResult,
    context: ProductContext
  ): Promise<LLMSecurityReview> {
    // Sample key files for LLM review (avoid token overflow)
    const keyFiles = this.selectKeyFilesForReview(sourceFiles);
    const fileContext = keyFiles
      .map((f) => `### ${f.path}\n\`\`\`typescript\n${f.content.substring(0, 1500)}\n\`\`\``)
      .join("\n\n");

    const staticSummary = staticScan.findings.length > 0
      ? `Static scanner already found:\n${staticScan.findings
          .slice(0, 8)
          .map((f) => `- [${f.severity.toUpperCase()}] ${f.file}: ${f.title}`)
          .join("\n")}`
      : "Static scanner found no issues.";

    const prompt = `Conduct a thorough security review of this backend code.

${staticSummary}

Focus your review on issues the static scanner may have missed:
- Business logic vulnerabilities (broken access control, IDOR, privilege escalation)
- Race conditions and TOCTOU issues
- Incorrect error handling that leaks information
- Missing rate limiting on sensitive endpoints
- Insecure direct object references
- Mass assignment vulnerabilities
- JWT implementation issues (algorithm confusion, weak validation)
- Authentication bypass possibilities

Source code to review:
${fileContext}

Return JSON:
{
  "findings": [
    {
      "severity": "critical|high|medium|low|info",
      "category": "string",
      "title": "string — specific and actionable",
      "description": "string — explain the exploit, not just the pattern",
      "file": "string — file path if applicable",
      "code": "string — the problematic code snippet",
      "recommendation": "string — specific fix with code example if possible",
      "effort": "trivial|low|medium|high"
    }
  ],
  "positives": ["string — security measures correctly implemented"],
  "summary": "string — 2-3 sentence executive summary of the security posture"
}`;

    return this.thinkJSON<LLMSecurityReview>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Phase 5: Architecture audit ────────────────────────

  private async auditArchitecture(context: ProductContext): Promise<string> {
    const arch = context.architecture!;

    const prompt = `Audit the security posture of this system architecture.

System Overview: ${arch.systemOverview}

Services:
${arch.services.map((s) => `- ${s.name} (${s.technology}): ${s.responsibility}`).join("\n")}

Data Models with sensitive fields:
${arch.dataModels
  .map((m) => `- ${m.name}: ${m.fields.filter((f) =>
    /password|secret|token|email|ssn|credit|phone|address/i.test(f.name)
  ).map((f) => f.name).join(", ") || "no sensitive fields"}`)
  .join("\n")}

Security Requirements: ${arch.securityRequirements.join(", ")}

Evaluate:
1. Authentication & authorization design
2. Data flow security (are sensitive data flows encrypted/protected?)
3. Service-to-service trust (are internal services properly isolated?)
4. Secrets management approach
5. Network segmentation

Return a 3-4 paragraph markdown assessment of the architecture's security posture.`;

    return this.think(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 6: Threat modeling ────────────────────────────

  private async buildThreatModel(context: ProductContext): Promise<ThreatModel> {
    const { product, architecture: arch, prd } = context;

    const prompt = `Build a STRIDE threat model for this product.

Product: ${product.name}
Description: ${product.description}
Target users: ${prd?.targetUsers.join(", ") ?? "general users"}
Tech stack: ${arch!.techStack.backend.join(", ")}
Sensitive data: ${arch!.dataModels.flatMap((m) =>
  m.fields.filter((f) => /password|email|phone|credit|ssn|address/i.test(f.name)).map((f) => `${m.name}.${f.name}`)
).join(", ") || "none identified"}

API endpoints: ${arch!.apiContracts.slice(0, 8).map((c) => `${c.method} ${c.endpoint}`).join(", ")}

Identify the 6-10 most relevant threats using STRIDE methodology.

Return JSON:
{
  "threats": [
    {
      "name": "string — threat name",
      "likelihood": "low|medium|high",
      "impact": "low|medium|high",
      "description": "string — how this attack would work",
      "mitigation": "string — how to defend against it",
      "mitigated": boolean
    }
  ],
  "attackSurface": ["string — entry points an attacker could exploit"],
  "trustBoundaries": ["string — boundaries where trust levels change"]
}`;

    return this.thinkJSON<ThreatModel>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Phase 7: Remediation plan ───────────────────────────

  private async buildRemediationPlan(
    findings: SecurityFinding[],
    context: ProductContext
  ): Promise<RemediationPlan> {
    const critical = findings.filter((f) => f.severity === Severity.CRITICAL);
    const high = findings.filter((f) => f.severity === Severity.HIGH);
    const medium = findings.filter((f) => f.severity === Severity.MEDIUM);
    const low = findings.filter((f) => f.severity === Severity.LOW);

    if (findings.length === 0) {
      return { immediate: [], shortTerm: [], longTerm: [] };
    }

    const prompt = `Generate a concrete remediation plan for these security findings.

CRITICAL (must fix before launch):
${critical.map((f) => `- [${f.id}] ${f.title}: ${f.recommendation}`).join("\n") || "None"}

HIGH (must fix before launch):
${high.slice(0, 5).map((f) => `- [${f.id}] ${f.title}: ${f.recommendation}`).join("\n") || "None"}

MEDIUM (fix in next sprint):
${medium.slice(0, 5).map((f) => `- [${f.id}] ${f.title}`).join("\n") || "None"}

LOW (backlog):
${low.slice(0, 5).map((f) => `- [${f.id}] ${f.title}`).join("\n") || "None"}

Return JSON:
{
  "immediate": [
    {
      "findingId": "string",
      "title": "string",
      "effort": "string e.g. '30 minutes'",
      "fix": "string — exactly what to change",
      "codeExample": "string — before/after code if applicable"
    }
  ],
  "shortTerm": [ same shape ],
  "longTerm": [ same shape ]
}`;

    return this.thinkJSON<RemediationPlan>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Report generation ───────────────────────────────────

  private generateReport(
    staticScan: StaticScanResult,
    depFindings: DependencyFinding[],
    llmReview: LLMSecurityReview,
    archAudit: string,
    threatModel: ThreatModel,
    remediation: RemediationPlan,
    overallRisk: string,
    passesGate: boolean,
    context: ProductContext
  ): string {
    const { product } = context;
    const totalFindings = staticScan.findings.length + llmReview.findings.length;

    const riskBadge = {
      CRITICAL: "🔴",
      HIGH: "🟠",
      MEDIUM: "🟡",
      LOW: "🟢",
      MINIMAL: "✅",
    }[overallRisk] ?? "⚪";

    return `# Security Report — ${product.name}

## Security Gate: ${passesGate ? "✅ PASSED" : "❌ FAILED — DO NOT DEPLOY"}

> ${llmReview.summary}

**Overall Risk**: ${riskBadge} ${overallRisk}
**Risk Score**: ${staticScan.riskScore}/100
**Files Scanned**: ${staticScan.filesScanned} (${staticScan.linesScanned.toLocaleString()} lines)

---

## Finding Summary

| Severity | Static | LLM Review | Dependencies | Total |
|----------|--------|------------|--------------|-------|
| 🔴 Critical | ${staticScan.criticalCount} | ${llmReview.findings.filter((f) => f.severity === "critical").length} | ${depFindings.filter((f) => f.severity === Severity.CRITICAL).length} | **${staticScan.criticalCount + llmReview.findings.filter((f) => f.severity === "critical").length + depFindings.filter((f) => f.severity === Severity.CRITICAL).length}** |
| 🟠 High | ${staticScan.highCount} | ${llmReview.findings.filter((f) => f.severity === "high").length} | ${depFindings.filter((f) => f.severity === Severity.HIGH).length} | **${staticScan.highCount + llmReview.findings.filter((f) => f.severity === "high").length + depFindings.filter((f) => f.severity === Severity.HIGH).length}** |
| 🟡 Medium | ${staticScan.mediumCount} | ${llmReview.findings.filter((f) => f.severity === "medium").length} | 0 | **${staticScan.mediumCount + llmReview.findings.filter((f) => f.severity === "medium").length}** |
| 🟢 Low/Info | ${staticScan.lowCount + staticScan.infoCount} | ${llmReview.findings.filter((f) => ["low", "info"].includes(f.severity)).length} | 0 | **${staticScan.lowCount + staticScan.infoCount + llmReview.findings.filter((f) => ["low", "info"].includes(f.severity)).length}** |

---

## 🔎 Static Analysis Findings

${staticScan.findings.length === 0
  ? "✅ No static analysis findings."
  : staticScan.findings
      .map(
        (f) => `### ${severityIcon(f.severity)} [${f.id}] ${f.title}
**File**: \`${f.file}\`${f.line ? ` line ${f.line}` : ""}
${f.snippet ? `\`\`\`\n${f.snippet}\n\`\`\`` : ""}
**${f.description}**
→ *${f.recommendation}*
${f.cweId ? `CWE: [${f.cweId}](https://cwe.mitre.org/data/definitions/${f.cweId.split("-")[1]}.html)` : ""}
`
      )
      .join("\n")}

---

## 🤖 LLM Security Review

${llmReview.findings.length === 0
  ? "✅ No additional findings from contextual review."
  : llmReview.findings
      .map(
        (f) => `### ${severityIcon(f.severity as Severity)} ${f.title}
**Category**: ${f.category} | **Effort to fix**: ${f.effort}
${f.description}
${f.code ? `\`\`\`typescript\n${f.code}\n\`\`\`` : ""}
→ *${f.recommendation}*
`
      )
      .join("\n")}

### ✅ Security Strengths
${llmReview.positives.map((p) => `- ${p}`).join("\n") || "- None explicitly identified"}

---

## 📦 Dependency Vulnerabilities

${depFindings.length === 0
  ? "✅ No known vulnerable dependencies detected."
  : depFindings
      .map(
        (f) => `### ${severityIcon(f.severity)} ${f.package}@${f.version}
${f.description}
${f.cve ? `CVE: \`${f.cve}\`` : ""}
→ *${f.recommendation}*
`
      )
      .join("\n")}

---

## 🏗️ Architecture Security Assessment

${archAudit}

---

## ⚔️ Threat Model

### Attack Surface
${threatModel.attackSurface?.map((s) => `- ${s}`).join("\n") ?? "Not analyzed"}

### Trust Boundaries
${threatModel.trustBoundaries?.map((b) => `- ${b}`).join("\n") ?? "Not analyzed"}

### STRIDE Threats

| Threat | Likelihood | Impact | Mitigated |
|--------|-----------|--------|-----------|
${(threatModel.threats ?? [])
  .map((t) => `| ${t.name} | ${t.likelihood} | ${t.impact} | ${t.mitigated ? "✅" : "❌"} |`)
  .join("\n")}

${(threatModel.threats ?? []).length > 0
  ? "\n**Unmitigated threats requiring attention:**\n" +
    (threatModel.threats ?? [])
      .filter((t) => !t.mitigated && (t.likelihood === "high" || t.impact === "high"))
      .map((t) => `- **${t.name}**: ${t.mitigation}`)
      .join("\n")
  : ""}

---

## 🛠️ Remediation Plan

### Immediate (Before Launch)
${remediation.immediate.length === 0
  ? "✅ No immediate actions required"
  : remediation.immediate
      .map(
        (r) => `#### ${r.title} *(${r.effort})*
${r.fix}
${r.codeExample ? `\`\`\`typescript\n${r.codeExample}\n\`\`\`` : ""}`
      )
      .join("\n\n")}

### Short Term (Next Sprint)
${remediation.shortTerm.length === 0
  ? "Nothing in this category"
  : remediation.shortTerm.map((r) => `- **${r.title}** (${r.effort}): ${r.fix}`).join("\n")}

### Long Term (Backlog)
${remediation.longTerm.length === 0
  ? "Nothing in this category"
  : remediation.longTerm.map((r) => `- **${r.title}**: ${r.fix}`).join("\n")}

---

## Decision

${passesGate
  ? `✅ **CLEARED FOR DEPLOYMENT**
This product passes the security gate. No critical vulnerabilities were found.
${remediation.shortTerm.length > 0 ? `\n${remediation.shortTerm.length} medium-priority finding(s) should be addressed in the next development cycle.` : ""}`
  : `❌ **BLOCKED — DO NOT DEPLOY**
${remediation.immediate.length} critical/high finding(s) must be resolved before this product can be deployed.
See the Immediate Remediation section above for specific fixes.`}

---
*Generated by Security Agent — Autonomous Software Factory*
*Review methodology: OWASP Top 10 2021 + STRIDE threat modeling + Static analysis + LLM contextual review*`;
  }

  // ─── Helpers ─────────────────────────────────────────────

  private selectKeyFilesForReview(files: GeneratedFile[]): GeneratedFile[] {
    // Prioritize security-sensitive files
    const priority = [
      "middleware/auth",
      "routes/",
      "services/",
      "index.ts",
      "config/",
    ];

    const sorted = [...files].sort((a, b) => {
      const aScore = priority.findIndex((p) => a.path.includes(p));
      const bScore = priority.findIndex((p) => b.path.includes(p));
      return (aScore === -1 ? 99 : aScore) - (bScore === -1 ? 99 : bScore);
    });

    return sorted.slice(0, 6); // Review top 6 most important files
  }

  private convertLLMFindings(review: LLMSecurityReview, productId: string): SecurityFinding[] {
    return review.findings.map((f, i) => ({
      id: `LLM-${i + 1}`,
      severity: f.severity as Severity,
      category: f.category as SecurityFinding["category"],
      title: f.title,
      description: f.description,
      file: f.file ?? "unknown",
      snippet: f.code,
      recommendation: f.recommendation,
    }));
  }

  private calculateOverallRisk(
    staticScan: StaticScanResult,
    llmReview: LLMSecurityReview,
    depFindings: DependencyFinding[]
  ): string {
    const criticalCount = staticScan.criticalCount +
      llmReview.findings.filter((f) => f.severity === "critical").length +
      depFindings.filter((f) => f.severity === Severity.CRITICAL).length;

    const highCount = staticScan.highCount +
      llmReview.findings.filter((f) => f.severity === "high").length +
      depFindings.filter((f) => f.severity === Severity.HIGH).length;

    if (criticalCount > 0) return "CRITICAL";
    if (highCount >= 3) return "HIGH";
    if (highCount > 0 || staticScan.mediumCount >= 5) return "MEDIUM";
    if (staticScan.mediumCount > 0 || staticScan.lowCount >= 3) return "LOW";
    return "MINIMAL";
  }
}

function severityIcon(severity: Severity | string): string {
  const icons: Record<string, string> = {
    critical: "🔴",
    high: "🟠",
    medium: "🟡",
    low: "🟢",
    info: "⚪",
  };
  return icons[severity] ?? "⚪";
}
