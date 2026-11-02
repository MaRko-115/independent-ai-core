const ACTIONS = new Set([
  "auth.accepted", "auth.denied", "auth.scope_denied", "auth.owner_mismatch",
  "chat.request", "memory.read", "memory.write", "knowledge.read", "knowledge.write"
]);
const RESOURCES = new Set(["api", "chat", "memories", "knowledge"]);
const OUTCOMES = new Set(["accepted", "denied", "error"]);
const METHODS = new Set(["GET", "POST", "DELETE"]);
const ROUTES = new Set(["/v1/chat", "/v1/memories", "/v1/knowledge"]);
const CREDENTIAL_VERSIONS = new Set(["active", "previous", "none"]);
const REASONS = new Set(["invalid_bearer", "scope_denied", "owner_store_mismatch", "not_configured", "invalid_owner_configuration"]);

export function validateAuditEvent({
  actorId = "anonymous", action, resource, outcome, metadata = {}, now = new Date().toISOString()
} = {}) {
  if (!["owner", "anonymous", "system"].includes(actorId) ||
      !ACTIONS.has(action) || !RESOURCES.has(resource) || !OUTCOMES.has(outcome) ||
      typeof now !== "string" || !Number.isFinite(Date.parse(now)) ||
      !metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new TypeError("Invalid audit event.");
  }

  const allowedKeys = new Set(["method", "route", "credentialVersion", "reasonCode", "requestId"]);
  if (Object.keys(metadata).some((key) => !allowedKeys.has(key))) {
    throw new TypeError("Audit metadata contains an unsupported field.");
  }
  if (!METHODS.has(metadata.method)) throw new TypeError("Invalid audit event: method is required and must be supported.");
  if (!ROUTES.has(metadata.route)) throw new TypeError("Invalid audit event: route is required and must be supported.");
  if (metadata.credentialVersion !== undefined && !CREDENTIAL_VERSIONS.has(metadata.credentialVersion)) {
    throw new TypeError("Invalid audit credential version.");
  }
  if (metadata.reasonCode !== undefined && !REASONS.has(metadata.reasonCode)) throw new TypeError("Invalid audit reason.");
  if (metadata.requestId !== undefined &&
      (typeof metadata.requestId !== "string" || !/^[a-zA-Z0-9._-]{1,80}$/.test(metadata.requestId))) {
    throw new TypeError("Invalid audit request id.");
  }
  const normalized = Object.freeze({ ...metadata });
  if (JSON.stringify(normalized).length > 500) throw new RangeError("Audit metadata is too large.");
  return Object.freeze({
    actorId, action, resource, outcome, metadata: normalized, now
  });
}

export async function writeAuditEvent(store, event) {
  if (!store || typeof store.recordAuditEvent !== "function") return false;
  try {
    await store.recordAuditEvent(event);
    return true;
  } catch {
    // Audit failures must not leak internals or turn a credential into a log entry.
    return false;
  }
}
