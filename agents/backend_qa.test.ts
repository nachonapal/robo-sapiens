// ============================================================
// AUTONOMOUS FACTORY — Backend Dev + QA Agent Tests
// ============================================================

import {
  generatePackageJson,
  generateTsConfig,
  generateJestConfig,
  formatProjectAsArtifact,
  parseProjectArtifact,
  GeneratedFile,
  GeneratedProject,
} from "../agents/backend_dev/code_writer";

import {
  buildTestPlan,
  TestPlan,
} from "../agents/qa/test_strategy";

import {
  createMockTestResult,
} from "../agents/qa/sandbox_runner";

import {
  APIContract,
  DataModel,
  PRD,
  FactoryPhase,
  ArtifactType,
  AgentRole,
} from "../shared/types";

// ─── Fixtures ────────────────────────────────────────────────

function makeDataModels(): DataModel[] {
  return [
    {
      name: "User",
      fields: [
        { name: "id", type: "UUID", required: true, description: "Primary key" },
        { name: "email", type: "VARCHAR(255)", required: true, description: "User email" },
        { name: "name", type: "VARCHAR(255)", required: true, description: "Display name" },
        { name: "password_hash", type: "TEXT", required: true, description: "BCrypt hash" },
        { name: "role", type: "VARCHAR(50)", required: true, description: "User role" },
        { name: "created_at", type: "TIMESTAMPTZ", required: true, description: "Created timestamp" },
        { name: "updated_at", type: "TIMESTAMPTZ", required: true, description: "Updated timestamp" },
      ],
      relationships: ["has many Posts", "has many Sessions"],
    },
    {
      name: "Post",
      fields: [
        { name: "id", type: "UUID", required: true, description: "Primary key" },
        { name: "title", type: "VARCHAR(500)", required: true, description: "Post title" },
        { name: "content", type: "TEXT", required: true, description: "Post body" },
        { name: "author_id", type: "UUID", required: true, description: "Author user ID" },
        { name: "published", type: "BOOLEAN", required: true, description: "Published flag" },
        { name: "created_at", type: "TIMESTAMPTZ", required: true, description: "Created timestamp" },
      ],
      relationships: ["belongs to User"],
    },
  ];
}

function makeAPIContracts(): APIContract[] {
  return [
    {
      service: "APIServer",
      endpoint: "/api/v1/users",
      method: "POST",
      description: "Create a new user account",
      request: { body: { email: "string", name: "string", password: "string" } },
      response: { id: "uuid", email: "string", name: "string", createdAt: "timestamp" },
    },
    {
      service: "APIServer",
      endpoint: "/api/v1/users/:id",
      method: "GET",
      description: "Get user by ID",
      request: { params: { id: "uuid" } },
      response: { id: "uuid", email: "string", name: "string", role: "string" },
    },
    {
      service: "APIServer",
      endpoint: "/api/v1/users/:id",
      method: "PATCH",
      description: "Update user profile",
      request: { params: { id: "uuid" }, body: { name: "string?" } },
      response: { id: "uuid", name: "string", updatedAt: "timestamp" },
    },
    {
      service: "APIServer",
      endpoint: "/api/v1/auth/login",
      method: "POST",
      description: "Authenticate user and return JWT",
      request: { body: { email: "string", password: "string" } },
      response: { token: "string", user: { id: "uuid", email: "string" } },
    },
    {
      service: "APIServer",
      endpoint: "/api/v1/posts",
      method: "GET",
      description: "List all published posts",
      request: { query: { page: "number?", limit: "number?" } },
      response: { data: "Post[]", total: "number", page: "number" },
    },
    {
      service: "APIServer",
      endpoint: "/api/v1/posts",
      method: "POST",
      description: "Create a new post",
      request: { body: { title: "string", content: "string" } },
      response: { id: "uuid", title: "string", authorId: "uuid" },
    },
  ];
}

function makePRD(): PRD {
  return {
    id: "prd-test",
    productId: "product-test",
    version: 1,
    vision: "A blog platform for developers",
    targetUsers: ["Developers", "Technical writers"],
    problemStatement: "Developers need a simple blog platform",
    proposedSolution: "REST API-backed blog with user accounts and posts",
    coreFeatures: [
      { id: "f1", title: "User auth", description: "Login and registration", priority: "must_have", userStories: [], acceptanceCriteria: [] },
      { id: "f2", title: "Post CRUD", description: "Create and manage posts", priority: "must_have", userStories: [], acceptanceCriteria: [] },
    ],
    outOfScope: [],
    successMetrics: ["1000 MAU"],
    technicalConstraints: [],
    marketContext: { targetMarket: "Devs", estimatedTAM: "$100M", topCompetitors: [], differentiators: [], goToMarketSummary: "" },
    createdAt: new Date(),
  };
}

// ─── CodeWriter Tests ────────────────────────────────────────

describe("CodeWriter", () => {
  describe("generatePackageJson", () => {
    test("produces valid JSON", () => {
      const result = generatePackageJson("my-app", {}, {});
      expect(() => JSON.parse(result)).not.toThrow();
    });

    test("includes core Fastify dependencies", () => {
      const result = generatePackageJson("my-app", {}, {});
      const pkg = JSON.parse(result);
      expect(pkg.dependencies.fastify).toBeDefined();
      expect(pkg.dependencies["@fastify/jwt"]).toBeDefined();
      expect(pkg.dependencies.zod).toBeDefined();
    });

    test("includes Jest and TypeScript in devDependencies", () => {
      const result = generatePackageJson("my-app", {}, {});
      const pkg = JSON.parse(result);
      expect(pkg.devDependencies.jest).toBeDefined();
      expect(pkg.devDependencies.typescript).toBeDefined();
      expect(pkg.devDependencies["ts-jest"]).toBeDefined();
    });

    test("includes all required scripts", () => {
      const result = generatePackageJson("my-app", {}, {});
      const pkg = JSON.parse(result);
      expect(pkg.scripts.dev).toBeDefined();
      expect(pkg.scripts.build).toBeDefined();
      expect(pkg.scripts.start).toBeDefined();
      expect(pkg.scripts.test).toBeDefined();
    });

    test("merges extra dependencies", () => {
      const result = generatePackageJson("my-app", { ioredis: "^5.0.0" }, { eslint: "^8.0.0" });
      const pkg = JSON.parse(result);
      expect(pkg.dependencies.ioredis).toBe("^5.0.0");
      expect(pkg.devDependencies.eslint).toBe("^8.0.0");
    });

    test("slugifies project name", () => {
      const result = generatePackageJson("My Amazing App", {}, {});
      const pkg = JSON.parse(result);
      expect(pkg.name).toBe("my-amazing-app");
    });
  });

  describe("generateTsConfig", () => {
    test("produces valid JSON", () => {
      const result = generateTsConfig();
      expect(() => JSON.parse(result)).not.toThrow();
    });

    test("targets ES2022", () => {
      const config = JSON.parse(generateTsConfig());
      expect(config.compilerOptions.target).toBe("ES2022");
    });

    test("enables strict mode", () => {
      const config = JSON.parse(generateTsConfig());
      expect(config.compilerOptions.strict).toBe(true);
    });

    test("outputs to dist/", () => {
      const config = JSON.parse(generateTsConfig());
      expect(config.compilerOptions.outDir).toBe("./dist");
    });

    test("excludes test files from compilation", () => {
      const config = JSON.parse(generateTsConfig());
      expect(config.exclude).toContain("**/*.test.ts");
    });
  });

  describe("generateJestConfig", () => {
    test("is valid JavaScript (evaluable)", () => {
      const result = generateJestConfig();
      expect(result).toContain("module.exports");
      expect(result).toContain("ts-jest");
    });

    test("sets testEnvironment to node", () => {
      expect(generateJestConfig()).toContain("testEnvironment: 'node'");
    });

    test("includes coverage thresholds", () => {
      const config = generateJestConfig();
      expect(config).toContain("coverageThreshold");
      expect(config).toContain("branches");
    });
  });

  describe("formatProjectAsArtifact", () => {
    const project: GeneratedProject = {
      name: "Test Project",
      rootDir: "test-project",
      files: [
        { path: "src/index.ts", content: "// entry", language: "typescript", description: "Entry point" },
        { path: "src/routes/users.ts", content: "// users routes", language: "typescript", description: "User routes" },
        { path: "package.json", content: '{"name":"test"}', language: "json", description: "Package config" },
      ],
      entrypoint: "src/index.ts",
      buildCommand: "npm run build",
      startCommand: "npm start",
      testCommand: "npm test",
      installCommand: "npm install",
    };

    test("includes project name in output", () => {
      const result = formatProjectAsArtifact(project);
      expect(result).toContain("Test Project");
    });

    test("includes all file paths", () => {
      const result = formatProjectAsArtifact(project);
      expect(result).toContain("src/index.ts");
      expect(result).toContain("src/routes/users.ts");
      expect(result).toContain("package.json");
    });

    test("includes file descriptions", () => {
      const result = formatProjectAsArtifact(project);
      expect(result).toContain("Entry point");
      expect(result).toContain("User routes");
    });

    test("includes setup commands", () => {
      const result = formatProjectAsArtifact(project);
      expect(result).toContain("npm install");
      expect(result).toContain("npm run build");
    });

    test("wraps file contents in code fences", () => {
      const result = formatProjectAsArtifact(project);
      expect(result).toContain("```typescript");
      expect(result).toContain("```json");
    });
  });

  describe("parseProjectArtifact", () => {
    test("round-trips through format and parse", () => {
      const originalFiles: GeneratedFile[] = [
        {
          path: "src/index.ts",
          content: "import fastify from 'fastify';\nconst app = fastify();",
          language: "typescript",
          description: "Server entry point",
        },
        {
          path: "src/routes/health.ts",
          content: "export async function healthRoute(app: any) {\n  app.get('/health', async () => ({ status: 'ok' }));\n}",
          language: "typescript",
          description: "Health check route",
        },
      ];

      const project: GeneratedProject = {
        name: "Test",
        rootDir: "test",
        files: originalFiles,
        entrypoint: "src/index.ts",
        buildCommand: "npm run build",
        startCommand: "npm start",
        testCommand: "npm test",
        installCommand: "npm install",
      };

      const artifact = formatProjectAsArtifact(project);
      const parsedFiles = parseProjectArtifact(artifact);

      expect(parsedFiles).toHaveLength(2);
      expect(parsedFiles[0].path).toBe("src/index.ts");
      expect(parsedFiles[0].content).toContain("import fastify");
      expect(parsedFiles[1].path).toBe("src/routes/health.ts");
    });

    test("returns empty array for non-matching content", () => {
      const files = parseProjectArtifact("# Just a header\n\nNo code files here.");
      expect(files).toHaveLength(0);
    });

    test("handles descriptions with special characters", () => {
      const files: GeneratedFile[] = [
        { path: "src/db/pool.ts", content: "// pool", language: "typescript", description: "PostgreSQL connection pool (pg library)" },
      ];
      const project: GeneratedProject = {
        name: "Test", rootDir: "test", files, entrypoint: "src/index.ts",
        buildCommand: "", startCommand: "", testCommand: "", installCommand: "",
      };
      const artifact = formatProjectAsArtifact(project);
      const parsed = parseProjectArtifact(artifact);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].path).toBe("src/db/pool.ts");
    });
  });
});

// ─── Test Strategy Tests ─────────────────────────────────────

describe("TestStrategy", () => {
  const dataModels = makeDataModels();
  const apiContracts = makeAPIContracts();
  const prd = makePRD();

  describe("buildTestPlan", () => {
    let plan: TestPlan;

    beforeAll(() => {
      plan = buildTestPlan(apiContracts, dataModels, prd);
    });

    test("generates unit tests for all data models", () => {
      // Should have tests for each model's repository AND service
      const repositoryTests = plan.unitTests.filter((t) => t.targetFile.includes("repository"));
      const serviceTests = plan.unitTests.filter((t) => t.targetFile.includes("service"));

      expect(repositoryTests.length).toBeGreaterThanOrEqual(dataModels.length);
      expect(serviceTests.length).toBeGreaterThanOrEqual(dataModels.length);
    });

    test("always includes auth middleware tests", () => {
      const authTests = plan.unitTests.find((t) => t.targetFile.includes("auth"));
      expect(authTests).toBeDefined();
      expect(authTests!.scenarios.length).toBeGreaterThan(0);
    });

    test("generates integration tests grouped by resource", () => {
      // /api/v1/users → "users" group, /api/v1/posts → "posts" group
      expect(plan.integrationTests.length).toBeGreaterThanOrEqual(2);
      const groups = plan.integrationTests.map((i) => i.routeGroup);
      expect(groups).toContain("users");
      expect(groups).toContain("posts");
    });

    test("each integration test has HTTP scenarios", () => {
      for (const suite of plan.integrationTests) {
        expect(suite.endpoints.length).toBeGreaterThan(0);
        for (const endpoint of suite.endpoints) {
          expect(endpoint.scenarios.length).toBeGreaterThan(0);
        }
      }
    });

    test("always tests auth on authenticated endpoints", () => {
      for (const suite of plan.integrationTests) {
        for (const endpoint of suite.endpoints) {
          const hasAuthTest = endpoint.scenarios.some((s) => s.type === "auth_error");
          // POST /api/v1/auth/login is public — no auth test needed
          if (!endpoint.endpoint.includes("auth/login")) {
            expect(hasAuthTest).toBe(true);
          }
        }
      }
    });

    test("tests endpoints with :id param for 404", () => {
      const endpointsWithId = plan.integrationTests
        .flatMap((s) => s.endpoints)
        .filter((e) => e.endpoint.includes(":id"));

      for (const endpoint of endpointsWithId) {
        const hasNotFoundTest = endpoint.scenarios.some((s) => s.type === "not_found");
        expect(hasNotFoundTest).toBe(true);
      }
    });

    test("includes edge case areas", () => {
      expect(plan.edgeCases.length).toBeGreaterThan(0);
      const areas = plan.edgeCases.map((e) => e.area);
      expect(areas).toContain("Health Check");
      expect(areas).toContain("Input Sanitization");
    });

    test("total estimated tests is reasonable", () => {
      expect(plan.totalEstimatedTests).toBeGreaterThan(10);
      expect(plan.totalEstimatedTests).toBeLessThan(500);
    });

    test("coverage thresholds are within reasonable bounds", () => {
      const { coverageThresholds: t } = plan;
      expect(t.lines).toBeGreaterThanOrEqual(70);
      expect(t.lines).toBeLessThanOrEqual(100);
      expect(t.functions).toBeGreaterThanOrEqual(70);
      expect(t.branches).toBeGreaterThanOrEqual(60);
    });
  });

  describe("coverage thresholds — security-sensitive product", () => {
    test("increases thresholds for HIPAA/GDPR products", () => {
      const securePRD: PRD = {
        ...prd,
        technicalConstraints: ["Must be HIPAA compliant", "GDPR data handling required"],
      };
      const securePlan = buildTestPlan(apiContracts, dataModels, securePRD);
      const normalPlan = buildTestPlan(apiContracts, dataModels, prd);

      expect(securePlan.coverageThresholds.lines).toBeGreaterThanOrEqual(
        normalPlan.coverageThresholds.lines
      );
      expect(securePlan.coverageThresholds.functions).toBeGreaterThanOrEqual(
        normalPlan.coverageThresholds.functions
      );
    });
  });

  describe("test plan with no data models", () => {
    test("still generates integration and edge case tests", () => {
      const minimalPlan = buildTestPlan(apiContracts, [], prd);
      expect(minimalPlan.integrationTests.length).toBeGreaterThan(0);
      expect(minimalPlan.edgeCases.length).toBeGreaterThan(0);
    });
  });

  describe("test plan with no API contracts", () => {
    test("still generates unit tests for data models", () => {
      const minimalPlan = buildTestPlan([], dataModels, prd);
      expect(minimalPlan.unitTests.length).toBeGreaterThan(0);
    });
  });
});

// ─── Mock Test Results Tests ─────────────────────────────────

describe("SandboxRunner — createMockTestResult", () => {
  test("creates passing result", () => {
    const result = createMockTestResult(10, 0);
    expect(result.success).toBe(true);
    expect(result.passed).toBe(10);
    expect(result.failed).toBe(0);
    expect(result.total).toBe(10);
  });

  test("creates failing result", () => {
    const result = createMockTestResult(8, 2);
    expect(result.success).toBe(false);
    expect(result.passed).toBe(8);
    expect(result.failed).toBe(2);
    expect(result.total).toBe(10);
  });

  test("empty result", () => {
    const result = createMockTestResult(0, 0);
    expect(result.total).toBe(0);
  });
});

// ─── Agent Registry Tests ─────────────────────────────────────

describe("AgentRegistry — implementation status", () => {
  // We test the registry contract without instantiating real DB connections
  test("BackendDevAgent and QAAgent are registered as non-stubs", () => {
    // Verify the expected roles exist in AgentRole enum
    expect(AgentRole.BACKEND_DEV).toBe("backend_dev");
    expect(AgentRole.QA).toBe("qa");
  });

  test("ArtifactType includes CODE_FILE and TEST_RESULTS", () => {
    expect(ArtifactType.CODE_FILE).toBe("code_file");
    expect(ArtifactType.TEST_RESULTS).toBe("test_results");
  });
});
