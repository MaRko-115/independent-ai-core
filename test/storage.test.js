import test from "node:test";
import assert from "node:assert/strict";
import { D1Store, splitTextIntoChunks } from "../src/storage/d1-store.js";

function makeDb(rows = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async all() { calls.push({ method: "all", sql, values: this.values }); return { results: rows }; },
        async run() { calls.push({ method: "run", sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    },
    async batch(statements) {
      calls.push({ method: "batch", statements: statements.map((item) => ({ sql: item.sql, values: item.values })) });
      return [];
    }
  };
}

test("D1 store requires a database binding", () => {
  assert.throws(() => new D1Store(null), /D1 binding/);
});

test("conversation history query is owner-scoped and bounded", async () => {
  const db = makeDb();
  await new D1Store(db, "owner-a").listMessages("conversation-a", 500);
  assert.deepEqual(db.calls[0].values, ["owner-a", "conversation-a", 20]);
  assert.match(db.calls[0].sql, /owner_id = \?/);
});

test("saving an exchange writes conversation and both messages in one batch", async () => {
  const db = makeDb();
  await new D1Store(db, "owner-a").saveExchange({ conversationId: "c1", userMessage: "Q", assistantMessage: "A" });
  assert.equal(db.calls[0].method, "batch");
  assert.equal(db.calls[0].statements.length, 3);
});

test("memory validation rejects empty and oversized content", async () => {
  const store = new D1Store(makeDb());
  await assert.rejects(() => store.addMemory("  "), /Invalid memory/);
  await assert.rejects(() => store.addMemory("x".repeat(4001)), /Invalid memory/);
});

test("memory search loads a bounded owner-scoped candidate set for relevance ranking", async () => {
  const db = makeDb();
  await new D1Store(db, "owner-b").searchMemories("  project  ");
  assert.deepEqual(db.calls[0].values, ["owner-b"]);
  assert.match(db.calls[0].sql, /WHERE owner_id = \?/);
  assert.match(db.calls[0].sql, /ORDER BY updated_at DESC LIMIT 1000/);
  assert.doesNotMatch(db.calls[0].sql, /instr\(/);
});

test("D1 memory search ranks Arabic matches after fetching owner-scoped candidates", async () => {
  const db = makeDb([
    { id: "m1", content: "مشروع الذكاء الاصطناعي المحلي", tags_json: '["استقلال"]', created_at: "2026-01-01", updated_at: "2026-01-01" },
    { id: "m2", content: "وصفة خبز منزلية", tags_json: '["طبخ"]', created_at: "2026-01-02", updated_at: "2026-01-02" }
  ]);
  const results = await new D1Store(db, "owner-b").searchMemories("الذكاء الاصطناعي");
  assert.equal(results.length, 1);
  assert.equal(results[0].id, "m1");
  assert.ok(results[0].relevance > 0);
  assert.deepEqual(db.calls[0].values, ["owner-b"]);
});

test("memory deletion is restricted to the active owner scope", async () => {
  const db = makeDb();
  assert.equal(await new D1Store(db, "owner-c").deleteMemory("memory-id"), true);
  assert.deepEqual(db.calls[0].values, ["owner-c", "memory-id"]);
});

test("text chunker preserves text with bounded overlapping chunks", () => {
  const chunks = splitTextIntoChunks("a".repeat(3400), 1000, 100);
  assert.equal(chunks.length, 4);
  assert.equal(chunks[0].length, 1000);
  assert.equal(chunks.at(-1).length, 700);
  assert.ok(chunks.every((chunk) => chunk.length <= 1000));
});

test("text chunker rejects invalid configuration and oversized text", () => {
  assert.throws(() => splitTextIntoChunks("abc", 100, 100), /Invalid chunk/);
  assert.throws(() => splitTextIntoChunks("x".repeat(100001)), /100000/);
});

test("document indexing writes document and chunks in one batch", async () => {
  const db = makeDb();
  const result = await new D1Store(db, "owner-z").addTextDocument({ title: "Notes", text: "A useful note." });
  assert.equal(result.title, "Notes");
  assert.equal(result.chunks, 1);
  assert.equal(db.calls[0].method, "batch");
  assert.equal(db.calls[0].statements.length, 2);
  assert.match(db.calls[0].statements[0].sql, /knowledge_documents/);
  assert.match(db.calls[0].statements[1].sql, /knowledge_chunks/);
});

test("knowledge search is owner-scoped and joins documents using owner scope", async () => {
  const db = makeDb();
  await new D1Store(db, "owner-z").searchKnowledge("search term");
  assert.deepEqual(db.calls[0].values, ["owner-z"]);
  assert.match(db.calls[0].sql, /d\.owner_id = c\.owner_id/);
  assert.match(db.calls[0].sql, /LIMIT 2000/);
});

test("document deletion is owner-scoped", async () => {
  const db = makeDb();
  assert.equal(await new D1Store(db, "owner-z").deleteDocument("doc-id"), true);
  assert.deepEqual(db.calls[0].values, ["owner-z", "doc-id"]);
});

test("text chunking does not split Unicode surrogate pairs", () => {
  const chunks = splitTextIntoChunks("x".repeat(999) + "😀" + "y".repeat(20), 1000, 100);
  const joined = chunks.join("");
  assert.ok(chunks.every((chunk) => !/[\uD800-\uDBFF]$/.test(chunk)));
  assert.ok(chunks.every((chunk) => !/^[\uDC00-\uDFFF]/.test(chunk)));
  assert.ok(joined.includes("😀"));
});

test("D1 persists and retrieves semantic memory embeddings without returning vectors", async () => {
  const provider = { model: "test-embedding-v1", async embed(texts) { return texts.map(() => [1, 0, 0]); } };
  const insertDb = makeDb();
  await new D1Store(insertDb, "owner-semantic", { embeddingProvider: provider })
    .addMemory("أربي قطة في المنزل");
  assert.match(insertDb.calls[0].sql, /embedding_json/);
  assert.deepEqual(JSON.parse(insertDb.calls[0].values[6]), [1, 0, 0]);
  assert.equal(insertDb.calls[0].values[7], "custom:test-embedding-v1");

  const searchDb = makeDb([
    { id: "semantic-memory", content: "أربي قطة في المنزل", tags_json: "[]",
      created_at: "2026-01-01", updated_at: "2026-01-01", embedding_json: "[1,0,0]", embedding_model: "custom:test-embedding-v1" },
    { id: "legacy-memory", content: "أحتفظ بهذا الحيوان الأليف في البيت", tags_json: "[]",
      created_at: "2025-01-01", updated_at: "2025-01-01", embedding_json: null }
  ]);
  const results = await new D1Store(searchDb, "owner-semantic", { embeddingProvider: provider })
    .searchMemories("ما الحيوان الأليف؟");
  assert.equal(results[0].id, "semantic-memory");
  assert.equal(results.some((row) => row.id === "legacy-memory"), true);
  assert.equal("embedding" in results[0], false);
  assert.equal("embedding_json" in results[0], false);
});
