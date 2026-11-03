const STOP_WORDS = new Set([
  "the","and","for","with","that","this","from","are","was","were","you","your","have","has","had","what","when","where","how","why","who",
  "من","في","على","إلى","الى","عن","مع","هذا","هذه","ذلك","تلك","هو","هي","كان","كانت","ما","ماذا","كيف","لماذا","هل","يا","ثم","أو","و","ب","ل"
]);

export function normalizeArabic(value) {
  return String(value ?? "")
    .toLocaleLowerCase("und")
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ـ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function tokenize(value) {
  return normalizeArabic(value).split(/\s+/u)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function rankKnowledgeChunks(query, rows, limit = 8) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !Array.isArray(rows)) return [];
  const docs = rows.map((row) => ({
    ...row,
    tokens: tokenize(`${row.title ?? ""} ${row.content ?? ""}`)
  })).filter((row) => row.tokens.length);
  if (!docs.length) return [];
  const avgLength = docs.reduce((sum, row) => sum + row.tokens.length, 0) / docs.length || 1;
  const documentFrequency = new Map(terms.map((term) => [
    term, docs.reduce((count, row) => count + (row.tokens.includes(term) ? 1 : 0), 0)
  ]));
  const scored = docs.map((row) => {
    let score = 0;
    for (const term of terms) {
      const frequency = row.tokens.filter((token) => token === term).length;
      if (!frequency) continue;
      const df = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      const lengthNorm = frequency * 2.2 /
        (frequency + 1.2 * (0.25 + 0.75 * row.tokens.length / avgLength));
      score += idf * lengthNorm;
      if (tokenize(row.title ?? "").includes(term)) score += 0.8;
    }
    const coverage = terms.filter((term) => row.tokens.includes(term)).length / terms.length;
    return { row, score: score + coverage * 0.35 };
  });
  return scored.filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || (a.row.chunk_index ?? 0) - (b.row.chunk_index ?? 0))
    .slice(0, Math.min(Math.max(Number(limit) || 8, 1), 12))
    .map(({ row, score }) => ({
      document_id: row.document_id,
      title: row.title,
      chunk_index: row.chunk_index,
      content: row.content,
      relevance: Number(score.toFixed(4))
    }));
}
