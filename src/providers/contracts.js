export class ProviderError extends Error {
  constructor(message, { provider, code = "provider_error", retryable = false } = {}) {
    super(message);
    this.name = "ProviderError";
    this.provider = provider ?? "unknown";
    this.code = code;
    this.retryable = retryable;
  }
}

export function validateProviderResult(result, provider) {
  if (!result || typeof result.text !== "string" || result.text.trim() === "") {
    throw new ProviderError("Provider returned an empty or invalid response.", {
      provider,
      code: "invalid_provider_response",
      retryable: true
    });
  }

  return {
    text: result.text,
    provider,
    model: typeof result.model === "string" ? result.model : "unknown",
    usage: result.usage ?? null
  };
}
