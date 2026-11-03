import { ProviderError } from "../providers/contracts.js";

export class NoProviderAvailableError extends Error {
  constructor() {
    super("No configured provider can handle this task.");
    this.name = "NoProviderAvailableError";
    this.code = "no_provider_available";
  }
}

export class TaskRouter {
  constructor(registry) {
    this.registry = registry;
  }

  async run({ task = "chat", messages, preferredProvider, temperature, tools }) {
    const candidates = this.registry.candidates({ task, preferredProvider });
    if (candidates.length === 0) throw new NoProviderAvailableError();

    // Function calling is not supported by every provider. Keep the user's
    // preferred provider first when it supports tools; otherwise try a
    // tool-capable provider before silently falling back to plain chat.
    const hasTools = Array.isArray(tools) && tools.length > 0;
    const orderedCandidates = hasTools
      ? [
          ...candidates.filter((provider) => provider.capabilities?.includes("tools")),
          ...candidates.filter((provider) => !provider.capabilities?.includes("tools"))
        ]
      : candidates;

    const failures = [];
    for (const provider of orderedCandidates) {
      try {
        const providerSupportsTools = provider.capabilities?.includes("tools") === true;
        const result = await provider.generate({
          messages,
          temperature,
          task,
          tools: hasTools && providerSupportsTools ? tools : undefined
        });
        return {
          ...result,
          routing: {
            selected_provider: provider.id,
            attempted_providers: [...failures.map((failure) => failure.provider), provider.id],
            fallback_used: failures.length > 0
          }
        };
      } catch (error) {
        const failure = error instanceof ProviderError
          ? error
          : new ProviderError("Provider failed unexpectedly.", {
              provider: provider.id,
              code: "provider_unexpected_error",
              retryable: true
            });

        failures.push({ provider: provider.id, code: failure.code });
        if (!failure.retryable) throw failure;
      }
    }

    const error = new NoProviderAvailableError();
    error.failures = failures;
    throw error;
  }
}
