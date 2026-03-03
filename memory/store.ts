// ============================================================
// AUTONOMOUS FACTORY — Memory Store
// The shared persistence layer for the entire factory.
// All agents read from and write to this store.
// PostgreSQL for durable data, Redis for fast cache + pub/sub.
// ============================================================

import { Pool } from "pg";
import { createClient, RedisClientType } from "redis";
import {
  Product,
  ProductContext,
  PRD,
  ArchitectureSpec,
  Task,
  TaskStatus,
  Artifact,
  HumanGate,
  Decision,
  AgentLog,
  FactoryPhase,
  FactoryStatus,
  TrendReport,
} from "../shared/types";

export class MemoryStore {
  private pool: Pool;
  private redis: RedisClientType;
  private connected = false;

  constructor(databaseUrl: string, redisUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
    this.redis = createClient({ url: redisUrl }) as RedisClientType;
  }

  async connect(): Promise<void> {
    await this.redis.connect();
    // Test postgres
    const client = await this.pool.connect();
    client.release();
    this.connected = true;
    console.log("[memory-store] Connected to PostgreSQL + Redis");
  }

  async disconnect(): Promise<void> {
    await this.redis.disconnect();
    await this.pool.end();
  }

  // ─── Products ────────────────────────────────────────────

  async saveProduct(product: Product): Promise<void> {
    await this.pool.query(
      `INSERT INTO products (id, name, slug, description, idea, phase, metadata, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         slug = EXCLUDED.slug,
         description = EXCLUDED.description,
         phase = EXCLUDED.phase,
         metadata = EXCLUDED.metadata,
         updated_at = NOW()`,
      [
        product.id,
        product.name,
        product.slug,
        product.description,
        product.idea,
        product.phase,
        JSON.stringify(product.metadata),
        product.createdAt,
        product.updatedAt,
      ]
    );
    await this.invalidateCache(`product:${product.id}`);
  }

  async updateProduct(id: string, updates: Partial<Product>): Promise<void> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (updates.name !== undefined) {
      setClauses.push(`name = $${idx++}`);
      values.push(updates.name);
    }
    if (updates.description !== undefined) {
      setClauses.push(`description = $${idx++}`);
      values.push(updates.description);
    }
    if (updates.phase !== undefined) {
      setClauses.push(`phase = $${idx++}`);
      values.push(updates.phase);
    }
    if (updates.metadata !== undefined) {
      setClauses.push(`metadata = $${idx++}`);
      values.push(JSON.stringify(updates.metadata));
    }

    if (setClauses.length === 0) return;

    setClauses.push(`updated_at = NOW()`);
    values.push(id);

    await this.pool.query(
      `UPDATE products SET ${setClauses.join(", ")} WHERE id = $${idx}`,
      values
    );
    await this.invalidateCache(`product:${id}`);
    await this.invalidateCache(`context:${id}`);
  }

  async updateProductPhase(id: string, phase: FactoryPhase): Promise<void> {
    await this.pool.query(
      `UPDATE products SET phase = $1, updated_at = NOW() WHERE id = $2`,
      [phase, id]
    );
    await this.invalidateCache(`product:${id}`);
    await this.invalidateCache(`context:${id}`);

    // Publish phase change event
    await this.redis.publish(
      "factory:events",
      JSON.stringify({ event: "phase:changed", data: { productId: id, phase } })
    );
  }

  async listProducts(): Promise<Product[]> {
    const result = await this.pool.query(
      `SELECT * FROM products ORDER BY created_at DESC`
    );
    return result.rows.map(this.rowToProduct);
  }

  async getProduct(id: string): Promise<Product | null> {
    const cached = await this.redis.get(`product:${id}`);
    if (cached) return JSON.parse(cached);

    const result = await this.pool.query(
      `SELECT * FROM products WHERE id = $1`,
      [id]
    );
    if (result.rows.length === 0) return null;

    const product = this.rowToProduct(result.rows[0]);
    await this.redis.setEx(`product:${id}`, 30, JSON.stringify(product));
    return product;
  }

  // ─── Full Context ─────────────────────────────────────────

  async getProductContext(productId: string): Promise<ProductContext> {
    // Try cache first
    const cached = await this.redis.get(`context:${productId}`);
    if (cached) return JSON.parse(cached);

    const [product, prd, architecture, tasks, artifacts, decisions, humanGates, agentLogs] =
      await Promise.all([
        this.getProduct(productId),
        this.getPRD(productId),
        this.getArchitectureSpec(productId),
        this.getTasksForProduct(productId),
        this.getArtifactsForProduct(productId),
        this.getDecisionsForProduct(productId),
        this.getHumanGatesForProduct(productId),
        this.getLogsForProduct(productId, 50),
      ]);

    if (!product) throw new Error(`Product not found: ${productId}`);

    const context: ProductContext = {
      product,
      prd: prd ?? undefined,
      architecture: architecture ?? undefined,
      tasks,
      artifacts,
      decisions,
      humanGates,
      agentLogs,
    };

    // Cache for 10 seconds (agents need fresh context)
    await this.redis.setEx(`context:${productId}`, 10, JSON.stringify(context));
    return context;
  }

  private async invalidateCache(key: string): Promise<void> {
    await this.redis.del(key);
  }

  // ─── PRDs ────────────────────────────────────────────────

  async savePRD(prd: Omit<PRD, "id" | "createdAt">): Promise<void> {
    await this.pool.query(
      `INSERT INTO prds (id, product_id, version, vision, target_users, problem_statement,
        proposed_solution, core_features, out_of_scope, success_metrics,
        technical_constraints, market_context, created_at)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())`,
      [
        prd.productId,
        prd.version,
        prd.vision,
        JSON.stringify(prd.targetUsers),
        prd.problemStatement,
        prd.proposedSolution,
        JSON.stringify(prd.coreFeatures),
        JSON.stringify(prd.outOfScope),
        JSON.stringify(prd.successMetrics),
        JSON.stringify(prd.technicalConstraints),
        JSON.stringify(prd.marketContext),
      ]
    );
    await this.invalidateCache(`context:${prd.productId}`);
  }

  async getPRD(productId: string): Promise<PRD | null> {
    const result = await this.pool.query(
      `SELECT * FROM prds WHERE product_id = $1 ORDER BY version DESC LIMIT 1`,
      [productId]
    );
    if (result.rows.length === 0) return null;
    return this.rowToPRD(result.rows[0]);
  }

  // ─── Architecture Specs ──────────────────────────────────

  async saveArchitectureSpec(
    spec: Omit<ArchitectureSpec, "id" | "createdAt">
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO architecture_specs (
        id, product_id, version, system_overview, tech_stack, services,
        data_models, api_contracts, infrastructure_requirements,
        scaling_considerations, security_requirements, created_at)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
      [
        spec.productId,
        spec.version,
        spec.systemOverview,
        JSON.stringify(spec.techStack),
        JSON.stringify(spec.services),
        JSON.stringify(spec.dataModels),
        JSON.stringify(spec.apiContracts),
        JSON.stringify(spec.infrastructureRequirements),
        JSON.stringify(spec.scalingConsiderations),
        JSON.stringify(spec.securityRequirements),
      ]
    );
    await this.invalidateCache(`context:${spec.productId}`);
  }

  async getArchitectureSpec(productId: string): Promise<ArchitectureSpec | null> {
    const result = await this.pool.query(
      `SELECT * FROM architecture_specs WHERE product_id = $1 ORDER BY version DESC LIMIT 1`,
      [productId]
    );
    if (result.rows.length === 0) return null;
    return this.rowToArchSpec(result.rows[0]);
  }

  // ─── Tasks ───────────────────────────────────────────────

  async saveTask(task: Task): Promise<void> {
    await this.pool.query(
      `INSERT INTO tasks (id, product_id, assigned_agent, title, description, status,
        priority, depends_on, input, output, error, retry_count, max_retries, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::UUID[], $9, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         output = EXCLUDED.output,
         error = EXCLUDED.error,
         retry_count = EXCLUDED.retry_count`,
      [
        task.id,
        task.productId,
        task.assignedAgent,
        task.title,
        task.description,
        task.status,
        task.priority,
        task.dependsOn.length > 0 ? `{${task.dependsOn.join(',')}}` : '{}',
        JSON.stringify(task.input),
        task.output ? JSON.stringify(task.output) : null,
        task.error,
        task.retryCount,
        task.maxRetries,
        task.createdAt,
      ]
    );
    await this.invalidateCache(`context:${task.productId}`);
  }

  async updateTaskStatus(
    taskId: string,
    status: TaskStatus,
    extras: { output?: Record<string, unknown>; error?: string } = {}
  ): Promise<void> {
    const now = new Date();
    await this.pool.query(
      `UPDATE tasks SET status = $1, output = COALESCE($2::JSONB, output), error = COALESCE($3, error) WHERE id = $4`,
      [status, extras.output ? JSON.stringify(extras.output) : null, extras.error ?? null, taskId]
    );
    if (status === TaskStatus.IN_PROGRESS) {
      await this.pool.query(`UPDATE tasks SET started_at = $1 WHERE id = $2`, [now, taskId]);
    } else if (status === TaskStatus.COMPLETED || status === TaskStatus.FAILED) {
      await this.pool.query(`UPDATE tasks SET completed_at = $1 WHERE id = $2`, [now, taskId]);
    }
  }

  async updateTask(taskId: string, updates: Partial<Task>): Promise<void> {
    if (updates.status) {
      await this.updateTaskStatus(taskId, updates.status, {
        error: updates.error,
      });
    }
    if (updates.retryCount !== undefined) {
      await this.pool.query(
        `UPDATE tasks SET retry_count = $1 WHERE id = $2`,
        [updates.retryCount, taskId]
      );
    }
  }

  async getTasksForProduct(productId: string): Promise<Task[]> {
    const result = await this.pool.query(
      `SELECT * FROM tasks WHERE product_id = $1 ORDER BY created_at ASC`,
      [productId]
    );
    return result.rows.map(this.rowToTask);
  }

  // ─── Artifacts ───────────────────────────────────────────

  async saveArtifact(artifact: Omit<Artifact, "id" | "createdAt">): Promise<void> {
    await this.pool.query(
      `INSERT INTO artifacts (id, product_id, type, title, content, version, created_by, metadata, created_at)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7, NOW())`,
      [
        artifact.productId,
        artifact.type,
        artifact.title,
        artifact.content,
        artifact.version,
        artifact.createdBy,
        JSON.stringify(artifact.metadata),
      ]
    );
    await this.invalidateCache(`context:${artifact.productId}`);
  }

  async getArtifact(id: string): Promise<Artifact | null> {
    const result = await this.pool.query(
      `SELECT * FROM artifacts WHERE id = $1`,
      [id]
    );
    if (result.rows.length === 0) return null;
    return this.rowToArtifact(result.rows[0]);
  }

  async getArtifactsForProduct(productId: string): Promise<Artifact[]> {
    const result = await this.pool.query(
      `SELECT * FROM artifacts WHERE product_id = $1 ORDER BY created_at ASC`,
      [productId]
    );
    return result.rows.map(this.rowToArtifact);
  }

  // ─── Human Gates ─────────────────────────────────────────

  async saveHumanGate(gate: HumanGate): Promise<void> {
    await this.pool.query(
      `INSERT INTO human_gates (id, product_id, type, status, title, summary,
        artifacts, questions, response, notified_at, expires_at, created_at, resolved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::UUID[], $8, $9, $10, $11, $12, $13)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         response = EXCLUDED.response,
         resolved_at = EXCLUDED.resolved_at`,
      [
        gate.id,
        gate.productId,
        gate.type,
        gate.status,
        gate.title,
        gate.summary,
        gate.artifacts.length > 0 ? `{${gate.artifacts.join(',')}}` : '{}',
        JSON.stringify(gate.questions),
        gate.response ? JSON.stringify(gate.response) : null,
        gate.notifiedAt,
        gate.expiresAt,
        gate.createdAt,
        gate.resolvedAt,
      ]
    );
    await this.invalidateCache(`context:${gate.productId}`);
  }

  async getHumanGatesForProduct(productId: string): Promise<HumanGate[]> {
    const result = await this.pool.query(
      `SELECT * FROM human_gates WHERE product_id = $1 ORDER BY created_at ASC`,
      [productId]
    );
    return result.rows.map(this.rowToHumanGate);
  }

  // ─── Decisions ───────────────────────────────────────────

  async saveDecision(decision: Omit<Decision, "id" | "createdAt">): Promise<void> {
    await this.pool.query(
      `INSERT INTO decisions (id, product_id, made_by, title, context, decision,
        rationale, alternatives, created_at)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7, NOW())`,
      [
        decision.productId,
        decision.madeBy,
        decision.title,
        decision.context,
        decision.decision,
        decision.rationale,
        JSON.stringify(decision.alternatives),
      ]
    );
    await this.invalidateCache(`context:${decision.productId}`);
  }

  async getDecisionsForProduct(productId: string): Promise<Decision[]> {
    const result = await this.pool.query(
      `SELECT * FROM decisions WHERE product_id = $1 ORDER BY created_at ASC`,
      [productId]
    );
    return result.rows.map(this.rowToDecision);
  }

  // ─── Logs ────────────────────────────────────────────────

  async addLog(log: Omit<AgentLog, "id">): Promise<void> {
    await this.pool.query(
      `INSERT INTO agent_logs (id, product_id, agent, level, message, data, timestamp)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6)`,
      [
        log.productId,
        log.agent,
        log.level,
        log.message,
        log.data ? JSON.stringify(log.data) : null,
        log.timestamp,
      ]
    );

    // Publish to Redis for real-time streaming to dashboard
    if (log.productId) {
      await this.redis.publish(
        "factory:events",
        JSON.stringify({ event: "agent:log", data: log })
      );
    }
  }

  async getLogsForProduct(productId: string, limit = 100): Promise<AgentLog[]> {
    const result = await this.pool.query(
      `SELECT * FROM agent_logs WHERE product_id = $1
       ORDER BY timestamp DESC LIMIT $2`,
      [productId, limit]
    );
    return result.rows.map(this.rowToLog).reverse();
  }

  // ─── Trend Reports ──────────────────────────────────────

  async saveTrendReport(report: TrendReport): Promise<void> {
    await this.pool.query(
      `INSERT INTO trend_reports (id, domain, clusters, proposals, methodology, search_queries, total_signals, created_at)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, $7)`,
      [
        report.domain,
        JSON.stringify(report.clusters),
        JSON.stringify(report.proposals),
        report.methodology,
        JSON.stringify(report.searchQueries),
        report.totalSignals,
        report.createdAt,
      ]
    );
  }

  async getTrendReport(id: string): Promise<TrendReport | null> {
    const result = await this.pool.query(
      `SELECT * FROM trend_reports WHERE id = $1`,
      [id]
    );
    if (result.rows.length === 0) return null;
    return this.rowToTrendReport(result.rows[0]);
  }

  async listTrendReports(domain?: string): Promise<TrendReport[]> {
    const query = domain
      ? `SELECT * FROM trend_reports WHERE domain = $1 ORDER BY created_at DESC`
      : `SELECT * FROM trend_reports ORDER BY created_at DESC`;
    const params = domain ? [domain] : [];
    const result = await this.pool.query(query, params);
    return result.rows.map(this.rowToTrendReport);
  }

  // ─── Factory Status ──────────────────────────────────────

  async getFactoryStatus(): Promise<FactoryStatus> {
    const result = await this.pool.query(`
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE phase NOT IN ('live', 'failed')) as active,
        COUNT(*) FILTER (WHERE phase = 'live') as completed,
        COUNT(*) FILTER (WHERE phase = 'failed') as failed
      FROM products
    `);

    const gateResult = await this.pool.query(`
      SELECT COUNT(*) as pending
      FROM human_gates
      WHERE status = 'pending'
    `);

    const row = result.rows[0];
    return {
      totalProducts: parseInt(row.total),
      activeProducts: parseInt(row.active),
      completedProducts: parseInt(row.completed),
      failedProducts: parseInt(row.failed),
      agentsRunning: 0, // Would come from orchestrator runtime
      pendingHumanGates: parseInt(gateResult.rows[0].pending),
      uptime: process.uptime(),
    };
  }

  // ─── Row mappers ─────────────────────────────────────────

  private rowToProduct(row: Record<string, unknown>): Product {
    return {
      id: row.id as string,
      name: row.name as string,
      slug: row.slug as string,
      description: row.description as string,
      idea: row.idea as string,
      phase: row.phase as FactoryPhase,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string),
      metadata: typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata as Record<string, unknown>,
    };
  }

  private rowToPRD(row: Record<string, unknown>): PRD {
    const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    return {
      id: row.id as string,
      productId: row.product_id as string,
      version: row.version as number,
      vision: row.vision as string,
      targetUsers: parse(row.target_users),
      problemStatement: row.problem_statement as string,
      proposedSolution: row.proposed_solution as string,
      coreFeatures: parse(row.core_features),
      outOfScope: parse(row.out_of_scope),
      successMetrics: parse(row.success_metrics),
      technicalConstraints: parse(row.technical_constraints),
      marketContext: parse(row.market_context),
      createdAt: new Date(row.created_at as string),
      approvedAt: row.approved_at ? new Date(row.approved_at as string) : undefined,
      approvedBy: row.approved_by as string | undefined,
    };
  }

  private rowToArchSpec(row: Record<string, unknown>): ArchitectureSpec {
    const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    return {
      id: row.id as string,
      productId: row.product_id as string,
      version: row.version as number,
      systemOverview: row.system_overview as string,
      techStack: parse(row.tech_stack),
      services: parse(row.services),
      dataModels: parse(row.data_models),
      apiContracts: parse(row.api_contracts),
      infrastructureRequirements: parse(row.infrastructure_requirements),
      scalingConsiderations: parse(row.scaling_considerations),
      securityRequirements: parse(row.security_requirements),
      createdAt: new Date(row.created_at as string),
      approvedAt: row.approved_at ? new Date(row.approved_at as string) : undefined,
      approvedBy: row.approved_by as string | undefined,
    };
  }

  private rowToTask(row: Record<string, unknown>): Task {
    const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    return {
      id: row.id as string,
      productId: row.product_id as string,
      assignedAgent: row.assigned_agent as AgentLog["agent"],
      title: row.title as string,
      description: row.description as string,
      status: row.status as TaskStatus,
      priority: row.priority as number,
      dependsOn: (row.depends_on as string[]) ?? [],
      input: parse(row.input) ?? {},
      output: row.output ? parse(row.output) : undefined,
      error: row.error as string | undefined,
      retryCount: row.retry_count as number,
      maxRetries: row.max_retries as number,
      createdAt: new Date(row.created_at as string),
      startedAt: row.started_at ? new Date(row.started_at as string) : undefined,
      completedAt: row.completed_at ? new Date(row.completed_at as string) : undefined,
    };
  }

  private rowToArtifact(row: Record<string, unknown>): Artifact {
    return {
      id: row.id as string,
      productId: row.product_id as string,
      type: row.type as Artifact["type"],
      title: row.title as string,
      content: row.content as string,
      version: row.version as number,
      createdBy: row.created_by as Artifact["createdBy"],
      createdAt: new Date(row.created_at as string),
      metadata: typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata as Record<string, unknown>,
    };
  }

  private rowToHumanGate(row: Record<string, unknown>): HumanGate {
    const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    return {
      id: row.id as string,
      productId: row.product_id as string,
      type: row.type as HumanGate["type"],
      status: row.status as HumanGate["status"],
      title: row.title as string,
      summary: row.summary as string,
      artifacts: (row.artifacts as string[]) ?? [],
      questions: parse(row.questions) ?? [],
      response: row.response ? parse(row.response) : undefined,
      notifiedAt: row.notified_at ? new Date(row.notified_at as string) : undefined,
      expiresAt: new Date(row.expires_at as string),
      createdAt: new Date(row.created_at as string),
      resolvedAt: row.resolved_at ? new Date(row.resolved_at as string) : undefined,
    };
  }

  private rowToDecision(row: Record<string, unknown>): Decision {
    return {
      id: row.id as string,
      productId: row.product_id as string,
      madeBy: row.made_by as Decision["madeBy"],
      title: row.title as string,
      context: row.context as string,
      decision: row.decision as string,
      rationale: row.rationale as string,
      alternatives: typeof row.alternatives === "string" ? JSON.parse(row.alternatives) : row.alternatives as string[],
      createdAt: new Date(row.created_at as string),
    };
  }

  private rowToLog(row: Record<string, unknown>): AgentLog {
    return {
      id: row.id as string,
      productId: row.product_id as string,
      taskId: row.task_id as string | undefined,
      agent: row.agent as AgentLog["agent"],
      level: row.level as AgentLog["level"],
      message: row.message as string,
      data: row.data ? (typeof row.data === "string" ? JSON.parse(row.data) : row.data as Record<string, unknown>) : undefined,
      timestamp: new Date(row.timestamp as string),
    };
  }

  private rowToTrendReport(row: Record<string, unknown>): TrendReport {
    const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    return {
      domain: row.domain as string,
      clusters: parse(row.clusters),
      proposals: parse(row.proposals),
      methodology: row.methodology as string,
      searchQueries: parse(row.search_queries),
      totalSignals: row.total_signals as number,
      createdAt: new Date(row.created_at as string),
    };
  }
}
