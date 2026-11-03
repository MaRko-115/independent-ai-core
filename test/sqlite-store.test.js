import test from "node:test";
import assert from "node:assert/strict";
import { SQLiteStore } from "../src/storage/sqlite-store.js";

test("SQLite persists exchanges and returns history oldest first", () => {
  const store = new SQLiteStore(":memory:", "owner-a");
  try {
    store.saveExchange({ conversationId: "c1", userMessage: "hello", assistantMessage: "hi", provider: "test", model: "mock", now: "2026-01-01T00:00:00.000Z" });
    assert.deepEqual(store.listMessages("c1").map(({ role, content }) => ({ role, content })), [
      { role: "user", content: "hello" }, { role: "assistant", content: "hi" }
    ]);
  } finally { store.close(); }
});

test("SQLite memory search and deletion are owner-scoped", async () => {
  const a = new SQLiteStore(":memory:", "owner-a"), b = new SQLiteStore(":memory:", "owner-b");
  try {
    const item = await a.addMemory("Remember the local project", ["project"]);
    assert.equal((await a.searchMemories("LOCAL"))[0].id, item.id);
    assert.deepEqual(await b.searchMemories("local"), []);
    assert.equal(b.deleteMemory(item.id), false);
    assert.equal(a.deleteMemory(item.id), true);
  } finally { a.close(); b.close(); }
});

test("SQLite indexes knowledge and cascades document deletion", async () => {
  const store = new SQLiteStore(":memory:", "owner-k");
  try {
    const doc = await store.addTextDocument({ title: "Local notes", text: "The independent core uses SQLite for local persistence." });
    assert.equal((await store.searchKnowledge("SQLite"))[0].document_id, doc.id);
    assert.equal(store.listDocuments()[0].title, "Local notes");
    assert.equal(store.deleteDocument(doc.id), true);
    assert.deepEqual(await store.searchKnowledge("SQLite"), []);
    assert.deepEqual(store.listDocuments(), []);
  } finally { store.close(); }
});

test("SQLite validates memory and text documents", async () => {
  const store = new SQLiteStore(":memory:");
  try {
    await assert.rejects(() => store.addMemory(" "), /Invalid memory/);
    await assert.rejects(() => store.addTextDocument({ title: "Blank", text: " " }), /non-empty/);
  } finally { store.close(); }
});

test("SQLite audit events are owner-scoped and bounded", () => {
  const a = new SQLiteStore(":memory:", "audit-owner-a");
  const b = new SQLiteStore(":memory:", "audit-owner-b");
  try {
    const event = a.recordAuditEvent({
      actorId: "owner",
      action: "auth.accepted",
      resource: "memories",
      outcome: "accepted",
      metadata: { method: "GET", route: "/v1/memories", credentialVersion: "active" },
      now: "2026-01-01T00:00:00.000Z"
    });
    assert.equal(event.action, "auth.accepted");
    assert.equal(a.listAuditEvents(10).length, 1);
    assert.deepEqual(b.listAuditEvents(), []);
    assert.throws(() => a.recordAuditEvent({
      action: "bad", resource: "memories", outcome: "unknown"
    }), /Invalid audit event/);
    assert.throws(() => a.recordAuditEvent({
      actorId: "owner", action: "memory.read", resource: "memories", outcome: "accepted"
    }), /Invalid audit event/);
    assert.throws(() => a.recordAuditEvent({
      actorId: "owner", action: "auth.accepted", resource: "memories", outcome: "accepted",
      metadata: { method: "GET", route: "/v1/memories", authorization: "Bearer should-never-be-logged" }
    }), /unsupported field/);
    assert.throws(() => a.recordAuditEvent({
      actorId: "owner", action: "auth.accepted", resource: "memories", outcome: "accepted",
      metadata: { method: "GET", route: "/v1/memories", requestId: "x".repeat(81) }
    }), /request id/);
  } finally { a.close(); b.close(); }
});

test("SQLite uses semantic embeddings for memory and knowledge retrieval", async () => {
  const embeddedInputs = [];
  let embedCalls = 0;
  const embeddingProvider = {
    model: "test-embedding-v1",
    async embed(texts) {
      embedCalls += 1;
      embeddedInputs.push(...texts);
      return texts.map((text) => /قط|الحيوان الأليف|حيوان أليف/u.test(text) ? [1, 0] : [0, 1]);
    }
  };
  const store = new SQLiteStore(":memory:", "semantic-owner", { embeddingProvider });
  try {
    const memory = await store.addMemory("أربي قطة في المنزل", ["حيوانات"]);
    assert.ok(embeddedInputs.some((text) => text.includes("حيوانات")));
    store.db.prepare("INSERT INTO memories (id, owner_id, content, tags_json, created_at, updated_at, embedding_json) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run("legacy-memory", "semantic-owner", "أحتفظ بهذا الحيوان الأليف في البيت", "[]", "2026-01-01", "2026-01-01", null);
    const memories = await store.searchMemories("ما الحيوان الأليف الذي أربيه؟");
    assert.equal(memories[0].id, memory.id);
    assert.equal(memories.some((item) => item.id === "legacy-memory"), true);
    assert.equal("embedding" in memories[0], false);
    assert.equal("embedding_json" in memories[0], false);

    const document = await store.addTextDocument({
      title: "ملاحظات الحيوانات",
      text: "القطة حيوان أليف يعيش غالبًا مع الإنسان."
    });
    assert.ok(embeddedInputs.some((text) => text.includes("ملاحظات الحيوانات")));
    const knowledge = await store.searchKnowledge("أخبرني عن الحيوان الأليف");
    assert.equal(knowledge[0].document_id, document.id);
    assert.equal("embedding_json" in knowledge[0], false);

    embedCalls = 0;
    await Promise.all([
      store.searchMemories("حيوان أليف منزلي"),
      store.searchKnowledge("حيوان أليف منزلي")
    ]);
    assert.equal(embedCalls, 1);
  } finally {
    store.close();
  }
});

test("SQLite vector schema migration is safe when an existing database is reopened", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "independent-ai-core-"));
  const databasePath = join(directory, "core.sqlite");
  try {
    const first = new SQLiteStore(databasePath, "migration-owner");
    await first.addMemory("A persistent memory");
    first.close();
    const second = new SQLiteStore(databasePath, "migration-owner");
    assert.equal((await second.searchMemories("persistent")).length, 1);
    second.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("SQLite upgrades a database created before vector columns existed", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync, mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "independent-ai-legacy-"));
  const databasePath = join(directory, "legacy.sqlite");
  try {
    const legacy = new DatabaseSync(databasePath);
    legacy.exec(readFileSync(new URL("../migrations/0001_memory.sql", import.meta.url), "utf8"));
    legacy.exec(readFileSync(new URL("../migrations/0002_security_audit.sql", import.meta.url), "utf8"));
    legacy.prepare("INSERT INTO memories (id, owner_id, content, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("legacy-row", "legacy-owner", "A legacy local cat memory", "[]", "2025-01-01", "2025-01-01");
    legacy.close();

    const store = new SQLiteStore(databasePath, "legacy-owner");
    try {
      const columns = store.db.prepare("PRAGMA table_info(memories)").all();
      assert.ok(columns.some((column) => column.name === "embedding_json"));
      assert.ok(columns.some((column) => column.name === "embedding_model"));
      const found = await store.searchMemories("local cat");
      assert.equal(found[0].id, "legacy-row");
    } finally {
      store.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("SQLite does not compare vectors produced by a different embedding model", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "independent-ai-model-scope-"));
  const databasePath = join(directory, "core.sqlite");
  try {
    const first = new SQLiteStore(databasePath, "model-owner", {
      embeddingProvider: { model: "embed-a", async embed(texts) { return texts.map(() => [1, 0]); } }
    });
    await first.addMemory("Notes about automobiles and engines");
    first.close();

    const second = new SQLiteStore(databasePath, "model-owner", {
      embeddingProvider: { model: "embed-b", async embed(texts) { return texts.map(() => [1, 0]); } }
    });
    try {
      assert.deepEqual(await second.searchMemories("feline household animal"), []);
    } finally {
      second.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
