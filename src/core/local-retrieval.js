const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "what", "when", "where", "how",
  "are", "was", "were", "you", "your", "about", "have", "has", "does", "did",
  "وش", "ايش", "ماذا", "ما", "من", "عن", "في", "على", "الى", "إلى", "هل", "هو", "هي",
  "هذا", "هذه", "ذلك", "تلك", "كيف", "متى", "وين", "ليه", "لماذا", "مع", "لي", "لك"
]);

function queryTerms(message) {
  return [...new Set(
    message.normalize("NFKC").toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []
  )].filter((term) => !STOP_WORDS.has(term)).slice(0, 6);
}

function scoreContent(content, terms) {
  const normalized = content.normalize("NFKC").toLocaleLowerCase();
  return terms.reduce((score, term) => score + (normalized.includes(term) ? 1 : 0), 0);
}

export async function retrieveLocalContext(store, message, { limit = 4 } = {}) {
  if (!store || typeof message !== "string") return null;
  const terms = queryTerms(message);
  if (terms.length === 0) return null;

  const memories = new Map();
  const chunks = new Map();
  for (const term of terms) {
    const [memoryMatches, knowledgeMatches] = await Promise.all([
      store.searchMemories(term, 5),
      store.searchKnowledge(term, 5)
    ]);
    for (const item of memoryMatches) memories.set(item.id, item);
    for (const item of knowledgeMatches) {
      chunks.set(`${item.document_id}:${item.chunk_index}`, item);
    }
  }

  const ranked = [
    ...[...memories.values()].map((item) => ({
      kind: "memory",
      id: item.id,
      title: "ذاكرة محفوظة",
      content: item.content,
      score: scoreContent(item.content, terms)
    })),
    ...[...chunks.values()].map((item) => ({
      kind: "document",
      id: `${item.document_id}:${item.chunk_index}`,
      title: item.title,
      content: item.content,
      score: scoreContent(item.content, terms)
    }))
  ].filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, Math.min(Math.max(limit, 1), 6));

  if (ranked.length === 0) return null;
  return {
    terms,
    sources: ranked.map(({ kind, id, title, content, score }) => ({
      kind, id, title, excerpt: content.slice(0, 700), score
    }))
  };
}

export function formatLocalRetrievalReply(result) {
  const entries = result.sources.map((source, index) =>
    `${index + 1}. [${source.kind === "memory" ? "ذاكرة" : `مستند: ${source.title}`}]\n${source.excerpt}`
  );
  return [
    "وجدت محتوى محلياً يطابق بعض كلمات رسالتك:",
    ...entries,
    "تنبيه: هذا استرجاع نصي حرفي من بياناتك المحفوظة، وليس استدلالاً من نموذج لغوي."
  ].join("\n\n");
}
