export class ModelRegistry {
  constructor() {
    this.providers = new Map();
  }

  register(provider) {
    if (!provider || typeof provider.id !== "string" || !provider.id.trim()) {
      throw new TypeError("Provider must have a non-empty id.");
    }
    if (typeof provider.generate !== "function") {
      throw new TypeError("Provider must implement generate().");
    }
    if (this.providers.has(provider.id)) {
      throw new Error(`Provider already registered: ${provider.id}`);
    }

    this.providers.set(provider.id, provider);
    return this;
  }

  get(providerId) {
    return this.providers.get(providerId) ?? null;
  }

  list() {
    return [...this.providers.values()].map((provider) => ({
      id: provider.id,
      label: provider.label ?? provider.id,
      capabilities: Array.isArray(provider.capabilities) ? [...provider.capabilities] : []
    }));
  }

  candidates({ task = "chat", preferredProvider } = {}) {
    const all = [...this.providers.values()].filter((provider) =>
      Array.isArray(provider.capabilities) && provider.capabilities.includes(task) &&
      (typeof provider.isAvailable !== "function" || provider.isAvailable())
    );

    if (!preferredProvider) return all;
    const preferred = all.find((provider) => provider.id === preferredProvider);
    return preferred ? [preferred, ...all.filter((provider) => provider.id !== preferredProvider)] : all;
  }
}
