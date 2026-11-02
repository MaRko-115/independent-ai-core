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
  assert.equal(requiredScopeForRequest("/v1/memories", "PUT"), null);
  assert.equal(requiredScopeForRequest("/healthz", "GET"), null);
});

test("missing or malformed trusted owner configuration fails closed", async () => {
  assert.equal((await authenticateOwner(request("Bearer x"), {})).status, "not_configured");
  assert.equal((await authenticateOwner(request("Bearer x"), {
    API_BEARER_TOKEN: "x",
    OWNER_SCOPE_ID: "bad\u0000owner"
  })).status, "invalid_owner_configuration");
});
