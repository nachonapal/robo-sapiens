// ============================================================
// AUTONOMOUS FACTORY — Static Security Scanner
// Rule-based scanner that inspects generated source files
// for common security vulnerabilities before LLM review.
// Runs instantly, no network required.
// ============================================================

import { GeneratedFile } from "../backend_dev/code_writer";

export enum Severity {
  CRITICAL = "critical",
  HIGH = "high",
  MEDIUM = "medium",
  LOW = "low",
  INFO = "info",
}

export interface SecurityFinding {
  id: string;
  severity: Severity;
  category: FindingCategory;
  title: string;
  description: string;
  file: string;
  line?: number;
  snippet?: string;
  recommendation: string;
  cweId?: string;       // CWE reference
  owaspCategory?: string;
}

export type FindingCategory =
  | "injection"
  | "authentication"
  | "authorization"
  | "cryptography"
  | "sensitive_data"
  | "dependency"
  | "configuration"
  | "input_validation"
  | "logging"
  | "secrets"
  | "docker"
  | "network";

interface ScanRule {
  id: string;
  severity: Severity;
  category: FindingCategory;
  title: string;
  description: string;
  recommendation: string;
  cweId?: string;
  owaspCategory?: string;
  // Pattern to find the vulnerability
  pattern: RegExp;
  // Pattern to find the mitigation (if present, finding is suppressed)
  mitigationPattern?: RegExp;
  // Only apply to files matching these globs
  fileFilter?: RegExp;
}

// ─── Rule Definitions ────────────────────────────────────────

const SCAN_RULES: ScanRule[] = [
  // ── Injection ─────────────────────────────────────────────
  {
    id: "SQL-001",
    severity: Severity.CRITICAL,
    category: "injection",
    title: "Potential SQL Injection via string concatenation",
    description: "SQL query built with string interpolation or concatenation may be injectable.",
    recommendation: "Use parameterized queries exclusively. Pass user input as $1, $2 parameters to pg's query().",
    cweId: "CWE-89",
    owaspCategory: "A03:2021 – Injection",
    pattern: /query\s*\(\s*[`'"]\s*(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER).*\$\{/gi,
    fileFilter: /\.ts$/,
  },
  {
    id: "SQL-002",
    severity: Severity.HIGH,
    category: "injection",
    title: "Raw SQL with string concatenation",
    description: "Direct SQL string building without parameterization detected.",
    recommendation: "Replace string concatenation with parameterized queries: pool.query('SELECT * FROM users WHERE id = $1', [userId])",
    cweId: "CWE-89",
    owaspCategory: "A03:2021 – Injection",
    pattern: /["'`]\s*\+\s*(req\.|request\.|body\.|params\.|query\.)/g,
    fileFilter: /\.(ts|js)$/,
  },
  {
    id: "CMD-001",
    severity: Severity.CRITICAL,
    category: "injection",
    title: "Potential Command Injection",
    description: "User input passed to exec(), execSync(), or spawn() without sanitization.",
    recommendation: "Never pass user input to shell commands. Use spawn() with array arguments, never exec() with string interpolation.",
    cweId: "CWE-78",
    owaspCategory: "A03:2021 – Injection",
    pattern: /exec\s*\(\s*[`'"](.*)\$\{/g,
    fileFilter: /\.(ts|js)$/,
  },

  // ── Secrets ──────────────────────────────────────────────
  {
    id: "SEC-001",
    severity: Severity.CRITICAL,
    category: "secrets",
    title: "Hardcoded secret or API key",
    description: "A literal secret, password, or API key appears to be hardcoded in source.",
    recommendation: "Move all secrets to environment variables. Use config/index.ts to load and validate them at startup.",
    cweId: "CWE-798",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /(?:password|secret|api_key|apikey|token|private_key)\s*[=:]\s*["'][^"']{8,}["']/gi,
    mitigationPattern: /process\.env\./,
    fileFilter: /\.(ts|js)$/,
  },
  {
    id: "SEC-002",
    severity: Severity.HIGH,
    category: "secrets",
    title: "JWT secret hardcoded or too short",
    description: "JWT secret is either hardcoded or appears to be a weak/short value.",
    recommendation: "Use a cryptographically random 256-bit secret from environment: JWT_SECRET must be at least 32 chars and loaded from env.",
    cweId: "CWE-321",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /jwt\.sign\([^)]*,\s*["'][^"']{1,31}["']/g,
    fileFilter: /\.(ts|js)$/,
  },

  // ── Authentication ────────────────────────────────────────
  {
    id: "AUTH-001",
    severity: Severity.HIGH,
    category: "authentication",
    title: "Missing authentication on route",
    description: "Route handler defined without preHandler authentication hook.",
    recommendation: "Add preHandler: [authenticate] to all routes that should be protected. Explicitly mark public routes with a comment.",
    cweId: "CWE-306",
    owaspCategory: "A07:2021 – Identification and Authentication Failures",
    pattern: /fastify\.(get|post|put|patch|delete)\s*\([^)]*\{(?!.*preHandler)/gi,
    fileFilter: /routes\//,
    mitigationPattern: /preHandler|\/\/ public|no auth required/i,
  },
  {
    id: "AUTH-002",
    severity: Severity.MEDIUM,
    category: "authentication",
    title: "Password compared without constant-time comparison",
    description: "Direct string equality check on passwords is vulnerable to timing attacks.",
    recommendation: "Use bcrypt.compare() for password verification, never === or == on password strings.",
    cweId: "CWE-916",
    owaspCategory: "A07:2021 – Identification and Authentication Failures",
    pattern: /password\s*===?\s*|===?\s*password/gi,
    fileFilter: /\.(ts|js)$/,
  },

  // ── Cryptography ─────────────────────────────────────────
  {
    id: "CRYPTO-001",
    severity: Severity.HIGH,
    category: "cryptography",
    title: "Weak hashing algorithm (MD5 or SHA1)",
    description: "MD5 and SHA1 are cryptographically broken and must not be used for security purposes.",
    recommendation: "Use bcrypt for passwords, SHA-256+ for non-password hashing.",
    cweId: "CWE-327",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /createHash\s*\(\s*["'](md5|sha1)["']\)/gi,
    fileFilter: /\.(ts|js)$/,
  },
  {
    id: "CRYPTO-002",
    severity: Severity.MEDIUM,
    category: "cryptography",
    title: "Math.random() used for security token generation",
    description: "Math.random() is not cryptographically secure and must not be used for tokens, IDs, or secrets.",
    recommendation: "Use crypto.randomUUID() or crypto.randomBytes() for all security-relevant random values.",
    cweId: "CWE-338",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /Math\.random\(\)/g,
    fileFilter: /\.(ts|js)$/,
  },

  // ── Sensitive Data ────────────────────────────────────────
  {
    id: "DATA-001",
    severity: Severity.HIGH,
    category: "sensitive_data",
    title: "Password field included in API response",
    description: "Password hash may be leaked in API responses if not explicitly excluded.",
    recommendation: "Explicitly exclude password_hash/password from all response objects. Use a DTO pattern to allowlist response fields.",
    cweId: "CWE-200",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /password(?:_hash|Hash)?\s*[:,]/gi,
    fileFilter: /routes\/|service\//,
    mitigationPattern: /delete.*password|omit.*password|exclude.*password|\.password\s*=\s*undefined/i,
  },
  {
    id: "DATA-002",
    severity: Severity.MEDIUM,
    category: "sensitive_data",
    title: "Sensitive data logged",
    description: "Logging statements may include sensitive fields like passwords, tokens, or PII.",
    recommendation: "Never log passwords, tokens, or PII. Log request IDs, user IDs (not emails), and sanitized payloads only.",
    cweId: "CWE-532",
    owaspCategory: "A09:2021 – Security Logging and Monitoring Failures",
    pattern: /(?:log|logger|console)\s*\.\s*(?:info|warn|error|debug)\s*\([^)]*(?:password|token|secret|ssn|credit)/gi,
    fileFilter: /\.(ts|js)$/,
  },

  // ── Input Validation ──────────────────────────────────────
  {
    id: "VALID-001",
    severity: Severity.HIGH,
    category: "input_validation",
    title: "User input used without validation",
    description: "Request body or params accessed directly without Zod or schema validation.",
    recommendation: "Always validate inputs with Zod schemas before use. Use validateBody() middleware or Fastify's built-in JSON Schema validation.",
    cweId: "CWE-20",
    owaspCategory: "A03:2021 – Injection",
    pattern: /request\.body\.(?!\w*parsed|\w*validated)/gi,
    mitigationPattern: /schema\s*:|zod|z\.\w+\(|validateBody\(|parsedBody/i,
    fileFilter: /routes\//,
  },

  // ── Configuration ─────────────────────────────────────────
  {
    id: "CONF-001",
    severity: Severity.HIGH,
    category: "configuration",
    title: "CORS configured with wildcard origin",
    description: "Allowing all origins (*) may expose APIs to cross-site request forgery.",
    recommendation: "Restrict CORS to known origins: { origin: process.env.ALLOWED_ORIGINS?.split(',') }",
    cweId: "CWE-942",
    owaspCategory: "A05:2021 – Security Misconfiguration",
    pattern: /cors[^{]*\{[^}]*origin\s*:\s*['"]\*['"]/gi,
    fileFilter: /\.(ts|js)$/,
  },
  {
    id: "CONF-002",
    severity: Severity.MEDIUM,
    category: "configuration",
    title: "Stack traces exposed in error responses",
    description: "Error stack traces returned to clients leak internal implementation details.",
    recommendation: "Never send stack traces to clients. Log internally with pino, return { error, message } only.",
    cweId: "CWE-209",
    owaspCategory: "A05:2021 – Security Misconfiguration",
    pattern: /stack\s*[:,]\s*(?:err|error)\.stack/gi,
    fileFilter: /\.(ts|js)$/,
  },
  {
    id: "CONF-003",
    severity: Severity.MEDIUM,
    category: "configuration",
    title: "Insecure HTTP (not HTTPS)",
    description: "Application may be serving over plain HTTP without TLS.",
    recommendation: "Always terminate TLS at the load balancer/Nginx level. Never serve production traffic over HTTP.",
    cweId: "CWE-319",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /http:\/\/(?!localhost|127\.0\.0\.1)/gi,
    fileFilter: /\.(ts|js|yml|yaml)$/,
  },

  // ── Docker Security ───────────────────────────────────────
  {
    id: "DOCK-001",
    severity: Severity.HIGH,
    category: "docker",
    title: "Docker container running as root",
    description: "Container processes running as root increase blast radius of container escape.",
    recommendation: "Add USER directive: RUN addgroup -S app && adduser -S app -G app && USER app",
    cweId: "CWE-250",
    owaspCategory: "A05:2021 – Security Misconfiguration",
    pattern: /^FROM\s/m,
    mitigationPattern: /^USER\s(?!root)/m,
    fileFilter: /Dockerfile/,
  },
  {
    id: "DOCK-002",
    severity: Severity.MEDIUM,
    category: "docker",
    title: "No HEALTHCHECK in Dockerfile",
    description: "Container has no health check, preventing orchestrators from detecting unhealthy instances.",
    recommendation: "Add: HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:3001/health || exit 1",
    cweId: "CWE-778",
    owaspCategory: "A09:2021 – Security Logging and Monitoring Failures",
    pattern: /^FROM\s/m,
    mitigationPattern: /HEALTHCHECK/,
    fileFilter: /Dockerfile/,
  },
  {
    id: "DOCK-003",
    severity: Severity.MEDIUM,
    category: "docker",
    title: "Secrets in Docker ENV instruction",
    description: "ENV values are embedded in image layers and visible in docker inspect.",
    recommendation: "Never put secrets in ENV. Use Docker secrets or mount a .env file at runtime with --env-file.",
    cweId: "CWE-522",
    owaspCategory: "A02:2021 – Cryptographic Failures",
    pattern: /^ENV\s.*(SECRET|PASSWORD|KEY|TOKEN)/mi,
    fileFilter: /Dockerfile/,
  },

  // ── Logging ───────────────────────────────────────────────
  {
    id: "LOG-001",
    severity: Severity.LOW,
    category: "logging",
    title: "console.log used instead of structured logger",
    description: "console.log produces unstructured output that is hard to parse and monitor.",
    recommendation: "Replace all console.log/warn/error with the Pino logger instance (request.log or app.log).",
    pattern: /console\.(log|warn|error|debug)\s*\(/g,
    fileFilter: /src\/(?!test)/,
  },
];

// ─── Scanner ─────────────────────────────────────────────────

export interface StaticScanResult {
  findings: SecurityFinding[];
  filesScanned: number;
  linesScanned: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  infoCount: number;
  riskScore: number;       // 0-100
  passesGate: boolean;     // true if no critical/high findings
}

export function runStaticScan(files: GeneratedFile[]): StaticScanResult {
  const findings: SecurityFinding[] = [];
  let linesScanned = 0;

  for (const file of files) {
    if (!file.content) continue;

    const lines = file.content.split("\n");
    linesScanned += lines.length;

    for (const rule of SCAN_RULES) {
      // Check file filter
      if (rule.fileFilter && !rule.fileFilter.test(file.path)) continue;

      // Check mitigation at file level (suppresses rule for whole file if present)
      if (rule.mitigationPattern && rule.mitigationPattern.test(file.content)) continue;

      // Search for pattern
      const rulePattern = new RegExp(rule.pattern.source, rule.pattern.flags);
      let match: RegExpExecArray | null;

      while ((match = rulePattern.exec(file.content)) !== null) {
        // Find line number
        const lineNumber = file.content.substring(0, match.index).split("\n").length;
        const snippet = lines[lineNumber - 1]?.trim().substring(0, 120);

        findings.push({
          id: `${rule.id}-${findings.length + 1}`,
          severity: rule.severity,
          category: rule.category,
          title: rule.title,
          description: rule.description,
          file: file.path,
          line: lineNumber,
          snippet,
          recommendation: rule.recommendation,
          cweId: rule.cweId,
          owaspCategory: rule.owaspCategory,
        });

        // Avoid infinite loops on zero-width matches
        if (match.index === rulePattern.lastIndex) rulePattern.lastIndex++;
      }
    }
  }

  // Deduplicate: same rule + same file
  const seen = new Set<string>();
  const deduped = findings.filter((f) => {
    const key = `${f.id.split("-").slice(0, 2).join("-")}:${f.file}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const criticalCount = deduped.filter((f) => f.severity === Severity.CRITICAL).length;
  const highCount = deduped.filter((f) => f.severity === Severity.HIGH).length;
  const mediumCount = deduped.filter((f) => f.severity === Severity.MEDIUM).length;
  const lowCount = deduped.filter((f) => f.severity === Severity.LOW).length;
  const infoCount = deduped.filter((f) => f.severity === Severity.INFO).length;

  // Risk score: weighted sum capped at 100
  const riskScore = Math.min(
    100,
    criticalCount * 25 + highCount * 10 + mediumCount * 3 + lowCount * 1
  );

  return {
    findings: deduped,
    filesScanned: files.length,
    linesScanned,
    criticalCount,
    highCount,
    mediumCount,
    lowCount,
    infoCount,
    riskScore,
    passesGate: criticalCount === 0 && highCount === 0,
  };
}

// ─── Dependency scanner (parses package.json) ────────────────

export interface DependencyFinding {
  package: string;
  version: string;
  severity: Severity;
  description: string;
  recommendation: string;
  cve?: string;
}

export function scanDependencies(packageJsonContent: string): DependencyFinding[] {
  const findings: DependencyFinding[] = [];

  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try {
    pkg = JSON.parse(packageJsonContent);
  } catch {
    return findings;
  }

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };

  // Known vulnerable version ranges (simplified — real scanner would query NVD/OSV)
  const knownVulnerable: Array<{
    name: string;
    range: RegExp;
    severity: Severity;
    description: string;
    cve?: string;
    fix: string;
  }> = [
    {
      name: "lodash",
      range: /^[^~]?[0-3]\.|^[^~]?4\.[0-9]\.(?:[0-9]|1[0-6])$/,
      severity: Severity.HIGH,
      description: "Prototype pollution vulnerability in lodash < 4.17.17",
      cve: "CVE-2021-23337",
      fix: "Upgrade to lodash >= 4.17.21",
    },
    {
      name: "jsonwebtoken",
      range: /^[^~]?[0-7]\.|^[^~]?8\.[^5]/,
      severity: Severity.HIGH,
      description: "Algorithm confusion vulnerability in jsonwebtoken < 9.0.0",
      cve: "CVE-2022-23529",
      fix: "Upgrade to jsonwebtoken >= 9.0.0",
    },
    {
      name: "axios",
      range: /^[^~]?0\.[0-9]\.|^[^~]?0\.1[0-8]\./,
      severity: Severity.MEDIUM,
      description: "SSRF vulnerability in axios < 0.21.2",
      cve: "CVE-2021-3749",
      fix: "Upgrade to axios >= 0.21.3",
    },
    {
      name: "express",
      range: /^[^~]?[1-3]\.|^[^~]?4\.[0-9]\.|^[^~]?4\.1[0-6]\./,
      severity: Severity.MEDIUM,
      description: "Various CVEs in Express < 4.18.0",
      fix: "Upgrade to express >= 4.18.2",
    },
  ];

  for (const [name, version] of Object.entries(allDeps)) {
    const clean = version.replace(/^[\^~>=<]/, "");
    const vuln = knownVulnerable.find(
      (v) => v.name === name && v.range.test(clean)
    );
    if (vuln) {
      findings.push({
        package: name,
        version: clean,
        severity: vuln.severity,
        description: vuln.description,
        recommendation: vuln.fix,
        cve: vuln.cve,
      });
    }
  }

  return findings;
}
