-- ============================================================
-- Migration 002: Trend Reports
-- Stores standalone trend discovery reports
-- ============================================================

CREATE TABLE IF NOT EXISTS trend_reports (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  domain          TEXT NOT NULL,
  clusters        JSONB NOT NULL DEFAULT '[]',
  proposals       JSONB NOT NULL DEFAULT '[]',
  methodology     TEXT,
  search_queries  JSONB NOT NULL DEFAULT '[]',
  total_signals   INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trend_reports_domain ON trend_reports (domain);
CREATE INDEX idx_trend_reports_created_at ON trend_reports (created_at DESC);
