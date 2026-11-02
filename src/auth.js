import { constantTimeSecretMatches } from "./security.js";

const OWNER_SCOPES = Object.freeze([
  "chat:read",
  "chat:write",
  "memory:read",
  "memory:write",
  "knowledge:read",
  "knowledge:write"
]);

function resolveOwnerId(env) {
  const candidate = env.OWNER_SCOPE_ID ?? env.STORE?.ownerId ?? "single-owner";
  if (typeof candidate !== "string" || !candidate.trim() || candidate.length > 128 ||
      /[\u0000-\u001f\u007f]/.test(candidate)) {
    return null;
  }
  return candidate;
}

/**
 * The current deployment model intentionally supports one owner credential.
 * Identity is derived only from trusted deployment configuration after the
 * bearer secret matches; request headers and payloads never select an owner.
 */
export async function authenticateOwner(request, env = {}) {
  const expected = env.API_BEARER_TOKEN;
  if (typeof expected !== "string" || !expected) {
    return { status: "not_configured", principal: null };
  }

  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!await constantTimeSecretMatches(supplied, expected)) {
    return { status: "denied", principal: null };
  }

  const ownerId = resolveOwnerId(env);
  if (!ownerId) return { status: "invalid_owner_configuration", principal: null };

  const scopes = Object.freeze([...OWNER_SCOPES]);
  const principal = Object.freeze({
    ownerId,
    subject: "configured-owner",
    role: "owner",
    scopes
  });
  return { status: "authorized", principal };
}

export function requiredScopeForRequest(pathname, method) {
  if (pathname === "/v1/chat") return method === "POST" ? "chat:write" : null;
  if (pathname === "/v1/memories" || pathname.startsWith("/v1/memories/")) {
    if (method === "GET") return "memory:read";
    if (method === "POST" || method === "DELETE") return "memory:write";
    return null;
  }
  if (pathname === "/v1/knowledge" || pathname.startsWith("/v1/knowledge/")) {
    if (method === "GET") return "knowledge:read";
    if (method === "POST" || method === "DELETE") return "knowledge:write";
    return null;
  }
  return null;
}

export function hasOwnerScope(principal, requiredScope) {
  return Boolean(
    principal &&
    principal.role === "owner" &&
    typeof requiredScope === "string" &&
    principal.scopes?.includes(requiredScope)
  );
}

export function ownerMatchesStore(principal, store) {
  if (!principal || !store || typeof store.ownerId !== "string") return false;
  return principal.ownerId === store.ownerId;
}
