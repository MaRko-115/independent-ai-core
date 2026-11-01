import { ProviderError, validateProviderResult } from "./contracts.js";

export class CloudflareWorkersAIProvider {
  constructor({ binding, model }) {
    this.id = "cloudflare-workers-ai";
    this.label = "Cloudflare Workers AI";
    this.capabilities = ["chat", "text"];
    this.binding = binding;
    this.model = model;
  }

  isAvailable() {
    return Boolean(this.binding && typeof this.binding.run === "function" && this.model);
  }

  async generate({ messages }) {
    if (!this.isAvailable()) {
      throw new ProviderError("Cloudflare Workers AI is not configured.", {
        provider: this.id,
        code: "provider_not_configured",
        retryable: true
      });
    }

    let result;
    try {
      result = await this.binding.run(this.model, { messages });
    } catch {
      throw new ProviderError("Cloudflare Workers AI request failed.", {
        provider: this.id,
        code: "provider_unavailable",
        retryable: true
      });
    }

    const text = result?.response ?? result?.result?.response ?? result?.generated_text;
    return validateProviderResult({
      text,
      model: this.model,
      usage: result?.usage ?? null
    }, this.id);
  }
}
