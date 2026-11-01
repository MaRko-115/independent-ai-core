import test from "node:test";
import assert from "node:assert/strict";
import { D1Store } from "../src/storage/d1-store.js";

function makeDb() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async all() { calls.push({ method: "all", sql, values: this.values }); return { results: [] }; },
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

test("memory search is owner-scoped and uses literal substring matching", async () => {
  const db = makeDb();
  await new D1Store(db, "owner-b").searchMemories("  project  ");
  assert.deepEqual(db.calls[0].values, ["owner-b", "project", 10]);
  assert.match(db.calls[0].sql, /instr\(lower\(content\), lower\(\?\)\)/);
});

test("memory deletion is restricted to the active owner scope", async () => {
  const db = makeDb();
  assert.equal(await new D1Store(db, "owner-c").deleteMemory("memory-id"), true);
  assert.deepEqual(db.calls[0].values, ["owner-c", "memory-id"]);
});
