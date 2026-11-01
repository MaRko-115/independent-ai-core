import { applyCors, jsonResponse, readJsonBody } from "./http.js";

const MAX_MESSAGE_LENGTH = 12_000;

function isAuthorized(request, env) {
  const expected = env.API_BEARER_TOKEN;
  if (!expected) return "not_configured";

  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";

  return supplied && supplied === expected ? "authorized" : "denied";
}

function validateChatPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "The request body must be a JSON object.";
  }

  if (typeof value.message !== "string" || value.message.trim().length === 0) {
    return "The message field is required and must be a non-empty string.";
  }

  if (value.message.length > MAX_MESSAGE_LENGTH) {
    return `The message must not exceed ${MAX_MESSAGE_LENGTH} characters.`;
  }

  if (value.conversation_id !== undefined &&
      (typeof value.conversation_id !== "string" || value.conversation_id.length > 128)) {
    return "conversation_id must be a string of at most 128 characters.";
  }

  return null;
}

async function route(request, env) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  if (url.pathname === "/healthz" && request.method === "GET") {
    return jsonResponse({
      status: "ok",
      service: "independent-ai-core",
      phase: "foundation",
      capabilities: {
        request_validation: true,
        model_inference: false,
        persistent_memory: false,
        tools: false
      }
    });
  }

  if (url.pathname === "/v1/chat") {
    if (request.method !== "POST") {
      return jsonResponse(
        { error: { code: "method_not_allowed", message: "Use POST for this endpoint." } },
        405,
        { allow: "POST, OPTIONS" }
      );
    }

    const auth = isAuthorized(request, env);
    if (auth === "not_configured") {
      return jsonResponse({
        error: { code: "authentication_not_configured", message: "The API is not enabled until its bearer secret is configured." }
      }, 503);
    }
    if (auth !== "authorized") {
      return jsonResponse({
        error: { code: "unauthorized", message: "A valid bearer token is required." }
      }, 401);
    }

    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;

    const validationError = validateChatPayload(parsed.value);
    if (validationError) {
      return jsonResponse({
        error: { code: "invalid_request", message: validationError }
      }, 400);
    }

    return jsonResponse({
      error: {
        code: "inference_not_implemented",
        message: "The API foundation is ready; no model provider has been connected yet."
      }
    }, 501);
  }

  return jsonResponse({
    error: { code: "not_found", message: "The requested endpoint does not exist." }
  }, 404);
}

export default {
  async fetch(request, env = {}) {
    try {
      const response = await route(request, env);
      return applyCors(request, response, env);
    } catch {
      return applyCors(request, jsonResponse({
        error: { code: "internal_error", message: "An unexpected server error occurred." }
      }, 500), env);
    }
  }
};
