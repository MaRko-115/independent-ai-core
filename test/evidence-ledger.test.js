import test from "node:test";
import assert from "node:assert/strict";
import { SQLiteStore } from "../src/storage/sqlite-store.js";

const capsuleInput = (sourceUrl = "https://source.example.test/page") => ({
  sourceUrl,
  retrievedAt: "2026-11-03T10:00:00Z",
  contentSha256: "a".repeat(64),
  title: "Evidence test",
  claims: [{ text: "Example claim", subject: "Core", predicate: "stores", object: "evidence" }],
  privacy: "owner-private",
  trust: "unverified"
});

test("evidence capsule is persisted and exact duplicates are idempotent", () => {
  const store = new SQLiteStore(":memory:", "owner-a");
  try {
    const first = store.addEvidenceCapsule(capsuleInput());
    assert.equal(first.duplicate, false);
    assert.equal(store.addEvidenceCapsule(capsuleInput()).duplicate, true);
    assert.equal(store.getEvidenceCapsule(first.id).capsule.title, "Evidence test");
    assert.equal(store.listEvidenceCapsules({ privacy: "owner-private" }).length, 1);
  } finally { store.close(); }
});

test("evidence capsules are owner-scoped", () => {
  const a = new SQLiteStore(":memory:", "owner-a");
  const b = new SQLiteStore(":memory:", "owner-b");
  try {
    const item = a.addEvidenceCapsule(capsuleInput());
    assert.equal(b.getEvidenceCapsule(item.id), null);
    assert.deepEqual(b.listEvidenceCapsules(), []);
  } finally { a.close(); b.close(); }
});

test("belief revisions append in order and verify evidence ownership", () => {
  const a = new SQLiteStore(":memory:", "owner-a");
  const b = new SQLiteStore(":memory:", "owner-b");
  try {
    const evidence = a.addEvidenceCapsule(capsuleInput());
    const first = a.recordBeliefRevision({
      subject: "Core", predicate: "stores", state: { status: "tentative" },
      reason: "observation", evidenceIds: [evidence.id]
    });
    const second = a.recordBeliefRevision({
      subject: "Core", predicate: "stores", state: { status: "reviewed" },
      reason: "owner-review", evidenceIds: [evidence.id]
    });
    assert.equal(first.revision, 1);
    assert.equal(second.revision, 2);
    assert.deepEqual(a.listBeliefRevisions({ subject: "Core", predicate: "stores" }).map(x => x.revision), [1, 2]);
    assert.throws(() => b.recordBeliefRevision({
      subject: "Core", predicate: "stores", state: { status: "private" }, evidenceIds: [evidence.id]
    }), /belong to this owner/);
  } finally { a.close(); b.close(); }
});

test("belief revisions reject invalid states and reasons", () => {
  const store = new SQLiteStore(":memory:", "owner-a");
  try {
    assert.throws(() => store.recordBeliefRevision({ subject: "x", predicate: "y", state: [] }));
    assert.throws(() => store.recordBeliefRevision({ subject: "x", predicate: "y", state: { ok: true }, reason: "automatic-truth" }));
  } finally { store.close(); }
});

test("belief revision lookup uses the same Arabic normalization as writes", () => {
  const store = new SQLiteStore(":memory:", "owner-a");
  try {
    store.recordBeliefRevision({
      subject: "الْعَرَبِيَّةـ",
      predicate: "يَحْفَظُ",
      state: { status: "saved" }
    });
    const revisions = store.listBeliefRevisions({
      subject: "العربية",
      predicate: "يحفظ"
    });
    assert.equal(revisions.length, 1);
    assert.deepEqual(revisions[0].state, { status: "saved" });
  } finally { store.close(); }
});
