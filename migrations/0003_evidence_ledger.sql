CREATE TABLE IF NOT EXISTS evidence_capsules (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  content_sha256 TEXT NOT NULL CHECK (length(content_sha256) = 64),
  retrieved_at TEXT NOT NULL,
  privacy TEXT NOT NULL CHECK (privacy IN ('public', 'owner-private', 'sensitive')),
  trust TEXT NOT NULL CHECK (trust IN ('unverified', 'community', 'official', 'owner-reviewed')),
  owner_approved INTEGER NOT NULL DEFAULT 0 CHECK (owner_approved IN (0, 1)),
  capsule_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_id, source_url, content_sha256)
);
CREATE INDEX IF NOT EXISTS idx_evidence_owner_retrieved
  ON evidence_capsules (owner_id, retrieved_at DESC);

CREATE TABLE IF NOT EXISTS belief_revisions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  subject_key TEXT NOT NULL,
  predicate_key TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  state_json TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('observation', 'corroboration', 'conflict', 'owner-review', 'source-expired', 'manual')),
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  UNIQUE (owner_id, subject_key, predicate_key, revision)
);
CREATE INDEX IF NOT EXISTS idx_belief_revision_history
  ON belief_revisions (owner_id, subject_key, predicate_key, revision DESC);
