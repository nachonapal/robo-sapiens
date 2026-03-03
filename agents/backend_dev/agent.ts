// ============================================================
// AUTONOMOUS FACTORY — Backend Dev Agent
//
// Reads the approved ArchitectureSpec and Developer Brief,
// then generates a complete, runnable backend codebase:
//
//   Phase 1: Project scaffold    — package.json, tsconfig, structure
//   Phase 2: Database layer      — migrations, connection pool, repositories
//   Phase 3: Domain models       — TypeScript types from data models
//   Phase 4: Route handlers      — One handler per API contract endpoint
//   Phase 5: Auth middleware     — JWT auth, role guards
//   Phase 6: Business logic      — Service layer per domain
//   Phase 7: Entry point         — Fastify server bootstrap
//   Phase 8: Environment config  — .env.example, config module
//
// Output: A complete, installable Node.js project as artifacts.
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
  DataModel,
  APIContract,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import {
  GeneratedFile,
  GeneratedProject,
  formatProjectAsArtifact,
  generatePackageJson,
  generateTsConfig,
  generateJestConfig,
} from "./code_writer";

// ─── LLM output shapes ──────────────────────────────────────

interface RouteOutput {
  files: Array<{
    path: string;
    description: string;
    content: string;
  }>;
}

interface ServiceLayerOutput {
  files: Array<{
    path: string;
    description: string;
    content: string;
  }>;
}

interface DatabaseLayerOutput {
  migrationSql: string;
  repositoryFiles: Array<{
    path: string;
    description: string;
    content: string;
  }>;
}

// ─── Agent ──────────────────────────────────────────────────

export class BackendDevAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.BACKEND_DEV, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture!;
    return `You are the Backend Developer Agent in an autonomous software factory. You write production-grade Node.js + TypeScript backend code using Fastify.

Your code will be run in a Docker container and must:
- Work out of the box with \`npm install && npm run build && npm start\`
- Follow the exact API contracts defined by the Architect Agent
- Implement the data models exactly as specified
- Include proper error handling, validation (Zod schemas), and logging
- Use JWT authentication on protected routes
- Be testable — clean service layer separated from route handlers

## Tech Stack (from Architect)
Backend: ${arch.techStack.backend.join(", ")}
Database: ${arch.techStack.database.join(", ")}

## Architecture Context
${arch.systemOverview}

## Non-negotiable code standards
- All inputs validated with Zod before touching business logic
- All DB queries parameterized (no string interpolation)  
- All errors logged with Pino and returned as { error, code, message }
- JWT tokens verified on every protected route via middleware
- No \`any\` types — strict TypeScript throughout
- Repository pattern: routes call services, services call repositories
- Every public function has a JSDoc comment`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, architecture: arch, prd } = context;

    if (!arch) {
      return { success: false, output: {}, error: "No approved architecture spec found. Cannot generate backend without architecture." };
    }

    await this.log(product.id, "info", "Backend Dev Agent starting", {
      services: arch.services.length,
      dataModels: arch.dataModels.length,
      apiContracts: arch.apiContracts.length,
    });

    try {
      const files: GeneratedFile[] = [];

      // ── Phase 1: Project scaffold ──────────────────────────
      await this.log(product.id, "info", "Phase 1: Scaffolding project structure...");
      files.push(...this.generateScaffold(product.name, arch.techStack.database));

      // ── Phase 2: TypeScript domain types ──────────────────
      await this.log(product.id, "info", "Phase 2: Generating domain types...");
      const typeFiles = await this.generateDomainTypes(arch.dataModels, context);
      files.push(...typeFiles);

      // ── Phase 3: Database layer ────────────────────────────
      await this.log(product.id, "info", "Phase 3: Generating database layer...");
      const dbFiles = await this.generateDatabaseLayer(arch.dataModels, context);
      files.push(...dbFiles);

      // ── Phase 4: Service layer ─────────────────────────────
      await this.log(product.id, "info", "Phase 4: Generating service layer...");
      const serviceFiles = await this.generateServiceLayer(arch.dataModels, arch.apiContracts, context);
      files.push(...serviceFiles);

      // ── Phase 5: Route handlers ────────────────────────────
      await this.log(product.id, "info", "Phase 5: Generating route handlers...");
      const routeFiles = await this.generateRoutes(arch.apiContracts, context);
      files.push(...routeFiles);

      // ── Phase 6: Auth middleware ───────────────────────────
      await this.log(product.id, "info", "Phase 6: Generating auth middleware...");
      files.push(...this.generateAuthMiddleware());

      // ── Phase 7: Server bootstrap ──────────────────────────
      await this.log(product.id, "info", "Phase 7: Generating server bootstrap...");
      const serverFile = await this.generateServerBootstrap(arch.services, arch.apiContracts, context);
      files.push(serverFile);

      // ── Phase 8: Config and env ────────────────────────────
      await this.log(product.id, "info", "Phase 8: Generating config files...");
      files.push(...this.generateConfig(product.name));

      const projectSlug = product.name.toLowerCase().replace(/\s+/g, "-");
      const project: GeneratedProject = {
        name: `${product.name} — Backend API`,
        rootDir: `${projectSlug}-backend`,
        files,
        entrypoint: "src/index.ts",
        buildCommand: "npm run build",
        startCommand: "npm start",
        testCommand: "npm test",
        installCommand: "npm install",
      };

      const artifactContent = formatProjectAsArtifact(project);

      await this.log(product.id, "info", "Backend Dev Agent complete ✓", {
        filesGenerated: files.length,
        linesOfCode: files.reduce((sum, f) => sum + f.content.split("\n").length, 0),
      });

      return {
        success: true,
        output: {
          filesGenerated: files.length,
          projectName: project.name,
          entrypoint: project.entrypoint,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.CODE_FILE,
            `Backend API — ${product.name}`,
            artifactContent,
            {
              type: "backend",
              language: "typescript",
              framework: "fastify",
              filesCount: files.length,
            }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Backend Implementation Pattern",
            `${arch.apiContracts.length} API contracts from architecture spec`,
            "Repository → Service → Route handler pattern with Zod validation",
            "Clean separation of concerns enables independent testing at each layer. Zod schemas serve as both runtime validation and TypeScript types.",
            ["Controller-Service-DAO (more Java-like, rejected)", "GraphQL (overkill for defined REST contracts)"]
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Backend Dev Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 1: Scaffold ────────────────────────────────────

  private generateScaffold(productName: string, databases: string[]): GeneratedFile[] {
    const hasRedis = databases.some((d) => d.toLowerCase().includes("redis"));
    const hasPgVector = databases.some((d) => d.toLowerCase().includes("pgvector"));

    const extraDeps: Record<string, string> = {};
    if (hasRedis) extraDeps["ioredis"] = "^5.3.2";
    if (hasPgVector) extraDeps["pgvector"] = "^0.1.8";

    return [
      {
        path: "package.json",
        description: "Project dependencies and scripts",
        language: "json",
        content: generatePackageJson(productName, extraDeps, {}),
      },
      {
        path: "tsconfig.json",
        description: "TypeScript compiler configuration",
        language: "json",
        content: generateTsConfig(),
      },
      {
        path: "jest.config.js",
        description: "Jest test runner configuration",
        language: "javascript",
        content: generateJestConfig(),
      },
      {
        path: ".env.example",
        description: "Environment variable template",
        language: "bash",
        content: `# Database
DATABASE_URL=postgresql://user:password@localhost:5432/dbname
${hasRedis ? "REDIS_URL=redis://localhost:6379" : ""}

# Auth
JWT_SECRET=change-me-in-production-use-256-bit-secret
JWT_EXPIRES_IN=7d

# Server
PORT=3001
HOST=0.0.0.0
NODE_ENV=development

# Logging
LOG_LEVEL=info`,
      },
      {
        path: "src/test/setup.ts",
        description: "Jest global test setup",
        language: "typescript",
        content: `// Global test setup
// Runs before all test suites

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-for-jest-only';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://test:test@localhost:5432/test';

// Increase timeout for integration tests
jest.setTimeout(30000);
`,
      },
    ];
  }

  // ─── Phase 2: Domain types from data models ───────────────

  private async generateDomainTypes(
    dataModels: DataModel[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const prompt = `Generate TypeScript types for these data models from the architecture spec.

Data Models:
${dataModels.map((m) => `
## ${m.name}
Fields: ${m.fields.map((f) => `${f.name}: ${f.type} (${f.required ? "required" : "optional"})`).join(", ")}
Relationships: ${m.relationships.join(", ")}
`).join("\n")}

Generate a SINGLE TypeScript file "src/types/domain.ts" containing:
1. A type/interface for each model (exact field names from spec, converted to camelCase)
2. A "Create" variant (omitting id, createdAt, updatedAt)
3. An "Update" variant (all fields optional except id)
4. Zod schemas for each type for runtime validation

Use this exact JSON response shape:
{
  "files": [
    {
      "path": "src/types/domain.ts",
      "description": "Domain types and Zod schemas for all entities",
      "content": "// full TypeScript file content here"
    }
  ]
}`;

    const output = await this.thinkJSON<RouteOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" }));
  }

  // ─── Phase 3: Database layer ──────────────────────────────

  private async generateDatabaseLayer(
    dataModels: DataModel[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const arch = context.architecture!;
    const hasRedis = arch.techStack.database.some((d) => d.toLowerCase().includes("redis"));

    const prompt = `Generate the database layer for this backend.

Data Models to create repositories for:
${dataModels.map((m) => `- ${m.name}: ${m.fields.map((f) => f.name).join(", ")}`).join("\n")}

Generate these files:
1. src/db/pool.ts — PostgreSQL connection pool using 'pg' library
2. src/db/migrate.ts — Migration runner that reads SQL files from migrations/
3. src/db/repositories/index.ts — Barrel export of all repositories
4. One repository file per data model (e.g. src/db/repositories/user.repository.ts)
   - Each repository has: findById, findAll, create, update, delete methods
   - All queries parameterized, typed return values
${hasRedis ? "5. src/db/redis.ts — Redis client setup using 'redis' library" : ""}

Return JSON:
{
  "files": [
    {
      "path": "string",
      "description": "string",
      "content": "full file content"
    }
  ]
}`;

    const output = await this.thinkJSON<RouteOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    // Also generate the SQL migration file
    const migrationFile = await this.generateMigration(dataModels, context);

    return [
      migrationFile,
      ...output.files.map((f) => ({ ...f, language: "typescript" })),
    ];
  }

  private async generateMigration(
    dataModels: DataModel[],
    context: ProductContext
  ): Promise<GeneratedFile> {
    const prompt = `Generate a complete PostgreSQL migration SQL file for these data models.

Data Models:
${dataModels.map((m) => `
## ${m.name}
${m.fields.map((f) => `  ${f.name} ${f.type}${f.required ? " NOT NULL" : ""}`).join("\n")}
Relationships: ${m.relationships.join(", ")}
`).join("\n")}

Requirements:
- Use UUID primary keys with uuid_generate_v4()
- Add created_at TIMESTAMPTZ DEFAULT NOW() and updated_at to all tables
- Add appropriate foreign key constraints
- Add indexes for foreign keys and frequently queried fields
- Include a trigger to auto-update updated_at on row changes
- Enable uuid-ossp extension at the top

Return just the SQL content as a string in this JSON:
{ "sql": "CREATE EXTENSION IF NOT EXISTS..." }`;

    const output = await this.thinkJSON<{ sql: string }>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return {
      path: "migrations/001_initial.sql",
      description: "Initial database schema migration",
      language: "sql",
      content: output.sql,
    };
  }

  // ─── Phase 4: Service layer ───────────────────────────────

  private async generateServiceLayer(
    dataModels: DataModel[],
    contracts: APIContract[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    // Group contracts by domain/resource
    const domains = [...new Set(contracts.map((c) => {
      const parts = c.endpoint.split("/").filter(Boolean);
      return parts[2] ?? parts[1] ?? "misc"; // e.g. /api/v1/users → users
    }))];

    const prompt = `Generate the service layer for this backend API.

Domains (one service file per domain): ${domains.join(", ")}

API contracts to implement:
${contracts.map((c) => `- ${c.method} ${c.endpoint}: ${c.description}`).join("\n")}

Data models available via repositories: ${dataModels.map((m) => m.name).join(", ")}

Generate one service file per domain. Each service:
- Imports the relevant repository
- Implements business logic for each operation
- Throws typed errors (class AppError extends Error { code: string; statusCode: number })
- Never touches HTTP request/response objects (pure domain logic)
- Has JSDoc comments on each public method

Also generate src/errors/app-error.ts with the AppError class.

Return JSON:
{
  "files": [
    {
      "path": "src/services/user.service.ts",
      "description": "User domain service",
      "content": "full file content"
    }
  ]
}`;

    const output = await this.thinkJSON<ServiceLayerOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" }));
  }

  // ─── Phase 5: Route handlers ──────────────────────────────

  private async generateRoutes(
    contracts: APIContract[],
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    // Group contracts by resource prefix
    const groups: Record<string, APIContract[]> = {};
    for (const c of contracts) {
      const resource = c.endpoint.split("/")[3] ?? "misc";
      if (!groups[resource]) groups[resource] = [];
      groups[resource].push(c);
    }

    const prompt = `Generate Fastify route handler files for these API contracts.

Route groups to generate (one file per group):
${Object.entries(groups).map(([resource, contracts]) => `
### ${resource} routes
${contracts.map((c) => `  ${c.method} ${c.endpoint}
    Request: ${JSON.stringify(c.request)}
    Response: ${JSON.stringify(c.response)}
    Description: ${c.description}
    Auth required: ${(c as unknown as { authentication?: boolean }).authentication ?? true}`).join("\n")}`).join("\n")}

Each route file must:
1. Use Fastify route schema for request/response validation (JSON Schema format)
2. Call the appropriate service method
3. Handle AppError with correct HTTP status code
4. Log request/response with Pino (access request.log)
5. Return typed responses matching the API contract
6. Include preHandler hook for JWT auth on protected routes

Also generate:
- src/routes/index.ts — registers all route plugins on the Fastify instance
- src/routes/health.ts — GET /health endpoint (no auth)

Return JSON:
{
  "files": [
    {
      "path": "src/routes/users.ts",
      "description": "User CRUD routes",
      "content": "full file content"
    }
  ]
}`;

    const output = await this.thinkJSON<RouteOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" }));
  }

  // ─── Phase 6: Auth middleware ─────────────────────────────

  private generateAuthMiddleware(): GeneratedFile[] {
    return [
      {
        path: "src/middleware/auth.ts",
        description: "JWT authentication middleware and role guards",
        language: "typescript",
        content: `import { FastifyRequest, FastifyReply } from 'fastify';

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: JWTPayload;
  }
}

/**
 * Verifies JWT token from Authorization header.
 * Attaches decoded payload to request.user.
 * Call as a preHandler hook on protected routes.
 */
export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  try {
    await request.jwtVerify();
    request.user = request.jwtDecode<JWTPayload>();
  } catch (err) {
    reply.code(401).send({
      error: 'UNAUTHORIZED',
      message: 'Valid authentication token required',
    });
  }
}

/**
 * Role-based access guard factory.
 * Usage: preHandler: [authenticate, requireRole('admin')]
 */
export function requireRole(...roles: string[]) {
  return async function (request: FastifyRequest, reply: FastifyReply) {
    const user = request.user;
    if (!user || !roles.includes(user.role)) {
      reply.code(403).send({
        error: 'FORBIDDEN',
        message: \`This action requires one of these roles: \${roles.join(', ')}\`,
      });
    }
  };
}

/**
 * Optional auth — attaches user if token present, but doesn't fail if missing.
 */
export async function optionalAuth(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  try {
    await request.jwtVerify();
    request.user = request.jwtDecode<JWTPayload>();
  } catch {
    // No-op — user remains undefined
  }
}
`,
      },
      {
        path: "src/middleware/validate.ts",
        description: "Request validation helpers using Zod",
        language: "typescript",
        content: `import { FastifyRequest, FastifyReply } from 'fastify';
import { ZodSchema, ZodError } from 'zod';

/**
 * Validates request body against a Zod schema.
 * Returns parsed + typed data or throws 400 with validation errors.
 */
export function validateBody<T>(schema: ZodSchema<T>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      (request as FastifyRequest & { parsedBody: T }).parsedBody = schema.parse(request.body);
    } catch (err) {
      if (err instanceof ZodError) {
        reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Request body validation failed',
          details: err.errors.map((e) => ({
            field: e.path.join('.'),
            message: e.message,
          })),
        });
      }
      throw err;
    }
  };
}

/**
 * Validates query params against a Zod schema.
 */
export function validateQuery<T>(schema: ZodSchema<T>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      (request as FastifyRequest & { parsedQuery: T }).parsedQuery = schema.parse(request.query);
    } catch (err) {
      if (err instanceof ZodError) {
        reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Query parameter validation failed',
          details: err.errors.map((e) => ({
            field: e.path.join('.'),
            message: e.message,
          })),
        });
      }
      throw err;
    }
  };
}
`,
      },
    ];
  }

  // ─── Phase 7: Server bootstrap ────────────────────────────

  private async generateServerBootstrap(
    services: ProductContext["architecture"] extends undefined ? never : NonNullable<ProductContext["architecture"]>["services"],
    contracts: APIContract[],
    context: ProductContext
  ): Promise<GeneratedFile> {
    const arch = context.architecture!;
    const hasRedis = arch.techStack.database.some((d) => d.toLowerCase().includes("redis"));

    const prompt = `Generate the Fastify server entry point (src/index.ts) for this backend.

Tech stack: ${arch.techStack.backend.join(", ")}
Has Redis: ${hasRedis}
API contracts: ${contracts.length} endpoints across ${[...new Set(contracts.map((c) => c.endpoint.split("/")[3]))].join(", ")}

The server must:
1. Create Fastify instance with Pino logger
2. Register @fastify/cors with sensible defaults
3. Register @fastify/jwt with JWT_SECRET from environment
4. Register @fastify/rate-limit (100 req/min default, stricter on auth routes)
5. Register @fastify/swagger and @fastify/swagger-ui at /docs
6. Register all route plugins from src/routes/index.ts
7. Add global error handler that formats AppErrors correctly
8. Add graceful shutdown on SIGTERM/SIGINT
9. Connect to database pool and run migrations on startup
${hasRedis ? "10. Connect to Redis before accepting requests" : ""}

Return JSON:
{
  "files": [
    {
      "path": "src/index.ts",
      "description": "Fastify server entry point",
      "content": "full file content"
    }
  ]
}`;

    const output = await this.thinkJSON<RouteOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return {
      ...(output.files[0] ?? {
        path: "src/index.ts",
        description: "Server entry point",
        content: "// Generated server entry point",
      }),
      language: "typescript",
    };
  }

  // ─── Phase 8: Config ──────────────────────────────────────

  private generateConfig(productName: string): GeneratedFile[] {
    return [
      {
        path: "src/config/index.ts",
        description: "Environment configuration with validation",
        language: "typescript",
        content: `import { z } from 'zod';

const configSchema = z.object({
  // Server
  PORT: z.coerce.number().default(3001),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  // Database
  DATABASE_URL: z.string().url(),

  // Redis (optional)
  REDIS_URL: z.string().optional(),

  // Auth
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),

  // Logging
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

type Config = z.infer<typeof configSchema>;

function loadConfig(): Config {
  const result = configSchema.safeParse(process.env);

  if (!result.success) {
    console.error('❌ Invalid environment configuration:');
    result.error.errors.forEach((e) => {
      console.error(\`  \${e.path.join('.')}: \${e.message}\`);
    });
    process.exit(1);
  }

  return result.data;
}

export const config = loadConfig();
export type { Config };
`,
      },
      {
        path: "Dockerfile",
        description: "Production Docker image for this backend service",
        language: "dockerfile",
        content: `# ── Build stage ──────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production=false
COPY . .
RUN npm run build

# ── Production stage ─────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

# Only copy production deps
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

# Copy compiled output
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/migrations ./migrations

# Non-root user for security
RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001
USER nodejs

EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \\
  CMD wget -qO- http://localhost:3001/health || exit 1

CMD ["node", "dist/index.js"]
`,
      },
      {
        path: ".dockerignore",
        description: "Docker build exclusions",
        language: "text",
        content: `node_modules
dist
.env
*.test.ts
*.spec.ts
coverage
.git
README.md
`,
      },
    ];
  }
}
