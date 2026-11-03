import test from "node:test";
import assert from "node:assert/strict";
import { authenticateOwner, hasOwnerScope, ownerMatchesStore, requiredScopeForRequest } from "../src/auth.js";

const request = (authorization, extraHeaders = {}) => new Request("https://core.example/v1/memories", {
  headers: {
    ...(authorization === undefined ? {} : { authorization }),
    ...extraHeaders
  }
});

test("owner principal is created only after exact bearer authentication", async () => {
  const env = { API_BEARER_TOKEN: "owner-secret-long-value", OWNER_SCOPE_ID: "primary-owner" };
  const denied = await authenticateOwner(request("Bearer wrong"), env);
  assert.equal(denied.status, "denied");
  assert.equal(denied.principal, null);

  const result = await authenticateOwner(request("Bearer owner-secret-long-value"), env);
  assert.equal(result.status, "authorized");
  assert.equal(result.principal.ownerId, "primary-owner");
  assert.equal(result.principal.subject, "configured-owner");
  assert.equal(result.principal.role, "owner");
  assert.equal(Object.isFrozen(result.principal), true);
  assert.equal(Object.isFrozen(result.principal.scopes), true);
});

test("owner identity cannot be selected by request headers or payload", async () => {
  const result = await authenticateOwner(
    request("Bearer owner-secret", { "x-owner-id": "attacker-owner", "x-role": "admin" }),
    { API_BEARER_TOKEN: "owner-secret", OWNER_SCOPE_ID: "trusted-owner" }
  );
  assert.equal(result.principal.ownerId, "trusted-owner");
  assert.equal(result.principal.role, "owner");
});

test("owner scopes are explicit and store binding must match", async () => {
  const result = await authenticateOwner(request("Bearer owner-secret"), {
    API_BEARER_TOKEN: "owner-secret",
    OWNER_SCOPE_ID: "owner-a"
  });
  assert.equal(hasOwnerScope(result.principal, "memory:read"), true);
  assert.equal(hasOwnerScope(result.principal, "admin:root"), false);
  assert.equal(ownerMatchesStore(result.principal, { ownerId: "owner-a" }), true);
  assert.equal(ownerMatchesStore(result.principal, { ownerId: "owner-b" }), false);
  assert.equal(ownerMatchesStore(result.principal, {}), false);
});

test("protected API methods map to distinct read and write scopes", () => {
  assert.equal(requiredScopeForRequest("/v1/chat", "POST"), "chat:write");
  assert.equal(requiredScopeForRequest("/v1/memories", "GET"), "memory:read");
  assert.equal(requiredScopeForRequest("/v1/memories/123", "DELETE"), "memory:write");
  assert.equal(requiredScopeForRequest("/v1/knowledge", "GET"), "knowledge:read");
  assert.equal(requiredScopeForRequest("/v1/knowledge/upload", "POST"), "knowledge:write");
  assert.equal(requiredScopeForRequest("/v1/evidence", "GET"), "evidence:read");
  assert.equal(requiredScopeForRequest("/v1/evidence/123", "GET"), "evidence:read");
  assert.equal(requiredScopeForRequest("/v1/evidence", "POST"), null);
  assert.equal(requiredScopeForRequest("/v1/memories", "PUT"), null);
  assert.equal(requiredScopeForRequest("/healthz", "GET"), null);
});

test("previous bearer credential is accepted only during a bounded rotation window", async () => {
  const now = Date.parse("2026-11-02T10:00:00.000Z");
  const env = {
    API_BEARER_TOKEN: "new-active-secret",
    API_BEARER_TOKEN_PREVIOUS: "old-previous-secret",
    API_BEARER_TOKEN_PREVIOUS_UNTIL: "2026-11-02T11:00:00.000Z",
    OWNER_SCOPE_ID: "rotation-owner"
  };
  const previous = await authenticateOwner(request("Bearer old-previous-secret"), env, now);
  assert.equal(previous.status, "authorized");
  assert.equal(previous.credentialVersion, "previous");

  const active = await authenticateOwner(request("Bearer new-active-secret"), env, now);
  assert.equal(active.status, "authorized");
  assert.equal(active.credentialVersion, "active");

  const expired = await authenticateOwner(request("Bearer old-previous-secret"), {
    ...env, API_BEARER_TOKEN_PREVIOUS_UNTIL: "2026-11-02T09:59:59.000Z"
  }, now);
  assert.equal(expired.status, "denied");

  const excessiveGrace = await authenticateOwner(request("Bearer old-previous-secret"), {
    ...env, API_BEARER_TOKEN_PREVIOUS_UNTIL: "2026-11-04T10:00:00.000Z"
  }, now);
  assert.equal(excessiveGrace.status, "denied");
});

test("malformed previous-token expiry never enables the previous credential", async () => {
  const result = await authenticateOwner(request("Bearer old-secret"), {
    API_BEARER_TOKEN: "new-secret",
    API_BEARER_TOKEN_PREVIOUS: "old-secret",
    API_BEARER_TOKEN_PREVIOUS_UNTIL: "not-a-date"
  }, Date.parse("2026-11-02T10:00:00.000Z"));
  assert.equal(result.status, "denied");
});

test("missing or malformed trusted owner configuration fails closed", async () => {
  assert.equal((await authenticateOwner(request("Bearer x"), {})).status, "not_configured");
  assert.equal((await authenticateOwner(request("Bearer x"), {
    API_BEARER_TOKEN: "x",
    OWNER_SCOPE_ID: "bad\u0000owner"
  })).status, "invalid_owner_configuration");
});
