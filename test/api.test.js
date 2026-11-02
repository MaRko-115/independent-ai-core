import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const makeRequest = (path, options = {}) => new Request(`https://core.example${path}`, options);

test("health endpoint reports capabilities without claiming configured services", async () => {
  const response = await worker.fetch(makeRequest("/healthz"), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.capabilities.model_inference, false);
  assert.equal(body.capabilities.persistent_conversations, false);
  assert.equal(body.capabilities.explicit_memory, false);
});

test("chat endpoint remains disabled until an API secret is configured", async () => {
  const response = await worker.fetch(makeRequest("/v1/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "Hello" })
  }), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "authentication_not_configured");
});

test("chat endpoint rejects invalid bearer tokens", async () => {
  const response = await worker.fetch(makeRequest("/v1/chat", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer wrong" },
    body: JSON.stringify({ message: "Hello" })
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 401);
});

test("chat endpoint validates payload after authentication", async () => {
  const response = await worker.fetch(makeRequest("/v1/chat", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer correct-token" },
    body: JSON.stringify({ message: "   " })
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "invalid_request");
});

test("memory endpoints require configured D1 storage", async () => {
  const response = await worker.fetch(makeRequest("/v1/memories", {
    headers: { authorization: "Bearer correct-token" }
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "storage_not_configured");
});

test("memory endpoints require authentication", async () => {
  const response = await worker.fetch(makeRequest("/v1/memories?q=project"), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "authentication_not_configured");
});

test("unknown paths return a structured 404", async () => {
  const response = await worker.fetch(makeRequest("/missing"), {});
  assert.equal(response.status, 404);
});

test("unlisted browser origins are rejected", async () => {
  const response = await worker.fetch(makeRequest("/healthz", {
    headers: { origin: "https://untrusted.example" }
  }), { ALLOWED_ORIGINS: "https://app.example" });
  assert.equal(response.status, 403);
});

test("knowledge raw upload rejects PDF and binary MIME types", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "application/pdf" },
    body: "%PDF-1.7"
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error.code, "unsupported_media_type");
});


test("knowledge upload requires a title before storage access", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "text/plain" },
    body: "sample text"
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "invalid_document_title");
});
