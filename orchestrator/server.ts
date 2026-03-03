// ============================================================
// AUTONOMOUS FACTORY — Orchestrator API Server
// REST API + WebSocket for real-time pipeline monitoring
// ============================================================

import express from "express";
import { createServer } from "http";
import path from "path";
import { Server as SocketIOServer } from "socket.io";
import cors from "cors";
import { Orchestrator } from "./orchestrator";
import { MemoryStore } from "../memory/store";
import { HumanGateEngine } from "../human_gates/engine";
import { NotificationService } from "../human_gates/notifications";
import { AgentRegistry } from "../agents/registry";
import { TrendSearchAgent } from "../agents/trend_search/agent";
import { AgentRole } from "../shared/types";
import { Logger } from "../shared/utils/logger";

const logger = new Logger("api-server");

async function createServer_() {
  const app = express();
  const httpServer = createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: "*" },
  });

  app.use(cors());
  app.use(express.json());
  app.use(express.static(path.join(__dirname, "../dashboard")));

  // ─── Initialize core services ──────────────────────────
  const memory = new MemoryStore(process.env.DATABASE_URL!, process.env.REDIS_URL!);
  await memory.connect();

  const notifications = new NotificationService({
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL,
    orchestratorUrl: process.env.ORCHESTRATOR_URL ?? "http://localhost:3001",
  });

  const gateEngine = new HumanGateEngine(notifications);
  const agents = new AgentRegistry(memory);
  const orchestrator = new Orchestrator(memory, gateEngine, agents);

  // ─── Forward orchestrator events to WebSocket ──────────
  orchestrator.on("product:created", (data) => io.emit("product:created", data));
  orchestrator.on("product:phase_changed", (data) => io.emit("phase:changed", data));
  orchestrator.on("task:started", (data) => io.emit("task:started", data));
  orchestrator.on("task:completed", (data) => io.emit("task:completed", data));
  orchestrator.on("task:failed", (data) => io.emit("task:failed", data));
  orchestrator.on("gate:created", (data) => io.emit("gate:created", data));
  orchestrator.on("gate:resolved", (data) => io.emit("gate:resolved", data));
  orchestrator.on("product:failed", (data) => io.emit("product:failed", data));

  // ─── API Routes ──────────────────────────────────────────

  // Health check
  app.get("/health", (_, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Factory status
  app.get("/api/status", async (_, res) => {
    try {
      const status = await memory.getFactoryStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // ─── Products ───────────────────────────────────────────

  // Create a new product
  app.post("/api/products", async (req, res) => {
    try {
      const { idea, name, additionalContext } = req.body;

      if (!idea || typeof idea !== "string" || idea.trim().length < 10) {
        return res.status(400).json({
          error: "Please provide a clear product idea (at least 10 characters)",
        });
      }

      const product = await orchestrator.createProduct({
        idea: idea.trim(),
        name,
        additionalContext,
      });

      res.status(201).json(product);
    } catch (err) {
      logger.error("Failed to create product", { error: String(err) });
      res.status(500).json({ error: String(err) });
    }
  });

  // List all products
  app.get("/api/products", async (_, res) => {
    try {
      const products = await memory.listProducts();
      res.json(products);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // Get product details
  app.get("/api/products/:id", async (req, res) => {
    try {
      const context = await memory.getProductContext(req.params.id);
      res.json(context);
    } catch (err) {
      res.status(404).json({ error: "Product not found" });
    }
  });

  // Pause a product pipeline
  app.post("/api/products/:id/pause", async (req, res) => {
    try {
      await orchestrator.pauseProduct(req.params.id);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // Resume a product pipeline
  app.post("/api/products/:id/resume", async (req, res) => {
    try {
      await orchestrator.resumeProduct(req.params.id);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // ─── Tasks ──────────────────────────────────────────────

  app.get("/api/products/:id/tasks", async (req, res) => {
    try {
      const tasks = await memory.getTasksForProduct(req.params.id);
      res.json(tasks);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // ─── Artifacts ──────────────────────────────────────────

  app.get("/api/products/:id/artifacts", async (req, res) => {
    try {
      const artifacts = await memory.getArtifactsForProduct(req.params.id);
      res.json(artifacts);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get("/api/artifacts/:id", async (req, res) => {
    try {
      const artifact = await memory.getArtifact(req.params.id);
      res.json(artifact);
    } catch (err) {
      res.status(404).json({ error: "Artifact not found" });
    }
  });

  // ─── Human Gates ────────────────────────────────────────

  // Get all pending gates
  app.get("/api/gates", async (req, res) => {
    try {
      const productId = req.query.productId as string | undefined;
      const gates = gateEngine.getPendingGates(productId);
      res.json(gates);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // Get a specific gate
  app.get("/api/gates/:id", async (req, res) => {
    const gate = gateEngine.getGate(req.params.id);
    if (!gate) return res.status(404).json({ error: "Gate not found" });
    res.json(gate);
  });

  // Resolve a gate (approve or reject)
  app.post("/api/gates/:id/resolve", async (req, res) => {
    try {
      const { approved, feedback, respondedBy } = req.body;

      if (typeof approved !== "boolean") {
        return res.status(400).json({ error: "'approved' must be a boolean" });
      }

      await orchestrator.resolveGate(
        req.params.id,
        approved,
        feedback,
        respondedBy ?? "dashboard-user"
      );

      res.json({ success: true, approved });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // ─── Trend Search ─────────────────────────────────────

  // Standalone trend discovery
  app.post("/api/trends/discover", async (req, res) => {
    try {
      const { domain, platforms, maxProposals } = req.body;

      if (!domain || typeof domain !== "string" || domain.trim().length < 2) {
        return res.status(400).json({ error: "Please provide a domain (at least 2 characters)" });
      }

      const trendAgent = agents.get(AgentRole.TREND_SEARCH) as TrendSearchAgent | undefined;
      if (!trendAgent) {
        return res.status(500).json({ error: "Trend Search Agent not available" });
      }

      const report = await trendAgent.discoverTrends({
        domain: domain.trim(),
        platforms,
        maxProposals,
      });

      await memory.saveTrendReport(report);
      res.json(report);
    } catch (err) {
      logger.error("Trend discovery failed", { error: String(err) });
      res.status(500).json({ error: String(err) });
    }
  });

  // Standalone idea validation
  app.post("/api/trends/validate", async (req, res) => {
    try {
      const { idea, additionalContext } = req.body;

      if (!idea || typeof idea !== "string" || idea.trim().length < 10) {
        return res.status(400).json({ error: "Please provide an idea (at least 10 characters)" });
      }

      const trendAgent = agents.get(AgentRole.TREND_SEARCH) as TrendSearchAgent | undefined;
      if (!trendAgent) {
        return res.status(500).json({ error: "Trend Search Agent not available" });
      }

      const validation = await trendAgent.validateIdea({
        idea: idea.trim(),
        additionalContext,
      });

      res.json(validation);
    } catch (err) {
      logger.error("Trend validation failed", { error: String(err) });
      res.status(500).json({ error: String(err) });
    }
  });

  // Submit a trend proposal to the factory pipeline
  app.post("/api/trends/submit", async (req, res) => {
    try {
      const { title, description, problemStatement } = req.body;

      if (!title || !description) {
        return res.status(400).json({ error: "Please provide title and description" });
      }

      const idea = `${title}: ${description}${problemStatement ? ` Problem: ${problemStatement}` : ""}`;

      const product = await orchestrator.createProduct({
        idea,
        name: title,
        additionalContext: `Submitted from trend discovery. ${problemStatement ?? ""}`,
      });

      res.status(201).json(product);
    } catch (err) {
      logger.error("Trend submission failed", { error: String(err) });
      res.status(500).json({ error: String(err) });
    }
  });

  // ─── Logs ───────────────────────────────────────────────

  app.get("/api/products/:id/logs", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const logs = await memory.getLogsForProduct(req.params.id, limit);
      res.json(logs);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // ─── WebSocket ──────────────────────────────────────────
  io.on("connection", (socket) => {
    logger.info("Dashboard client connected", { socketId: socket.id });

    socket.on("subscribe:product", (productId: string) => {
      socket.join(`product:${productId}`);
    });

    socket.on("disconnect", () => {
      logger.info("Dashboard client disconnected", { socketId: socket.id });
    });
  });

  // ─── Start expired gate checker ─────────────────────────
  setInterval(() => gateEngine.checkExpiredGates(), 60_000);

  const PORT = process.env.PORT ?? 3001;
  httpServer.listen(PORT, () => {
    logger.info(`🏭 Factory Orchestrator running on port ${PORT}`);
  });

  return { app, httpServer, orchestrator, memory };
}

createServer_().catch((err) => {
  console.error("Fatal: Failed to start server", err);
  process.exit(1);
});
