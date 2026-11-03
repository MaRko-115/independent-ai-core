import { validateAuditEvent } from "../audit.js";
import { rankKnowledgeChunks } from "../core/retrieval.js";
import { rankMemoryRows } from "../core/memory-retrieval.js";
import { rankVectorRows, mergeSemanticAndLexical } from "../core/vector-retrieval.js";
import { createEmbedding, createEmbeddings, parseStoredEmbedding } from "../core/embedding-utils.js";

export const KNOWLEDGE_MAX_DOCUMENT_CHARS = 100_000;
const CHUNK_SIZE = 1_500;
const CHUNK_OVERLAP = 150;

export function splitTextIntoChunks(text, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) {
  if (typeof text !== "string" || !text.trim()) throw new TypeError("Document text must be non-empty.");
  if (!Number.isInteger(chunkSize) || chunkSize < 100 || !Number.isInteger(overlap) || overlap < 0 || overlap >= chunkSize) {
    throw new TypeError("Invalid chunk size or overlap.");
  }
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (normalized.length > KNOWLEDGE_MAX_DOCUMENT_CHARS) throw new RangeError("Document text exceeds 100000 characters.");
  const characters = Array.from(normalized);
  const chunks = [];
  const step = chunkSize - overlap;
  for (let start = 0; start < characters.length; start += step) {
    const chunk = characters.slice(start, start + chunkSize).join("").trim();
    if (chunk) chunks.push(chunk);
    if (start + chunkSize >= characters.length) break;
  }
  return chunks;
}

export class D1Store {
  constructor(db, ownerId = "single-owner", { embeddingProvider = null } = {}) {
    if (!db || typeof db.prepare !== "function") throw new TypeError("D1 binding required");
    if (typeof ownerId !== "string" || !ownerId.trim() || ownerId.length > 128) throw new TypeError("Invalid owner scope");
    if (embeddingProvider !== null && (typeof embeddingProvider.embed !== "function" ||
        ![embeddingProvider.model, embeddingProvider.id].some((value) => typeof value === "string" && value.trim()))) {
      throw new TypeError("Embedding provider must expose embed() and a stable model or id.");
    }
    this.db = db;
    this.ownerId = ownerId;
    this.embeddingProvider = embeddingProvider;
    this.embeddingCache = new Map();
    this.embeddingInFlight = new Map();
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

  async recordAuditEvent(input) {
    const event = validateAuditEvent(input);
    const id = crypto.randomUUID();
    await this.db.prepare(
      "INSERT INTO security_audit_events (id, owner_id, actor_id, action, resource, outcome, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, this.ownerId, event.actorId, event.action, event.resource, event.outcome, JSON.stringify(event.metadata), event.now).run();
    return { id, actor_id: event.actorId, action: event.action, resource: event.resource, outcome: event.outcome, metadata: event.metadata, created_at: event.now };
  }

  async listMessages(conversationId, limit = 12) {
    const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 20);
    const result = await this.db.prepare(
      "SELECT role, content, created_at FROM messages WHERE owner_id = ? AND conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT ?"
    ).bind(this.ownerId, conversationId, safeLimit).all();
    return (result.results ?? []).reverse();
  }

  async saveExchange({ conversationId, userMessage, assistantMessage, provider, model, now = new Date().toISOString() }) {
    if (!conversationId || typeof userMessage !== "string" || typeof assistantMessage !== "string") {
      throw new TypeError("Conversation id and messages are required");
    }
    const assistantAt = new Date(Date.parse(now) + 1).toISOString();
    await this.db.batch([
      this.db.prepare("INSERT INTO conversations (id, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id, owner_id) DO UPDATE SET updated_at = excluded.updated_at").bind(conversationId, this.ownerId, now, assistantAt),
      this.db.prepare("INSERT INTO messages (id, owner_id, conversation_id, role, content, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), this.ownerId, conversationId, "user", userMessage, null, null, now),
      this.db.prepare("INSERT INTO messages (id, owner_id, conversation_id, role, content, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), this.ownerId, conversationId, "assistant", assistantMessage, provider ?? null, model ?? null, assistantAt)
    ]);
  }

  async addMemory(content, tags = [], now = new Date().toISOString()) {
    if (typeof content !== "string" || !content.trim() || content.length > 4000) throw new TypeError("Invalid memory content");
    if (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== "string" || tag.length > 40)) throw new TypeError("Invalid memory tags");
    const id = crypto.randomUUID();
    const embedding = await this._embedText(`${content.trim()} ${tags.join(" ")}`.trim());
    await this.db.prepare("INSERT INTO memories (id, owner_id, content, tags_json, created_at, updated_at, embedding_json, embedding_model) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, this.ownerId, content.trim(), JSON.stringify(tags), now, now, embedding ? JSON.stringify(embedding) : null, this._embeddingModelKey()).run();
    return { id, content: content.trim(), tags, created_at: now };
  }

  async searchMemories(query, limit = 10) {
    const term = String(query ?? "").trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 20);
    const result = await this.db.prepare("SELECT id, content, tags_json, created_at, updated_at, embedding_json, embedding_model FROM memories WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 1000").bind(this.ownerId).all();
    const rows = (result.results ?? []).map(({ tags_json, ...row }) => ({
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

  async deleteMemory(memoryId) {
    const result = await this.db.prepare("DELETE FROM memories WHERE owner_id = ? AND id = ?").bind(this.ownerId, memoryId).run();
    return (result.meta?.changes ?? 0) > 0;
  }

  async addTextDocument({ title, text, mimeType = "text/plain", now = new Date().toISOString() }) {
    if (typeof title !== "string" || !title.trim() || title.length > 200) throw new TypeError("Document title must be 1–200 characters.");
    if (typeof mimeType !== "string" || mimeType.length > 100) throw new TypeError("Invalid MIME type.");
    const chunks = splitTextIntoChunks(text);
    const documentId = crypto.randomUUID();
    const digestBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    const contentHash = [...new Uint8Array(digestBytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const embeddings = await this._embedTexts(chunks.map((chunk) => `${title.trim()}\n${chunk}`));
    const statements = [
      this.db.prepare("INSERT INTO knowledge_documents (id, owner_id, title, mime_type, content_hash, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(documentId, this.ownerId, title.trim(), mimeType, contentHash, "indexed", now, now),
      ...chunks.map((content, chunkIndex) => this.db.prepare("INSERT INTO knowledge_chunks (id, owner_id, document_id, chunk_index, content, created_at, embedding_json, embedding_model) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), this.ownerId, documentId, chunkIndex, content, now, embeddings[chunkIndex] ? JSON.stringify(embeddings[chunkIndex]) : null, this._embeddingModelKey()))
    ];
    await this.db.batch(statements);
    return { id: documentId, title: title.trim(), mime_type: mimeType, chunks: chunks.length, content_hash: contentHash, created_at: now };
  }

  async searchKnowledge(query, limit = 8) {
    const term = query.trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 20);
    const result = await this.db.prepare(
      "SELECT d.id AS document_id, d.title, c.chunk_index, c.content, c.embedding_json, c.embedding_model FROM knowledge_chunks c JOIN knowledge_documents d ON d.id = c.document_id AND d.owner_id = c.owner_id WHERE c.owner_id = ? ORDER BY d.updated_at DESC, c.chunk_index ASC LIMIT 2000"
    ).bind(this.ownerId).all();
    const rows = (result.results ?? []).map((row) => ({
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

  async listDocuments(limit = 20) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const result = await this.db.prepare("SELECT id, title, mime_type, status, created_at, updated_at FROM knowledge_documents WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?").bind(this.ownerId, safeLimit).all();
    return result.results ?? [];
  }

  async deleteDocument(documentId) {
    const result = await this.db.prepare("DELETE FROM knowledge_documents WHERE owner_id = ? AND id = ?").bind(this.ownerId, documentId).run();
    return (result.meta?.changes ?? 0) > 0;
  }
}
