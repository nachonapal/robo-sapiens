// ============================================================
// AUTONOMOUS FACTORY — Test Strategy Planner
// Analyzes generated backend code and plans test coverage:
// - Unit tests per service/repository
// - Integration tests per route group
// - Edge cases derived from API contracts
// - Performance thresholds from PRD success metrics
// ============================================================

import { APIContract, DataModel, PRD } from "../../shared/types";
import { GeneratedFile, parseProjectArtifact } from "../backend_dev/code_writer";

export interface TestPlan {
  unitTests: UnitTestSpec[];
  integrationTests: IntegrationTestSpec[];
  edgeCases: EdgeCaseSpec[];
  coverageThresholds: CoverageThresholds;
  totalEstimatedTests: number;
}

export interface UnitTestSpec {
  targetFile: string;       // File being tested
  testFile: string;         // Where to write the test
  description: string;
  scenarios: TestScenario[];
}

export interface IntegrationTestSpec {
  routeGroup: string;       // e.g. "users"
  testFile: string;
  description: string;
  endpoints: EndpointTestSpec[];
}

export interface EndpointTestSpec {
  method: string;
  endpoint: string;
  description: string;
  scenarios: TestScenario[];
}

export interface TestScenario {
  name: string;
  type: "happy_path" | "validation_error" | "auth_error" | "not_found" | "conflict" | "edge_case";
  input: Record<string, unknown>;
  expectedStatus?: number;
  expectedFields?: string[];
  expectedError?: string;
}

export interface EdgeCaseSpec {
  area: string;
  description: string;
  scenarios: TestScenario[];
}

export interface CoverageThresholds {
  lines: number;
  functions: number;
  branches: number;
  statements: number;
}

// ─── Strategy Planner ────────────────────────────────────────

export function buildTestPlan(
  contracts: APIContract[],
  dataModels: DataModel[],
  prd?: PRD,
  backendFiles?: GeneratedFile[]
): TestPlan {
  const unitTests = planUnitTests(dataModels, backendFiles);
  const integrationTests = planIntegrationTests(contracts);
  const edgeCases = planEdgeCases(contracts, dataModels);
  const coverageThresholds = deriveCoverageThresholds(prd);

  const totalEstimatedTests =
    unitTests.reduce((sum, u) => sum + u.scenarios.length, 0) +
    integrationTests.reduce(
      (sum, i) => sum + i.endpoints.reduce((s, e) => s + e.scenarios.length, 0),
      0
    ) +
    edgeCases.reduce((sum, e) => sum + e.scenarios.length, 0);

  return {
    unitTests,
    integrationTests,
    edgeCases,
    coverageThresholds,
    totalEstimatedTests,
  };
}

function planUnitTests(
  dataModels: DataModel[],
  backendFiles?: GeneratedFile[]
): UnitTestSpec[] {
  const tests: UnitTestSpec[] = [];

  // Auth middleware tests
  tests.push({
    targetFile: "src/middleware/auth.ts",
    testFile: "src/middleware/auth.test.ts",
    description: "JWT authentication middleware",
    scenarios: [
      { name: "rejects missing token", type: "auth_error", input: {}, expectedStatus: 401 },
      { name: "rejects expired token", type: "auth_error", input: { token: "expired" }, expectedStatus: 401 },
      { name: "rejects tampered token", type: "auth_error", input: { token: "tampered" }, expectedStatus: 401 },
      { name: "accepts valid token", type: "happy_path", input: { token: "valid" }, expectedFields: ["userId", "email"] },
      { name: "requireRole allows matching role", type: "happy_path", input: { role: "admin" } },
      { name: "requireRole blocks wrong role", type: "auth_error", input: { role: "user" }, expectedStatus: 403 },
    ],
  });

  // Config validation tests
  tests.push({
    targetFile: "src/config/index.ts",
    testFile: "src/config/config.test.ts",
    description: "Environment configuration validation",
    scenarios: [
      { name: "loads valid config", type: "happy_path", input: { DATABASE_URL: "postgresql://test:test@localhost/db", JWT_SECRET: "at-least-32-characters-long-secret" } },
      { name: "rejects missing DATABASE_URL", type: "validation_error", input: {} },
      { name: "rejects short JWT_SECRET", type: "validation_error", input: { JWT_SECRET: "short" } },
      { name: "applies defaults for optional fields", type: "happy_path", input: {} },
    ],
  });

  // Per-model repository tests
  for (const model of dataModels) {
    const modelLower = model.name.toLowerCase();
    tests.push({
      targetFile: `src/db/repositories/${modelLower}.repository.ts`,
      testFile: `src/db/repositories/${modelLower}.repository.test.ts`,
      description: `${model.name} repository data access layer`,
      scenarios: [
        { name: `create ${modelLower}`, type: "happy_path", input: buildCreateInput(model), expectedFields: ["id", "createdAt"] },
        { name: `findById existing ${modelLower}`, type: "happy_path", input: { id: "uuid" }, expectedFields: model.fields.slice(0, 3).map((f) => f.name) },
        { name: `findById non-existent ${modelLower}`, type: "not_found", input: { id: "non-existent-uuid" } },
        { name: `update ${modelLower}`, type: "happy_path", input: { id: "uuid", ...buildUpdateInput(model) }, expectedFields: ["updatedAt"] },
        { name: `delete ${modelLower}`, type: "happy_path", input: { id: "uuid" } },
        { name: `findAll returns array`, type: "happy_path", input: {}, expectedFields: [] },
      ],
    });

    // Service layer tests
    tests.push({
      targetFile: `src/services/${modelLower}.service.ts`,
      testFile: `src/services/${modelLower}.service.test.ts`,
      description: `${model.name} service business logic`,
      scenarios: [
        { name: `creates ${modelLower} and returns it`, type: "happy_path", input: buildCreateInput(model) },
        { name: `throws NOT_FOUND for missing ${modelLower}`, type: "not_found", input: { id: "missing" }, expectedError: "NOT_FOUND" },
        { name: `validates required fields`, type: "validation_error", input: {} },
      ],
    });
  }

  return tests;
}

function planIntegrationTests(contracts: APIContract[]): IntegrationTestSpec[] {
  // Group by resource
  const groups: Record<string, APIContract[]> = {};
  for (const c of contracts) {
    const resource = c.endpoint.split("/")[3] ?? "misc";
    if (!groups[resource]) groups[resource] = [];
    groups[resource].push(c);
  }

  return Object.entries(groups).map(([resource, resourceContracts]) => ({
    routeGroup: resource,
    testFile: `src/routes/${resource}.integration.test.ts`,
    description: `${resource} HTTP endpoint integration tests`,
    endpoints: resourceContracts.map((c) =>
      planEndpointTests(c)
    ),
  }));
}

function planEndpointTests(contract: APIContract): EndpointTestSpec {
  const scenarios: TestScenario[] = [];
  const isAuth = (contract as { authentication?: boolean }).authentication !== false;

  // Happy path
  scenarios.push({
    name: `${contract.method} ${contract.endpoint} — success`,
    type: "happy_path",
    input: buildRequestInput(contract),
    expectedStatus: contract.method === "POST" ? 201 : 200,
    expectedFields: Object.keys(contract.response ?? {}),
  });

  // Auth check
  if (isAuth) {
    scenarios.push({
      name: `${contract.method} ${contract.endpoint} — rejects unauthenticated`,
      type: "auth_error",
      input: { noToken: true },
      expectedStatus: 401,
      expectedError: "UNAUTHORIZED",
    });
  }

  // Validation errors (for POST/PUT/PATCH with body)
  if (["POST", "PUT", "PATCH"].includes(contract.method)) {
    scenarios.push({
      name: `${contract.method} ${contract.endpoint} — rejects empty body`,
      type: "validation_error",
      input: { body: {} },
      expectedStatus: 400,
      expectedError: "VALIDATION_ERROR",
    });
  }

  // Not found (for endpoints with :id param)
  if (contract.endpoint.includes(":id") || contract.endpoint.includes("{id}")) {
    scenarios.push({
      name: `${contract.method} ${contract.endpoint} — 404 for unknown id`,
      type: "not_found",
      input: { params: { id: "00000000-0000-0000-0000-000000000000" } },
      expectedStatus: 404,
      expectedError: "NOT_FOUND",
    });
  }

  return {
    method: contract.method,
    endpoint: contract.endpoint,
    description: contract.description,
    scenarios,
  };
}

function planEdgeCases(
  contracts: APIContract[],
  dataModels: DataModel[]
): EdgeCaseSpec[] {
  return [
    {
      area: "Rate Limiting",
      description: "Verify rate limiting triggers on exceeded request volume",
      scenarios: [
        { name: "blocks after limit exceeded", type: "edge_case", input: { requestCount: 101 }, expectedStatus: 429 },
        { name: "resets after window expires", type: "edge_case", input: { waitForReset: true }, expectedStatus: 200 },
      ],
    },
    {
      area: "Input Sanitization",
      description: "Verify malicious inputs are rejected or sanitized",
      scenarios: [
        { name: "rejects SQL injection attempt", type: "validation_error", input: { body: { name: "'; DROP TABLE users;--" } }, expectedStatus: 400 },
        { name: "handles Unicode edge cases", type: "happy_path", input: { body: { name: "用户名 🎉" } } },
        { name: "rejects oversized payload", type: "validation_error", input: { body: { data: "x".repeat(10_001) } }, expectedStatus: 413 },
      ],
    },
    {
      area: "Concurrent Requests",
      description: "Verify the API handles concurrent access safely",
      scenarios: [
        { name: "handles 10 concurrent creates", type: "edge_case", input: { concurrency: 10 } },
        { name: "prevents duplicate resource creation", type: "conflict", input: { duplicate: true }, expectedStatus: 409 },
      ],
    },
    {
      area: "Health Check",
      description: "Verify health and readiness endpoints",
      scenarios: [
        { name: "GET /health returns 200", type: "happy_path", input: {}, expectedStatus: 200, expectedFields: ["status"] },
        { name: "health includes uptime", type: "happy_path", input: {}, expectedFields: ["uptime"] },
      ],
    },
  ];
}

function deriveCoverageThresholds(prd?: PRD): CoverageThresholds {
  // Higher coverage for security-sensitive or complex products
  const isHighRisk = prd?.technicalConstraints.some((c) =>
    /security|hipaa|gdpr|financial|compliance/.test(c.toLowerCase())
  );

  return {
    lines: isHighRisk ? 85 : 80,
    functions: isHighRisk ? 90 : 85,
    branches: isHighRisk ? 80 : 70,
    statements: isHighRisk ? 85 : 80,
  };
}

// ─── Helpers ─────────────────────────────────────────────────

function buildCreateInput(model: DataModel): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const field of model.fields) {
    if (["id", "created_at", "updated_at", "createdAt", "updatedAt"].includes(field.name)) continue;
    input[field.name] = mockValue(field.type, field.name);
  }
  return input;
}

function buildUpdateInput(model: DataModel): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  const updateableFields = model.fields.filter(
    (f) => !["id", "created_at", "updated_at", "createdAt", "updatedAt"].includes(f.name)
  );
  if (updateableFields.length > 0) {
    const field = updateableFields[0];
    input[field.name] = mockValue(field.type, field.name) + "_updated";
  }
  return input;
}

function buildRequestInput(contract: APIContract): Record<string, unknown> {
  const req = contract.request as {
    body?: Record<string, unknown>;
    params?: Record<string, string>;
    headers?: Record<string, string>;
  };
  return {
    body: req.body ?? {},
    params: req.params ?? {},
  };
}

function mockValue(type: string, fieldName: string): unknown {
  const t = type.toLowerCase();
  if (fieldName.includes("email")) return "test@example.com";
  if (fieldName.includes("password")) return "SecurePassword123!";
  if (fieldName.includes("name")) return "Test Name";
  if (fieldName.includes("url")) return "https://example.com";
  if (t.includes("uuid") || t.includes("id")) return "00000000-0000-0000-0000-000000000001";
  if (t.includes("int") || t.includes("number") || t.includes("numeric")) return 42;
  if (t.includes("bool")) return true;
  if (t.includes("timestamptz") || t.includes("timestamp") || t.includes("date")) return new Date().toISOString();
  if (t.includes("jsonb") || t.includes("json")) return { key: "value" };
  return "test-value";
}
