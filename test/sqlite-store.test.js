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

test("SQLite memory search and deletion are owner-scoped", () => {
  const a = new SQLiteStore(":memory:", "owner-a"), b = new SQLiteStore(":memory:", "owner-b");
  try {
    const item = a.addMemory("Remember the local project", ["project"]);
    assert.equal(a.searchMemories("LOCAL")[0].id, item.id);
    assert.deepEqual(b.searchMemories("local"), []);
    assert.equal(b.deleteMemory(item.id), false);
    assert.equal(a.deleteMemory(item.id), true);
  } finally { a.close(); b.close(); }
});

test("SQLite indexes knowledge and cascades document deletion", () => {
  const store = new SQLiteStore(":memory:", "owner-k");
  try {
    const doc = store.addTextDocument({ title: "Local notes", text: "The independent core uses SQLite for local persistence." });
    assert.equal(store.searchKnowledge("SQLite")[0].document_id, doc.id);
    assert.equal(store.listDocuments()[0].title, "Local notes");
    assert.equal(store.deleteDocument(doc.id), true);
    assert.deepEqual(store.searchKnowledge("SQLite"), []);
    assert.deepEqual(store.listDocuments(), []);
  } finally { store.close(); }
});

test("SQLite validates memory and text documents", () => {
  const store = new SQLiteStore(":memory:");
  try {
    assert.throws(() => store.addMemory(" "), /Invalid memory/);
    assert.throws(() => store.addTextDocument({ title: "Blank", text: " " }), /non-empty/);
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
