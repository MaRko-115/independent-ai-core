import { ProviderError, validateProviderResult } from "./contracts.js";

function resolveEndpoint(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new ProviderError("OpenAI-compatible provider URL is invalid.", {
      provider: "openai-compatible",
      code: "invalid_provider_config",
      retryable: false
    });
  }

  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new ProviderError("Provider URL must use HTTPS.", {
      provider: "openai-compatible",
      code: "insecure_provider_url",
      retryable: false
    });
  }

  url.pathname = `${url.pathname.replace(/\\/$/, "")}/chat/completions`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

export class OpenAICompatibleProvider {
  constructor({ baseUrl, apiKey, model, fetchImpl = fetch, timeoutMs = 20_000 }) {
    this.id = "openai-compatible";
    this.label = "OpenAI-compatible API";
    this.capabilities = ["chat", "text"];
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.model = model;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  isAvailable() {
    return Boolean(this.baseUrl && this.apiKey && this.model && typeof this.fetchImpl === "function");
  }

  async generate({ messages, temperature }) {
    if (!this.isAvailable()) {
      throw new ProviderError("OpenAI-compatible provider is not configured.", {
        provider: this.id,
        code: "provider_not_configured",
        retryable: true
      });
    }

    const endpoint = resolveEndpoint(this.baseUrl);
    let response;
    try {
      response = await this.fetchImpl(endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          ...(typeof temperature === "number" ? { temperature } : {})
        }),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch {
      throw new ProviderError("OpenAI-compatible provider could not be reached.", {
        provider: this.id,
        code: "provider_unavailable",
        retryable: true
      });
    }

    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      throw new ProviderError(`OpenAI-compatible provider returned HTTP ${response.status}.`, {
        provider: this.id,
        code: "provider_http_error",
        retryable
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ProviderError("OpenAI-compatible provider returned invalid JSON.", {
        provider: this.id,
        code: "invalid_provider_response",
        retryable: true
      });
    }

    const text = payload?.choices?.[0]?.message?.content;
    return validateProviderResult({
      text,
      model: payload?.model ?? this.model,
      usage: payload?.usage ?? null
    }, this.id);
  }
}
