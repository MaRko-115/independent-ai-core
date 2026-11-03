/**
 * Local Ollama embedding adapter.
 * Sends text only to a loopback endpoint; never accepts a remote URL.
 * Ollama /api/embed returns { embeddings: number[][] }.
 */
export class OllamaEmbeddingProvider {
  constructor({
    baseUrl = "http://127.0.0.1:11434",
    model,
    fetchImpl = fetch,
    timeoutMs = 30_000
  } = {}) {
    if (!model || typeof model !== "string") {
      throw new TypeError("An embedding model name is required.");
    }
    const url = new URL(baseUrl);
    const allowedHosts = new Set(["localhost", "127.0.0.1", "::1"]);
    if (url.protocol !== "http:" || !allowedHosts.has(url.hostname) ||
        url.username || url.password || url.search || url.hash) {
      throw new TypeError("Embedding endpoint must use HTTP on loopback only.");
    }
    if (typeof fetchImpl !== "function") throw new TypeError("fetch implementation required.");
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
      throw new RangeError("timeoutMs must be between 1 and 120000.");
    }
    this.baseUrl = url.origin;
    this.model = model;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.id = "ollama-embeddings";
  }

  async embed(input) {
    const texts = Array.isArray(input) ? input : [input];
    if (!texts.length || texts.length > 64 ||
        texts.some((text) => typeof text !== "string" || !text.trim() || text.length > 20_000)) {
      throw new TypeError("Embedding input must contain 1–64 non-empty strings (max 20000 chars each).");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/embed`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: this.model, input: texts }),
        signal: controller.signal
      });
      if (!response.ok) {
        throw new Error(`Local embedding server returned HTTP ${response.status}.`);
      }
      const payload = await response.json();
      const embeddings = payload?.embeddings;
      if (!Array.isArray(embeddings) || embeddings.length !== texts.length ||
          embeddings.some((vector) => !Array.isArray(vector) || !vector.length ||
            vector.some((value) => typeof value !== "number" || !Number.isFinite(value)))) {
        throw new Error("Local embedding server returned an invalid embedding response.");
      }
      const dimensions = embeddings[0].length;
      if (embeddings.some((vector) => vector.length !== dimensions)) {
        throw new Error("Local embedding vectors have inconsistent dimensions.");
      }
      return Array.isArray(input) ? embeddings : embeddings[0];
    } finally {
      clearTimeout(timeout);
    }
  }
}
