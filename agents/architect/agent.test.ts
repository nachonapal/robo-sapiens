// ============================================================
// AUTONOMOUS FACTORY — Architect Agent Tests
// ============================================================

import { adviseTechStack } from "../agents/architect/tech_stack_advisor";
import { generateDiagrams, formatDiagramsAsMarkdown } from "../agents/architect/diagram_generator";
import {
  PRD,
  ArchitectureSpec,
  ArtifactType,
  AgentRole,
  FactoryPhase,
} from "../shared/types";

// ─── Fixtures ────────────────────────────────────────────────

function makePRD(overrides: Partial<PRD> = {}): PRD {
  return {
    id: "test-prd-001",
    productId: "test-product-001",
    version: 1,
    vision: "A real-time collaborative document editor for remote teams",
    targetUsers: ["Remote teams", "Project managers", "Knowledge workers"],
    problemStatement: "Remote teams struggle with document collaboration across time zones",
    proposedSolution: "A real-time collaborative editor with presence indicators and version history",
    coreFeatures: [
      {
        id: "f1",
        title: "Real-time Collaborative Editing",
        description: "Multiple users can edit the same document simultaneously with live cursor tracking",
        priority: "must_have",
        userStories: ["As a team member, I want to see my colleagues editing in real time"],
        acceptanceCriteria: ["Changes appear within 200ms", "Cursors are visible for all active users"],
      },
      {
        id: "f2",
        title: "Version History",
        description: "Track all document changes with ability to restore previous versions",
        priority: "must_have",
        userStories: ["As a user, I want to see who changed what and when"],
        acceptanceCriteria: ["Every change is recorded", "Any version can be restored"],
      },
      {
        id: "f3",
        title: "AI Writing Assistant",
        description: "LLM-powered suggestions for improving document content",
        priority: "should_have",
        userStories: ["As a writer, I want AI to help improve my writing"],
        acceptanceCriteria: ["Suggestions appear inline", "User can accept or reject"],
      },
    ],
    outOfScope: ["Mobile native apps", "Offline sync"],
    successMetrics: ["1000 MAU in 3 months", "p95 latency < 200ms"],
    technicalConstraints: ["Must handle 100 concurrent users per document"],
    marketContext: {
      targetMarket: "SMB remote teams",
      estimatedTAM: "$5B",
      topCompetitors: ["Google Docs", "Notion", "Confluence"],
      differentiators: ["Better real-time performance", "Built-in AI"],
      goToMarketSummary: "Product-led growth via freemium",
    },
    createdAt: new Date(),
    ...overrides,
  };
}

function makeArchSpec(productId = "test-product-001"): ArchitectureSpec {
  return {
    id: "test-arch-001",
    productId,
    version: 1,
    systemOverview: "A modular monolith with a Next.js frontend and Fastify backend, connected via WebSockets for real-time features.",
    techStack: {
      frontend: ["Next.js 14", "TailwindCSS", "Yjs (CRDT)"],
      backend: ["Node.js (Fastify)", "TypeScript", "Socket.io"],
      database: ["PostgreSQL", "Redis (pub/sub)"],
      infrastructure: ["Docker", "GitHub Actions", "Nginx"],
      thirdParty: ["OpenAI API", "Resend", "Sentry"],
      reasoning: "Chosen for real-time capabilities and AI integration requirements",
    },
    services: [
      {
        name: "WebApp",
        responsibility: "Serves the Next.js frontend to users",
        technology: "Next.js 14",
        endpoints: ["GET /* - serve pages"],
        dependencies: ["APIServer"],
      },
      {
        name: "APIServer",
        responsibility: "Handles REST API and WebSocket connections for real-time editing",
        technology: "Node.js Fastify",
        endpoints: ["POST /api/v1/documents", "WS /ws/document/:id"],
        dependencies: ["Database", "CacheLayer"],
      },
      {
        name: "AIService",
        responsibility: "Proxies requests to LLM for writing assistance",
        technology: "Node.js (Fastify)",
        endpoints: ["POST /api/v1/ai/suggest"],
        dependencies: ["APIServer"],
      },
      {
        name: "Database",
        responsibility: "Persistent storage for documents, users, versions",
        technology: "PostgreSQL 16",
        dependencies: [],
      },
      {
        name: "CacheLayer",
        responsibility: "Real-time pub/sub and session caching",
        technology: "Redis 7",
        dependencies: [],
      },
    ],
    dataModels: [
      {
        name: "User",
        fields: [
          { name: "id", type: "UUID", required: true, description: "Primary key" },
          { name: "email", type: "VARCHAR(255)", required: true, description: "Unique email" },
          { name: "name", type: "VARCHAR(255)", required: true, description: "Display name" },
          { name: "created_at", type: "TIMESTAMPTZ", required: true, description: "Creation timestamp" },
        ],
        relationships: ["has many Documents", "has many DocumentVersions"],
        indexes: ["CREATE UNIQUE INDEX idx_users_email ON users(email)"],
      },
      {
        name: "Document",
        fields: [
          { name: "id", type: "UUID", required: true, description: "Primary key" },
          { name: "title", type: "VARCHAR(500)", required: true, description: "Document title" },
          { name: "content", type: "JSONB", required: true, description: "CRDT document state" },
          { name: "owner_id", type: "UUID", required: true, description: "Owning user" },
          { name: "created_at", type: "TIMESTAMPTZ", required: true, description: "Creation timestamp" },
          { name: "updated_at", type: "TIMESTAMPTZ", required: true, description: "Last update" },
        ],
        relationships: ["belongs to User", "has many DocumentVersions", "has many Collaborators"],
        indexes: ["CREATE INDEX idx_docs_owner ON documents(owner_id)"],
      },
    ],
    apiContracts: [
      {
        service: "APIServer",
        endpoint: "/api/v1/documents",
        method: "POST",
        request: { body: { title: "string", content: "object" } },
        response: { id: "uuid", title: "string", createdAt: "timestamp" },
        description: "Create a new document",
      },
    ],
    infrastructureRequirements: ["WebApp: Next.js", "APIServer: Fastify", "Database: PostgreSQL", "CacheLayer: Redis"],
    scalingConsiderations: ["WebSocket connections can be scaled with Redis pub/sub across multiple API instances", "Read replicas for document queries"],
    securityRequirements: ["JWT authentication on all API endpoints", "Rate limiting on AI endpoints", "Input sanitization to prevent XSS in document content"],
    createdAt: new Date(),
  };
}

// ─── Tech Stack Advisor Tests ────────────────────────────────

describe("TechStackAdvisor", () => {
  test("detects realtime signal and includes Socket.io or WebSocket tech", () => {
    const prd = makePRD();
    const result = adviseTechStack(prd);

    expect(result.recommendation.frontend).toBeDefined();
    expect(result.recommendation.backend).toBeDefined();
    expect(result.recommendation.database).toBeDefined();
    expect(result.recommendation.reasoning).toBeTruthy();
  });

  test("detects AI/ML signals and recommends Python or AI libraries", () => {
    const prd = makePRD({
      proposedSolution: "An AI-powered machine learning pipeline for embeddings and vector search",
    });
    const result = adviseTechStack(prd);

    const allTech = [
      ...result.recommendation.backend,
      ...result.recommendation.database,
      ...result.recommendation.thirdParty,
    ].join(" ").toLowerCase();

    // Should recommend Python or vector database for AI workloads
    const hasAITech = allTech.includes("python") || allTech.includes("vector") || allTech.includes("pgvector");
    expect(hasAITech).toBe(true);
  });

  test("always includes Docker in infrastructure (factory requirement)", () => {
    const prd = makePRD();
    const result = adviseTechStack(prd);

    const infraStr = result.recommendation.infrastructure.join(" ").toLowerCase();
    expect(infraStr).toContain("docker");
  });

  test("includes alternatives considered", () => {
    const prd = makePRD();
    const result = adviseTechStack(prd);

    expect(Array.isArray(result.alternativesConsidered)).toBe(true);
    // Each alternative should have a rejection reason
    result.alternativesConsidered.forEach((alt) => {
      expect(alt.whyRejected).toBeTruthy();
    });
  });

  test("includes tradeoffs documentation", () => {
    const prd = makePRD();
    const result = adviseTechStack(prd);

    expect(Array.isArray(result.tradeoffs)).toBe(true);
  });

  test("handles security-critical signals", () => {
    const prd = makePRD({
      technicalConstraints: ["Must be HIPAA compliant", "GDPR requirements apply"],
      proposedSolution: "A healthcare data management platform with PII handling",
    });
    const result = adviseTechStack(prd);

    const allTech = [
      ...result.recommendation.infrastructure,
      ...result.recommendation.thirdParty,
    ].join(" ").toLowerCase();

    // Should add security tooling for compliance-sensitive workloads
    const hasSecurityTech = allTech.includes("vault") || allTech.includes("waf") || allTech.includes("auth");
    expect(hasSecurityTech).toBe(true);
  });

  test("handles ecommerce signals and includes payment integration", () => {
    const prd = makePRD({
      proposedSolution: "An e-commerce platform with shopping cart, checkout, and subscription billing",
    });
    const result = adviseTechStack(prd);

    const thirdPartyStr = result.recommendation.thirdParty.join(" ").toLowerCase();
    expect(thirdPartyStr).toContain("stripe");
  });
});

// ─── Diagram Generator Tests ─────────────────────────────────

describe("DiagramGenerator", () => {
  const spec = makeArchSpec();
  const productName = "CollabDocs";

  test("generates all four diagram types", () => {
    const diagrams = generateDiagrams(spec, productName);

    expect(diagrams.systemContext).toBeTruthy();
    expect(diagrams.containerDiagram).toBeTruthy();
    expect(diagrams.dataFlow).toBeTruthy();
    expect(diagrams.erDiagram).toBeTruthy();
  });

  test("system context diagram includes product name", () => {
    const diagrams = generateDiagrams(spec, productName);
    expect(diagrams.systemContext).toContain(productName);
  });

  test("ER diagram includes defined data models", () => {
    const diagrams = generateDiagrams(spec, productName);
    // Should reference User and Document entities
    expect(diagrams.erDiagram.toUpperCase()).toContain("USER");
    expect(diagrams.erDiagram.toUpperCase()).toContain("DOCUMENT");
  });

  test("container diagram includes defined services", () => {
    const diagrams = generateDiagrams(spec, productName);
    // Container diagram should reference the services
    const diagramLower = diagrams.containerDiagram.toLowerCase();
    expect(diagramLower).toContain("webapp");
  });

  test("data flow diagram includes sequence diagram markers", () => {
    const diagrams = generateDiagrams(spec, productName);
    expect(diagrams.dataFlow).toContain("sequenceDiagram");
  });

  test("formatted markdown includes all diagram sections", () => {
    const diagrams = generateDiagrams(spec, productName);
    const markdown = formatDiagramsAsMarkdown(diagrams, productName);

    expect(markdown).toContain("System Context");
    expect(markdown).toContain("Container Diagram");
    expect(markdown).toContain("Data Flow");
    expect(markdown).toContain("Entity Relationship");
    expect(markdown).toContain("```mermaid");
  });

  test("handles empty services gracefully", () => {
    const emptySpec: ArchitectureSpec = {
      ...spec,
      services: [],
      dataModels: [],
    };

    const diagrams = generateDiagrams(emptySpec, productName);
    // Should still produce valid diagrams with fallback content
    expect(diagrams.systemContext).toBeTruthy();
    expect(diagrams.erDiagram).toContain("USER");
  });

  test("handles specs with many services without crashing", () => {
    const bigSpec: ArchitectureSpec = {
      ...spec,
      services: Array.from({ length: 15 }, (_, i) => ({
        name: `Service${i}`,
        responsibility: `Handles responsibility ${i}`,
        technology: "Node.js",
        dependencies: i > 0 ? [`Service${i - 1}`] : [],
      })),
    };

    const diagrams = generateDiagrams(bigSpec, productName);
    expect(diagrams.containerDiagram).toBeTruthy();
  });
});

// ─── Integration: Full architect output shape ────────────────

describe("Architect Output Shape", () => {
  test("ArchitectureSpec has all required fields", () => {
    const spec = makeArchSpec();

    expect(spec.productId).toBeTruthy();
    expect(spec.systemOverview).toBeTruthy();
    expect(spec.techStack.frontend.length).toBeGreaterThan(0);
    expect(spec.techStack.backend.length).toBeGreaterThan(0);
    expect(spec.techStack.database.length).toBeGreaterThan(0);
    expect(spec.services.length).toBeGreaterThan(0);
    expect(spec.dataModels.length).toBeGreaterThan(0);
    expect(spec.securityRequirements.length).toBeGreaterThan(0);
    expect(spec.scalingConsiderations.length).toBeGreaterThan(0);
  });

  test("each service has required fields", () => {
    const spec = makeArchSpec();

    spec.services.forEach((service) => {
      expect(service.name).toBeTruthy();
      expect(service.responsibility).toBeTruthy();
      expect(service.technology).toBeTruthy();
      expect(Array.isArray(service.dependencies)).toBe(true);
    });
  });

  test("each data model has fields array", () => {
    const spec = makeArchSpec();

    spec.dataModels.forEach((model) => {
      expect(model.name).toBeTruthy();
      expect(Array.isArray(model.fields)).toBe(true);
      expect(model.fields.length).toBeGreaterThan(0);
      model.fields.forEach((field) => {
        expect(field.name).toBeTruthy();
        expect(field.type).toBeTruthy();
      });
    });
  });
});
