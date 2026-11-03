/**
 * Vector retrieval primitives for embedding-backed memory and knowledge search.
 * This module intentionally does not generate embeddings or persist vectors.
 * Callers provide vectors from a trusted embedding provider and owner-scoped rows.
 */

export function isValidEmbedding(value) {
  return Array.isArray(value) && value.length > 0 && value.length <= 8192 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item));
}

const validVector = isValidEmbedding;

export function cosineSimilarity(left, right) {
  if (!validVector(left) || !validVector(right) || left.length !== right.length) {
    return 0;
  }
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let i = 0; i < left.length; i += 1) {
    dot += left[i] * right[i];
    leftNorm += left[i] * left[i];
    rightNorm += right[i] * right[i];
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

/**
 * Rank already-authorized rows by cosine similarity.
 * The caller MUST apply ownership/permission filters before passing rows.
 */
export function rankVectorRows(queryEmbedding, rows, {
  embeddingKey = "embedding",
  limit = 5,
  minScore = 0
} = {}) {
  if (!validVector(queryEmbedding) || !Array.isArray(rows)) return [];
  const cap = Math.min(Math.max(Number(limit) || 5, 1), 20);
  const threshold = Number.isFinite(minScore) ? minScore : 0;

  return rows.map((row, index) => ({
    row,
    index,
    score: cosineSimilarity(queryEmbedding, row?.[embeddingKey])
  }))
    .filter(({ score }) => score > 0 && score >= threshold)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, cap)
    .map(({ row, score }) => {
      const { [embeddingKey]: _embedding, embedding_json: _storedEmbedding, ...safeRow } = row;
      return {
        ...safeRow,
        relevance: Number(score.toFixed(6))
      };
    });
}
