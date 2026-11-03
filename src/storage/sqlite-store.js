import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { splitTextIntoChunks } from "./d1-store.js";
import { validateAuditEvent } from "../audit.js";
import { rankKnowledgeChunks } from "../core/retrieval.js";
import { rankMemoryRows } from "../core/memory-retrieval.js";
import { rankVectorRows, mergeSemanticAndLexical } from "../core/vector-retrieval.js";
import { createEmbedding, createEmbeddings, parseStoredEmbedding } from "../core/embedding-utils.js";
import { createEvidenceCapsule } from "../knowledge/evidence-capsule.js";

function normalizeEvidenceKey(value, field) {
  if (typeof value !== "string" || !value.trim() || value.length > 500) {
    throw new TypeError(field + " must be 1–500 characters.");
  }
  const normalized = value.normalize("NFKC").toLocaleLowerCase("und");
  const clean = Array.from(normalized).filter((character) => {
    const code = character.codePointAt(0);
    return !((code >= 0x064B && code <= 0x065F) || code === 0x0670 || code === 0x0640 ||
      (code >= 0x200E && code <= 0x200F) || (code >= 0x202A && code <= 0x202E));
  }).join("");
  return clean.replace(/\s+/g, " ").trim();
}

const SCHEMA = [
  readFileSync(new URL("../../migrations/0001_memory.sql", import.meta.url), "utf8"),
  readFileSync(new URL("../../migrations/0002_security_audit.sql", import.meta.url), "utf8"),
  readFileSync(new URL("../../migrations/0003_evidence_ledger.sql", import.meta.url), "utf8")
].join("\n");

export class SQLiteStore {
  constructor(path = ":memory:", ownerId = "local-owner", { embeddingProvider = null } = {}) {
    if (typeof path !== "string" || !path.trim()) throw new TypeError("SQLite database path is required");
    if (typeof ownerId !== "string" || !ownerId.trim() || ownerId.length > 128) throw new TypeError("Invalid owner scope");
    if (embeddingProvider !== null && (typeof embeddingProvider.embed !== "function" ||
        ![embeddingProvider.model, embeddingProvider.id].some((value) => typeof value === "string" && value.trim()))) {
      throw new TypeError("Embedding provider must expose embed() and a stable model or id.");
    }
    this.ownerId = ownerId;
    this.embeddingProvider = embeddingProvider;
    this.embeddingCache = new Map();
    this.embeddingInFlight = new Map();
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA foreign_keys = ON");
    this.db.exec(SCHEMA);
    // SQLite has no portable ADD COLUMN IF NOT EXISTS syntax; inspect each
    // known table so both old and already-upgraded databases start safely.
    for (const table of ["memories", "knowledge_chunks"]) {
      const columns = new Set(this.db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name));
      if (!columns.has("embedding_json")) this.db.exec(`ALTER TABLE ${table} ADD COLUMN embedding_json TEXT`);
      if (!columns.has("embedding_model")) this.db.exec(`ALTER TABLE ${table} ADD COLUMN embedding_model TEXT`);
    }
  }

  _embeddingModelKey() {
    if (!this.embeddingProvider) return null;
    return `${this.embeddingProvider.id ?? "custom"}:${this.embeddingProvider.model ?? "default"}`;
  }

  async _embedText(text) {
    if (!this.embeddingProvider) return null;
    const key = JSON.stringify([this._embeddingModelKey(), text]);
    if (this.embeddingCache.has(key)) return this.embeddingCache.get(key);
    if (this.embeddingInFlight.has(key)) return this.embeddingInFlight.get(key);

    const pending = createEmbedding(this.embeddingProvider, text);
    this.embeddingInFlight.set(key, pending);
    try {
      const embedding = await pending;
      if (embedding) {
        this.embeddingCache.set(key, embedding);
        if (this.embeddingCache.size > 128) {
          this.embeddingCache.delete(this.embeddingCache.keys().next().value);
        }
      }
      return embedding;
    } finally {
      this.embeddingInFlight.delete(key);
    }
  }

  async _embedTexts(texts) {
    return createEmbeddings(this.embeddingProvider, texts);
  }

  /**
   * Store a validated evidence capsule in the owner's private SQLite ledger.
   * Exact source+content duplicates are idempotent; new revisions are not overwritten.
   */
  addEvidenceCapsule(input, now = new Date().toISOString()) {
    const capsule = createEvidenceCapsule(input);
    if (typeof now !== "string" || !Number.isFinite(Date.parse(now))) {
      throw new TypeError("now must be a valid timestamp.");
    }
    const existing = this.db.prepare(
      "SELECT id FROM evidence_capsules WHERE owner_id = ? AND source_url = ? AND content_sha256 = ?"
    ).get(this.ownerId, capsule.sourceUrl, capsule.contentSha256);
    if (existing) return { id: existing.id, duplicate: true, capsule };

    const id = randomUUID();
    this.db.prepare(
      "INSERT INTO evidence_capsules (id, owner_id, source_url, content_sha256, retrieved_at, privacy, trust, owner_approved, capsule_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(id, this.ownerId, capsule.sourceUrl, capsule.contentSha256, capsule.retrievedAt,
      capsule.privacy, capsule.trust, capsule.ownerApproved ? 1 : 0, JSON.stringify(capsule), now);
    return { id, duplicate: false, capsule };
  }

  getEvidenceCapsule(id) {
    const row = this.db.prepare(
      "SELECT id, capsule_json, created_at FROM evidence_capsules WHERE owner_id = ? AND id = ?"
    ).get(this.ownerId, id);
    return row ? { id: row.id, capsule: JSON.parse(row.capsule_json), created_at: row.created_at } : null;
  }

  listEvidenceCapsules({ limit = 20, privacy = null } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    if (privacy !== null && !["public", "owner-private", "sensitive"].includes(privacy)) {
      throw new TypeError("Invalid evidence privacy filter.");
    }
    const rows = privacy === null
      ? this.db.prepare("SELECT id, capsule_json, created_at FROM evidence_capsules WHERE owner_id = ? ORDER BY retrieved_at DESC, id DESC LIMIT ?").all(this.ownerId, safeLimit)
      : this.db.prepare("SELECT id, capsule_json, created_at FROM evidence_capsules WHERE owner_id = ? AND privacy = ? ORDER BY retrieved_at DESC, id DESC LIMIT ?").all(this.ownerId, privacy, safeLimit);
    return rows.map((row) => ({ id: row.id, capsule: JSON.parse(row.capsule_json), created_at: row.created_at }));
  }

  /**
   * Append a belief snapshot. Existing revisions are immutable and never replaced.
   * This records an owner's assessment; it does not infer truth from evidence.
   */
  recordBeliefRevision({ subject, predicate, state, reason = "manual", evidenceIds = [], now = new Date().toISOString() }) {
    const subjectKey = normalizeEvidenceKey(subject, "subject");
    const predicateKey = normalizeEvidenceKey(predicate, "predicate");
    const reasons = new Set(["observation", "corroboration", "conflict", "owner-review", "source-expired", "manual"]);
    if (!reasons.has(reason)) throw new TypeError("Invalid belief revision reason.");
    if (!state || typeof state !== "object" || Array.isArray(state)) throw new TypeError("state must be an object.");
    const stateJson = JSON.stringify(state);
    if (typeof stateJson !== "string" || stateJson.length > 12000) throw new TypeError("state must serialize to at most 12000 characters.");
    if (!Array.isArray(evidenceIds) || evidenceIds.length > 50 ||
        evidenceIds.some((id) => typeof id !== "string" || !id.trim() || id.length > 128)) {
      throw new TypeError("evidenceIds must contain at most 50 valid ids.");
    }
    if (typeof now !== "string" || !Number.isFinite(Date.parse(now))) throw new TypeError("now must be a valid timestamp.");

    const uniqueEvidenceIds = [...new Set(evidenceIds)];
    if (uniqueEvidenceIds.length) {
      const placeholders = uniqueEvidenceIds.map(() => "?").join(", ");
      const rows = this.db.prepare(
        "SELECT id FROM evidence_capsules WHERE owner_id = ? AND id IN (" + placeholders + ")"
      ).all(this.ownerId, ...uniqueEvidenceIds);
      if (rows.length !== uniqueEvidenceIds.length) throw new TypeError("Every evidence id must belong to this owner.");
    }

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const previous = this.db.prepare(
        "SELECT MAX(revision) AS revision FROM belief_revisions WHERE owner_id = ? AND subject_key = ? AND predicate_key = ?"
      ).get(this.ownerId, subjectKey, predicateKey);
      const revision = (previous.revision ?? 0) + 1;
      const id = randomUUID();
      this.db.prepare(
        "INSERT INTO belief_revisions (id, owner_id, subject_key, predicate_key, revision, state_json, reason, evidence_ids_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(id, this.ownerId, subjectKey, predicateKey, revision, stateJson, reason, JSON.stringify(uniqueEvidenceIds), now);
      this.db.exec("COMMIT");
      return { id, subject_key: subjectKey, predicate_key: predicateKey, revision, state, reason, evidence_ids: uniqueEvidenceIds, created_at: now };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  listBeliefRevisions({ subject, predicate, limit = 20 } = {}) {
    const subjectKey = typeof subject === "string" ? subject.normalize("NFKC").toLocaleLowerCase("und").trim() : "";
    const predicateKey = typeof predicate === "string" ? predicate.normalize("NFKC").toLocaleLowerCase("und").trim() : "";
    if (!subjectKey || !predicateKey || subjectKey.length > 500 || predicateKey.length > 500) {
      throw new TypeError("subject and predicate are required and must be bounded.");
    }
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    return this.db.prepare(
      "SELECT id, revision, state_json, reason, evidence_ids_json, created_at FROM belief_revisions WHERE owner_id = ? AND subject_key = ? AND predicate_key = ? ORDER BY revision DESC LIMIT ?"
    ).all(this.ownerId, subjectKey, predicateKey, safeLimit).map((row) => ({
      id: row.id, revision: row.revision, state: JSON.parse(row.state_json), reason: row.reason,
      evidence_ids: JSON.parse(row.evidence_ids_json), created_at: row.created_at
    })).reverse();
  }

  close() { this.db.close(); }

  recordAuditEvent(input) {
    const event = validateAuditEvent(input);
    const id = randomUUID();
    this.db.prepare("INSERT INTO security_audit_events (id, owner_id, actor_id, action, resource, outcome, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, this.ownerId, event.actorId, event.action, event.resource, event.outcome, JSON.stringify(event.metadata), event.now);
    return { id, actor_id: event.actorId, action: event.action, resource: event.resource, outcome: event.outcome, metadata: event.metadata, created_at: event.now };
  }

  listAuditEvents(limit = 50) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    return this.db.prepare("SELECT id, actor_id, action, resource, outcome, metadata_json, created_at FROM security_audit_events WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
      .all(this.ownerId, safeLimit).map((row) => ({
        id: row.id, actor_id: row.actor_id, action: row.action, resource: row.resource,
        outcome: row.outcome, metadata: JSON.parse(row.metadata_json || "{}"), created_at: row.created_at
      }));
  }

  listMessages(conversationId, limit = 12) {
    const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 20);
    return this.db.prepare("SELECT role, content, created_at FROM messages WHERE owner_id = ? AND conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
      .all(this.ownerId, conversationId, safeLimit).reverse();
  }

  saveExchange({ conversationId, userMessage, assistantMessage, provider, model, now = new Date().toISOString() }) {
    if (!conversationId || typeof userMessage !== "string" || typeof assistantMessage !== "string") throw new TypeError("Conversation id and messages are required");
    const assistantAt = new Date(Date.parse(now) + 1).toISOString();
    const insert = this.db.prepare("INSERT INTO messages (id, owner_id, conversation_id, role, content, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO conversations (id, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id, owner_id) DO UPDATE SET updated_at = excluded.updated_at")
        .run(conversationId, this.ownerId, now, assistantAt);
      insert.run(randomUUID(), this.ownerId, conversationId, "user", userMessage, null, null, now);
      insert.run(randomUUID(), this.ownerId, conversationId, "assistant", assistantMessage, provider ?? null, model ?? null, assistantAt);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async addMemory(content, tags = [], now = new Date().toISOString()) {
    if (typeof content !== "string" || !content.trim() || content.length > 4000) throw new TypeError("Invalid memory content");
    if (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== "string" || tag.length > 40)) throw new TypeError("Invalid memory tags");
    const id = randomUUID(), trimmed = content.trim();
    const embedding = await this._embedText(`${trimmed} ${tags.join(" ")}`.trim());
    this.db.prepare("INSERT INTO memories (id, owner_id, content, tags_json, created_at, updated_at, embedding_json, embedding_model) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, this.ownerId, trimmed, JSON.stringify(tags), now, now, embedding ? JSON.stringify(embedding) : null, this._embeddingModelKey());
    return { id, content: trimmed, tags, created_at: now };
  }

  async searchMemories(query, limit = 10) {
    const term = String(query ?? "").trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 20);
    const rows = this.db.prepare("SELECT id, content, tags_json, created_at, updated_at, embedding_json, embedding_model FROM memories WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 1000")
      .all(this.ownerId).map(({ tags_json, ...row }) => ({
        ...row,
        tags: JSON.parse(tags_json || "[]"),
        embedding: row.embedding_model === this._embeddingModelKey() ? parseStoredEmbedding(row.embedding_json) : null
      }));
    const queryEmbedding = await this._embedText(term);
    if (queryEmbedding && rows.some((row) => row.embedding)) {
      return mergeSemanticAndLexical(
        rankVectorRows(queryEmbedding, rows, { limit: safeLimit }),
        rankMemoryRows(term, rows, safeLimit),
        { limit: safeLimit, key: (row) => row.id }
      );
    }
    return rankMemoryRows(term, rows, safeLimit);
  }

  deleteMemory(id) {
    return this.db.prepare("DELETE FROM memories WHERE owner_id = ? AND id = ?").run(this.ownerId, id).changes > 0;
  }

  async addTextDocument({ title, text, mimeType = "text/plain", now = new Date().toISOString() }) {
    if (typeof title !== "string" || !title.trim() || title.length > 200) throw new TypeError("Document title must be 1–200 characters.");
    if (typeof mimeType !== "string" || mimeType.length > 100) throw new TypeError("Invalid MIME type.");
    const chunks = splitTextIntoChunks(text), id = randomUUID();
    const hash = createHash("sha256").update(text, "utf8").digest("hex");
    const embeddings = await this._embedTexts(chunks.map((chunk) => `${title.trim()}\n${chunk}`));
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO knowledge_documents (id, owner_id, title, mime_type, content_hash, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, this.ownerId, title.trim(), mimeType, hash, "indexed", now, now);
      const insert = this.db.prepare("INSERT INTO knowledge_chunks (id, owner_id, document_id, chunk_index, content, created_at, embedding_json, embedding_model) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      chunks.forEach((chunk, index) => insert.run(randomUUID(), this.ownerId, id, index, chunk, now, embeddings[index] ? JSON.stringify(embeddings[index]) : null, this._embeddingModelKey()));
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return { id, title: title.trim(), mime_type: mimeType, chunks: chunks.length, content_hash: hash, created_at: now };
  }

  async searchKnowledge(query, limit = 8) {
    const term = query.trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 20);
    const rows = this.db.prepare("SELECT d.id AS document_id, d.title, c.chunk_index, c.content, c.embedding_json, c.embedding_model FROM knowledge_chunks c JOIN knowledge_documents d ON d.id = c.document_id AND d.owner_id = c.owner_id WHERE c.owner_id = ? ORDER BY d.updated_at DESC, c.chunk_index ASC LIMIT 2000")
      .all(this.ownerId).map((row) => ({
        ...row,
        embedding: row.embedding_model === this._embeddingModelKey() ? parseStoredEmbedding(row.embedding_json) : null
      }));
    const queryEmbedding = await this._embedText(term);
    if (queryEmbedding && rows.some((row) => row.embedding)) {
      return mergeSemanticAndLexical(
        rankVectorRows(queryEmbedding, rows, { limit: safeLimit }),
        rankKnowledgeChunks(term, rows, safeLimit),
        { limit: safeLimit, key: (row) => `${row.document_id}:${row.chunk_index}` }
      );
    }
    return rankKnowledgeChunks(term, rows, safeLimit);
  }

  listDocuments(limit = 20) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    return this.db.prepare("SELECT id, title, mime_type, status, created_at, updated_at FROM knowledge_documents WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?")
      .all(this.ownerId, safeLimit);
  }

  deleteDocument(id) {
    return this.db.prepare("DELETE FROM knowledge_documents WHERE owner_id = ? AND id = ?").run(this.ownerId, id).changes > 0;
  }
}