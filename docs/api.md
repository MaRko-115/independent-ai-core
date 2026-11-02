# API contract

All protected endpoints require `Authorization: Bearer <token>`. Configure `API_BEARER_TOKEN` as a hosting secret; do not commit it.

## GET /healthz

Reports service health, configured providers, and implemented capability flags. Provider configuration does not prove external service availability.

## POST /v1/chat

Request JSON: `message` (required), `conversation_id` (optional), `provider` (optional preference).

With configured D1 and the migration applied, the service reads up to 12 recent messages and saves the successful exchange. Without D1, chat is stateless. Response includes `conversation_id` and a persistence status.

## Memory

- `POST /v1/memories`: JSON `{ "content": "...", "tags": ["optional"] }`. Content max 4000 characters; max 10 tags, each max 40 characters.
- `GET /v1/memories?q=term`: literal substring search; up to 20 matches.
- `DELETE /v1/memories/:id`: delete one owner-scoped memory.

## Text knowledge

- `POST /v1/knowledge`: JSON `{ "title": "Document title", "text": "Plain text content" }`. Title max 200 characters; text max 100,000 characters. Text is chunked and stored.
- `POST /v1/knowledge/upload?title=...`: raw UTF-8 text upload with `Content-Type: text/plain` or `text/markdown`; max 100,000 bytes. The title is a query parameter (1–200 characters). This endpoint rejects binary content and does not parse PDF yet.
- PDF files, scanned documents/OCR, and arbitrary file formats are not supported yet.
- `GET /v1/knowledge`: list documents when q is omitted.
- `GET /v1/knowledge?q=term`: literal substring search over chunks, up to 20 results.
- `DELETE /v1/knowledge/:id`: delete a document and its chunks (requires D1 foreign-key cascade).

Memory and knowledge endpoints return 503 when D1 is not configured. This code has not been deployed or tested against a live D1 database. The current shared bearer token is single-owner bootstrap authentication, not suitable for a public multi-user service.
