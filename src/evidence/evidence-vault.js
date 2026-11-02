import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const ALLOWED_KINDS = new Set([
  "auth-probe",
  "request-pattern",
  "file-sample",
  "network-indicator",
  "other"
]);
const ASSET_ID = /^[a-zA-Z0-9._-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_BYTES = 256 * 1024;
const HARD_MAX_BYTES = 1024 * 1024;

function validateObservedAt(value) {
  if (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value))) {
    throw new TypeError("observedAt must be a valid timestamp.");
  }
  return new Date(value).toISOString();
}

export class EvidenceVault {
  constructor(path = ":memory:", ownerId = "local-owner", {
    maxBytes = DEFAULT_MAX_BYTES,
    maxEntries = 200,
    maxTotalBytes = 5 * 1024 * 1024
  } = {}) {
    if (typeof path !== "string" || !path.trim()) throw new TypeError("Evidence vault path is required.");
    if (typeof ownerId !== "string" || !ownerId.trim() || ownerId.length > 128) throw new TypeError("Invalid owner scope.");
    if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > HARD_MAX_BYTES ||
        !Number.isInteger(maxEntries) || maxEntries < 1 ||
        !Number.isInteger(maxTotalBytes) || maxTotalBytes < maxBytes) {
      throw new TypeError("Invalid evidence vault limits.");
    }

    this.ownerId = ownerId;
    this.maxBytes = maxBytes;
    this.maxEntries = maxEntries;
    this.maxTotalBytes = maxTotalBytes;
    this.db = new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS evidence_artifacts (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        source_asset TEXT NOT NULL CHECK (length(source_asset) BETWEEN 1 AND 64),
        kind TEXT NOT NULL CHECK (kind IN ('auth-probe', 'request-pattern', 'file-sample', 'network-indicator', 'other')),
        sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
        byte_length INTEGER NOT NULL CHECK (byte_length > 0),
        artifact BLOB NOT NULL,
        observed_at TEXT NOT NULL,
        stored_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_evidence_owner_stored
        ON evidence_artifacts (owner_id, stored_at DESC, id DESC);
    `);
  }

  close() {
    this.db.close();
  }

  storeEvidence({ sourceAsset, kind, bytes, observedAt = new Date().toISOString(), storedAt = new Date().toISOString() }) {
    if (typeof sourceAsset !== "string" || !ASSET_ID.test(sourceAsset) ||
        typeof kind !== "string" || !ALLOWED_KINDS.has(kind) ||
        !(bytes instanceof Uint8Array) || bytes.byteLength < 1) {
      throw new TypeError("Evidence requires a valid sourceAsset, kind, and non-empty byte array.");
    }
    if (typeof storedAt !== "string" || !Number.isFinite(Date.parse(storedAt))) {
      throw new TypeError("storedAt must be a valid timestamp.");
    }

    const artifact = Buffer.from(bytes);
    if (artifact.byteLength > this.maxBytes) throw new RangeError("Evidence artifact exceeds the configured per-item limit.");
    const id = randomUUID();
    const sha256 = createHash("sha256").update(artifact).digest("hex");
    const observed = validateObservedAt(observedAt);
    const stored = new Date(storedAt).toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const total = this.db.prepare(
        "SELECT COUNT(*) AS entries, COALESCE(SUM(byte_length), 0) AS bytes FROM evidence_artifacts WHERE owner_id = ?"
      ).get(this.ownerId);
      if (total.entries >= this.maxEntries) throw new RangeError("Evidence vault entry quota reached.");
      if (total.bytes + artifact.byteLength > this.maxTotalBytes) throw new RangeError("Evidence vault storage quota reached.");

      this.db.prepare(
        "INSERT INTO evidence_artifacts (id, owner_id, source_asset, kind, sha256, byte_length, artifact, observed_at, stored_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(id, this.ownerId, sourceAsset, kind, sha256, artifact.byteLength, artifact, observed, stored);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return { id, source_asset: sourceAsset, kind, sha256, byte_length: artifact.byteLength, observed_at: observed, stored_at: stored };
  }

  listEvidence(limit = 50) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    return this.db.prepare(
      "SELECT id, source_asset, kind, sha256, byte_length, observed_at, stored_at FROM evidence_artifacts WHERE owner_id = ? ORDER BY stored_at DESC, id DESC LIMIT ?"
    ).all(this.ownerId, safeLimit);
  }

  readEvidence(id) {
    if (typeof id !== "string" || !UUID.test(id)) return null;
    const row = this.db.prepare(
      "SELECT id, source_asset, kind, sha256, byte_length, artifact, observed_at, stored_at FROM evidence_artifacts WHERE owner_id = ? AND id = ?"
    ).get(this.ownerId, id);
    if (!row) return null;
    return {
      id: row.id,
      source_asset: row.source_asset,
      kind: row.kind,
      sha256: row.sha256,
      byte_length: row.byte_length,
      bytes: Buffer.from(row.artifact),
      observed_at: row.observed_at,
      stored_at: row.stored_at
    };
  }

  deleteEvidence(id) {
    if (typeof id !== "string" || !UUID.test(id)) return false;
    return this.db.prepare(
      "DELETE FROM evidence_artifacts WHERE owner_id = ? AND id = ?"
    ).run(this.ownerId, id).changes > 0;
  }
}
