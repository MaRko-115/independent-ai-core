# Architecture

Two runtimes share the same API and provider code:

- **Cloudflare Workers:** `src/index.js` with D1 or injected storage.
- **Local Node.js:** `src/local/server.js` with built-in SQLite and a loopback HTTP server.

Core modules:
- `src/index.js`: API routing, validation, provider dispatch, conversation/memory/knowledge endpoints.
- `src/http.js`: JSON responses, bounded request parsing, CORS.
- `src/core/`: model registry, task routing, Arabic-aware ranked retrieval, and a bounded read-only tool registry.
- `src/providers/`: provider adapters.
- `src/storage/factory.js`: D1 or injected adapter selection.
- `src/storage/d1-store.js`: D1 adapter.
- `src/storage/sqlite-store.js`: local SQLite adapter, imported only by Node runtime.
- `src/local/server.js`: Node HTTP bridge.
- `migrations/0001_memory.sql`: shared schema.
- `src/knowledge/pdf.js`: bounded PDF text extraction.

## Local persistence

Node >=22.5 uses built-in `node:sqlite`. The local adapter applies the shared migration and stores data in `data/independent-ai-core.sqlite` by default. Conversation exchanges and document indexing use transactions. This is local persistence, not cloud hosting.

## PDF constraints

PDF upload is limited to 1 MB, 10 pages, and 100,000 extracted characters. Parsing is disabled by default and does not OCR scanned PDFs. CI does not prove Cloudflare CPU compliance.

## Not deployed

No Worker, D1 binding, live provider, bucket, queue, vector database, OCR, multimodal service, or public server has been configured. Local runtime code has not yet been started on the user's PC.

## Planned

1. Verify local runtime integration and startup.
2. Add local UI/client and secure provider configuration.
3. Replace lexical retrieval with optional local embeddings and a vector index after measuring retrieval quality.
4. Expand the initial read-only knowledge/memory tools into permission-bound tools with explicit approval for state changes.
5. Install and benchmark a local model runtime on the target machine; the repository adapter alone does not provide model weights.
6. Add media providers and UI.
