import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const ALLOWED_KINDS = new Set([
  "auth-probe",
  "request-pattern",
  "file-sample",
  "network-indicator",
  "other"
]);
const REPORT_CLASSIFICATIONS = new Set(["unknown", "benign", "suspicious", "malicious"]);
const INDICATOR_TYPES = new Set([
  "file-hash",
  "ip-address",
  "domain",
  "path-pattern",
  "auth-pattern",
  "behavior",
  "other"
]);
const SEVERITIES = new Set(["info", "low", "medium", "high", "critical"]);
const REPORT_DECISIONS = new Set(["reviewed", "rejected"]);
const ASSET_ID = /^[a-zA-Z0-9._-]{1,64}$/;
const REVIEWER_ID = /^[a-zA-Z0-9._-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_BYTES = 256 * 1024;
const HARD_MAX_BYTES = 1024 * 1024;

function validateObservedAt(value) {
  if (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value))) {
    throw new TypeError("observedAt must be a valid timestamp.");
  }
  return new Date(value).toISOString();
}

function validateReportText(value, field, maxLength) {
  if (typeof value !== "string" || value.trim().length < 1 || value.length > maxLength ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    throw new TypeError(field + " must be bounded plain text without control characters.");
  }
  return value.trim();
}

function normalizeFindings(findings) {
  if (!Array.isArray(findings) || findings.length > 20) {
    throw new TypeError("findings must be an array containing at most 20 items.");
  }
  return findings.map((finding) => {
    if (!finding || typeof finding !== "object" || Array.isArray(finding)) {
      throw new TypeError("Each finding must be a structured object.");
    }
    const keys = Object.keys(finding);
    if (keys.some((key) => !["type", "value", "severity", "detail"].includes(key))) {
      throw new TypeError("Finding contains unsupported fields.");
    }
    if (!INDICATOR_TYPES.has(finding.type) || !SEVERITIES.has(finding.severity)) {
      throw new TypeError("Finding type or severity is not allowed.");
    }
    const normalized = {
      type: finding.type,
      value: validateReportText(finding.value, "finding.value", 256),
      severity: finding.severity
    };
    if (finding.detail !== undefined) {
      normalized.detail = validateReportText(finding.detail, "finding.detail", 300);
    }
    return normalized;
  });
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
    this.db.exec(\`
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
      CREATE TABLE IF NOT EXISTS evidence_analysis_reports (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        evidence_id TEXT NOT NULL,
        evidence_sha256 TEXT NOT NULL CHECK (length(evidence_sha256) = 64),
        classification TEXT NOT NULL CHECK (classification IN ('unknown', 'benign', 'suspicious', 'malicious')),
        confidence INTEGER NOT NULL CHECK (confidence BETWEEN 0 AND 100),
        summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 1000),
        findings_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'rejected')),
        reviewer_id TEXT,
        created_at TEXT NOT NULL,
        reviewed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_evidence_reports_owner_created
        ON evidence_analysis_reports (owner_id, created_at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_evidence_reports_source
        ON evidence_analysis_reports (owner_id, evidence_id);
    \`);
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

  createAnalysisReport({
    evidenceId,
    classification,
    confidence,
    summary,
    findings = [],
    createdAt = new Date().toISOString()
  }) {
    if (typeof evidenceId !== "string" || !UUID.test(evidenceId)) {
      throw new TypeError("A valid evidenceId is required.");
    }
    if (!REPORT_CLASSIFICATIONS.has(classification)) {
      throw new TypeError("Report classification is not allowed.");
    }
    if (!Number.isInteger(confidence) || confidence < 0 || confidence > 100) {
      throw new TypeError("confidence must be an integer from 0 to 100.");
    }
    const safeSummary = validateReportText(summary, "summary", 1000);
    const safeFindings = normalizeFindings(findings);
    if (typeof createdAt !== "string" || createdAt.length > 40 || !Number.isFinite(Date.parse(createdAt))) {
      throw new TypeError("createdAt must be a valid timestamp.");
    }
    const source = this.db.prepare(
      "SELECT sha256 FROM evidence_artifacts WHERE owner_id = ? AND id = ?"
    ).get(this.ownerId, evidenceId);
    if (!source) throw new Error("Evidence not found in this owner scope.");

    const id = randomUUID();
    const created = new Date(createdAt).toISOString();
    this.db.prepare(
      "INSERT INTO evidence_analysis_reports (id, owner_id, evidence_id, evidence_sha256, classification, confidence, summary, findings_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)"
    ).run(id, this.ownerId, evidenceId, source.sha256, classification, confidence, safeSummary, JSON.stringify(safeFindings), created);

    return this.readAnalysisReport(id);
  }

  readAnalysisReport(id) {
    if (typeof id !== "string" || !UUID.test(id)) return null;
    const row = this.db.prepare(
      "SELECT id, evidence_id, evidence_sha256, classification, confidence, summary, findings_json, status, reviewer_id, created_at, reviewed_at FROM evidence_analysis_reports WHERE owner_id = ? AND id = ?"
    ).get(this.ownerId, id);
    if (!row) return null;
    return {
      id: row.id,
      evidence_id: row.evidence_id,
      evidence_sha256: row.evidence_sha256,
      classification: row.classification,
      confidence: row.confidence,
      summary: row.summary,
      findings: JSON.parse(row.findings_json),
      status: row.status,
      reviewer_id: row.reviewer_id,
      created_at: row.created_at,
      reviewed_at: row.reviewed_at
    };
  }

  listAnalysisReports(limit = 50) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    return this.db.prepare(
      "SELECT id, evidence_id, evidence_sha256, classification, confidence, summary, status, reviewer_id, created_at, reviewed_at FROM evidence_analysis_reports WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT ?"
    ).all(this.ownerId, safeLimit);
  }

  reviewAnalysisReport(id, { decision, reviewerId, reviewedAt = new Date().toISOString() } = {}) {
    if (typeof id !== "string" || !UUID.test(id)) return false;
    if (!REPORT_DECISIONS.has(decision) || typeof reviewerId !== "string" || !REVIEWER_ID.test(reviewerId)) {
      throw new TypeError("A valid review decision and reviewerId are required.");
    }
    if (typeof reviewedAt !== "string" || reviewedAt.length > 40 || !Number.isFinite(Date.parse(reviewedAt))) {
      throw new TypeError("reviewedAt must be a valid timestamp.");
    }
    const result = this.db.prepare(
      "UPDATE evidence_analysis_reports SET status = ?, reviewer_id = ?, reviewed_at = ? WHERE owner_id = ? AND id = ? AND status = 'draft'"
    ).run(decision, reviewerId, new Date(reviewedAt).toISOString(), this.ownerId, id);
    return result.changes === 1;
  }

  deleteEvidence(id) {
    if (typeof id !== "string" || !UUID.test(id)) return false;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare(
        "DELETE FROM evidence_analysis_reports WHERE owner_id = ? AND evidence_id = ?"
      ).run(this.ownerId, id);
      const result = this.db.prepare(
        "DELETE FROM evidence_artifacts WHERE owner_id = ? AND id = ?"
      ).run(this.ownerId, id);
      this.db.exec("COMMIT");
      return result.changes > 0;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
