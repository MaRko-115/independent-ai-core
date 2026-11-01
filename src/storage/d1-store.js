export class D1Store {
  constructor(db, ownerId = "single-owner") {
    if (!db || typeof db.prepare !== "function") throw new TypeError("D1 binding required");
    this.db = db;
    this.ownerId = ownerId;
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
    await this.db.batch([
      this.db.prepare("INSERT INTO conversations (id, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id, owner_id) DO UPDATE SET updated_at = excluded.updated_at").bind(conversationId, this.ownerId, now, now),
      this.db.prepare("INSERT INTO messages (id, owner_id, conversation_id, role, content, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), this.ownerId, conversationId, "user", userMessage, null, null, now),
      this.db.prepare("INSERT INTO messages (id, owner_id, conversation_id, role, content, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), this.ownerId, conversationId, "assistant", assistantMessage, provider ?? null, model ?? null, now)
    ]);
  }
  async addMemory(content, tags = [], now = new Date().toISOString()) {
    if (typeof content !== "string" || !content.trim() || content.length > 4000) throw new TypeError("Invalid memory content");
    if (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== "string" || tag.length > 40)) throw new TypeError("Invalid memory tags");
    const id = crypto.randomUUID();
    await this.db.prepare("INSERT INTO memories (id, owner_id, content, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, this.ownerId, content.trim(), JSON.stringify(tags), now, now).run();
    return { id, content: content.trim(), tags, created_at: now };
  }
  async searchMemories(query, limit = 10) {
    const term = query.trim().slice(0, 200);
    if (term.length < 2) return [];
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 20);
    const result = await this.db.prepare("SELECT id, content, tags_json, created_at, updated_at FROM memories WHERE owner_id = ? AND instr(lower(content), lower(?)) > 0 ORDER BY updated_at DESC LIMIT ?").bind(this.ownerId, term, safeLimit).all();
    return (result.results ?? []).map((row) => ({ id: row.id, content: row.content, tags: JSON.parse(row.tags_json || "[]"), created_at: row.created_at, updated_at: row.updated_at }));
  }
  async deleteMemory(memoryId) {
    const result = await this.db.prepare("DELETE FROM memories WHERE owner_id = ? AND id = ?").bind(this.ownerId, memoryId).run();
    return (result.meta?.changes ?? 0) > 0;
  }
}
