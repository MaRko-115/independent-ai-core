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
  const hasText = typeof result?.text === "string" && result.text.trim() !== "";
  const hasToolCalls = Array.isArray(result?.tool_calls) && result.tool_calls.length > 0;
  if (!result || (!hasText && !hasToolCalls) || (result.tool_calls !== undefined && !Array.isArray(result.tool_calls))) {
    throw new ProviderError("Provider returned an empty or invalid response.", {
      provider,
      code: "invalid_provider_response",
      retryable: true
    });
  }

  return {
    text: hasText ? result.text : "",
    tool_calls: hasToolCalls ? result.tool_calls.slice(0, 4) : [],
    provider,
    model: typeof result.model === "string" ? result.model : "unknown",
    usage: result.usage ?? null
  };
}
