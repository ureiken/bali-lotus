-- Issue #39: Security hardening for rate_hits multi-window expiry and structured request_audit logging.
-- Apply to bali-lotus-prod-db (and staging D1 if applicable) before deploying the hardened worker.js.

ALTER TABLE rate_hits ADD COLUMN expires_at INTEGER;
CREATE INDEX IF NOT EXISTS rate_hits_expires_idx ON rate_hits (expires_at);

CREATE TABLE IF NOT EXISTS request_audit (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  outcome TEXT NOT NULL,
  reason TEXT,
  ip TEXT,
  country TEXT,
  asn TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_request_audit_created ON request_audit (created_at);
CREATE INDEX IF NOT EXISTS idx_request_audit_endpoint_outcome ON request_audit (endpoint, outcome, created_at);
