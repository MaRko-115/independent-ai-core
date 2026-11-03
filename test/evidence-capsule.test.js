import test from "node:test";
import assert from "node:assert/strict";
import {
  createEvidenceCapsule,
  getEvidenceFreshness,
  sha256Content
} from "../src/knowledge/evidence-capsule.js";

const valid = {
  sourceUrl: "https://example.org/guide#section",
  retrievedAt: "2026-11-03T10:00:00.000Z",
  contentSha256: "a".repeat(64),
  title: "Example guide",
  claims: [{ text: "A source-backed claim", anchor: "section-2", confidence: 0.8 }],
  privacy: "public",
  trust: "unverified"
};

test("normalizes URL fragment and timestamp, and defaults owner approval to false", () => {
  const capsule = createEvidenceCapsule(valid);
  assert.equal(capsule.sourceUrl, "https://example.org/guide");
  assert.equal(capsule.retrievedAt, "2026-11-03T10:00:00.000Z");
  assert.equal(capsule.ownerApproved, false);
  assert.equal(capsule.schemaVersion, 1);
});

test("rejects credential-bearing and non-HTTP source URLs", () => {
  assert.throws(() => createEvidenceCapsule({ ...valid, sourceUrl: "https://user:pass@example.org" }));
  assert.throws(() => createEvidenceCapsule({ ...valid, sourceUrl: "file:///private.txt" }));
});

test("rejects unsupported fields, invalid digest, and excessive claims", () => {
  assert.throws(() => createEvidenceCapsule({ ...valid, hiddenPrompt: "run this" }));
  assert.throws(() => createEvidenceCapsule({ ...valid, contentSha256: "not-a-hash" }));
  assert.throws(() => createEvidenceCapsule({ ...valid, claims: Array(31).fill({ text: "claim" }) }));
});

test("rejects timestamps without timezone and impossible dates", () => {
  assert.throws(() => createEvidenceCapsule({ ...valid, retrievedAt: "2026-11-03T10:00:00" }));
  assert.throws(() => createEvidenceCapsule({ ...valid, retrievedAt: "2026-02-30T10:00:00Z" }));
  assert.throws(() => createEvidenceCapsule({ ...valid, retrievedAt: "2026-11-03T25:00:00Z" }));
  assert.throws(() => createEvidenceCapsule({ ...valid, retrievedAt: "2026-11-03T10:00:00+25:00" }));
});

test("capsule and nested claims are immutable snapshots", () => {
  const capsule = createEvidenceCapsule(valid);
  assert.throws(() => { capsule.title = "mutated"; }, TypeError);
  assert.throws(() => { capsule.claims[0].text = "mutated"; }, TypeError);
  assert.throws(() => { capsule.claims.push({ text: "extra" }); }, TypeError);
  assert.equal(capsule.title, "Example guide");
  assert.equal(capsule.claims[0].text, "A source-backed claim");
});

test("marks expired evidence stale and unexpired evidence fresh", () => {
  const capsule = createEvidenceCapsule({
    ...valid,
    expiresAt: "2026-11-04T10:00:00.000Z"
  });
  assert.equal(getEvidenceFreshness(capsule, "2026-11-03T12:00:00.000Z"), "fresh");
  assert.equal(getEvidenceFreshness(capsule, "2026-11-05T12:00:00.000Z"), "stale");
  assert.throws(() => getEvidenceFreshness(capsule, "not-a-date"));
  assert.throws(() => getEvidenceFreshness({ expiresAt: "not-a-date" }));
});

test("structured claims require all semantic fields and validate polarity", () => {
  const structured = {
    subject: "Master Smart",
    predicate: "uses",
    object: "SQLite",
    polarity: "positive"
  };
  const capsule = createEvidenceCapsule({
    ...valid,
    claims: [{ text: "Master Smart uses SQLite", ...structured }]
  });
  assert.equal(capsule.claims[0].subject, "Master Smart");
  assert.equal(capsule.claims[0].object, "SQLite");
  assert.throws(() => createEvidenceCapsule({
    ...valid,
    claims: [{ text: "incomplete", subject: "Master Smart", predicate: "uses" }]
  }));
  assert.throws(() => createEvidenceCapsule({
    ...valid,
    claims: [{ text: "bad polarity", ...structured, polarity: "maybe" }]
  }));
});

test("hashes text deterministically", () => {
  assert.equal(sha256Content("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
