# Provider system

## Design

The core uses a small provider contract:

- `id`: stable unique identifier.
- `capabilities`: supported task types such as `chat` or `text`.
- `isAvailable()`: local configuration check; it does not guarantee remote uptime.
- `generate({ messages, temperature, task, tools })`: returns normalized text, model and optional usage; tool calls are returned when supported.
- `tools` is an optional provider capability. The router prioritizes tool-capable providers for tool-enabled turns and does not send tool schemas to providers that do not declare that capability.

Providers are registered in `ModelRegistry`. The registry filters by task capability and can put a requested provider first. `TaskRouter` attempts candidates in order and moves to the next provider only for failures marked retryable. Authentication/configuration and other non-retryable errors stop routing rather than hiding a bad configuration.

## Included adapters

### Local OpenAI-compatible model

A loopback-only adapter can connect to a local Ollama-compatible server. Configure `LOCAL_MODEL_NAME` and optionally `LOCAL_MODEL_BASE_URL` (default `http://127.0.0.1:11434/v1`). No API key is sent to the local endpoint. The endpoint must be localhost or 127.0.0.1 over HTTP; remote plaintext endpoints are rejected. A local model is only usable after the model runtime is installed and running on the same machine.

### Cloudflare Workers AI

Requires a Workers AI binding named `AI` and a `CF_AI_MODEL` environment variable, for example a model identifier supported by the account. This adapter is not active until those are configured.

### OpenAI-compatible API

Requires:
- `OPENAI_COMPAT_BASE_URL` (HTTPS base URL ending at the API root, e.g. `https://provider.example/v1`)
- `OPENAI_COMPAT_API_KEY` (secret)
- `OPENAI_COMPAT_MODEL` (model identifier)

The adapter appends `/chat/completions`, sends the key only in the server-side Authorization header, and enforces HTTPS except localhost for local development. It declares the OpenAI-compatible function/tool calling capability; the selected model or server must still support it. Never accept provider URLs or credentials from chat request bodies.

## Routing behavior

The optional `provider` field in a chat request is only a preference. It is not an arbitrary endpoint and cannot register providers. If the preferred provider is unavailable, the router considers other configured providers with the same capability. Only retryable failures trigger fallback.

A local `isAvailable()` check confirms configuration, not real provider health, quota, price, or regional availability. Verify those independently before production use.

## Current limitations

Cloudflare Workers AI currently does not declare tool-calling support in this adapter, so the router will not send tool schemas to it. If a tool-capable provider fails retryably, a plain-chat provider may still answer without tool schemas.

No provider credentials or Workers AI binding have been configured in this repository change. The local adapter is code only; it does not install a model runtime or download model weights. The adapters and fallback logic are implemented and tested with local mocks; live inference is not claimed until a real provider is configured and verified.
