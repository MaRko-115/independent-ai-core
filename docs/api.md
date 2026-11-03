# API contract

All protected endpoints require `Authorization: Bearer <token>`. Configure `API_BEARER_TOKEN` as a hosting secret; do not commit it.

## GET /healthz

Reports service health, configured providers, and capability flags. PDF extraction is reported as enabled only when both D1 and `PDF_INGESTION_ENABLED=true` are present. A configured provider does not prove external service availability.

## POST /v1/chat

Request JSON: `message` (required), `conversation_id` (optional), `provider` (optional preference).

With configured D1 and the migration applied, the service reads up to 12 recent messages and saves the successful exchange. Without D1, chat is stateless. Response includes `conversation_id` and a persistence status.

## Memory

- `POST /v1/memories`: JSON `{ "content": "...", "tags": ["optional"] }`. Content max 4000 characters; max 10 tags, each max 40 characters.
- `GET /v1/memories?q=term`: literal substring search; up to 20 matches.
- `DELETE /v1/memories/:id`: delete one owner-scoped memory.

## Knowledge ingestion

- `POST /v1/knowledge`: JSON `{ "title": "Document title", "text": "Plain text content" }`. Title max 200 characters; text max 100,000 characters. Text is chunked and stored.
- `POST /v1/knowledge/upload?title=...`: raw UTF-8 text upload with `Content-Type: text/plain` or `text/markdown`; max 100,000 bytes.
- PDF upload uses the same URL with `Content-Type: application/pdf`, but only when `PDF_INGESTION_ENABLED=true`.
- PDF limits: 1,000,000 input bytes, 10 pages, and 100,000 extracted characters. The endpoint extracts selectable text, stores extracted text chunks in D1, and discards the uploaded binary. A response includes `source_pages` and `stored_original_file: false`.
- Scanned/image-only PDFs return `422 pdf_no_extractable_text`; OCR is not implemented. Password-protected, malformed, or unsupported PDFs return a validation error.
- PDF extraction is disabled by default because parsing is CPU-intensive. Cloudflare Workers Free currently allow 10 ms CPU per request; verify the actual hosting plan and runtime CPU before enabling the flag.
- `GET /v1/knowledge`: list documents when q is omitted.
- `GET /v1/knowledge?q=term`: literal substring search over chunks, up to 20 results.
- `DELETE /v1/knowledge/:id`: delete a document and its chunks (requires D1 foreign-key cascade).

Memory and knowledge endpoints return 503 when D1 is not configured. This code has not been deployed or tested against a live D1 database. The current shared bearer token is single-owner bootstrap authentication, not suitable for a public multi-user service.


## Local app message bridge

- `POST /v1/bridge/message` accepts an authenticated message from a companion app.
- Request JSON: `{ "message": "…", "sender": "master-smart", "message_id": "optional-client-id" }`.
- The message is limited to 4,000 characters. The response confirms receipt and echoes the exact message with a generated or supplied message ID.
- This endpoint is a transport/handshake only. It does not generate an AI answer, persist messages, or enable background synchronization.
- Keep the endpoint bound to loopback for same-device use. Never expose the bearer token or this unauthenticated HTTP transport on an untrusted network.
