// ============================================================
// AUTONOMOUS FACTORY — Architecture Diagram Generator
// Converts ArchitectureSpec → Mermaid diagram markup.
// Diagrams are stored as artifacts and shown in the dashboard.
// ============================================================

import { ArchitectureSpec, ServiceSpec, TechStack } from "../../shared/types";

export interface DiagramSet {
  systemContext: string;    // C4 context diagram
  containerDiagram: string; // C4 container diagram
  dataFlow: string;         // Data flow diagram
  erDiagram: string;        // Entity-relationship diagram
}

// ─── System Context Diagram (C4 Level 1) ────────────────────
function generateSystemContext(spec: ArchitectureSpec, productName: string): string {
  const externalSystems = spec.services
    .filter((s) => s.technology.toLowerCase().includes("external") || s.dependencies.some((d) => d.includes("third")))
    .map((s) => s.name);

  const thirdParty = spec.techStack.thirdParty.slice(0, 4);

  return `
graph TB
    User(["👤 User<br/><small>Web / Mobile</small>"])
    
    subgraph Factory["${productName} System"]
        direction TB
        App["🌐 Application<br/><small>${spec.techStack.frontend[0] || 'Frontend'}</small>"]
        API["⚙️ Backend API<br/><small>${spec.techStack.backend[0] || 'Backend'}</small>"]
        DB[("🗄️ Database<br/><small>${spec.techStack.database[0] || 'PostgreSQL'}</small>")]
        Cache[("⚡ Cache<br/><small>${spec.techStack.database.find(d => d.includes('Redis')) || 'Redis'}</small>")]
    end
    
    ${thirdParty.map((tp, i) => `TP${i}["☁️ ${tp.split(" ")[0]}"]`).join("\n    ")}
    
    User -->|"HTTPS"| App
    App -->|"REST/WS"| API
    API -->|"SQL"| DB
    API -->|"Cache ops"| Cache
    ${thirdParty.map((_, i) => `API -->|"API"| TP${i}`).join("\n    ")}
    
    classDef system fill:#1e2d3d,stroke:#4da6ff,color:#c9d1d9
    classDef external fill:#111820,stroke:#58697a,color:#58697a
    classDef user fill:#0d2137,stroke:#00ff9d,color:#00ff9d
    
    class App,API,DB,Cache system
    class ${thirdParty.map((_, i) => `TP${i}`).join(",")} external
    class User user
  `.trim();
}

// ─── Container Diagram (C4 Level 2) ─────────────────────────
function generateContainerDiagram(spec: ArchitectureSpec): string {
  const services = spec.services;

  // Group by type
  const frontendServices = services.filter(
    (s) =>
      s.name.toLowerCase().includes("frontend") ||
      s.name.toLowerCase().includes("web") ||
      s.name.toLowerCase().includes("ui") ||
      s.name.toLowerCase().includes("dashboard")
  );

  const backendServices = services.filter(
    (s) =>
      !frontendServices.includes(s) &&
      (s.name.toLowerCase().includes("api") ||
        s.name.toLowerCase().includes("service") ||
        s.name.toLowerCase().includes("server") ||
        s.name.toLowerCase().includes("worker"))
  );

  const dataServices = services.filter(
    (s) => !frontendServices.includes(s) && !backendServices.includes(s)
  );

  const safeId = (name: string) =>
    name.replace(/[^a-zA-Z0-9]/g, "_").replace(/^_+|_+$/g, "");

  const renderService = (s: ServiceSpec) => {
    const id = safeId(s.name);
    const icon =
      s.name.toLowerCase().includes("api") ? "⚙️" :
      s.name.toLowerCase().includes("frontend") || s.name.toLowerCase().includes("web") ? "🌐" :
      s.name.toLowerCase().includes("worker") || s.name.toLowerCase().includes("queue") ? "🔄" :
      s.name.toLowerCase().includes("db") || s.name.toLowerCase().includes("database") ? "🗄️" :
      "📦";
    return `    ${id}["${icon} ${s.name}<br/><small>${s.technology}</small>"]`;
  };

  const renderEdges = (s: ServiceSpec) => {
    return s.dependencies
      .filter((dep) => services.some((sv) => sv.name === dep))
      .map((dep) => `    ${safeId(s.name)} -->|"→"| ${safeId(dep)}`)
      .join("\n");
  };

  return `
graph TB
    subgraph FE["🖥️ Frontend Layer"]
        direction LR
        ${frontendServices.length > 0 ? frontendServices.map(renderService).join("\n") : '    FrontendApp["🌐 Web App<br/><small>Next.js</small>"]'}
    end
    
    subgraph BE["⚙️ Backend Layer"]
        direction LR
        ${backendServices.length > 0 ? backendServices.map(renderService).join("\n") : '    BackendAPI["⚙️ REST API<br/><small>Fastify</small>"]'}
    end
    
    subgraph DATA["🗄️ Data Layer"]
        direction LR
        ${dataServices.length > 0 ? dataServices.map(renderService).join("\n") : `    PG[("PostgreSQL")]
        Redis[("Redis")]`}
    end
    
    FE --> BE
    BE --> DATA
    
    ${services.flatMap((s) => renderEdges(s).split("\n")).filter(Boolean).join("\n    ")}
    
    classDef fe fill:#0d2137,stroke:#4da6ff,color:#4da6ff
    classDef be fill:#1a1a0d,stroke:#ffb300,color:#ffb300
    classDef data fill:#0d1a0d,stroke:#00ff9d,color:#00ff9d
    
    class FE fe
    class BE be
    class DATA data
  `.trim();
}

// ─── Data Flow Diagram ───────────────────────────────────────
function generateDataFlow(spec: ArchitectureSpec, productName: string): string {
  const services = spec.services.slice(0, 8); // Limit for readability

  if (services.length === 0) {
    return `
sequenceDiagram
    participant U as 👤 User
    participant F as 🌐 Frontend
    participant A as ⚙️ API
    participant D as 🗄️ Database
    
    U->>F: HTTP Request
    F->>A: REST API Call
    A->>D: SQL Query
    D-->>A: Result Set
    A-->>F: JSON Response
    F-->>U: Rendered Page
    `.trim();
  }

  const frontendSvc = services.find(
    (s) => s.name.toLowerCase().includes("frontend") || s.name.toLowerCase().includes("web")
  );
  const apiSvc = services.find(
    (s) => s.name.toLowerCase().includes("api") || s.name.toLowerCase().includes("backend")
  );
  const dbSvc = services.find(
    (s) => s.name.toLowerCase().includes("db") || s.name.toLowerCase().includes("postgres")
  );
  const cacheSvc = services.find(
    (s) => s.name.toLowerCase().includes("redis") || s.name.toLowerCase().includes("cache")
  );
  const workerSvc = services.find(
    (s) => s.name.toLowerCase().includes("worker") || s.name.toLowerCase().includes("queue")
  );

  return `
sequenceDiagram
    participant U as 👤 User
    participant F as 🌐 ${frontendSvc?.name || "Frontend"}
    participant A as ⚙️ ${apiSvc?.name || "API"}
    ${cacheSvc ? `participant C as ⚡ ${cacheSvc.name}` : ""}
    participant D as 🗄️ ${dbSvc?.name || "Database"}
    ${workerSvc ? `participant W as 🔄 ${workerSvc.name}` : ""}
    
    U->>F: Request
    F->>A: REST / WebSocket
    
    ${cacheSvc ? `A->>C: Cache lookup
    alt Cache hit
        C-->>A: Cached data
    else Cache miss
        A->>D: Query
        D-->>A: Result
        A->>C: Store in cache
    end` : `A->>D: Query
    D-->>A: Result`}
    
    ${workerSvc ? `A->>W: Enqueue background job
    W-->>A: Job ID
    Note over W: Async processing` : ""}
    
    A-->>F: JSON Response
    F-->>U: Rendered UI
  `.trim();
}

// ─── Entity-Relationship Diagram ────────────────────────────
function generateERDiagram(spec: ArchitectureSpec): string {
  if (!spec.dataModels || spec.dataModels.length === 0) {
    return `
erDiagram
    USER {
        uuid id PK
        string email
        string name
        timestamp created_at
    }
    SESSION {
        uuid id PK
        uuid user_id FK
        timestamp expires_at
    }
    USER ||--o{ SESSION : "has"
    `.trim();
  }

  const entities = spec.dataModels
    .slice(0, 8) // Limit for readability
    .map((model) => {
      const fields = model.fields
        .slice(0, 6) // Show first 6 fields
        .map((f) => {
          const isPK = f.name === "id";
          const isFK = f.name.endsWith("_id") || f.name.endsWith("Id");
          const marker = isPK ? " PK" : isFK ? " FK" : "";
          return `        ${f.type.toLowerCase().replace(/[<>[\]]/g, "")} ${f.name}${marker}`;
        })
        .join("\n");

      return `    ${model.name.replace(/[^a-zA-Z0-9_]/g, "_").toUpperCase()} {\n${fields}\n    }`;
    })
    .join("\n");

  // Generate relationships from model names (heuristic)
  const relationships = spec.dataModels
    .flatMap((model) =>
      model.relationships.map((rel) => {
        const [type, target] = rel.split(" ").slice(-2);
        if (!target) return null;
        const targetModel = spec.dataModels.find(
          (m) => m.name.toLowerCase() === target.toLowerCase()
        );
        if (!targetModel) return null;
        const relType = rel.toLowerCase().includes("many") ? "||--o{" : "||--||";
        return `    ${model.name.toUpperCase()} ${relType} ${target.toUpperCase()} : ""`;
      })
    )
    .filter(Boolean)
    .join("\n");

  return `
erDiagram
${entities}

${relationships || `    USER ||--o{ SESSION : "has"`}
  `.trim();
}

// ─── Main export ─────────────────────────────────────────────
export function generateDiagrams(
  spec: ArchitectureSpec,
  productName: string
): DiagramSet {
  return {
    systemContext: generateSystemContext(spec, productName),
    containerDiagram: generateContainerDiagram(spec),
    dataFlow: generateDataFlow(spec, productName),
    erDiagram: generateERDiagram(spec),
  };
}

// ─── Format diagrams as markdown artifact ────────────────────
export function formatDiagramsAsMarkdown(
  diagrams: DiagramSet,
  productName: string
): string {
  return `# Architecture Diagrams — ${productName}

## System Context (C4 Level 1)
> How users and external systems interact with ${productName}

\`\`\`mermaid
${diagrams.systemContext}
\`\`\`

---

## Container Diagram (C4 Level 2)
> Internal structure: services and how they communicate

\`\`\`mermaid
${diagrams.containerDiagram}
\`\`\`

---

## Data Flow
> How data moves through the system for a typical request

\`\`\`mermaid
${diagrams.dataFlow}
\`\`\`

---

## Entity Relationship Diagram
> Core data models and their relationships

\`\`\`mermaid
${diagrams.erDiagram}
\`\`\`

---
*Generated by Architect Agent — Autonomous Software Factory*`;
}
