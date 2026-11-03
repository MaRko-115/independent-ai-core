import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { SQLiteStore } from "../src/storage/sqlite-store.js";

const request = (body) => new Request("https://core.example/v1/chat", {
  method: "POST",
  headers: { "content-type": "application/json", authorization: "Bearer local-token" },
  body: JSON.stringify(body)
});

test("chat returns matching local memory without requiring an AI provider", async () => {
  const store = new SQLiteStore(":memory:", "retrieval-owner");
  try {
    await store.addMemory("مشروع Master Smart يعتمد على تخزين محلي وخصوصية المستخدم.");
    const response = await worker.fetch(request({ message: "ما الذي تعرفه عن Master Smart؟" }), {
      API_BEARER_TOKEN: "local-token",
      STORE: store
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.provider, "local-retrieval");
    assert.equal(body.model, "literal-search-v1");
    assert.equal(body.persistence, "saved");
    assert.match(body.reply, /تخزين محلي/);
    assert.equal(body.sources.length, 1);
  } finally {
    store.close();
  }
});

test("chat returns matching document excerpts as local sources", async () => {
  const store = new SQLiteStore(":memory:", "document-owner");
  try {
    await store.addTextDocument({
      title: "دليل الأمان",
      text: "يجب حفظ مفاتيح API خارج المستودع وعدم تضمينها في التطبيق."
    });
    const response = await worker.fetch(request({ message: "أخبرني عن مفاتيح API" }), {
      API_BEARER_TOKEN: "local-token",
      STORE: store
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.provider, "local-retrieval");
    assert.equal(body.sources[0].title, "دليل الأمان");
    assert.match(body.reply, /خارج المستودع/);
  } finally {
    store.close();
  }
});

test("chat does not claim local inference when no local match or provider exists", async () => {
  const store = new SQLiteStore(":memory:", "empty-owner");
  try {
    const response = await worker.fetch(request({ message: "اكتب قصيدة عن المجرات" }), {
      API_BEARER_TOKEN: "local-token",
      STORE: store
    });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error.code, "no_provider_available");
  } finally {
    store.close();
  }
});
