import { applyCors, applySecurityHeaders, jsonResponse, readJsonBody } from "./http.js";
import { constantTimeSecretMatches } from "./security.js";
import { ModelRegistry } from "./core/model-registry.js";
import { TaskRouter } from "./core/task-router.js";
import { formatLocalRetrievalReply, retrieveLocalContext } from "./core/local-retrieval.js";
import { CloudflareWorkersAIProvider } from "./providers/cloudflare-ai.js";
import { OpenAICompatibleProvider } from "./providers/openai-compatible.js";
import { createStore } from "./storage/factory.js";

const MAX_MESSAGE_LENGTH = 12_000;
const MAX_TEXT_UPLOAD_BYTES = 100_000;
const MAX_PDF_UPLOAD_BYTES = 1_000_000;

async function isAuthorized(request, env) {
  const expected = env.API_BEARER_TOKEN;
  if (!expected) return "not_configured";
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  return supplied && await constantTimeSecretMatches(supplied, expected) ? "authorized" : "denied";
}

function validateChatPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "The request body must be a JSON object.";
  if (typeof value.message !== "string" || value.message.trim().length === 0) return "The message field is required and must be a non-empty string.";
  if (value.message.length > MAX_MESSAGE_LENGTH) return `The message must not exceed ${MAX_MESSAGE_LENGTH} characters.`;
  if (value.conversation_id !== undefined && (typeof value.conversation_id !== "string" || value.conversation_id.length > 128)) return "conversation_id must be a string of at most 128 characters.";
  if (value.provider !== undefined && (typeof value.provider !== "string" || value.provider.length > 80)) return "provider must be a string of at most 80 characters.";
  return null;
}

function createRouter(env = {}) {
  const registry = new ModelRegistry();
  registry.register(new CloudflareWorkersAIProvider({ binding: env.AI, model: env.CF_AI_MODEL }));
  registry.register(new OpenAICompatibleProvider({
    baseUrl: env.OPENAI_COMPAT_BASE_URL,
    apiKey: env.OPENAI_COMPAT_API_KEY,
    model: env.OPENAI_COMPAT_MODEL
  }));
  return new TaskRouter(registry);
}

function requireStore(env) {
  return createStore(env);
}

async function readBoundedBody(request, maxBytes) {
  if (!request.body) return { ok: true, bytes: new Uint8Array() };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // The size limit is already enforced.
        }
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "read_failed" };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

function declaredBodyTooLarge(request, maxBytes) {
  const header = request.headers.get("content-length");
  if (header === null || !/^\d+$/.test(header)) return false;
  return Number(header) > maxBytes;
}

async function route(request, env) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });

  if (url.pathname === "/healthz" && request.method === "GET") {
    const router = createRouter(env);
    return jsonResponse({
      status: "ok",
      service: "independent-ai-core",
      phase: "local-sqlite-and-conversation-memory-knowledge-foundation",
      providers_configured: router.registry.candidates({ task: "chat" }).map((provider) => provider.id),
      capabilities: {
        request_validation: true,
        provider_registry: true,
        provider_fallback: true,
        model_inference: router.registry.candidates({ task: "chat" }).length > 0,
        local_literal_retrieval: Boolean(env.DB || env.STORE),
        persistent_conversations: Boolean(env.DB || env.STORE),
        explicit_memory: Boolean(env.DB || env.STORE),
        document_ingestion: Boolean(env.DB || env.STORE),
        pdf_text_extraction: Boolean(env.DB || env.STORE) && env.PDF_INGESTION_ENABLED === "true",
        scanned_pdf_ocr: false,
        semantic_retrieval: false,
        tools: false
      }
    });
  }

  if (url.pathname === "/v1/bridge/message") {
    if (request.method !== "POST") {
      return jsonResponse({ error: { code: "method_not_allowed", message: "Use POST for this endpoint." } }, 405, { allow: "POST, OPTIONS" });
    }
    const auth = await isAuthorized(request, env);
    if (auth === "not_configured") {
      return jsonResponse({ error: { code: "authentication_not_configured", message: "The bridge is disabled until its bearer secret is configured." } }, 503);
    }
    if (auth !== "authorized") {
      return jsonResponse({ error: { code: "unauthorized", message: "A valid bearer token is required." } }, 401);
    }
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.value;
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        typeof body.message !== "string" || !body.message.trim() || body.message.length > 4000 ||
        (body.sender !== undefined && (typeof body.sender !== "string" || body.sender.length > 80)) ||
        (body.message_id !== undefined && (typeof body.message_id !== "string" || body.message_id.length > 128))) {
      return jsonResponse({ error: { code: "invalid_bridge_message", message: "Provide a message up to 4000 characters and optional sender/message_id strings." } }, 400);
    }
    return jsonResponse({
      status: "received",
      service: "independent-ai-core",
      message_id: body.message_id ?? crypto.randomUUID(),
      sender: body.sender ?? "unknown",
      received_at: new Date().toISOString(),
      message: body.message.trim(),
      inference: "not_available"
    }, 200);
  }

  const isMemoryPath = url.pathname === "/v1/memories" || url.pathname.startsWith("/v1/memories/");
  const isKnowledgePath = url.pathname === "/v1/knowledge" || url.pathname.startsWith("/v1/knowledge/");
  if (url.pathname === "/v1/chat" || isMemoryPath || isKnowledgePath) {
    if (url.pathname === "/v1/chat" && request.method !== "POST") {
      return jsonResponse({ error: { code: "method_not_allowed", message: "Use POST for this endpoint." } }, 405, { allow: "POST, OPTIONS" });
    }
    if ((isMemoryPath || isKnowledgePath) && !["GET", "POST", "DELETE"].includes(request.method)) {
      return jsonResponse({ error: { code: "method_not_allowed", message: "Use GET, POST, or DELETE for this endpoint." } }, 405);
    }

    const auth = await isAuthorized(request, env);
    if (auth === "not_configured") {
      return jsonResponse({ error: { code: "authentication_not_configured", message: "The API is not enabled until its bearer secret is configured." } }, 503);
    }
    if (auth !== "authorized") return jsonResponse({ error: { code: "unauthorized", message: "A valid bearer token is required." } }, 401);

    let store;
    try {
      store = requireStore(env);
    } catch {
      return jsonResponse({ error: { code: "storage_unavailable", message: "Persistent storage could not be initialized." } }, 503);
    }

    if (isKnowledgePath) {
      if (url.pathname === "/v1/knowledge/upload" && request.method === "POST") {
        const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        const title = url.searchParams.get("title") ?? "";
        if (!title.trim() || title.length > 200) {
          return jsonResponse({ error: { code: "invalid_document_title", message: "Provide title in the query string (up to 200 characters)." } }, 400);
        }

        if (contentType === "application/pdf") {
          if (env.PDF_INGESTION_ENABLED !== "true") {
            return jsonResponse({
              error: {
                code: "pdf_ingestion_disabled",
                message: "PDF extraction is installed but disabled by default. Enable it only after verifying that the hosting CPU limit can handle parsing."
              }
            }, 503);
          }
          if (declaredBodyTooLarge(request, MAX_PDF_UPLOAD_BYTES)) {
            return jsonResponse({ error: { code: "body_too_large", message: "PDF uploads are limited to 1,000,000 bytes." } }, 413);
          }
          if (!store) {
            return jsonResponse({ error: { code: "storage_not_configured", message: "Configure persistent storage before using knowledge endpoints." } }, 503);
          }
          const body = await readBoundedBody(request, MAX_PDF_UPLOAD_BYTES);
          if (!body.ok) {
            const tooLarge = body.reason === "too_large";
            return jsonResponse({
              error: {
                code: tooLarge ? "body_too_large" : "invalid_body",
                message: tooLarge ? "PDF uploads are limited to 1,000,000 bytes." : "Upload body could not be read."
              }
            }, tooLarge ? 413 : 400);
          }

          let extracted;
          try {
            const { extractPdfText } = await import("./knowledge/pdf.js");
            extracted = await extractPdfText(body.bytes);
          } catch (error) {
            const status = Number.isInteger(error?.status) ? error.status : 400;
            const code = typeof error?.code === "string" ? error.code : "invalid_pdf";
            const message = typeof error?.message === "string" ? error.message : "The PDF could not be processed.";
            return jsonResponse({ error: { code, message } }, status);
          }

          try {
            const document = await store.addTextDocument({
              title,
              text: extracted.text,
              mimeType: "application/pdf"
            });
            return jsonResponse({
              document: { ...document, source_pages: extracted.totalPages, stored_original_file: false }
            }, 201);
          } catch (error) {
            const tooLarge = error instanceof RangeError;
            return jsonResponse({
              error: {
                code: tooLarge ? "document_too_large" : "document_write_failed",
                message: tooLarge ? "Extracted PDF text exceeds the supported document size." : "PDF text could not be indexed."
              }
            }, tooLarge ? 413 : 503);
          }
        }

        if (!["text/plain", "text/markdown"].includes(contentType)) {
          return jsonResponse({ error: { code: "unsupported_media_type", message: "Use text/plain, text/markdown, or application/pdf when PDF ingestion is enabled." } }, 415);
        }
        if (declaredBodyTooLarge(request, MAX_TEXT_UPLOAD_BYTES)) {
          return jsonResponse({ error: { code: "body_too_large", message: "Text upload exceeds the 100000-byte limit." } }, 413);
        }
        const body = await readBoundedBody(request, MAX_TEXT_UPLOAD_BYTES);
        if (!body.ok) {
          const tooLarge = body.reason === "too_large";
          return jsonResponse({
            error: {
              code: tooLarge ? "body_too_large" : "invalid_body",
              message: tooLarge ? "Text upload exceeds the 100000-byte limit." : "Upload body could not be read."
            }
          }, tooLarge ? 413 : 400);
        }
        let text;
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(body.bytes);
        } catch {
          return jsonResponse({ error: { code: "invalid_text_encoding", message: "Upload must be valid UTF-8 text." } }, 400);
        }
        if (!text.trim()) {
          return jsonResponse({ error: { code: "empty_document", message: "Uploaded text must not be empty." } }, 400);
        }
        if (!store) {
          return jsonResponse({ error: { code: "storage_not_configured", message: "Configure persistent storage before using knowledge endpoints." } }, 503);
        }
        try {
          const document = await store.addTextDocument({ title, text, mimeType: contentType });
          return jsonResponse({ document }, 201);
        } catch (error) {
          const tooLarge = error instanceof RangeError;
          return jsonResponse({
            error: {
              code: tooLarge ? "document_too_large" : "document_write_failed",
              message: tooLarge ? "Document exceeds the supported text size." : "Document could not be indexed."
            }
          }, tooLarge ? 413 : 503);
        }
      }

      if (!store) return jsonResponse({ error: { code: "storage_not_configured", message: "Configure persistent storage before using knowledge endpoints." } }, 503);
      if (url.pathname === "/v1/knowledge" && request.method === "POST") {
        const parsed = await readJsonBody(request);
        if (!parsed.ok) return parsed.response;
        const body = parsed.value;
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            typeof body.title !== "string" || !body.title.trim() || body.title.length > 200 ||
            typeof body.text !== "string" || !body.text.trim() || body.text.length > 100000) {
          return jsonResponse({ error: { code: "invalid_document", message: "Provide a title (up to 200 characters) and text (up to 100000 characters)." } }, 400);
        }
        try {
          const document = await store.addTextDocument({ title: body.title, text: body.text });
          return jsonResponse({ document }, 201);
        } catch (error) {
          const tooLarge = error instanceof RangeError;
          return jsonResponse({
            error: {
              code: tooLarge ? "document_too_large" : "document_write_failed",
              message: tooLarge ? "Document exceeds the supported text size." : "Document could not be indexed."
            }
          }, tooLarge ? 413 : 503);
        }
      }
      if (url.pathname === "/v1/knowledge" && request.method === "GET") {
        const query = url.searchParams.get("q");
        try {
          if (query === null || !query.trim()) return jsonResponse({ documents: await store.listDocuments() });
          if (query.length > 200) return jsonResponse({ error: { code: "invalid_query", message: "Search query must be at most 200 characters." } }, 400);
          return jsonResponse({ chunks: await store.searchKnowledge(query) });
        } catch {
          return jsonResponse({ error: { code: "knowledge_search_failed", message: "Knowledge could not be searched." } }, 503);
        }
      }
      const documentId = url.pathname.slice("/v1/knowledge/".length);
      if (!documentId || documentId.includes("/")) return jsonResponse({ error: { code: "invalid_document_id", message: "A single document id is required." } }, 400);
      if (request.method !== "DELETE") return jsonResponse({ error: { code: "method_not_allowed", message: "Use DELETE for a document id." } }, 405);
      try {
        const deleted = await store.deleteDocument(documentId);
        return deleted ? jsonResponse({ deleted: true }) : jsonResponse({ error: { code: "document_not_found", message: "Document not found." } }, 404);
      } catch {
        return jsonResponse({ error: { code: "document_delete_failed", message: "Document could not be deleted." } }, 503);
      }
    }

    if (isMemoryPath) {
      if (!store) return jsonResponse({ error: { code: "storage_not_configured", message: "Configure persistent storage before using memory endpoints." } }, 503);
      if (url.pathname === "/v1/memories" && request.method === "POST") {
        const parsed = await readJsonBody(request);
        if (!parsed.ok) return parsed.response;
        const body = parsed.value;
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            typeof body.content !== "string" || !body.content.trim() || body.content.length > 4000 ||
            (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.length > 10 || body.tags.some((tag) => typeof tag !== "string" || tag.length > 40)))) {
          return jsonResponse({ error: { code: "invalid_memory", message: "Provide content up to 4000 characters and at most 10 short tags." } }, 400);
        }
        try {
          return jsonResponse({ memory: await store.addMemory(body.content, body.tags ?? []) }, 201);
        } catch {
          return jsonResponse({ error: { code: "memory_write_failed", message: "The memory could not be saved." } }, 503);
        }
      }
      if (url.pathname === "/v1/memories" && request.method === "GET") {
        const query = url.searchParams.get("q") ?? "";
        if (query.length > 200) return jsonResponse({ error: { code: "invalid_query", message: "Search query must be at most 200 characters." } }, 400);
        try {
          return jsonResponse({ memories: await store.searchMemories(query) });
        } catch {
          return jsonResponse({ error: { code: "memory_search_failed", message: "Memories could not be searched." } }, 503);
        }
      }
      const memoryId = url.pathname.slice("/v1/memories/".length);
      if (!memoryId || memoryId.includes("/")) return jsonResponse({ error: { code: "invalid_memory_id", message: "A single memory id is required." } }, 400);
      if (request.method !== "DELETE") return jsonResponse({ error: { code: "method_not_allowed", message: "Use DELETE for a memory id." } }, 405);
      try {
        const deleted = await store.deleteMemory(memoryId);
        return deleted ? jsonResponse({ deleted: true }) : jsonResponse({ error: { code: "memory_not_found", message: "Memory not found." } }, 404);
      } catch {
        return jsonResponse({ error: { code: "memory_delete_failed", message: "The memory could not be deleted." } }, 503);
      }
    }

    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const validationError = validateChatPayload(parsed.value);
    if (validationError) return jsonResponse({ error: { code: "invalid_request", message: validationError } }, 400);

    let conversationId = parsed.value.conversation_id ?? null;
    let messages = [{ role: "user", content: parsed.value.message }];
    if (store) {
      conversationId ||= crypto.randomUUID();
      try {
        const history = await store.listMessages(conversationId, 12);
        messages = [...history.map(({ role, content }) => ({ role, content })), ...messages];
      } catch {
        return jsonResponse({ error: { code: "conversation_read_failed", message: "Conversation history could not be loaded." } }, 503);
      }
    }

    if (store) {
      try {
        const localContext = await retrieveLocalContext(store, parsed.value.message);
        if (localContext) {
          const reply = formatLocalRetrievalReply(localContext);
          let persistence = "disabled";
          try {
            await store.saveExchange({
              conversationId,
              userMessage: parsed.value.message,
              assistantMessage: reply,
              provider: "local-retrieval",
              model: "literal-search-v1"
            });
            persistence = "saved";
          } catch {
            persistence = "not_saved";
          }
          return jsonResponse({
            conversation_id: conversationId,
            reply,
            provider: "local-retrieval",
            model: "literal-search-v1",
            routing: { selected_provider: "local-retrieval", attempted_providers: [], fallback_used: false, mode: "local_retrieval" },
            sources: localContext.sources.map(({ kind, id, title, score }) => ({ kind, id, title, score })),
            persistence
          });
        }
      } catch {
        return jsonResponse({ error: { code: "local_retrieval_failed", message: "Local memory and knowledge could not be searched." } }, 503);
      }
    }

    try {
      const result = await createRouter(env).run({
        task: "chat",
        messages,
        preferredProvider: parsed.value.provider
      });
      let persistence = "disabled";
      if (store) {
        try {
          await store.saveExchange({
            conversationId,
            userMessage: parsed.value.message,
            assistantMessage: result.text,
            provider: result.provider,
            model: result.model
          });
          persistence = "saved";
        } catch {
          persistence = "not_saved";
        }
      }
      return jsonResponse({
        conversation_id: conversationId,
        reply: result.text,
        provider: result.provider,
        model: result.model,
        routing: result.routing,
        persistence
      });
    } catch (error) {
      if (error?.code === "no_provider_available") {
        return jsonResponse({ error: { code: "no_provider_available", message: "No AI provider is configured and available." }, provider_failures: error.failures ?? [] }, 503);
      }
      return jsonResponse({ error: { code: "inference_failed", message: "The configured AI provider could not complete the request." } }, 502);
    }
  }

  return jsonResponse({ error: { code: "not_found", message: "The requested endpoint does not exist." } }, 404);
}

export default {
  async fetch(request, env = {}) {
    try {
      return applySecurityHeaders(applyCors(request, await route(request, env), env), request);
    } catch {
      return applySecurityHeaders(applyCors(request, jsonResponse({ error: { code: "internal_error", message: "An unexpected server error occurred." } }, 500), env), request);
    }
  }
};
