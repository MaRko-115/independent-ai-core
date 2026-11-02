import { D1Store } from "./d1-store.js";

/**
 * Selects a storage adapter without coupling API routes to a database vendor.
 * Future local adapters can be added here while preserving the store contract.
 */
export function createStore(env = {}) {
  const backend = env.STORAGE_BACKEND ?? (env.DB ? "d1" : "none");

  if (backend === "none") return null;
  if (backend === "d1") {
    if (!env.DB) throw new TypeError("D1 storage selected but DB binding is missing");
    return new D1Store(env.DB, env.OWNER_SCOPE_ID ?? "single-owner");
  }

  throw new TypeError(`Unsupported storage backend: ${backend}`);
}
