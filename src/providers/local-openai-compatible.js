import { OpenAICompatibleProvider } from "./openai-compatible.js";

export class LocalOpenAICompatibleProvider extends OpenAICompatibleProvider {
  constructor({ baseUrl = "http://127.0.0.1:11434/v1", model, fetchImpl = fetch, timeoutMs = 60_000 }) {
    const url = new URL(baseUrl);
    const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
    if (url.protocol !== "http:" || !localHosts.has(url.hostname)) {
      throw new TypeError("Local model endpoint must use HTTP on loopback only.");
    }
    super({
      baseUrl,
      apiKey: null,
      model,
      fetchImpl,
      timeoutMs,
      allowUnauthenticatedLocal: true
    });
    this.id = "local-openai-compatible";
    this.label = "Local OpenAI-compatible model";
  }
}
