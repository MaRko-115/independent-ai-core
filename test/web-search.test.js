import test from "node:test";
import assert from "node:assert/strict";
import { searchWeb, webSearchLimits } from "../src/tools/web-search.js";

test("rejects empty and oversized queries before contacting provider", async () => {
  let called = false;
  const fetchImpl = async () => { called = true; };
  await assert.rejects(searchWeb("  ", { TAVILY_API_KEY: "test" }, fetchImpl), { code: "invalid_search_query" });
  await assert.rejects(searchWeb("x".repeat(webSearchLimits.maxQueryLength + 1), { TAVILY_API_KEY: "test" }, fetchImpl), { code: "invalid_search_query" });
  assert.equal(called, false);
});

test("requires a server-side provider key", async () => {
  await assert.rejects(searchWeb("hello", {}, async () => {}), { code: "search_not_configured" });
});

test("sends bounded search request and filters unsafe result URLs", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          { title: "Good", url: "https://example.com/article", content: "summary", score: 0.8 },
          { title: "Unsafe", url: "http://example.com", content: "not secure", score: 0.4 },
          { title: "Credentials", url: "https://user:pass@example.com", content: "bad", score: 0.2 }
        ]
      })
    };
  };

  const result = await searchWeb("  test query  ", { TAVILY_API_KEY: "secret-test" }, fetchImpl);
  assert.equal(result.provider, "tavily");
  assert.equal(result.result_count, 1);
  assert.equal(result.results[0].url, "https://example.com/article");
  assert.equal(request.url, "https://api.tavily.com/search");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.authorization, "Bearer secret-test");
  const body = JSON.parse(request.options.body);
  assert.equal(body.query, "test query");
  assert.equal(body.max_results, 5);
  assert.equal(body.include_raw_content, false);
  assert.equal(JSON.stringify(result).includes("secret-test"), false);
});

test("maps provider errors to safe error codes", async () => {
  await assert.rejects(
    searchWeb("query", { TAVILY_API_KEY: "key" }, async () => ({ status: 429, ok: false })),
    { code: "search_rate_limited" }
  );
});

test("limits normalized result fields and score range", async () => {
  const result = await searchWeb("q", { TAVILY_API_KEY: "key" }, async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      results: [{
        title: "t".repeat(500),
        url: "https://example.org",
        content: "c".repeat(5000),
        score: 3
      }]
    })
  }));
  assert.equal(result.results[0].title.length, 300);
  assert.equal(result.results[0].content.length, 4000);
  assert.equal(result.results[0].score, 1);
});
