import { D1Store } from "./d1-store.js";

const REQUIRED_STORE_METHODS = [
  "listMessages", "saveExchange",
  "addMemory", "searchMemories", "deleteMemory",
  "addTextDocument", "searchKnowledge", "listDocuments", "deleteDocument"
];

export function assertStoreAdapter(store) {
  if (!store || typeof store !== "object") throw new TypeError("Storage adapter must be an object");
  const missing = REQUIRED_STORE_METHODS.filter((name) => typeof store[name] !== "function");
  if (missing.length) throw new TypeError(`Storage adapter missing methods: ${missing.join(", ")}`);
  return store;
}

/**
 * Inject STORE for a future self-hosted/local runtime.
 * D1 is currently the only built-in persistent adapter.
 */
export function createStore(env = {}) {
  if (env.STORE !== undefined) return assertStoreAdapter(env.STORE);

  const backend = env.STORAGE_BACKEND ?? (env.DB ? "d1" : "none");
  if (backend === "none") return null;
  if (backend === "d1") {
    if (!env.DB) throw new TypeError("D1 storage selected but DB binding is missing");
    return new D1Store(env.DB, env.OWNER_SCOPE_ID ?? "single-owner", {
      embeddingProvider: env.EMBEDDING_PROVIDER ?? null
    });
  }
  throw new TypeError(`Unsupported storage backend: ${backend}`);
}
