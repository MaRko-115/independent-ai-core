import { isValidEmbedding } from "./vector-retrieval.js";

export function parseStoredEmbedding(value) {
  if (isValidEmbedding(value)) return value;
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = JSON.parse(value);
    return isValidEmbedding(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function createEmbeddings(provider, texts) {
  if (!Array.isArray(texts)) throw new TypeError("Embedding texts must be an array.");
  if (!provider || typeof provider.embed !== "function") return texts.map(() => null);
  const results = [];
  const batchSize = 32;
  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize);
    try {
      const vectors = await provider.embed(batch);
      if (!Array.isArray(vectors) || vectors.length !== batch.length) {
        results.push(...batch.map(() => null));
        continue;
      }
      results.push(...vectors.map((vector) => isValidEmbedding(vector) ? vector : null));
    } catch {
      // Embeddings are an enhancement; lexical retrieval remains available on failure.
      results.push(...batch.map(() => null));
    }
  }
  return results;
}

export async function createEmbedding(provider, text) {
  return (await createEmbeddings(provider, [text]))[0] ?? null;
}
