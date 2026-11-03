import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { SQLiteStore } from "../src/storage/sqlite-store.js";

const makeRequest = (path, options = {}) => new Request(`https://core.example${path}`, options);

test("health endpoint reports capabilities without claiming configured services", async () => {
  const response = await worker.fetch(makeRequest("/healthz"), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.capabilities.model_inference, false);
  assert.equal(body.capabilities.persistent_conversations, false);
  assert.equal(body.capabilities.explicit_memory, false);
  assert.equal(body.capabilities.pdf_text_extraction, false);
  assert.equal(body.capabilities.semantic_embeddings, false);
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

test("memory API works with injected local SQLite storage", async () => {
  const store = new SQLiteStore(":memory:", "api-owner");
  try {
    const created = await worker.fetch(makeRequest("/v1/memories", {
      method: "POST",
      headers: {
        authorization: "Bearer local-token",
        "content-type": "application/json",
        "x-owner-id": "attacker-selected-owner",
        "x-role": "admin"
      },
      body: JSON.stringify({ content: "SQLite memory works", tags: ["local"] })
    }), { API_BEARER_TOKEN: "local-token", STORE: store });
    assert.equal(created.status, 201);
    const memory = (await created.json()).memory;
    const searched = await worker.fetch(makeRequest("/v1/memories?q=SQLite", {
      headers: { authorization: "Bearer local-token" }
    }), { API_BEARER_TOKEN: "local-token", STORE: store });
    assert.equal(searched.status, 200);
    assert.equal((await searched.json()).memories[0].id, memory.id);
    const health = await worker.fetch(makeRequest("/healthz"), { STORE: store });
    const capabilities = (await health.json()).capabilities;
    assert.equal(capabilities.persistent_conversations, true);
    assert.equal(capabilities.explicit_memory, true);
    const audit = store.listAuditEvents(10);
    assert.equal(audit.length, 2);
    assert.ok(audit.every((event) => event.action === "auth.accepted"));
    assert.ok(audit.every((event) => event.metadata.credentialVersion === "active"));
    assert.ok(audit.every((event) => !Object.hasOwn(event.metadata, "authorization")));
  } finally { store.close(); }
});

test("protected routes fail closed when authenticated owner and storage scope differ", async () => {
  const store = new SQLiteStore(":memory:", "storage-owner");
  try {
    const response = await worker.fetch(makeRequest("/v1/memories", {
      headers: { authorization: "Bearer local-token" }
    }), {
      API_BEARER_TOKEN: "local-token",
      OWNER_SCOPE_ID: "different-owner",
      STORE: store
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, "owner_store_mismatch");
  } finally { store.close(); }
});

test("invalid bearer attempts are audited without recording the supplied token", async () => {
  const store = new SQLiteStore(":memory:", "audit-api-owner");
  try {
    const response = await worker.fetch(makeRequest("/v1/memories", {
      headers: { authorization: "Bearer do-not-store-this-secret" }
    }), { API_BEARER_TOKEN: "expected-secret", STORE: store });
    assert.equal(response.status, 401);
    const [event] = store.listAuditEvents(10);
    assert.equal(event.action, "auth.denied");
    assert.equal(event.outcome, "denied");
    assert.equal(event.actor_id, "anonymous");
    assert.equal(event.metadata.reasonCode, "invalid_bearer");
    assert.equal(JSON.stringify(event).includes("do-not-store-this-secret"), false);
  } finally { store.close(); }
});

test("failed bearer authentication is throttled per trusted client address", async () => {
  const store = new SQLiteStore(":memory:", "rate-limit-owner");
  try {
    const send = () => worker.fetch(makeRequest("/v1/memories", {
      headers: {
        authorization: "Bearer wrong",
        "cf-connecting-ip": "198.51.100.240"
      }
    }), { API_BEARER_TOKEN: "expected-secret", STORE: store });
    for (let attempt = 0; attempt < 10; attempt += 1) {
      assert.equal((await send()).status, 401);
    }
    const blocked = await send();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) >= 1);
    assert.equal(store.listAuditEvents(100).length, 10);
  } finally { store.close(); }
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

test("knowledge upload rejects unsupported binary MIME types", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "application/octet-stream" },
    body: "binary"
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error.code, "unsupported_media_type");
});

test("PDF upload is explicitly disabled unless the runtime is opted in", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "application/pdf" },
    body: "%PDF-1.4"
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "pdf_ingestion_disabled");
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

test("knowledge upload validates empty text before checking storage", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "text/plain" },
    body: "   "
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "empty_document");
});

test("knowledge upload rejects oversized bodies before checking storage", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "text/plain" },
    body: "x".repeat(100001)
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error.code, "body_too_large");
});

test("knowledge upload rejects malformed UTF-8 before checking storage", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "text/plain" },
    body: new Uint8Array([0xff, 0xfe])
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "invalid_text_encoding");
});

test("valid text uploads report missing storage explicitly", async () => {
  const response = await worker.fetch(makeRequest("/v1/knowledge/upload?title=sample", {
    method: "POST",
    headers: { authorization: "Bearer correct-token", "content-type": "text/plain" },
    body: "valid text"
  }), { API_BEARER_TOKEN: "correct-token" });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "storage_not_configured");
});

test("health endpoint reports an injected embedding provider without claiming it is live", async () => {
  const store = new SQLiteStore(":memory:", "embedding-health-owner", {
    embeddingProvider: { model: "health-test-v1", async embed(texts) { return texts.map(() => [1, 0]); } }
  });
  try {
    const response = await worker.fetch(makeRequest("/healthz"), { STORE: store });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.capabilities.semantic_embeddings, true);
  } finally {
    store.close();
  }
});
