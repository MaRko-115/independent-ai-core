# Architecture

The repository is a Cloudflare Workers-compatible JavaScript API, still in development.

- `src/index.js`: protected API routing, validation, provider dispatch, conversation history and memory/knowledge endpoints.
- `src/http.js`: JSON responses, bounded body parsing, and CORS allowlisting.
- `src/core/`: model registry and task routing.
- `src/providers/`: provider adapters.
- `src/storage/d1-store.js`: owner-scoped D1 storage for conversations, memories, text documents, and chunks.
- `migrations/`: D1 SQL schema.
- `test/`: Node built-in tests with mocked provider/storage behavior.
- `.github/workflows/ci.yml`: automated syntax checks and tests.

## Current functionality in code

Provider selection/fallback, authenticated chat, optional D1-backed conversation persistence, explicit memory CRUD/search, and text-only document chunking/search.

## Not active in a deployed environment

No Worker deployment, D1 database binding, live model provider, file bucket, queue, vector database, PDF parser, UI, agent tools, or multimodal service has been configured. The tests do not prove live Cloudflare/provider behavior.

## Planned next

1. Verify D1 schema and live integration with explicit authorization.
2. Add safe file ingestion and PDF text extraction with size/type limits.
3. Add semantic retrieval and citation-aware context assembly.
4. Add tool execution only with permission boundaries, audit events, and tests.
5. Add image/audio/video providers and UI.
