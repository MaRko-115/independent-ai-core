import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("chat can answer a recognized greeting locally with no external provider", async () => {
  const response = await worker.fetch(new Request("https://core.example/v1/chat", {
    method: "POST",
    headers: {
      authorization: "Bearer local-test-token",
      "content-type": "application/json"
    },
    body: JSON.stringify({ message: "السلام عليكم" })
  }), { API_BEARER_TOKEN: "local-test-token" });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.provider, "local-intent");
  assert.equal(body.model, "rules-v0.1");
  assert.match(body.reply, /النواة المحلية/);
  assert.equal(body.routing.fallback_used, false);
});
