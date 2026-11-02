import { tokenize } from "./retrieval.js";

// Bounded lexical relevance for saved memories. This is not embedding-based semantic search.
export function rankMemoryRows(query, rows, limit = 5) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !Array.isArray(rows)) return [];

  const docs = rows.map((row) => ({
    ...row,
    tags: Array.isArray(row.tags) ? row.tags : [],
    tokens: tokenize(`${row.content ?? ""} ${Array.isArray(row.tags) ? row.tags.join(" ") : ""}`)
  })).filter((row) => row.tokens.length);
  if (!docs.length) return [];

  const averageLength = docs.reduce((sum, row) => sum + row.tokens.length, 0) / docs.length || 1;
  const scored = docs.map((row) => {
    let score = 0;
    for (const term of terms) {
      const frequency = row.tokens.filter((token) => token === term).length;
      if (!frequency) continue;
      const documentFrequency = docs.filter((item) => item.tokens.includes(term)).length;
      const inverseFrequency = Math.log(1 + (docs.length - documentFrequency + 0.5) / (documentFrequency + 0.5));
      const normalizedFrequency = frequency * 2.2 /
        (frequency + 1.2 * (0.25 + 0.75 * row.tokens.length / averageLength));
      score += inverseFrequency * normalizedFrequency;
    }
    const coverage = terms.filter((term) => row.tokens.includes(term)).length / terms.length;
    return { row, score: score + coverage * 0.35 };
  });

  return scored.filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score ||
      String(b.row.updated_at ?? "").localeCompare(String(a.row.updated_at ?? "")))
    .slice(0, Math.min(Math.max(Number(limit) || 5, 1), 20))
    .map(({ row, score }) => ({
      id: row.id,
      content: row.content,
      tags: row.tags,
      created_at: row.created_at,
      updated_at: row.updated_at,
      relevance: Number(score.toFixed(4))
    }));
}
