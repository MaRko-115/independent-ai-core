import test from "node:test";
import assert from "node:assert/strict";
import { serveLocalWebUi } from "../src/local/web-ui.js";

test("local web UI serves only the explicit asset allowlist", async () => {
  const page = await serveLocalWebUi(new Request("http://127.0.0.1:8787/"));
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /مركز التحكم/);

  const script = await serveLocalWebUi(new Request("http://127.0.0.1:8787/app.js"));
  assert.equal(script.status, 200);
  assert.match(script.headers.get("content-type"), /javascript/);

  assert.equal(await serveLocalWebUi(new Request("http://127.0.0.1:8787/package.json")), null);
  assert.equal(await serveLocalWebUi(new Request("http://127.0.0.1:8787/%2e%2e%2fpackage.json")), null);
});

test("local web UI sets restrictive browser headers and supports HEAD", async () => {
  const response = await serveLocalWebUi(new Request("http://127.0.0.1:8787/styles.css", { method: "HEAD" }));
  assert.equal(response.status, 200);
  assert.equal(response.body, null);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.match(response.headers.get("content-security-policy"), /script-src 'self'/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("local web UI does not serve assets for unsupported methods", async () => {
  assert.equal(await serveLocalWebUi(new Request("http://127.0.0.1:8787/", { method: "POST" })), null);
});