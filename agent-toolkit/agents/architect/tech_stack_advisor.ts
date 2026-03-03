// ============================================================
// AUTONOMOUS FACTORY — Tech Stack Advisor
// A focused reasoning module used by the Architect Agent.
// Evaluates tech choices against PRD requirements and makes
// opinionated, well-justified recommendations.
// ============================================================

import { PRD, TechStack } from "../../shared/types";

export interface StackEvaluation {
  recommendation: TechStack;
  alternativesConsidered: AlternativeStack[];
  tradeoffs: Tradeoff[];
  reasoning: string;
}

export interface AlternativeStack {
  name: string;
  techStack: Partial<TechStack>;
  whyRejected: string;
}

export interface Tradeoff {
  area: string;
  chosen: string;
  tradeoff: string;
}

// ─── Heuristics for stack selection ────────────────────────

interface StackSignal {
  signal: string;
  weight: number; // 1-10
}

function extractSignals(prd: PRD): StackSignal[] {
  const signals: StackSignal[] = [];
  const text = [
    prd.vision,
    prd.problemStatement,
    prd.proposedSolution,
    ...prd.technicalConstraints,
    ...prd.coreFeatures.map((f) => f.description),
  ]
    .join(" ")
    .toLowerCase();

  // Real-time signals
  if (/real.?time|live|streaming|websocket|chat|collaboration/.test(text)) {
    signals.push({ signal: "realtime", weight: 9 });
  }

  // Data-intensive signals
  if (/analytics|dashboard|report|metrics|data|warehouse|bi/.test(text)) {
    signals.push({ signal: "data_heavy", weight: 8 });
  }

  // AI/ML signals
  if (/ai|ml|machine learning|llm|embeddings|vector|recommendation/.test(text)) {
    signals.push({ signal: "ai_ml", weight: 9 });
  }

  // Mobile signals
  if (/mobile|ios|android|app|native/.test(text)) {
    signals.push({ signal: "mobile", weight: 8 });
  }

  // High scale signals
  if (/scale|million|billion|global|enterprise|high traffic/.test(text)) {
    signals.push({ signal: "high_scale", weight: 7 });
  }

  // Simple CRUD signals
  if (/crud|admin|management|simple|basic|internal tool/.test(text)) {
    signals.push({ signal: "simple_crud", weight: 6 });
  }

  // E-commerce signals
  if (/payment|checkout|cart|order|subscription|billing/.test(text)) {
    signals.push({ signal: "ecommerce", weight: 8 });
  }

  // Security-sensitive
  if (/hipaa|gdpr|compliance|financial|health|medical|pii/.test(text)) {
    signals.push({ signal: "security_critical", weight: 10 });
  }

  // Content-heavy
  if (/blog|cms|content|article|media|publishing/.test(text)) {
    signals.push({ signal: "content_heavy", weight: 6 });
  }

  return signals;
}

export function adviseTechStack(prd: PRD): StackEvaluation {
  const signals = extractSignals(prd);
  const signalNames = new Set(signals.map((s) => s.signal));

  let frontend: string[] = [];
  let backend: string[] = [];
  let database: string[] = [];
  let infrastructure: string[] = [];
  let thirdParty: string[] = [];
  let reasoning = "";
  const alternatives: AlternativeStack[] = [];
  const tradeoffs: Tradeoff[] = [];

  // ─── Frontend decisions ─────────────────────────────────
  if (signalNames.has("mobile")) {
    frontend = ["React Native", "Expo"];
    alternatives.push({
      name: "Flutter",
      techStack: { frontend: ["Flutter", "Dart"] },
      whyRejected:
        "React Native allows sharing business logic with a web frontend if needed; better JS/TS ecosystem alignment.",
    });
  } else if (signalNames.has("content_heavy")) {
    frontend = ["Next.js 14 (App Router)", "TailwindCSS", "shadcn/ui"];
    alternatives.push({
      name: "Astro",
      techStack: { frontend: ["Astro", "TailwindCSS"] },
      whyRejected:
        "Next.js offers better ISR and dynamic capabilities; stronger ecosystem for auth and API routes.",
    });
  } else if (signalNames.has("realtime") || signalNames.has("data_heavy")) {
    frontend = ["Next.js 14 (App Router)", "TailwindCSS", "shadcn/ui", "Recharts", "Socket.io-client"];
    tradeoffs.push({
      area: "Real-time UI",
      chosen: "Socket.io with React state",
      tradeoff: "More complex than polling but enables live updates without page refreshes",
    });
  } else {
    frontend = ["Next.js 14 (App Router)", "TailwindCSS", "shadcn/ui"];
  }

  // ─── Backend decisions ──────────────────────────────────
  if (signalNames.has("ai_ml")) {
    backend = ["Python (FastAPI)", "LangChain", "Node.js (Express) for BFF"];
    alternatives.push({
      name: "Pure Node.js",
      techStack: { backend: ["Node.js (Fastify)", "TypeScript"] },
      whyRejected:
        "Python has far superior AI/ML library ecosystem (LangChain, HuggingFace, scikit-learn). FastAPI is performant and has great type safety.",
    });
    tradeoffs.push({
      area: "Backend language",
      chosen: "Python FastAPI for AI services + Node.js BFF",
      tradeoff:
        "Polyglot adds operational complexity but Python's AI ecosystem is non-negotiable for ML features.",
    });
  } else if (signalNames.has("high_scale")) {
    backend = ["Node.js (Fastify)", "TypeScript", "BullMQ (job queues)"];
    alternatives.push({
      name: "Go",
      techStack: { backend: ["Go (Gin)", "gRPC"] },
      whyRejected:
        "Node.js offers faster iteration speed with TypeScript. Go would be reconsidered if benchmarks show bottlenecks.",
    });
  } else {
    backend = ["Node.js (Fastify)", "TypeScript"];
  }

  // ─── Database decisions ─────────────────────────────────
  if (signalNames.has("ai_ml")) {
    database = ["PostgreSQL", "pgvector (vector search)", "Redis (cache + queues)"];
    tradeoffs.push({
      area: "Vector storage",
      chosen: "pgvector on PostgreSQL",
      tradeoff:
        "Keeps vector data collocated with relational data. Pinecone or Weaviate offer better scale but add operational overhead for an MVP.",
    });
  } else if (signalNames.has("realtime")) {
    database = ["PostgreSQL", "Redis (pub/sub + cache)", "TimescaleDB (if time-series needed)"];
  } else if (signalNames.has("content_heavy")) {
    database = ["PostgreSQL", "Redis (cache)", "S3-compatible storage (media)"];
  } else if (signalNames.has("high_scale")) {
    database = ["PostgreSQL (primary)", "Redis (cache + sessions)", "Read replicas"];
    tradeoffs.push({
      area: "Database scaling",
      chosen: "PostgreSQL with read replicas",
      tradeoff:
        "Simpler than sharding for initial scale. CockroachDB or PlanetScale considered if horizontal write scaling needed later.",
    });
  } else {
    database = ["PostgreSQL", "Redis (cache + sessions)"];
  }

  // ─── Infrastructure decisions ────────────────────────────
  // Always Docker-first per factory config
  infrastructure = [
    "Docker + Docker Compose (local dev)",
    "Kubernetes (production)",
    "Nginx (reverse proxy + SSL)",
    "GitHub Actions (CI/CD)",
  ];

  if (signalNames.has("security_critical")) {
    infrastructure.push("Vault (secrets management)", "WAF (Web Application Firewall)");
    tradeoffs.push({
      area: "Secrets management",
      chosen: "HashiCorp Vault",
      tradeoff:
        "Higher operational overhead than env vars but required for compliance-sensitive workloads.",
    });
  }

  // ─── Third party ─────────────────────────────────────────
  thirdParty = [];

  if (signalNames.has("ecommerce")) {
    thirdParty.push("Stripe (payments)", "Resend (transactional email)");
  } else {
    thirdParty.push("Resend (transactional email)");
  }

  if (signalNames.has("security_critical")) {
    thirdParty.push("Auth0 or Clerk (managed auth)", "Sentry (error tracking)");
  } else {
    thirdParty.push("Better Auth (self-hosted auth)", "Sentry (error tracking)");
  }

  thirdParty.push("PostHog (product analytics)", "Upstash (serverless Redis if needed)");

  // ─── Reasoning summary ──────────────────────────────────
  const topSignals = signals
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((s) => s.signal.replace(/_/g, " "));

  reasoning = `Stack selected based on detected product signals: ${topSignals.join(", ")}. 
Priority was given to developer velocity and proven production reliability over cutting-edge alternatives. 
The stack is Docker-native per factory requirements and designed to scale incrementally — starting simple and adding complexity only when benchmarks demand it.`;

  return {
    recommendation: {
      frontend,
      backend,
      database,
      infrastructure,
      thirdParty,
      reasoning,
    },
    alternativesConsidered: alternatives,
    tradeoffs,
    reasoning,
  };
}
