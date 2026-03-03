// ============================================================
// AUTONOMOUS FACTORY — Sandbox Runner
// Executes generated code in isolated Docker containers.
// Used by QA Agent to run tests and by DevOps Agent to verify
// Docker builds. Results are captured and returned to caller.
// ============================================================

import { execFile } from "child_process";
import { promisify } from "util";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import { Logger } from "../../shared/utils/logger";

const execFileAsync = promisify(execFile);
const logger = new Logger("sandbox");

export interface SandboxOptions {
  /** Max execution time in milliseconds */
  timeoutMs?: number;
  /** Max memory in MB */
  memoryMb?: number;
  /** Environment variables to inject */
  env?: Record<string, string>;
  /** Working directory inside container */
  workdir?: string;
}

export interface SandboxResult {
  success: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export interface TestResult {
  passed: number;
  failed: number;
  skipped: number;
  total: number;
  coverage?: CoverageReport;
  failedTests: FailedTest[];
  stdout: string;
  durationMs: number;
  success: boolean;
}

export interface FailedTest {
  suiteName: string;
  testName: string;
  error: string;
  location?: string;
}

export interface CoverageReport {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
  files: Array<{
    path: string;
    lines: number;
    functions: number;
    branches: number;
  }>;
}

// ─── Main sandbox executor ───────────────────────────────────

export class SandboxRunner {
  private tmpDir: string;

  constructor() {
    this.tmpDir = os.tmpdir();
  }

  /**
   * Writes project files to a temp directory and runs the test suite.
   * Returns structured test results parsed from Jest JSON output.
   */
  async runTests(
    files: Array<{ path: string; content: string }>,
    options: SandboxOptions = {}
  ): Promise<TestResult> {
    const projectDir = await this.createTempProject(files);

    try {
      logger.info("Running tests in sandbox", { projectDir, fileCount: files.length });

      // Install dependencies first
      const installResult = await this.runInContainer(
        projectDir,
        ["sh", "-c", "npm install --prefer-offline 2>&1 | tail -5"],
        { timeoutMs: 120_000, ...options }
      );

      if (!installResult.success && installResult.exitCode !== 0) {
        logger.warn("npm install had issues, continuing anyway", {
          stderr: installResult.stderr.substring(0, 500),
        });
      }

      // Run Jest with JSON reporter for structured output
      const testResult = await this.runInContainer(
        projectDir,
        ["sh", "-c", "npx jest --json --coverage --passWithNoTests --forceExit 2>/dev/null || true"],
        { timeoutMs: options.timeoutMs ?? 90_000, ...options }
      );

      return this.parseJestOutput(testResult);
    } finally {
      // Clean up temp directory
      await fs.rm(projectDir, { recursive: true, force: true });
    }
  }

  /**
   * Writes files, runs npm install + build to verify compilation.
   */
  async verifyBuild(
    files: Array<{ path: string; content: string }>,
    options: SandboxOptions = {}
  ): Promise<SandboxResult> {
    const projectDir = await this.createTempProject(files);

    try {
      const result = await this.runInContainer(
        projectDir,
        ["sh", "-c", "npm install --prefer-offline && npx tsc --noEmit 2>&1"],
        { timeoutMs: 120_000, ...options }
      );
      return result;
    } finally {
      await fs.rm(projectDir, { recursive: true, force: true });
    }
  }

  /**
   * Runs a command inside an isolated Docker container.
   */
  private async runInContainer(
    projectDir: string,
    cmd: string[],
    options: SandboxOptions
  ): Promise<SandboxResult> {
    const {
      timeoutMs = 60_000,
      memoryMb = 512,
      env = {},
      workdir = "/app",
    } = options;

    const envArgs = Object.entries({
      NODE_ENV: "test",
      JWT_SECRET: "test-jwt-secret-for-sandbox",
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      ...env,
    }).flatMap(([k, v]) => ["-e", `${k}=${v}`]);

    const dockerArgs = [
      "run",
      "--rm",
      "--network=none",           // No network access during tests
      `--memory=${memoryMb}m`,
      "--memory-swap=0",
      "--cpus=1",
      "--read-only",
      "--tmpfs=/tmp:size=100m",
      "-v",
      `${projectDir}:${workdir}:ro`,
      "--tmpfs",
      `${workdir}/node_modules:size=300m`,
      "--tmpfs",
      `${workdir}/dist:size=50m`,
      "-w",
      workdir,
      ...envArgs,
      "node:20-alpine",
      ...cmd,
    ];

    const start = Date.now();
    let timedOut = false;

    try {
      const { stdout, stderr } = await Promise.race([
        execFileAsync("docker", dockerArgs, {
          maxBuffer: 10 * 1024 * 1024, // 10MB
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => {
            timedOut = true;
            reject(new Error("SANDBOX_TIMEOUT"));
          }, timeoutMs)
        ),
      ]);

      return {
        success: true,
        exitCode: 0,
        stdout,
        stderr,
        durationMs: Date.now() - start,
        timedOut: false,
      };
    } catch (err: unknown) {
      const error = err as { code?: number; stdout?: string; stderr?: string; message?: string };
      return {
        success: !timedOut && (error.code ?? 1) === 0,
        exitCode: error.code ?? (timedOut ? 124 : 1),
        stdout: error.stdout ?? "",
        stderr: error.stderr ?? error.message ?? "",
        durationMs: Date.now() - start,
        timedOut,
      };
    }
  }

  /**
   * Creates a temporary directory and writes all project files.
   */
  private async createTempProject(
    files: Array<{ path: string; content: string }>
  ): Promise<string> {
    const projectDir = await fs.mkdtemp(path.join(this.tmpDir, "factory-sandbox-"));

    for (const file of files) {
      const fullPath = path.join(projectDir, file.path);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, file.content, "utf-8");
    }

    return projectDir;
  }

  /**
   * Parses Jest's --json output into structured TestResult.
   */
  private parseJestOutput(result: SandboxResult): TestResult {
    // Try to extract JSON from stdout (Jest outputs JSON even on failure)
    const jsonMatch = result.stdout.match(/\{[\s\S]*"testResults"[\s\S]*\}/);

    if (!jsonMatch) {
      // No JSON found — Jest probably failed to start
      logger.warn("Could not parse Jest JSON output", {
        stdout: result.stdout.substring(0, 300),
      });
      return {
        passed: 0,
        failed: 0,
        skipped: 0,
        total: 0,
        failedTests: [],
        stdout: result.stdout,
        durationMs: result.durationMs,
        success: false,
      };
    }

    try {
      const jestOutput = JSON.parse(jsonMatch[0]);

      const passed = jestOutput.numPassedTests ?? 0;
      const failed = jestOutput.numFailedTests ?? 0;
      const skipped = jestOutput.numPendingTests ?? 0;
      const total = passed + failed + skipped;

      // Extract failed test details
      const failedTests: FailedTest[] = [];
      for (const suite of jestOutput.testResults ?? []) {
        for (const test of suite.testResults ?? []) {
          if (test.status === "failed") {
            failedTests.push({
              suiteName: suite.testFilePath?.split("/").pop() ?? "unknown",
              testName: test.fullName ?? test.title,
              error: test.failureMessages?.[0] ?? "Unknown error",
              location: suite.testFilePath,
            });
          }
        }
      }

      // Parse coverage
      const coverage = this.parseCoverage(jestOutput.coverageMap);

      return {
        passed,
        failed,
        skipped,
        total,
        coverage,
        failedTests,
        stdout: result.stdout,
        durationMs: result.durationMs,
        success: failed === 0 && !result.timedOut,
      };
    } catch (err) {
      logger.error("Failed to parse Jest JSON", { error: String(err) });
      return {
        passed: 0,
        failed: 1,
        skipped: 0,
        total: 1,
        failedTests: [{ suiteName: "parse", testName: "Jest output parsing", error: String(err) }],
        stdout: result.stdout,
        durationMs: result.durationMs,
        success: false,
      };
    }
  }

  private parseCoverage(coverageMap: unknown): CoverageReport | undefined {
    if (!coverageMap || typeof coverageMap !== "object") return undefined;

    const files: CoverageReport["files"] = [];
    let totalLines = 0;
    let totalFunctions = 0;
    let totalBranches = 0;
    let fileCount = 0;

    for (const [filePath, data] of Object.entries(
      coverageMap as Record<string, Record<string, unknown>>
    )) {
      const s = data.s as Record<string, number> | undefined;
      const f = data.f as Record<string, number> | undefined;
      const b = data.b as Record<string, number[][]> | undefined;

      if (!s) continue;

      const stmtValues = Object.values(s);
      const fnValues = Object.values(f ?? {});
      const branchValues = Object.values(b ?? {}).flatMap((arr) => arr.flat());

      const lineCov = stmtValues.length > 0
        ? Math.round((stmtValues.filter((v) => v > 0).length / stmtValues.length) * 100)
        : 100;
      const fnCov = fnValues.length > 0
        ? Math.round((fnValues.filter((v) => v > 0).length / fnValues.length) * 100)
        : 100;
      const branchCov = branchValues.length > 0
        ? Math.round((branchValues.filter((v) => v > 0).length / branchValues.length) * 100)
        : 100;

      files.push({ path: filePath.split("/").slice(-2).join("/"), lines: lineCov, functions: fnCov, branches: branchCov });
      totalLines += lineCov;
      totalFunctions += fnCov;
      totalBranches += branchCov;
      fileCount++;
    }

    if (fileCount === 0) return undefined;

    return {
      lines: Math.round(totalLines / fileCount),
      statements: Math.round(totalLines / fileCount),
      functions: Math.round(totalFunctions / fileCount),
      branches: Math.round(totalBranches / fileCount),
      files,
    };
  }
}

// ─── Fallback: Parse coverage without Docker (dry-run mode) ─

export function createMockTestResult(passed: number, failed: number): TestResult {
  return {
    passed,
    failed,
    skipped: 0,
    total: passed + failed,
    failedTests: [],
    stdout: `✓ ${passed} tests passed${failed > 0 ? `\n✗ ${failed} tests failed` : ""}`,
    durationMs: 1200,
    success: failed === 0,
  };
}
