import test from "node:test";
import assert from "node:assert/strict";
import { cosineSimilarity, rankVectorRows } from "../src/core/vector-retrieval.js";
import { OllamaEmbeddingProvider } from "../src/providers/ollama-embeddings.js";
import { createEmbeddings, parseStoredEmbedding } from "../src/core/embedding-utils.js";

test("cosine similarity handles identical, opposite, and orthogonal vectors", () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [-1, 0]), -1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
});

test("cosine similarity rejects malformed and mismatched vectors safely", () => {
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
  assert.equal(cosineSimilarity([1, NaN], [1, 2]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
});

test("vector ranking returns nearest rows with bounded cap and deterministic ties", () => {
  const rows = [
    { id: "first", embedding: [1, 0] },
    { id: "orthogonal", embedding: [0, 1] },
    { id: "second", embedding: [0.8, 0.2] }
  ];
  const ranked = rankVectorRows([1, 0], rows, { limit: 2 });
  assert.deepEqual(ranked.map((row) => row.id), ["first", "second"]);
  assert.equal(ranked[0].relevance, 1);
});

test("vector ranking applies threshold and returns empty for invalid query", () => {
  assert.deepEqual(rankVectorRows([], [{ embedding: [1] }]), []);
  assert.deepEqual(rankVectorRows([1, 0], [{ embedding: [0, 1] }], { minScore: 0.2 }), []);
});

test("Ollama embedding adapter rejects non-loopback endpoints", () => {
  assert.throws(() => new OllamaEmbeddingProvider({ model: "test", baseUrl: "https://example.com" }), /loopback/);
});

test("Ollama embedding adapter validates response and sends to local embed endpoint", async () => {
  let request;
  const provider = new OllamaEmbeddingProvider({
    model: "nomic-embed-text",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ embeddings: [[0.1, 0.2], [0.3, 0.4]] }) };
    }
  });
  const vectors = await provider.embed(["hello", "مرحبا"]);
  assert.equal(request.url, "http://127.0.0.1:11434/api/embed");
  assert.deepEqual(JSON.parse(request.options.body), { model: "nomic-embed-text", input: ["hello", "مرحبا"] });
  assert.deepEqual(vectors, [[0.1, 0.2], [0.3, 0.4]]);
});

test("Ollama embedding adapter rejects wrong response dimensions and bad inputs", async () => {
  const provider = new OllamaEmbeddingProvider({
    model: "test",
    fetchImpl: async () => ({ ok: true, json: async () => ({ embeddings: [[1, 2], [3]] }) })
  });
  await assert.rejects(() => provider.embed(["a", "b"]), /inconsistent dimensions/);
  await assert.rejects(() => provider.embed(" "), /non-empty strings/);
});

test("vector ranking does not expose stored embeddings in returned rows", () => {
  const [result] = rankVectorRows([1, 0], [{ id: "private-vector", embedding: [1, 0], content: "safe" }]);
  assert.equal(result.id, "private-vector");
  assert.equal(result.content, "safe");
  assert.equal("embedding" in result, false);
});

test("embedding utility batches requests and tolerates provider failure", async () => {
  const calls = [];
  const provider = {
    async embed(texts) {
      calls.push(texts.length);
      return texts.map(() => [0.25, 0.75]);
    }
  };
  const result = await createEmbeddings(provider, Array.from({ length: 70 }, (_, i) => `text-${i}`));
  assert.deepEqual(calls, [32, 32, 6]);
  assert.equal(result.length, 70);
  assert.deepEqual(result[0], [0.25, 0.75]);

  const unavailable = await createEmbeddings({ async embed() { throw new Error("offline"); } }, ["a", "b"]);
  assert.deepEqual(unavailable, [null, null]);
});

test("stored embedding parser rejects malformed vectors", () => {
  assert.deepEqual(parseStoredEmbedding("[1,0.5]"), [1, 0.5]);
  assert.equal(parseStoredEmbedding("{broken"), null);
  assert.equal(parseStoredEmbedding("[1,null]"), null);
  assert.equal(parseStoredEmbedding("[]"), null);
});
