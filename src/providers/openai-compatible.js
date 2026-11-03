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

  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new ProviderError("Provider URL must use HTTPS.", {
      provider: "openai-compatible",
      code: "insecure_provider_url",
      retryable: false
    });
  }

  url.pathname = `${url.pathname.replace(/\/$/, "")}/chat/completions`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

export class OpenAICompatibleProvider {
  constructor({ baseUrl, apiKey, model, fetchImpl = fetch, timeoutMs = 20_000, allowUnauthenticatedLocal = false }) {
    this.id = "openai-compatible";
    this.label = "OpenAI-compatible API";
    // Tool calling is part of the OpenAI-compatible request/response contract.
    // Individual model servers may still reject it; the router can fall back.
    this.capabilities = ["chat", "text", "tools"];
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.model = model;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.allowUnauthenticatedLocal = allowUnauthenticatedLocal;
  }

  isAvailable() {
    const localWithoutKey = this.allowUnauthenticatedLocal && typeof this.baseUrl === "string" &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(this.baseUrl);
    return Boolean(this.baseUrl && (this.apiKey || localWithoutKey) && this.model && typeof this.fetchImpl === "function");
  }

  async generate({ messages, temperature, tools }) {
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
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
          "content-type": "application/json"
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          ...(typeof temperature === "number" ? { temperature } : {}),
          ...(Array.isArray(tools) && tools.length ? { tools, tool_choice: "auto" } : {})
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

    const message = payload?.choices?.[0]?.message;
    const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls.slice(0, 4).map((call) => ({
      id: String(call.id ?? ""),
      type: "function",
      function: {
        name: String(call.function?.name ?? ""),
        arguments: typeof call.function?.arguments === "string" ? call.function.arguments : "{}"
      }
    })) : [];
    return validateProviderResult({
      text: typeof message?.content === "string" ? message.content : "",
      tool_calls: toolCalls,
      model: payload?.model ?? this.model,
      usage: payload?.usage ?? null
    }, this.id);
  }
}
