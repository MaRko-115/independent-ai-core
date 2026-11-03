import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { SQLiteStore } from "../src/storage/sqlite-store.js";

const request = (path, options = {}) => new Request("https://core.example" + path, options);
const capsuleInput = (privacy, marker) => ({
  sourceUrl: "https://evidence.example.test/" + marker,
  retrievedAt: "2026-11-03T10:00:00Z",
  contentSha256: marker.repeat(64),
  title: "Evidence " + marker,
  claims: [{ text: "A source-backed claim" }],
  privacy,
  trust: "unverified"
});
const envFor = (store) => ({ API_BEARER_TOKEN: "phone-client-test-token", STORE: store });

test("evidence list defaults to public capsules only", async () => {
  const store = new SQLiteStore(":memory:", "phone-owner");
  try {
    store.addEvidenceCapsule(capsuleInput("public", "a"));
    store.addEvidenceCapsule(capsuleInput("owner-private", "b"));
    store.addEvidenceCapsule(capsuleInput("sensitive", "c"));
    const response = await worker.fetch(request("/v1/evidence", {
      headers: { authorization: "Bearer phone-client-test-token" }
    }), envFor(store));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.privacy, "public");
    assert.equal(body.capsules.length, 1);
    assert.equal(body.capsules[0].capsule.privacy, "public");
  } finally { store.close(); }
});

test("private and sensitive capsules require an explicit privacy query", async () => {
  const store = new SQLiteStore(":memory:", "phone-owner");
  try {
    const privateItem = store.addEvidenceCapsule(capsuleInput("owner-private", "d"));
    const sensitiveItem = store.addEvidenceCapsule(capsuleInput("sensitive", "e"));
    const privateResponse = await worker.fetch(request("/v1/evidence?privacy=owner-private", {
      headers: { authorization: "Bearer phone-client-test-token" }
    }), envFor(store));
    const sensitiveResponse = await worker.fetch(request("/v1/evidence?privacy=sensitive", {
      headers: { authorization: "Bearer phone-client-test-token" }
    }), envFor(store));
    assert.equal((await privateResponse.json()).capsules[0].id, privateItem.id);
    assert.equal((await sensitiveResponse.json()).capsules[0].id, sensitiveItem.id);
  } finally { store.close(); }
});

test("single capsule reads enforce the same explicit privacy boundary", async () => {
  const store = new SQLiteStore(":memory:", "phone-owner");
  try {
    const privateItem = store.addEvidenceCapsule(capsuleInput("owner-private", "f"));
    const hidden = await worker.fetch(request("/v1/evidence/" + privateItem.id, {
      headers: { authorization: "Bearer phone-client-test-token" }
    }), envFor(store));
    const visible = await worker.fetch(request("/v1/evidence/" + privateItem.id + "?privacy=owner-private", {
      headers: { authorization: "Bearer phone-client-test-token" }
    }), envFor(store));
    assert.equal(hidden.status, 404);
    assert.equal(visible.status, 200);
    assert.equal((await visible.json()).capsule.privacy, "owner-private");
  } finally { store.close(); }
});

test("evidence endpoint is authenticated and read-only", async () => {
  const store = new SQLiteStore(":memory:", "phone-owner");
  try {
    const unauthenticated = await worker.fetch(request("/v1/evidence"), envFor(store));
    assert.equal(unauthenticated.status, 401);
    const writeAttempt = await worker.fetch(request("/v1/evidence", {
      method: "POST",
      headers: {
        authorization: "Bearer phone-client-test-token",
        "content-type": "application/json"
      },
      body: JSON.stringify({ capsule: "not-accepted" })
    }), envFor(store));
    assert.equal(writeAttempt.status, 405);
    assert.equal((await writeAttempt.json()).error.code, "method_not_allowed");
  } finally { store.close(); }
});

test("evidence list validates privacy and bounded page size", async () => {
  const store = new SQLiteStore(":memory:", "phone-owner");
  try {
    for (const path of ["/v1/evidence?privacy=all", "/v1/evidence?limit=101", "/v1/evidence?limit=0"]) {
      const response = await worker.fetch(request(path, {
        headers: { authorization: "Bearer phone-client-test-token" }
      }), envFor(store));
      assert.equal(response.status, 400);
    }
  } finally { store.close(); }
});

test("evidence API cannot cross owner storage boundaries", async () => {
  const store = new SQLiteStore(":memory:", "storage-owner");
  try {
    const response = await worker.fetch(request("/v1/evidence", {
      headers: { authorization: "Bearer phone-client-test-token" }
    }), {
      API_BEARER_TOKEN: "phone-client-test-token",
      OWNER_SCOPE_ID: "different-owner",
      STORE: store
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, "owner_store_mismatch");
  } finally { store.close(); }
});
