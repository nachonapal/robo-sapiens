-- ============================================================
-- AUTONOMOUS FACTORY — Database Schema
-- PostgreSQL migration v001
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ─── Products ──────────────────────────────────────────────
CREATE TABLE products (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          VARCHAR(255) NOT NULL,
  slug          VARCHAR(255) UNIQUE NOT NULL,
  description   TEXT,
  idea          TEXT NOT NULL,
  phase         VARCHAR(50) NOT NULL DEFAULT 'discovery',
  metadata      JSONB NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_phase ON products(phase);
CREATE INDEX idx_products_slug ON products(slug);

-- ─── PRDs ──────────────────────────────────────────────────
CREATE TABLE prds (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id            UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  version               INTEGER NOT NULL DEFAULT 1,
  vision                TEXT NOT NULL,
  target_users          JSONB NOT NULL DEFAULT '[]',
  problem_statement     TEXT NOT NULL,
  proposed_solution     TEXT NOT NULL,
  core_features         JSONB NOT NULL DEFAULT '[]',
  out_of_scope          JSONB NOT NULL DEFAULT '[]',
  success_metrics       JSONB NOT NULL DEFAULT '[]',
  technical_constraints JSONB NOT NULL DEFAULT '[]',
  market_context        JSONB NOT NULL DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at           TIMESTAMPTZ,
  approved_by           VARCHAR(255)
);

-- ─── Architecture Specs ─────────────────────────────────────
CREATE TABLE architecture_specs (
  id                          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id                  UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  version                     INTEGER NOT NULL DEFAULT 1,
  system_overview             TEXT NOT NULL,
  tech_stack                  JSONB NOT NULL DEFAULT '{}',
  services                    JSONB NOT NULL DEFAULT '[]',
  data_models                 JSONB NOT NULL DEFAULT '[]',
  api_contracts               JSONB NOT NULL DEFAULT '[]',
  infrastructure_requirements JSONB NOT NULL DEFAULT '[]',
  scaling_considerations      JSONB NOT NULL DEFAULT '[]',
  security_requirements       JSONB NOT NULL DEFAULT '[]',
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at                 TIMESTAMPTZ,
  approved_by                 VARCHAR(255)
);

-- ─── Tasks ─────────────────────────────────────────────────
CREATE TABLE tasks (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id     UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  assigned_agent VARCHAR(50) NOT NULL,
  title          VARCHAR(500) NOT NULL,
  description    TEXT NOT NULL,
  status         VARCHAR(50) NOT NULL DEFAULT 'queued',
  priority       INTEGER NOT NULL DEFAULT 5,
  depends_on     UUID[] NOT NULL DEFAULT '{}',
  input          JSONB NOT NULL DEFAULT '{}',
  output         JSONB,
  error          TEXT,
  retry_count    INTEGER NOT NULL DEFAULT 0,
  max_retries    INTEGER NOT NULL DEFAULT 3,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at     TIMESTAMPTZ,
  completed_at   TIMESTAMPTZ
);

CREATE INDEX idx_tasks_product_id ON tasks(product_id);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_assigned_agent ON tasks(assigned_agent);
CREATE INDEX idx_tasks_priority ON tasks(priority DESC);

-- ─── Artifacts ─────────────────────────────────────────────
CREATE TABLE artifacts (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id  UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type        VARCHAR(100) NOT NULL,
  title       VARCHAR(500) NOT NULL,
  content     TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_by  VARCHAR(50) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata    JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX idx_artifacts_product_id ON artifacts(product_id);
CREATE INDEX idx_artifacts_type ON artifacts(type);

-- ─── Human Gates ───────────────────────────────────────────
CREATE TABLE human_gates (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id   UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type         VARCHAR(100) NOT NULL,
  status       VARCHAR(50) NOT NULL DEFAULT 'pending',
  title        VARCHAR(500) NOT NULL,
  summary      TEXT NOT NULL,
  artifacts    UUID[] NOT NULL DEFAULT '{}',
  questions    JSONB NOT NULL DEFAULT '[]',
  response     JSONB,
  notified_at  TIMESTAMPTZ,
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at  TIMESTAMPTZ
);

CREATE INDEX idx_human_gates_product_id ON human_gates(product_id);
CREATE INDEX idx_human_gates_status ON human_gates(status);

-- ─── Decisions ─────────────────────────────────────────────
CREATE TABLE decisions (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id   UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  made_by      VARCHAR(100) NOT NULL,
  title        VARCHAR(500) NOT NULL,
  context      TEXT NOT NULL,
  decision     TEXT NOT NULL,
  rationale    TEXT NOT NULL,
  alternatives JSONB NOT NULL DEFAULT '[]',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_decisions_product_id ON decisions(product_id);

-- ─── Agent Logs ────────────────────────────────────────────
CREATE TABLE agent_logs (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  task_id    UUID REFERENCES tasks(id) ON DELETE SET NULL,
  agent      VARCHAR(50) NOT NULL,
  level      VARCHAR(10) NOT NULL DEFAULT 'info',
  message    TEXT NOT NULL,
  data       JSONB,
  timestamp  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_agent_logs_product_id ON agent_logs(product_id);
CREATE INDEX idx_agent_logs_agent ON agent_logs(agent);
CREATE INDEX idx_agent_logs_timestamp ON agent_logs(timestamp DESC);

-- ─── Factory Events (event bus persistence) ─────────────────
CREATE TABLE factory_events (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  event_type VARCHAR(100) NOT NULL,
  payload    JSONB NOT NULL DEFAULT '{}',
  processed  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_factory_events_type ON factory_events(event_type);
CREATE INDEX idx_factory_events_processed ON factory_events(processed) WHERE processed = FALSE;

-- ─── Auto-update updated_at ────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
