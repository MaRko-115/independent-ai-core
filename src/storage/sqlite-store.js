import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { splitTextIntoChunks } from "./d1-store.js";

const SCHEMA = [
  readFileSync(new URL("../../migrations/0001_memory.sql", import.meta.url), "utf8"),
  readFileSync(new URL("../../migrations/0002_security_audit.sql", import.meta.url), "utf8")
].join("\\n");

export class SQLiteStore {
  constructor(path = ":memory:", ownerId = "local-owner") {
    if (typeof path !== "string" || !path.trim()) throw new TypeError("SQLite database path is required");
    if (typeof ownerId !== "string" || !ownerId.trim() || ownerId.length > 128) throw new TypeError("Invalid owner scope");
    this.ownerId = ownerId;
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA foreign_keys = ON");
    this.db.exec(SCHEMA);
  }
  close() { this.db.close(); }

  recordAuditEvent({ actorId = "unknown", action, resource, outcome, metadata = {}, now = new Date().toISOString() }) {
    if (typeof actorId !== "string" || !actorId.trim() || actorId.length > 128 ||
        typeof action !== "string" || !action.trim() || action.length > 100 ||
        typeof resource !== "string" || !resource.trim() || resource.length > 200 ||
        !["accepted", "denied", "error"].includes(outcome) ||
        !metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      throw new TypeError("Invalid audit event.");
    }
    const metadataJson = JSON.stringify(metadata);
    if (metadataJson.length > 2000) throw new RangeError("Audit metadata is too large.");
    const id = randomUUID();
    this.db.prepare("INSERT INTO security_audit_events (id, owner_id, actor_id, action, resource, outcome, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, this.ownerId, actorId.trim(), action, resource, outcome, metadataJson, now);
    return { id, actor_id: actorId.trim(), action, resource, outcome, metadata, created_at: now };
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

  addMemory(content, tags = [], now = new Date().toISOString()) {
    if (typeof content !== "string" || !content.trim() || content.length > 4000) throw new TypeError("Invalid memory content");
    if (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== "string" || tag.length > 40)) throw new TypeError("Invalid memory tags");
    const id = randomUUID(), trimmed = content.trim();
    this.db.prepare("INSERT INTO memories (id, owner_id, content, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, this.ownerId, trimmed, JSON.stringify(tags), now, now);
    return { id, content: trimmed, tags, created_at: now };
  }

  searchMemories(query, limit = 10) {
    const term = query.trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 20);
    return this.db.prepare("SELECT id, content, tags_json, created_at, updated_at FROM memories WHERE owner_id = ? AND instr(lower(content), lower(?)) > 0 ORDER BY updated_at DESC LIMIT ?")
      .all(this.ownerId, term, safeLimit).map((row) => ({
        id: row.id, content: row.content, tags: JSON.parse(row.tags_json || "[]"),
        created_at: row.created_at, updated_at: row.updated_at
      }));
  }

  deleteMemory(id) {
    return this.db.prepare("DELETE FROM memories WHERE owner_id = ? AND id = ?").run(this.ownerId, id).changes > 0;
  }

  addTextDocument({ title, text, mimeType = "text/plain", now = new Date().toISOString() }) {
    if (typeof title !== "string" || !title.trim() || title.length > 200) throw new TypeError("Document title must be 1–200 characters.");
    if (typeof mimeType !== "string" || mimeType.length > 100) throw new TypeError("Invalid MIME type.");
    const chunks = splitTextIntoChunks(text), id = randomUUID();
    const hash = createHash("sha256").update(text, "utf8").digest("hex");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO knowledge_documents (id, owner_id, title, mime_type, content_hash, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, this.ownerId, title.trim(), mimeType, hash, "indexed", now, now);
      const insert = this.db.prepare("INSERT INTO knowledge_chunks (id, owner_id, document_id, chunk_index, content, created_at) VALUES (?, ?, ?, ?, ?, ?)");
      chunks.forEach((chunk, index) => insert.run(randomUUID(), this.ownerId, id, index, chunk, now));
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return { id, title: title.trim(), mime_type: mimeType, chunks: chunks.length, content_hash: hash, created_at: now };
  }

  searchKnowledge(query, limit = 8) {
    const term = query.trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 20);
    return this.db.prepare("SELECT d.id AS document_id, d.title, c.chunk_index, c.content FROM knowledge_chunks c JOIN knowledge_documents d ON d.id = c.document_id AND d.owner_id = c.owner_id WHERE c.owner_id = ? AND instr(lower(c.content), lower(?)) > 0 ORDER BY d.updated_at DESC, c.chunk_index ASC LIMIT ?")
      .all(this.ownerId, term, safeLimit);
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