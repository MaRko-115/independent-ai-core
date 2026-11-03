import test from "node:test";
import assert from "node:assert/strict";
import { normalizeArabic, rankKnowledgeChunks, tokenize } from "../src/core/retrieval.js";
import { rankMemoryRows } from "../src/core/memory-retrieval.js";

test("Arabic normalization folds common alef and ya variants and removes diacritics", () => {
  assert.equal(normalizeArabic("إِدارةُ الذكاء الاصطناعي"), "اداره الذكاء الاصطناعي");
});

test("tokenizer removes common stop words", () => {
  assert.deepEqual(tokenize("ما هو الذكاء الاصطناعي في النظام"), ["الذكاء", "الاصطناعي", "النظام"]);
});

test("knowledge ranking returns relevant chunks before unrelated content", () => {
  const results = rankKnowledgeChunks("استقلال الذكاء الاصطناعي", [
    { document_id: "a", title: "دليل الذكاء الاصطناعي", chunk_index: 0, content: "استقلال النظام يحتاج ذاكرة ونموذج محلي." },
    { document_id: "b", title: "وصفة", chunk_index: 0, content: "نضيف الملح ثم نخبز العجين." }
  ]);
  assert.equal(results[0].document_id, "a");
  assert.ok(results[0].relevance > 0);
  assert.equal(results.length, 1);
});

test("knowledge ranking safely handles empty or punctuation-only queries", () => {
  assert.deepEqual(rankKnowledgeChunks("!!!", [{ content: "some content" }]), []);
});

test("memory ranking returns relevant Arabic memory and ignores unrelated rows", () => {
  const results = rankMemoryRows("إدارة الذكاء", [
    { id: "m1", content: "أفضّل تعلم إدارة مشروع الذكاء الاصطناعي", tags: ["مشروع"], updated_at: "2026-10-01" },
    { id: "m2", content: "أفضل وصفات الطبخ", tags: ["مطبخ"], updated_at: "2026-10-02" }
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, "m1");
  assert.ok(results[0].relevance > 0);
});

test("memory ranking safely handles empty or punctuation-only queries", () => {
  assert.deepEqual(rankMemoryRows("؟؟؟", [{ id: "m", content: "ذكريات", tags: [] }]), []);
});

test("memory ranking respects the requested result cap", () => {
  const rows = Array.from({ length: 15 }, (_, i) => ({
    id: `m${i}`, content: "مشروع ذكاء اصطناعي محلي مستقل", tags: []
  }));
  assert.equal(rankMemoryRows("ذكاء اصطناعي", rows, 3).length, 3);
});
