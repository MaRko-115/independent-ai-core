# Architecture

The repository is a Cloudflare Workers-compatible JavaScript API, still in development.

- `src/index.js`: protected API routing, validation, provider dispatch, conversation history and memory/knowledge endpoints.
- `src/http.js`: JSON responses, bounded body parsing, and CORS allowlisting.
- `src/core/`: model registry and task routing.
- `src/providers/`: provider adapters.
- `src/storage/factory.js`: selects the storage adapter independently of API routes.
- `src/storage/d1-store.js`: owner-scoped D1 adapter for conversations, memories, text documents, and chunks.
- Storage portability: routes depend on a storage contract, not D1 directly. `createStore` accepts an injected `STORE` adapter implementing the full contract, which allows a future Node/local SQLite runtime to reuse API logic. D1 remains the only built-in persistent adapter; local SQLite is not implemented yet.
- `src/knowledge/pdf.js`: bounded PDF text extraction using unpdf/PDF.js.
- `migrations/`: D1 SQL schema.
- `test/`: Node built-in tests, including a generated valid PDF fixture.
- `.github/workflows/ci.yml`: automated syntax checks and tests.

## Current functionality in code

Provider selection/fallback, authenticated chat, optional D1-backed conversation persistence, explicit memory CRUD/search, text document chunking/search, and opt-in PDF text extraction.

## PDF safety and runtime constraints

PDF upload is limited to 1 MB, 10 pages, and 100,000 extracted characters. The parser disables PDF JavaScript evaluation, caps image size, and does not perform OCR. The PDF feature is behind `PDF_INGESTION_ENABLED=true` and requires D1. Only extracted text is persisted; the original PDF binary is not retained.

Cloudflare Workers Free currently have a 10 ms CPU limit per HTTP request. PDF parsing is CPU-intensive, so the feature stays disabled by default until it is measured on the actual hosting plan. CI tests prove parser behavior in Node.js, not Cloudflare runtime CPU compliance.

## Not active in a deployed environment

No Worker deployment, D1 database binding, live model provider, file bucket, queue, vector database, OCR pipeline, UI, agent tools, or multimodal service has been configured. The tests do not prove live Cloudflare/provider behavior.

## Planned next

1. Verify D1 schema and live integration with explicit authorization.
2. Measure bounded PDF ingestion on the intended runtime before enabling it.
3. Add OCR only if a sustainable, affordable runtime is available.
4. Add semantic retrieval and citation-aware context assembly.
5. Add tool execution only with permission boundaries, audit events, and tests.
6. Add image/audio/video providers and UI.
