const SEARCH_ENDPOINT = "https://api.tavily.com/search";
const MAX_QUERY_LENGTH = 400;
const MAX_RESULTS = 5;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESULT_TEXT_LENGTH = 4_000;

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeResults(payload, query) {
  if (!payload || !Array.isArray(payload.results)) {
    throw new Error("Search provider returned an invalid response.");
  }

  const results = payload.results.slice(0, MAX_RESULTS).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const url = safeHttpsUrl(item.url);
    if (!url) return [];
    const title = typeof item.title === "string" ? item.title.slice(0, 300) : "";
    const content = typeof item.content === "string"
      ? item.content.slice(0, MAX_RESULT_TEXT_LENGTH)
      : "";
    const score = Number.isFinite(item.score) ? Math.max(0, Math.min(1, item.score)) : null;
    return [{ title, url, content, score }];
  });

  return {
    query,
    provider: "tavily",
    results,
    result_count: results.length
  };
}

/**
 * Bounded Tavily adapter. The provider key is read only from server-side env;
 * it is never returned to callers or persisted in the repository.
 */
export async function searchWeb(query, env = {}, fetchImpl = globalThis.fetch) {
  if (typeof query !== "string" || !query.trim() || query.length > MAX_QUERY_LENGTH) {
    const error = new TypeError(`query must be a non-empty string of at most ${MAX_QUERY_LENGTH} characters.`);
    error.code = "invalid_search_query";
    throw error;
  }
  const apiKey = env.TAVILY_API_KEY;
  if (typeof apiKey !== "string" || !apiKey.trim()) {
    const error = new Error("Web search is not configured. Set TAVILY_API_KEY on the server.");
    error.code = "search_not_configured";
    throw error;
  }
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");

  let response;
  try {
    response = await fetchImpl(SEARCH_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        query: query.trim(),
        max_results: MAX_RESULTS,
        search_depth: "basic",
        include_answer: false,
        include_raw_content: false,
        include_images: false
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (cause) {
    const error = new Error("The web search provider could not be reached.");
    error.code = cause?.name === "TimeoutError" || cause?.name === "AbortError"
      ? "search_timeout"
      : "search_unavailable";
    throw error;
  }

  if (response.status === 401 || response.status === 403) {
    const error = new Error("The web search provider rejected its server-side API key.");
    error.code = "search_provider_auth_failed";
    throw error;
  }
  if (response.status === 429) {
    const error = new Error("The web search provider quota or rate limit was reached.");
    error.code = "search_rate_limited";
    throw error;
  }
  if (!response.ok) {
    const error = new Error("The web search provider returned an error.");
    error.code = "search_provider_error";
    throw error;
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    const error = new Error("The web search provider returned invalid JSON.");
    error.code = "search_invalid_response";
    throw error;
  }
  return normalizeResults(payload, query.trim());
}

export const webSearchLimits = Object.freeze({
  maxQueryLength: MAX_QUERY_LENGTH,
  maxResults: MAX_RESULTS,
  timeoutMs: REQUEST_TIMEOUT_MS
});
