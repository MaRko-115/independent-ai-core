const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store"
};

export function applySecurityHeaders(response, request) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("content-security-policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (new URL(request.url).protocol === "https:") {
    headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...headers }
  });
}

export function getAllowedOrigins(env) {
  return (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function applyCors(request, response, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return response;

  const allowedOrigins = getAllowedOrigins(env);
  if (!allowedOrigins.includes(origin)) {
    return jsonResponse(
      { error: { code: "origin_not_allowed", message: "This origin is not allowed." } },
      403,
      { "vary": "Origin" }
    );
  }

  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  headers.set("access-control-allow-headers", "authorization, content-type");
  headers.set("access-control-max-age", "600");
  headers.append("vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export async function readJsonBody(request, maxBytes = 32 * 1024) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { ok: false, response: jsonResponse({
      error: { code: "unsupported_media_type", message: "Content-Type must be application/json." }
    }, 415) };
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > maxBytes) {
    return { ok: false, response: jsonResponse({
      error: { code: "body_too_large", message: "Request body exceeds the allowed size." }
    }, 413) };
  }

  let raw;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, response: jsonResponse({
      error: { code: "invalid_body", message: "Request body could not be read." }
    }, 400) };
  }

  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    return { ok: false, response: jsonResponse({
      error: { code: "body_too_large", message: "Request body exceeds the allowed size." }
    }, 413) };
  }

  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, response: jsonResponse({
      error: { code: "invalid_json", message: "Request body must contain valid JSON." }
    }, 400) };
  }
}
