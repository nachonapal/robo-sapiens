import { Pool } from "pg";
import fs from "fs";
import path from "path";

const reset = process.argv.includes("--reset");

async function migrate() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("\nERROR: DATABASE_URL not set.\nCopy .env.example to .env and add your values.\n");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  console.log("✓  Connected to PostgreSQL");

  if (reset) {
    console.log("⚠   Dropping all tables...");
    await client.query(`
      DROP TABLE IF EXISTS factory_events, agent_logs, decisions, human_gates,
        artifacts, tasks, architecture_specs, prds, products CASCADE;
      DROP FUNCTION IF EXISTS update_updated_at CASCADE;
    `);
    console.log("✓  Tables dropped");
  }

  await client.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id         SERIAL PRIMARY KEY,
      filename   VARCHAR(255) UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const dir = path.join(__dirname, "../memory/migrations");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".sql")).sort();

  for (const file of files) {
    const existing = await client.query("SELECT id FROM _migrations WHERE filename=$1", [file]);
    if (existing.rows.length && !reset) {
      console.log(`  skip  ${file} (already applied)`);
      continue;
    }
    console.log(`  run   ${file} ...`);
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query(
        "INSERT INTO _migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [file]
      );
      await client.query("COMMIT");
      console.log(`  ✓     ${file}`);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
  }

  client.release();
  await pool.end();
  console.log("\n✅  All migrations applied.\n");
}

migrate().catch(err => {
  console.error("\n❌  Migration failed:", err);
  process.exit(1);
});
