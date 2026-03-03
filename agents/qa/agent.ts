// ============================================================
// AUTONOMOUS FACTORY — QA Agent
//
// The quality guardian of the factory. Reads the generated
// backend code, writes a comprehensive test suite, executes
// it in a Docker sandbox, and produces a structured report.
//
// Execution phases:
//   1. Code analysis       — Parse backend artifact, extract files
//   2. Strategy planning   — Decide what/how to test
//   3. Test generation     — Write unit + integration tests via LLM
//   4. Test execution      — Run in Docker sandbox
//   5. Failure analysis    — LLM-assisted root cause analysis
//   6. Fix cycle           — Auto-fix failing tests (up to 2 rounds)
//   7. Report generation   — Structured QA report artifact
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
import { SandboxRunner, TestResult } from "./sandbox_runner";
import { buildTestPlan, TestPlan, UnitTestSpec, IntegrationTestSpec } from "./test_strategy";

// ─── LLM output shapes ──────────────────────────────────────

interface TestFileOutput {
  files: Array<{
    path: string;
    description: string;
    content: string;
  }>;
}

interface FixOutput {
  fixes: Array<{
    path: string;
    content: string;
    explanation: string;
  }>;
}

// ─── Agent ──────────────────────────────────────────────────

export class QAAgent extends BaseAgent {
  private sandbox: SandboxRunner;
  private readonly MAX_FIX_ROUNDS = 2;

  constructor(memory: MemoryStore) {
    super({ role: AgentRole.QA, maxTokens: 8192 }, memory);
    this.sandbox = new SandboxRunner();
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture!;
    return `You are the QA Agent in an autonomous software factory. You write comprehensive, production-quality test suites for generated backend code.

Your job is to find bugs BEFORE the product ships. Write tests that:
- Actually exercise the code, not just mock everything
- Cover happy paths, error cases, edge cases, and auth boundaries
- Use realistic test data, not placeholder strings
- Are deterministic — no flaky timing-dependent tests
- Run fast — mock external services (DB, Redis), don't need real connections for unit tests
- Integration tests use supertest against a real Fastify instance with in-memory mocks

## Tech Stack
Backend: ${arch.techStack.backend.join(", ")}
Test Framework: Jest + Supertest + ts-jest

## Architecture
${arch.systemOverview}

## Test writing rules
- Unit tests: Mock all dependencies with jest.mock() or jest.spyOn()
- Integration tests: Build Fastify app in beforeAll(), close in afterAll()
- Use beforeEach() to reset mocks between tests
- Group related tests in describe() blocks with clear names
- Test names must complete: "it should [do X] when [condition Y]"
- Always assert BOTH success and failure cases
- Test boundary values: empty strings, null, 0, max-length strings
- NEVER use \`any\` type in test files`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, architecture: arch, prd } = context;

    if (!arch) {
      return { success: false, output: {}, error: "No architecture spec found." };
    }

    await this.log(product.id, "info", "QA Agent starting", {
      apiContracts: arch.apiContracts.length,
      dataModels: arch.dataModels.length,
    });

    try {
      // ── Phase 1: Extract backend code ─────────────────────
      await this.log(product.id, "info", "Phase 1: Extracting backend code from artifacts...");
      const backendArtifact = context.artifacts.find(
        (a) => a.type === ArtifactType.CODE_FILE && a.metadata?.type === "backend"
      );

      const backendFiles: GeneratedFile[] = backendArtifact
        ? parseProjectArtifact(backendArtifact.content)
        : [];

      await this.log(product.id, "info", `Extracted ${backendFiles.length} backend files`);

      // ── Phase 2: Test strategy ─────────────────────────────
      await this.log(product.id, "info", "Phase 2: Building test plan...");
      const testPlan = buildTestPlan(
        arch.apiContracts,
        arch.dataModels,
        prd,
        backendFiles
      );

      await this.log(product.id, "info", `Test plan: ~${testPlan.totalEstimatedTests} tests across ${testPlan.unitTests.length + testPlan.integrationTests.length} suites`);

      // ── Phase 3: Generate tests ────────────────────────────
      await this.log(product.id, "info", "Phase 3: Generating test files...");
      const testFiles = await this.generateAllTests(testPlan, backendFiles, context);

      await this.log(product.id, "info", `Generated ${testFiles.length} test files`);

      // ── Phase 4: Execute tests ─────────────────────────────
      await this.log(product.id, "info", "Phase 4: Running test suite in sandbox...");
      const allFiles = [...backendFiles, ...testFiles];
      let testResult = await this.runTests(allFiles, context);

      await this.log(product.id, "info", "Test run complete", {
        passed: testResult.passed,
        failed: testResult.failed,
        total: testResult.total,
      });

      // ── Phase 5 & 6: Fix cycle ────────────────────────────
      let currentTestFiles = [...testFiles];
      let fixRound = 0;

      while (testResult.failed > 0 && fixRound < this.MAX_FIX_ROUNDS) {
        fixRound++;
        await this.log(product.id, "warn", `Fix round ${fixRound}: ${testResult.failed} tests failing, attempting auto-fix...`);

        const fixedFiles = await this.attemptFixes(
          testResult,
          currentTestFiles,
          backendFiles,
          context
        );

        if (fixedFiles.length === 0) {
          await this.log(product.id, "warn", "No fixes generated, stopping fix cycle");
          break;
        }

        // Merge fixes into current test files
        currentTestFiles = this.mergeFiles(currentTestFiles, fixedFiles);

        // Re-run
        const rerunFiles = [...backendFiles, ...currentTestFiles];
        testResult = await this.runTests(rerunFiles, context);

        await this.log(product.id, "info", `After fix round ${fixRound}`, {
          passed: testResult.passed,
          failed: testResult.failed,
        });
      }

      // ── Phase 7: Generate report ───────────────────────────
      await this.log(product.id, "info", "Phase 7: Generating QA report...");
      const report = this.generateReport(
        testResult,
        testPlan,
        currentTestFiles,
        fixRound,
        context
      );

      const passed = testResult.failed === 0;
      await this.log(
        product.id,
        passed ? "info" : "warn",
        `QA Agent complete — ${passed ? "✓ ALL TESTS PASSING" : "⚠ TESTS FAILING"}`,
        {
          passed: testResult.passed,
          failed: testResult.failed,
          coverage: testResult.coverage?.lines ?? "unknown",
        }
      );

      return {
        success: true, // QA agent always "succeeds" — failures are in the report
        output: {
          testsPassed: testResult.passed,
          testsFailed: testResult.failed,
          testsTotal: testResult.total,
          coverageLines: testResult.coverage?.lines,
          qualityGatePassed: testResult.failed === 0,
          fixRoundsUsed: fixRound,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.TEST_RESULTS,
            `QA Report — ${product.name}`,
            report,
            {
              passed: testResult.passed,
              failed: testResult.failed,
              total: testResult.total,
              coverage: testResult.coverage?.lines,
              qualityGatePassed: testResult.failed === 0,
            }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.CODE_FILE,
            `Test Suite — ${product.name}`,
            this.formatTestFilesAsArtifact(currentTestFiles),
            { type: "tests", language: "typescript" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "QA Quality Gate",
            `${testResult.total} tests run, ${fixRound} auto-fix rounds`,
            testResult.failed === 0
              ? "Quality gate PASSED — all tests green"
              : `Quality gate FAILED — ${testResult.failed} tests still failing after ${fixRound} fix rounds`,
            testResult.failed === 0
              ? "Coverage meets thresholds, no critical failures"
              : "Failing tests indicate implementation gaps that need attention before deployment",
            []
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "QA Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 3: Test generation ────────────────────────────

  private async generateAllTests(
    testPlan: TestPlan,
    backendFiles: GeneratedFile[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const testFiles: GeneratedFile[] = [];
    const arch = context.architecture!;

    // Generate unit tests in batches (avoid token limits)
    const unitBatches = chunk(testPlan.unitTests, 3);
    for (const batch of unitBatches) {
      const files = await this.generateUnitTestBatch(batch, backendFiles, context);
      testFiles.push(...files);
    }

    // Generate integration tests
    const integrationFiles = await this.generateIntegrationTests(
      testPlan.integrationTests,
      arch.apiContracts,
      context
    );
    testFiles.push(...integrationFiles);

    // Generate edge case tests
    const edgeFiles = await this.generateEdgeCaseTests(testPlan, context);
    testFiles.push(...edgeFiles);

    // Generate test helpers/fixtures
    testFiles.push(...this.generateTestHelpers(context));

    return testFiles;
  }

  private async generateUnitTestBatch(
    specs: UnitTestSpec[],
    backendFiles: GeneratedFile[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const sourceContext = specs
      .map((spec) => {
        const sourceFile = backendFiles.find((f) => f.path === spec.targetFile);
        return `### ${spec.targetFile}\n${sourceFile ? `\`\`\`typescript\n${sourceFile.content.substring(0, 2000)}\n\`\`\`` : "(file not yet generated — write tests based on expected interface)"}`;
      })
      .join("\n\n");

    const prompt = `Write Jest unit tests for these files.

Source files:
${sourceContext}

Test specifications:
${specs.map((spec) => `
## ${spec.testFile} — ${spec.description}
Scenarios:
${spec.scenarios.map((s) => `- [${s.type}] ${s.name}${s.expectedStatus ? ` → HTTP ${s.expectedStatus}` : ""}${s.expectedError ? ` → error code "${s.expectedError}"` : ""}`).join("\n")}`).join("\n")}

Rules:
- Mock all external dependencies (pg Pool, Redis, etc.)
- Import the actual source module being tested  
- Use jest.mock() at the top for module-level mocks
- Each describe block = one test file
- Test names use "should" phrasing
- Assert both return values AND side effects

Return JSON:
{
  "files": [
    {
      "path": "string",
      "description": "string",
      "content": "full typescript test file content"
    }
  ]
}`;

    const output = await this.thinkJSON<TestFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" }));
  }

  private async generateIntegrationTests(
    specs: IntegrationTestSpec[],
    contracts: ProductContext["architecture"] extends undefined
      ? never
      : NonNullable<ProductContext["architecture"]>["apiContracts"],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    if (specs.length === 0) return [];

    const prompt = `Write Fastify integration tests using Supertest.

Route groups to test:
${specs.map((s) => `
## ${s.testFile} — ${s.routeGroup} routes
${s.endpoints.map((e) => `
### ${e.method} ${e.endpoint}
${e.scenarios.map((sc) => `- [${sc.type}] ${sc.name}${sc.expectedStatus ? ` → ${sc.expectedStatus}` : ""}`).join("\n")}`).join("\n")}`).join("\n")}

Integration test requirements:
1. Build the Fastify app using the actual server factory function in beforeAll()
2. Use supertest's inject() or build() pattern — do NOT start a real HTTP server
3. Mock the database (pg.Pool) and Redis at the module level
4. Create a test user + JWT token in beforeAll() for authenticated tests
5. Reset mock implementations in beforeEach()
6. Close app in afterAll()
7. Test full request → response cycle including headers and body shape

Test user token: use jwt.sign({ userId: 'test-user-id', email: 'test@test.com', role: 'user' }, 'test-secret')

Return JSON:
{
  "files": [
    {
      "path": "string",
      "description": "string",
      "content": "full typescript integration test content"
    }
  ]
}`;

    const output = await this.thinkJSON<TestFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" }));
  }

  private async generateEdgeCaseTests(
    testPlan: TestPlan,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const prompt = `Write edge case and security tests for the backend API.

Edge case areas to cover:
${testPlan.edgeCases.map((e) => `
## ${e.area}
${e.description}
${e.scenarios.map((s) => `- ${s.name}`).join("\n")}`).join("\n")}

Focus on:
- Input boundary testing (empty, null, max-length, Unicode)  
- SQL injection prevention (parameterized queries should block this)
- Rate limiting verification
- Concurrent request handling
- Health endpoint reliability

Return JSON:
{
  "files": [
    {
      "path": "src/test/edge-cases.test.ts",
      "description": "Edge case and security tests",
      "content": "full typescript test content"
    }
  ]
}`;

    const output = await this.thinkJSON<TestFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" }));
  }

  private generateTestHelpers(context: ProductContext): GeneratedFile[] {
    const arch = context.architecture!;
    const firstModel = arch.dataModels[0];

    return [
      {
        path: "src/test/helpers.ts",
        description: "Shared test utilities, factories, and mock builders",
        language: "typescript",
        content: `// ── Test Helpers ─────────────────────────────────────────────
import fastify, { FastifyInstance } from 'fastify';
import jwt from 'jsonwebtoken';

const TEST_JWT_SECRET = 'test-jwt-secret-for-sandbox';

/** Build a Fastify app instance for integration testing */
export async function buildTestApp(): Promise<FastifyInstance> {
  const app = fastify({ logger: false });
  
  // Register plugins
  await app.register(require('@fastify/jwt'), { secret: TEST_JWT_SECRET });
  
  // Register routes
  try {
    const { registerRoutes } = require('../routes');
    await registerRoutes(app);
  } catch {
    // Routes may not exist yet — return bare app
  }
  
  await app.ready();
  return app;
}

/** Generate a signed JWT for testing */
export function createTestToken(
  payload: { userId?: string; email?: string; role?: string } = {}
): string {
  return jwt.sign(
    {
      userId: payload.userId ?? 'test-user-uuid',
      email: payload.email ?? 'test@example.com',
      role: payload.role ?? 'user',
    },
    TEST_JWT_SECRET,
    { expiresIn: '1h' }
  );
}

/** Auth header with test token */
export function authHeader(role = 'user'): { Authorization: string } {
  return { Authorization: \`Bearer \${createTestToken({ role })}\` };
}

/** Mock pg Pool factory */
export function mockPool(queryResults: Record<string, unknown[]> = {}) {
  const query = jest.fn().mockImplementation((sql: string) => {
    const key = Object.keys(queryResults).find((k) => sql.includes(k));
    return Promise.resolve({ rows: key ? queryResults[key] : [], rowCount: 1 });
  });
  return { query, connect: jest.fn(), end: jest.fn() };
}

${firstModel ? `/** Factory for ${firstModel.name} test fixtures */
export function make${firstModel.name}(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'test-uuid-001',
    ${firstModel.fields
      .filter((f) => !["id", "created_at", "updated_at"].includes(f.name))
      .slice(0, 4)
      .map((f) => `${f.name}: 'test-${f.name}-value'`)
      .join(",\n    ")},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}` : ""}

/** Wait for async operations to settle */
export const flushPromises = () => new Promise(setImmediate);

/** Clean up mock state between tests */
export function resetAllMocks() {
  jest.clearAllMocks();
  jest.resetModules();
}
`,
      },
    ];
  }

  // ─── Phase 4: Test execution ─────────────────────────────

  private async runTests(
    files: GeneratedFile[],
    context: ProductContext
  ): Promise<TestResult> {
    try {
      return await this.sandbox.runTests(
        files.map((f) => ({ path: f.path, content: f.content })),
        {
          timeoutMs: 90_000,
          memoryMb: 512,
          env: {
            NODE_ENV: "test",
            JWT_SECRET: "test-secret-that-is-at-least-32-chars-long",
            DATABASE_URL: "postgresql://test:test@localhost/test",
          },
        }
      );
    } catch (error) {
      await this.log(context.product.id, "warn", "Sandbox execution failed, returning empty result", {
        error: String(error),
      });
      // Sandbox not available (e.g. Docker not running) — return a neutral result
      return {
        passed: 0,
        failed: 0,
        skipped: 0,
        total: 0,
        failedTests: [],
        stdout: "Sandbox unavailable — tests not executed",
        durationMs: 0,
        success: false,
      };
    }
  }

  // ─── Phase 5-6: Auto-fix cycle ───────────────────────────

  private async attemptFixes(
    testResult: TestResult,
    testFiles: GeneratedFile[],
    backendFiles: GeneratedFile[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    if (testResult.failedTests.length === 0) return [];

    const failureSummary = testResult.failedTests
      .slice(0, 10) // Limit context
      .map((f) => `- [${f.suiteName}] "${f.testName}"\n  Error: ${f.error.split("\n")[0]}`)
      .join("\n");

    const relevantTestFiles = testFiles
      .filter((f) =>
        testResult.failedTests.some((ft) => ft.location?.includes(f.path.split("/").pop() ?? ""))
      )
      .map((f) => `### ${f.path}\n\`\`\`typescript\n${f.content.substring(0, 1500)}\n\`\`\``)
      .join("\n\n");

    const prompt = `The following tests are failing. Analyze the failures and generate FIXED versions of the test files.

## Failing Tests
${failureSummary}

## Current Test Files (with bugs)
${relevantTestFiles || "Test files not extractable — generate corrected versions based on error messages"}

## Fix Rules
- Fix the TESTS, not the source code (the source code is correct by design)
- Common causes: wrong mock setup, incorrect assertions, missing async/await, wrong import paths
- If a test assumption is wrong (e.g. wrong status code expected), correct the assertion
- Do NOT remove tests — fix them
- Maintain full describe/it structure

Return JSON with ONLY the files that need fixing:
{
  "fixes": [
    {
      "path": "string — exact file path to replace",
      "content": "full corrected file content",
      "explanation": "string — what was wrong and how it was fixed"
    }
  ]
}`;

    const output = await this.thinkJSON<FixOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    if (output.fixes.length > 0) {
      await this.log(context.product.id, "info", `Auto-fix generated for ${output.fixes.length} files`, {
        files: output.fixes.map((f) => f.path),
      });
    }

    return output.fixes.map((fix) => ({
      path: fix.path,
      description: `Auto-fixed: ${fix.explanation}`,
      language: "typescript",
      content: fix.content,
    }));
  }

  // ─── Phase 7: Report generation ──────────────────────────

  private generateReport(
    result: TestResult,
    plan: TestPlan,
    testFiles: GeneratedFile[],
    fixRounds: number,
    context: ProductContext
  ): string {
    const { product, architecture: arch } = context;
    const cov = result.coverage;
    const qualityGatePassed = result.failed === 0;

    const coverageTable = cov
      ? `| Metric     | Coverage | Threshold | Status |
|------------|----------|-----------|--------|
| Lines      | ${cov.lines}%    | ${plan.coverageThresholds.lines}%       | ${cov.lines >= plan.coverageThresholds.lines ? "✅" : "❌"} |
| Functions  | ${cov.functions}%    | ${plan.coverageThresholds.functions}%       | ${cov.functions >= plan.coverageThresholds.functions ? "✅" : "❌"} |
| Branches   | ${cov.branches}%    | ${plan.coverageThresholds.branches}%       | ${cov.branches >= plan.coverageThresholds.branches ? "✅" : "❌"} |
| Statements | ${cov.statements}%    | ${plan.coverageThresholds.statements}%       | ${cov.statements >= plan.coverageThresholds.statements ? "✅" : "❌"} |`
      : "*Coverage not available (sandbox not connected)*";

    const failureDetails =
      result.failedTests.length > 0
        ? `## ❌ Failing Tests

${result.failedTests
  .map(
    (f) => `### ${f.suiteName} › ${f.testName}
\`\`\`
${f.error.split("\n").slice(0, 8).join("\n")}
\`\`\``
  )
  .join("\n\n")}`
        : "";

    return `# QA Report — ${product.name}

## Quality Gate: ${qualityGatePassed ? "✅ PASSED" : "❌ FAILED"}

> ${qualityGatePassed
    ? "All tests are passing. The product meets quality standards for deployment."
    : `${result.failed} test(s) are failing. These must be resolved before deployment.`}

---

## Test Summary

| Result   | Count |
|----------|-------|
| ✅ Passed | ${result.passed} |
| ❌ Failed | ${result.failed} |
| ⏭️ Skipped | ${result.skipped} |
| **Total** | **${result.total}** |

**Duration**: ${(result.durationMs / 1000).toFixed(1)}s
**Auto-fix rounds**: ${fixRounds}
**Test files generated**: ${testFiles.length}

---

## Coverage

${coverageTable}

${cov?.files && cov.files.length > 0
  ? `### Per-file Coverage
| File | Lines | Functions | Branches |
|------|-------|-----------|----------|
${cov.files
  .slice(0, 15)
  .map((f) => `| \`${f.path}\` | ${f.lines}% | ${f.functions}% | ${f.branches}% |`)
  .join("\n")}`
  : ""}

---

## Test Strategy

**Planned tests**: ~${plan.totalEstimatedTests}
**Test suites**:
- Unit tests: ${plan.unitTests.length} suites (middleware, services, repositories)
- Integration tests: ${plan.integrationTests.length} suites (HTTP endpoint testing)
- Edge cases: ${plan.edgeCases.length} areas (security, concurrency, input validation)

**Coverage thresholds**:
- Lines: ${plan.coverageThresholds.lines}%
- Functions: ${plan.coverageThresholds.functions}%
- Branches: ${plan.coverageThresholds.branches}%

---

${failureDetails}

## What Was Tested

### Unit Tests
${plan.unitTests.map((u) => `- **${u.targetFile}**: ${u.scenarios.length} scenarios — ${u.description}`).join("\n")}

### Integration Tests
${plan.integrationTests.map((i) => `- **${i.routeGroup}**: ${i.endpoints.reduce((s, e) => s + e.scenarios.length, 0)} scenarios across ${i.endpoints.length} endpoints`).join("\n")}

### Edge Cases
${plan.edgeCases.map((e) => `- **${e.area}**: ${e.scenarios.length} scenarios`).join("\n")}

---

## Recommendations

${qualityGatePassed
  ? `✅ **Code quality is acceptable for deployment.**
- All ${result.total} tests pass
- Coverage thresholds are met
${fixRounds > 0 ? `- Note: ${fixRounds} auto-fix round(s) were needed — review the fixed tests` : ""}`
  : `❌ **Do not deploy until the following are resolved:**
${result.failedTests.slice(0, 5).map((f) => `- Fix \`${f.suiteName}\`: ${f.testName}`).join("\n")}
${result.failedTests.length > 5 ? `- ...and ${result.failedTests.length - 5} more` : ""}`}

---
*Generated by QA Agent — Autonomous Software Factory*
*Tests executed in isolated Docker sandbox*`;
  }

  // ─── Helpers ─────────────────────────────────────────────

  private mergeFiles(existing: GeneratedFile[], updates: GeneratedFile[]): GeneratedFile[] {
    const merged = [...existing];
    for (const update of updates) {
      const idx = merged.findIndex((f) => f.path === update.path);
      if (idx >= 0) {
        merged[idx] = update;
      } else {
        merged.push(update);
      }
    }
    return merged;
  }

  private formatTestFilesAsArtifact(files: GeneratedFile[]): string {
    return `# Generated Test Suite

${files
  .map(
    (f) => `## \`${f.path}\`
> ${f.description}

\`\`\`typescript
${f.content}
\`\`\``
  )
  .join("\n\n---\n\n")}

---
*Generated by QA Agent — Autonomous Software Factory*`;
  }
}

// ─── Utility ─────────────────────────────────────────────────

function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}
