import test from "node:test";
import assert from "node:assert/strict";
import { constantTimeSecretMatches, createRateLimiter } from "../src/security.js";
import { applySecurityHeaders } from "../src/http.js";
import worker from "../src/index.js";

test("secret comparison accepts only an exact non-empty secret", async () => {
  assert.equal(await constantTimeSecretMatches("correct-secret", "correct-secret"), true);
  assert.equal(await constantTimeSecretMatches("wrong-secret", "correct-secret"), false);
  assert.equal(await constantTimeSecretMatches("", "correct-secret"), false);
  assert.equal(await constantTimeSecretMatches("correct-secret", ""), false);
});

test("rate limiter permits the configured number of requests then blocks", () => {
  let now = 1_000;
  const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2, maxEntries: 4, now: () => now });
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  const blocked = limiter.check("127.0.0.1");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 10);
  now += 10_000;
  assert.equal(limiter.check("127.0.0.1").allowed, true);
});

test("rate limiter isolates keys and bounds the number of tracked clients", () => {
  const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 1, maxEntries: 1, now: () => 1_000 });
  assert.equal(limiter.check("client-a").allowed, true);
  assert.equal(limiter.check("client-b").allowed, false);
});

test("security headers are attached to API responses", async () => {
  const request = new Request("https://core.example/healthz");
  const response = applySecurityHeaders(new Response("ok"), request);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(response.headers.get("content-security-policy"), /default-src 'none'/);
  assert.match(response.headers.get("strict-transport-security"), /max-age=31536000/);
});

test("CORS preflight includes DELETE for protected resource endpoints", async () => {
  const response = await worker.fetch(new Request("https://core.example/v1/memories/item", {
    method: "OPTIONS",
    headers: { origin: "https://app.example" }
  }), { ALLOWED_ORIGINS: "https://app.example" });
  assert.equal(response.status, 204);
  assert.match(response.headers.get("access-control-allow-methods"), /DELETE/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});
