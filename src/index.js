import { applyCors, jsonResponse, readJsonBody } from "./http.js";
import { ModelRegistry } from "./core/model-registry.js";
import { TaskRouter } from "./core/task-router.js";
import { CloudflareWorkersAIProvider } from "./providers/cloudflare-ai.js";
import { OpenAICompatibleProvider } from "./providers/openai-compatible.js";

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
  if (value.provider !== undefined &&
      (typeof value.provider !== "string" || value.provider.length > 80)) {
    return "provider must be a string of at most 80 characters.";
  }
  return null;
}

export function createRouter(env = {}) {
  const registry = new ModelRegistry();

  registry.register(new CloudflareWorkersAIProvider({
    binding: env.AI,
    model: env.CF_AI_MODEL
  }));

  registry.register(new OpenAICompatibleProvider({
    baseUrl: env.OPENAI_COMPAT_BASE_URL,
    apiKey: env.OPENAI_COMPAT_API_KEY,
    model: env.OPENAI_COMPAT_MODEL
  }));

  return new TaskRouter(registry);
}

async function route(request, env) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") return new Response(null, { status: 204 });

  if (url.pathname === "/healthz" && request.method === "GET") {
    const router = createRouter(env);
    return jsonResponse({
      status: "ok",
      service: "independent-ai-core",
      phase: "multi-provider-routing",
      providers_configured: router.registry.list().filter((provider) =>
        router.registry.get(provider.id)?.isAvailable?.() ?? true
      ).map((provider) => provider.id),
      capabilities: {
        request_validation: true,
        provider_registry: true,
        provider_fallback: true,
        model_inference: router.registry.candidates({ task: "chat" }).length > 0,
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
      return jsonResponse({ error: { code: "invalid_request", message: validationError } }, 400);
    }

    try {
      const router = createRouter(env);
      const result = await router.run({
        task: "chat",
        messages: [{ role: "user", content: parsed.value.message }],
        preferredProvider: parsed.value.provider
      });
      return jsonResponse({
        conversation_id: parsed.value.conversation_id ?? null,
        reply: result.text,
        provider: result.provider,
        model: result.model,
        routing: result.routing
      });
    } catch (error) {
      if (error?.code === "no_provider_available") {
        return jsonResponse({
          error: {
            code: "no_provider_available",
            message: "No AI provider is configured and available. Configure a supported provider to enable inference."
          },
          provider_failures: error.failures ?? []
        }, 503);
      }
      return jsonResponse({
        error: { code: "inference_failed", message: "The configured AI provider could not complete the request." }
      }, 502);
    }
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
