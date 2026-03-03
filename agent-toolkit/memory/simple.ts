// ============================================================
// AGENT TOOLKIT — Simple In-Memory Store
// Lightweight replacement for the full PostgreSQL+Redis store.
// Logs to console and optionally persists artifacts to disk.
// ============================================================

import * as fs from "fs";
import * as path from "path";
import { AgentLog, Artifact } from "../shared/types";

export class SimpleMemory {
  private logs: AgentLog[] = [];
  private artifacts: Artifact[] = [];
  private outputDir: string;

  constructor(outputDir = "./output") {
    this.outputDir = outputDir;
  }

  async addLog(log: Omit<AgentLog, "id">): Promise<void> {
    const entry: AgentLog = { ...log, id: `log-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    this.logs.push(entry);
    // Logs are already printed by Logger in base agent — no extra output needed
  }

  async saveArtifact(artifact: Omit<Artifact, "id" | "createdAt">): Promise<void> {
    const entry: Artifact = {
      ...artifact,
      id: `artifact-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdAt: new Date(),
    };
    this.artifacts.push(entry);
    this.flushArtifact(entry);
  }

  getLogs(): AgentLog[] {
    return this.logs;
  }

  getArtifacts(): Artifact[] {
    return this.artifacts;
  }

  private flushArtifact(artifact: Artifact): void {
    try {
      const dir = path.resolve(this.outputDir, artifact.productId);
      fs.mkdirSync(dir, { recursive: true });

      const safeName = artifact.title.replace(/[^a-z0-9_\-]/gi, "_").toLowerCase();
      const ext = artifact.content.trimStart().startsWith("{") ? ".json" : ".md";
      const filePath = path.join(dir, `${artifact.type}__${safeName}${ext}`);

      fs.writeFileSync(filePath, artifact.content, "utf8");
    } catch {
      // Non-fatal: disk write failure shouldn't crash the agent
    }
  }
}
