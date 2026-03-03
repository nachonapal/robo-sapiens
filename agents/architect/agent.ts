// ============================================================
// AUTONOMOUS FACTORY — Architect Agent
//
// The most consequential agent in the factory. Every decision
// made here shapes everything the dev agents will build.
//
// Execution phases:
//   1. Requirements analysis  — Deep read of PRD, extract tech signals
//   2. Stack selection        — TechStackAdvisor + LLM validation
//   3. Service decomposition  — Break product into discrete services
//   4. Data modeling          — Core entities, relationships, schemas
//   5. API contract design    — Endpoints, request/response shapes
//   6. Infrastructure design  — Docker services, env vars, secrets
//   7. Diagram generation     — Visual architecture artifacts
//   8. Developer briefing     — Per-agent build instructions
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ArchitectureSpec,
  ProductContext,
  Task,
  ServiceSpec,
  DataModel,
  APIContract,
  TechStack,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import { adviseTechStack, StackEvaluation } from "./tech_stack_advisor";
import { generateDiagrams, formatDiagramsAsMarkdown } from "./diagram_generator";

// ─── LLM output shapes ──────────────────────────────────────

interface ServiceDecompositionOutput {
  systemOverview: string;
  services: Array<{
    name: string;
    responsibility: string;
    technology: string;
    endpoints?: string[];
    dependencies: string[];
  }>;
  architecturePatterns: string[];
  scalingConsiderations: string[];
  securityRequirements: string[];
}

interface DataModelOutput {
  dataModels: Array<{
    name: string;
    description: string;
    fields: Array<{
      name: string;
      type: string;
      required: boolean;
      description: string;
      constraints?: string;
    }>;
    indexes: string[];
    relationships: string[];
  }>;
  migrationStrategy: string;
}

interface APIContractOutput {
  contracts: Array<{
    service: string;
    endpoint: string;
    method: string;
    description: string;
    authentication: boolean;
    rateLimit?: string;
    request: {
      headers?: Record<string, string>;
      params?: Record<string, string>;
      body?: Record<string, unknown>;
    };
    response: {
      success: Record<string, unknown>;
      errors: Array<{ status: number; code: string; description: string }>;
    };
  }>;
}

interface DeveloperBriefOutput {
  frontend: {
    overview: string;
    pages: Array<{ name: string; route: string; description: string; components: string[] }>;
    stateManagement: string;
    keyLibraries: string[];
    implementationNotes: string[];
  };
  backend: {
    overview: string;
    modules: Array<{ name: string; description: string; keyFunctions: string[] }>;
    middlewares: string[];
    backgroundJobs: string[];
    implementationNotes: string[];
  };
  devops: {
    services: Array<{ name: string; image: string; ports: string[]; envVars: string[]; volumes?: string[] }>;
    cicdSteps: string[];
    environmentVariables: Record<string, string>;
    implementationNotes: string[];
  };
}

// ─── Agent ──────────────────────────────────────────────────

export class ArchitectAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super(
      {
        role: AgentRole.ARCHITECT,
        maxTokens: 8192,
        model: "claude-opus-4-5", // Use strongest model — this matters most
      },
      memory
    );
  }

  getSystemPrompt(context: ProductContext): string {
    const prd = context.prd!;
    return `You are the Architect Agent in an autonomous software factory. You design the complete technical architecture for software products that will be built by other AI agents.

Your decisions are FINAL until a human approves them. Every other build agent depends on your output. Be specific, opinionated, and production-ready.

## Your Responsibilities
- Design a system architecture that faithfully realizes the PRD
- Select a tech stack that balances velocity, scalability, and maintainability
- Define service boundaries with clear, single responsibilities
- Design data models that are normalized, indexed, and migration-friendly
- Specify API contracts that frontend and backend agents can implement independently
- Plan infrastructure that is Docker-native and environment-agnostic
- Produce developer briefings that give each build agent crystal-clear instructions

## Design Principles You Follow
1. **Start simple, scale intentionally** — Don't over-engineer for scale that doesn't exist yet
2. **Explicit over implicit** — Every interface, contract, and dependency is documented
3. **Fail fast** — Validate inputs at the edges; trust nothing from outside
4. **Stateless services** — State lives in the database/cache, not in service memory
5. **12-factor app** — Config via env vars, logs to stdout, disposable processes
6. **Security by default** — Authentication/authorization designed upfront, not bolted on

## Product Context
${this.summarizeContext(context)}

## Approved PRD
**Vision**: ${prd.vision}
**Problem**: ${prd.problemStatement}
**Solution**: ${prd.proposedSolution}
**Must-Have Features**: ${prd.coreFeatures.filter((f) => f.priority === "must_have").map((f) => f.title).join(", ")}
**Technical Constraints**: ${prd.technicalConstraints.join(", ") || "None specified"}`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd } = context;

    if (!prd) {
      return {
        success: false,
        output: {},
        error: "Cannot architect without an approved PRD. PRD not found in context.",
      };
    }

    await this.log(product.id, "info", "Architect Agent starting — Phase 1: Stack analysis");

    try {
      // ── Phase 1: Tech Stack Selection ─────────────────────
      await this.log(product.id, "info", "Analyzing PRD signals for tech stack selection...");
      const stackEvaluation = adviseTechStack(prd);

      // Validate and enrich stack selection with LLM
      const enrichedStack = await this.validateAndEnrichStack(
        stackEvaluation,
        context
      );

      await this.log(product.id, "info", "Stack selected", {
        frontend: enrichedStack.frontend,
        backend: enrichedStack.backend,
        database: enrichedStack.database,
      });

      // ── Phase 2: Service Decomposition ────────────────────
      await this.log(product.id, "info", "Phase 2: Decomposing system into services...");
      const decomposition = await this.decomposeServices(enrichedStack, context);

      // ── Phase 3: Data Modeling ────────────────────────────
      await this.log(product.id, "info", "Phase 3: Designing data models...");
      const dataModels = await this.designDataModels(decomposition, context);

      // ── Phase 4: API Contracts ────────────────────────────
      await this.log(product.id, "info", "Phase 4: Specifying API contracts...");
      const apiContracts = await this.designAPIContracts(decomposition, dataModels, context);

      // ── Phase 5: Developer Briefings ──────────────────────
      await this.log(product.id, "info", "Phase 5: Writing developer briefings...");
      const devBriefs = await this.writeDeveloperBriefs(
        enrichedStack,
        decomposition,
        apiContracts,
        context
      );

      // ── Assemble ArchitectureSpec ─────────────────────────
      const spec: Omit<ArchitectureSpec, "id" | "createdAt"> = {
        productId: product.id,
        version: 1,
        systemOverview: decomposition.systemOverview,
        techStack: enrichedStack,
        services: decomposition.services.map((s) => ({
          name: s.name,
          responsibility: s.responsibility,
          technology: s.technology,
          endpoints: s.endpoints,
          dependencies: s.dependencies,
        })) as ServiceSpec[],
        dataModels: dataModels.dataModels.map((m) => ({
          name: m.name,
          fields: m.fields,
          relationships: m.relationships,
        })) as DataModel[],
        apiContracts: apiContracts.contracts.map((c) => ({
          service: c.service,
          endpoint: c.endpoint,
          method: c.method,
          request: c.request,
          response: c.response,
          description: c.description,
        })) as APIContract[],
        infrastructureRequirements: decomposition.services.map(
          (s) => `${s.name}: ${s.technology}`
        ),
        scalingConsiderations: decomposition.scalingConsiderations,
        securityRequirements: decomposition.securityRequirements,
      };

      await this.memory.saveArchitectureSpec(spec);

      // ── Phase 6: Generate Diagrams ────────────────────────
      await this.log(product.id, "info", "Phase 6: Generating architecture diagrams...");
      const fullSpec = { ...spec, id: "temp", createdAt: new Date() };
      const diagrams = generateDiagrams(fullSpec, product.name);
      const diagramMarkdown = formatDiagramsAsMarkdown(diagrams, product.name);

      // ── Compile artifacts ─────────────────────────────────
      const architectureDoc = this.formatArchitectureDoc(
        spec,
        stackEvaluation,
        dataModels,
        apiContracts,
        devBriefs,
        product.name
      );

      const devBriefDoc = this.formatDeveloperBriefs(devBriefs, product.name);

      const dockerComposeDoc = this.generateDockerCompose(devBriefs, enrichedStack, product.slug ?? product.name.toLowerCase().replace(/\s+/g, "-"));

      await this.log(product.id, "info", "Architect Agent complete ✓", {
        services: spec.services.length,
        dataModels: spec.dataModels.length,
        apiContracts: spec.apiContracts.length,
      });

      return {
        success: true,
        output: {
          spec,
          servicesCount: spec.services.length,
          dataModelsCount: spec.dataModels.length,
          apiContractsCount: spec.apiContracts.length,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.ARCHITECTURE_DOC,
            `Architecture Spec — ${product.name}`,
            architectureDoc,
            { version: 1 }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.ARCHITECTURE_DOC,
            `Architecture Diagrams — ${product.name}`,
            diagramMarkdown,
            { type: "diagrams" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.ARCHITECTURE_DOC,
            `Developer Briefings — ${product.name}`,
            devBriefDoc,
            { type: "dev_briefs" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.DEPLOYMENT_CONFIG,
            `docker-compose.yml — ${product.name}`,
            dockerComposeDoc,
            { type: "docker_compose" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Tech Stack Selected",
            `PRD requirements: ${prd.technicalConstraints.join(", ") || "none specified"}`,
            `${enrichedStack.frontend[0]} + ${enrichedStack.backend[0]} + ${enrichedStack.database[0]}`,
            enrichedStack.reasoning,
            stackEvaluation.alternativesConsidered.map(
              (a) => `${a.name}: rejected because ${a.whyRejected}`
            )
          ),
          this.buildDecision(
            product.id,
            "Service Architecture Pattern",
            `${spec.services.length} services required for: ${prd.coreFeatures.filter((f) => f.priority === "must_have").map((f) => f.title).join(", ")}`,
            decomposition.architecturePatterns.join(", "),
            decomposition.systemOverview,
            ["Monolith (rejected: poor scalability boundary)", "Microservices (rejected: overengineered for current scope)"]
          ),
          this.buildDecision(
            product.id,
            "Data Architecture",
            `${spec.dataModels.length} core entities identified from PRD features`,
            `PostgreSQL primary with ${spec.dataModels.map((m) => m.name).join(", ")} entities`,
            dataModels.migrationStrategy,
            []
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Architect Agent failed", {
        error: String(error),
      });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 1: Validate + enrich stack with LLM ──────────
  private async validateAndEnrichStack(
    evaluation: StackEvaluation,
    context: ProductContext
  ): Promise<TechStack> {
    const prd = context.prd!;
    const prompt = `The TechStack Advisor has proposed the following stack for "${context.product.name}":

Frontend: ${evaluation.recommendation.frontend.join(", ")}
Backend: ${evaluation.recommendation.backend.join(", ")}
Database: ${evaluation.recommendation.database.join(", ")}
Infrastructure: ${evaluation.recommendation.infrastructure.join(", ")}
Third Party: ${evaluation.recommendation.thirdParty.join(", ")}

Initial reasoning: ${evaluation.recommendation.reasoning}

Given the PRD features below, validate this stack and make any adjustments needed. Return the final tech stack as JSON:

PRD Features:
${prd.coreFeatures.map((f) => `- [${f.priority}] ${f.title}: ${f.description}`).join("\n")}

Technical Constraints:
${prd.technicalConstraints.join("\n") || "None"}

Return JSON with this shape:
{
  "frontend": ["string"],
  "backend": ["string"],
  "database": ["string"],
  "infrastructure": ["string"],
  "thirdParty": ["string"],
  "reasoning": "string - final justification for the chosen stack"
}`;

    const validated = await this.thinkJSON<TechStack>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return validated;
  }

  // ─── Phase 2: Service Decomposition ─────────────────────
  private async decomposeServices(
    techStack: TechStack,
    context: ProductContext
  ): Promise<ServiceDecompositionOutput> {
    const prd = context.prd!;

    const prompt = `Design the service architecture for "${context.product.name}".

Tech Stack chosen:
- Frontend: ${techStack.frontend.join(", ")}
- Backend: ${techStack.backend.join(", ")}
- Database: ${techStack.database.join(", ")}

Must-Have Features to support:
${prd.coreFeatures
  .filter((f) => f.priority === "must_have")
  .map((f) => `- ${f.title}: ${f.description}`)
  .join("\n")}

Should-Have Features:
${prd.coreFeatures
  .filter((f) => f.priority === "should_have")
  .map((f) => `- ${f.title}`)
  .join("\n")}

Design 4-8 services. Each service should have a single clear responsibility.
Prefer a "modular monolith" approach unless the PRD strongly demands microservices.

Return JSON:
{
  "systemOverview": "string - 2-3 paragraphs describing the overall architecture",
  "services": [
    {
      "name": "string - PascalCase service name",
      "responsibility": "string - one clear sentence",
      "technology": "string - specific tech from stack",
      "endpoints": ["GET /path - description"],
      "dependencies": ["OtherServiceName"]
    }
  ],
  "architecturePatterns": ["string - e.g. 'Modular Monolith', 'CQRS for reporting', 'Event-driven notifications'"],
  "scalingConsiderations": ["string"],
  "securityRequirements": ["string"]
}`;

    return this.thinkJSON<ServiceDecompositionOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Phase 3: Data Modeling ──────────────────────────────
  private async designDataModels(
    decomposition: ServiceDecompositionOutput,
    context: ProductContext
  ): Promise<DataModelOutput> {
    const prd = context.prd!;

    const prompt = `Design the data models for "${context.product.name}".

System overview:
${decomposition.systemOverview}

Services:
${decomposition.services.map((s) => `- ${s.name}: ${s.responsibility}`).join("\n")}

Core features to model data for:
${prd.coreFeatures
  .filter((f) => f.priority === "must_have")
  .map((f) => `- ${f.title}: ${f.description}`)
  .join("\n")}

Target users: ${prd.targetUsers.join(", ")}

Design 4-10 data models. Rules:
- Every entity has an id (UUID), created_at, updated_at
- Use snake_case for field names
- Prefer JSONB for flexible/sparse data
- Add composite indexes for common query patterns
- Explicitly model all many-to-many relationships with junction tables

Return JSON:
{
  "dataModels": [
    {
      "name": "string - PascalCase",
      "description": "string - purpose of this entity",
      "fields": [
        {
          "name": "string - snake_case",
          "type": "string - PostgreSQL type",
          "required": boolean,
          "description": "string",
          "constraints": "string - e.g. 'UNIQUE', 'CHECK (length > 0)'"
        }
      ],
      "indexes": ["string - e.g. 'CREATE INDEX idx_name ON table(col)'"],
      "relationships": ["string - e.g. 'belongs to User', 'has many Posts'"]
    }
  ],
  "migrationStrategy": "string - how to handle migrations safely"
}`;

    return this.thinkJSON<DataModelOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Phase 4: API Contracts ──────────────────────────────
  private async designAPIContracts(
    decomposition: ServiceDecompositionOutput,
    dataModels: DataModelOutput,
    context: ProductContext
  ): Promise<APIContractOutput> {
    const prd = context.prd!;

    const prompt = `Design the API contracts for "${context.product.name}".

Services and their endpoints:
${decomposition.services
  .filter((s) => s.endpoints && s.endpoints.length > 0)
  .map((s) => `${s.name}:\n${s.endpoints!.map((e) => `  - ${e}`).join("\n")}`)
  .join("\n\n")}

Core data models:
${dataModels.dataModels
  .map((m) => `- ${m.name}: ${m.fields.map((f) => f.name).join(", ")}`)
  .join("\n")}

Design 8-15 API endpoints covering the must-have features:
${prd.coreFeatures
  .filter((f) => f.priority === "must_have")
  .map((f) => `- ${f.title}`)
  .join("\n")}

Return JSON:
{
  "contracts": [
    {
      "service": "string - service name",
      "endpoint": "string - e.g. /api/v1/users",
      "method": "string - GET|POST|PUT|PATCH|DELETE",
      "description": "string",
      "authentication": boolean,
      "rateLimit": "string - e.g. '100 req/min'",
      "request": {
        "headers": { "Authorization": "Bearer <token>" },
        "params": { "id": "uuid" },
        "body": { "field": "type and description" }
      },
      "response": {
        "success": { "field": "type and example value" },
        "errors": [
          { "status": 400, "code": "VALIDATION_ERROR", "description": "string" }
        ]
      }
    }
  ]
}`;

    return this.thinkJSON<APIContractOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Phase 5: Developer Briefings ───────────────────────
  private async writeDeveloperBriefs(
    techStack: TechStack,
    decomposition: ServiceDecompositionOutput,
    apiContracts: APIContractOutput,
    context: ProductContext
  ): Promise<DeveloperBriefOutput> {
    const prd = context.prd!;

    const prompt = `Write detailed developer briefings for the build agents who will implement "${context.product.name}".

These briefings will be given directly to AI coding agents. Be extremely specific.

Architecture summary:
${decomposition.systemOverview}

Tech stack:
${JSON.stringify(techStack, null, 2)}

API contracts (${apiContracts.contracts.length} endpoints):
${apiContracts.contracts.map((c) => `${c.method} ${c.endpoint} — ${c.description}`).join("\n")}

Return JSON with three briefs — one per build agent:
{
  "frontend": {
    "overview": "string - what the frontend agent needs to build",
    "pages": [
      {
        "name": "string",
        "route": "string",
        "description": "string",
        "components": ["string - component names to build"]
      }
    ],
    "stateManagement": "string - state management approach",
    "keyLibraries": ["string"],
    "implementationNotes": ["string - specific gotchas, patterns to follow"]
  },
  "backend": {
    "overview": "string",
    "modules": [
      {
        "name": "string - module/router name",
        "description": "string",
        "keyFunctions": ["string - function signatures to implement"]
      }
    ],
    "middlewares": ["string - required middleware and purpose"],
    "backgroundJobs": ["string - async jobs to implement"],
    "implementationNotes": ["string"]
  },
  "devops": {
    "services": [
      {
        "name": "string",
        "image": "string - Docker image",
        "ports": ["string - host:container"],
        "envVars": ["string - VAR_NAME=description"],
        "volumes": ["string - host:container"]
      }
    ],
    "cicdSteps": ["string - ordered CI/CD pipeline steps"],
    "environmentVariables": {
      "VAR_NAME": "description of what this controls"
    },
    "implementationNotes": ["string"]
  }
}`;

    return this.thinkJSON<DeveloperBriefOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );
  }

  // ─── Formatters ──────────────────────────────────────────

  private formatArchitectureDoc(
    spec: Omit<ArchitectureSpec, "id" | "createdAt">,
    stackEval: StackEvaluation,
    dataModels: DataModelOutput,
    apiContracts: APIContractOutput,
    devBriefs: DeveloperBriefOutput,
    productName: string
  ): string {
    return `# Architecture Specification — ${productName}

## System Overview
${spec.systemOverview}

---

## Tech Stack

### Frontend
${spec.techStack.frontend.map((t) => `- ${t}`).join("\n")}

### Backend
${spec.techStack.backend.map((t) => `- ${t}`).join("\n")}

### Database & Storage
${spec.techStack.database.map((t) => `- ${t}`).join("\n")}

### Infrastructure
${spec.techStack.infrastructure.map((t) => `- ${t}`).join("\n")}

### Third-Party Services
${spec.techStack.thirdParty.map((t) => `- ${t}`).join("\n")}

**Stack Reasoning**: ${spec.techStack.reasoning}

### Alternatives Considered
${stackEval.alternativesConsidered.map((a) => `- **${a.name}**: ${a.whyRejected}`).join("\n")}

### Key Tradeoffs
${stackEval.tradeoffs.map((t) => `- **${t.area}** — Chose: ${t.chosen}. Tradeoff: ${t.tradeoff}`).join("\n")}

---

## Services

${spec.services
  .map(
    (s) => `### ${s.name}
**Technology**: ${s.technology}
**Responsibility**: ${s.responsibility}
**Dependencies**: ${s.dependencies.join(", ") || "none"}
${s.endpoints && s.endpoints.length > 0 ? `**Endpoints**:\n${s.endpoints.map((e) => `  - ${e}`).join("\n")}` : ""}
`
  )
  .join("\n")}

---

## Data Models

${dataModels.dataModels
  .map(
    (m) => `### ${m.name}
${m.description}

| Field | Type | Required | Description |
|-------|------|----------|-------------|
${m.fields.map((f) => `| \`${f.name}\` | \`${f.type}\` | ${f.required ? "✓" : "—"} | ${f.description}${f.constraints ? ` *(${f.constraints})*` : ""} |`).join("\n")}

**Relationships**: ${m.relationships.join(", ") || "none"}
**Indexes**: ${m.indexes.join(", ") || "none"}
`
  )
  .join("\n")}

**Migration Strategy**: ${dataModels.migrationStrategy}

---

## API Contracts

${apiContracts.contracts
  .map(
    (c) => `### \`${c.method} ${c.endpoint}\`
**Service**: ${c.service} | **Auth**: ${c.authentication ? "Required" : "Public"} ${c.rateLimit ? `| **Rate Limit**: ${c.rateLimit}` : ""}
${c.description}

**Response (200)**:
\`\`\`json
${JSON.stringify(c.response.success, null, 2)}
\`\`\`

**Errors**: ${c.response.errors.map((e) => `${e.status} \`${e.code}\``).join(", ")}
`
  )
  .join("\n")}

---

## Security Requirements
${spec.securityRequirements.map((r) => `- ${r}`).join("\n")}

## Scaling Considerations
${spec.scalingConsiderations.map((s) => `- ${s}`).join("\n")}

## Architecture Patterns
${spec.services.length > 0 ? "- Modular service decomposition" : "- Single service"}
- RESTful API with versioning (/api/v1/)
- JWT-based stateless authentication
- Redis for caching and session management

---
*Generated by Architect Agent — Autonomous Software Factory*
*Awaiting human review before build phase begins*`;
  }

  private formatDeveloperBriefs(
    briefs: DeveloperBriefOutput,
    productName: string
  ): string {
    return `# Developer Briefings — ${productName}

> These briefs are handed directly to the Frontend Dev, Backend Dev, and DevOps agents.
> Each agent sees only their own section plus shared context.

---

## 🌐 Frontend Developer Brief

${briefs.frontend.overview}

### Pages to Build
${briefs.frontend.pages
  .map(
    (p) => `#### \`${p.route}\` — ${p.name}
${p.description}
Components: ${p.components.join(", ")}`
  )
  .join("\n\n")}

### State Management
${briefs.frontend.stateManagement}

### Key Libraries
${briefs.frontend.keyLibraries.map((l) => `- ${l}`).join("\n")}

### Implementation Notes
${briefs.frontend.implementationNotes.map((n) => `- ${n}`).join("\n")}

---

## ⚙️ Backend Developer Brief

${briefs.backend.overview}

### Modules to Build
${briefs.backend.modules
  .map(
    (m) => `#### ${m.name}
${m.description}
Functions: \`${m.keyFunctions.join("`, `")}\``
  )
  .join("\n\n")}

### Required Middlewares
${briefs.backend.middlewares.map((m) => `- ${m}`).join("\n")}

### Background Jobs
${briefs.backend.backgroundJobs.length > 0 ? briefs.backend.backgroundJobs.map((j) => `- ${j}`).join("\n") : "- None required for MVP"}

### Implementation Notes
${briefs.backend.implementationNotes.map((n) => `- ${n}`).join("\n")}

---

## 🐳 DevOps Brief

### Docker Services
${briefs.devops.services
  .map(
    (s) => `#### ${s.name}
- **Image**: \`${s.image}\`
- **Ports**: ${s.ports.join(", ")}
- **Env vars**: ${s.envVars.join(", ")}
${s.volumes ? `- **Volumes**: ${s.volumes.join(", ")}` : ""}`
  )
  .join("\n\n")}

### CI/CD Pipeline
${briefs.devops.cicdSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}

### Environment Variables
${Object.entries(briefs.devops.environmentVariables)
  .map(([k, v]) => `- \`${k}\`: ${v}`)
  .join("\n")}

### Implementation Notes
${briefs.devops.implementationNotes.map((n) => `- ${n}`).join("\n")}

---
*Generated by Architect Agent — Autonomous Software Factory*`;
  }

  private generateDockerCompose(
    briefs: DeveloperBriefOutput,
    techStack: TechStack,
    productSlug: string
  ): string {
    const hasRedis = techStack.database.some((d) => d.toLowerCase().includes("redis"));
    const hasPostgres = techStack.database.some((d) => d.toLowerCase().includes("postgres"));
    const hasPgVector = techStack.database.some((d) => d.toLowerCase().includes("pgvector"));

    const postgresImage = hasPgVector ? "pgvector/pgvector:pg16" : "postgres:16-alpine";

    const services = briefs.devops.services
      .map((s) => {
        const envSection =
          s.envVars.length > 0
            ? `      environment:\n${s.envVars
                .map((e) => {
                  const [key] = e.split("=");
                  return `        ${key}: \${${key}}`;
                })
                .join("\n")}`
            : "";

        const volumeSection =
          s.volumes && s.volumes.length > 0
            ? `      volumes:\n${s.volumes.map((v) => `        - ${v}`).join("\n")}`
            : "";

        const portSection =
          s.ports.length > 0
            ? `      ports:\n${s.ports.map((p) => `        - "${p}"`).join("\n")}`
            : "";

        return `  ${s.name.toLowerCase().replace(/\s+/g, "-")}:
      build:
        context: ./${s.name.toLowerCase().replace(/\s+/g, "-")}
        dockerfile: Dockerfile
      container_name: ${productSlug}-${s.name.toLowerCase().replace(/\s+/g, "-")}
      restart: unless-stopped
      depends_on:
        ${hasPostgres ? "- postgres" : ""}
        ${hasRedis ? "- redis" : ""}
${portSection}
${envSection}
${volumeSection}`;
      })
      .join("\n\n");

    return `# docker-compose.yml — ${productSlug}
# Generated by Architect Agent — Autonomous Software Factory
version: "3.9"

services:
${hasPostgres ? `  postgres:
    image: ${postgresImage}
    container_name: ${productSlug}-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: \${POSTGRES_DB:-${productSlug}}
      POSTGRES_USER: \${POSTGRES_USER:-app}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-secret}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./migrations:/docker-entrypoint-initdb.d
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-app}"]
      interval: 5s
      timeout: 5s
      retries: 5
` : ""}
${hasRedis ? `  redis:
    image: redis:7-alpine
    container_name: ${productSlug}-redis
    restart: unless-stopped
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
` : ""}

${services}

volumes:
  ${hasPostgres ? "postgres_data:" : ""}
  ${hasRedis ? "redis_data:" : ""}

networks:
  default:
    name: ${productSlug}-network
`;
  }
}
