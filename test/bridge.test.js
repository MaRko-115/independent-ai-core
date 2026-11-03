import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const makeRequest = (path, options = {}) => new Request(`https://core.example${path}`, options);

test("local bridge accepts an authenticated message and confirms exact receipt", async () => {
  const response = await worker.fetch(makeRequest("/v1/bridge/message", {
    method: "POST",
    headers: { authorization: "Bearer local-token", "content-type": "application/json" },
    body: JSON.stringify({ message: "مرحبا من Master Smart", sender: "master-smart", message_id: "msg-001" })
  }), { API_BEARER_TOKEN: "local-token" });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "received");
  assert.equal(body.service, "independent-ai-core");
  assert.equal(body.message_id, "msg-001");
  assert.equal(body.sender, "master-smart");
  assert.equal(body.message, "مرحبا من Master Smart");
  assert.equal(body.inference, "not_available");
});

test("local bridge rejects missing authentication", async () => {
  const response = await worker.fetch(makeRequest("/v1/bridge/message", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "hello" })
  }), { API_BEARER_TOKEN: "local-token" });
  assert.equal(response.status, 401);
});

test("local bridge rejects empty and oversized messages", async () => {
  const empty = await worker.fetch(makeRequest("/v1/bridge/message", {
    method: "POST",
    headers: { authorization: "Bearer local-token", "content-type": "application/json" },
    body: JSON.stringify({ message: "  " })
  }), { API_BEARER_TOKEN: "local-token" });
  assert.equal(empty.status, 400);
  const oversized = await worker.fetch(makeRequest("/v1/bridge/message", {
    method: "POST",
    headers: { authorization: "Bearer local-token", "content-type": "application/json" },
    body: JSON.stringify({ message: "x".repeat(4001) })
  }), { API_BEARER_TOKEN: "local-token" });
  assert.equal(oversized.status, 400);
});
