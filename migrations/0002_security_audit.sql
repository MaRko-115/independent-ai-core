CREATE TABLE IF NOT EXISTS security_audit_events (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 100),
  resource TEXT NOT NULL CHECK (length(resource) BETWEEN 1 AND 200),
  outcome TEXT NOT NULL CHECK (outcome IN ('accepted', 'denied', 'error')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_security_audit_owner_created
  ON security_audit_events (owner_id, created_at DESC, id DESC);
