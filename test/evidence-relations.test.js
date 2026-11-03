import test from "node:test";
import assert from "node:assert/strict";
import { compareEvidenceClaims } from "../src/knowledge/evidence-relations.js";

const capsule = (sourceUrl, object, extra = {}) => ({
  sourceUrl,
  title: sourceUrl,
  retrievedAt: "2026-11-03T10:00:00Z",
  trust: "unverified",
  claims: [{
    text: `Master Smart uses ${object}`,
    subject: "Master Smart",
    predicate: "uses",
    object,
    ...extra
  }]
});

test("detects corroboration only across distinct source URLs", () => {
  const result = compareEvidenceClaims([
    capsule("https://a.example/doc", "SQLite"),
    capsule("https://a.example/doc#part", "SQLite")
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].status, "single-source");
  assert.equal(result[0].values[0].sourceCount, 1);
});

test("normalizes Arabic diacritics and case when grouping same subject and predicate", () => {
  const result = compareEvidenceClaims([
     { ...capsule("https://a.example", "SQLite"),
      claims: [{ text: "معلومة", subject: "ماستر سمارت", predicate: "uses", object: "SQLite" }] },
    { ...capsule("https://b.example", "SQLite"),
      claims: [{ text: "معلومة", subject: "مَاستَر سمارت", predicate: "USES", object: "SQLite" }]
    }
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].status, "corroborated");
});

test("flags distinct values or polarity as conflict without choosing truth", () => {
  const result = compareEvidenceClaims([
    capsule("https://a.example", "SQLite"),
    capsule("https://b.example", "PostgreSQL")
  ]);
  assert.equal(result[0].status, "conflicting");
  assert.equal(result[0].values.length, 2);
  assert.equal(result[0].values.every((value) => value.sourceCount === 1), true);
});

test("ignores unstructured text-only claims", () => {
  const result = compareEvidenceClaims([{
    sourceUrl: "https://a.example",
    claims: [{ text: "Some claim with no structured fields" }]
  }]);
  assert.deepEqual(result, []);
});

test("rejects invalid input and oversized capsule batches", () => {
  assert.throws(() => compareEvidenceClaims("not an array"));
  assert.throws(() => compareEvidenceClaims(Array(501).fill({ sourceUrl: "https://a", claims: [] })));
  assert.throws(() => compareEvidenceClaims([{ sourceUrl: "https://a" }]));
});
