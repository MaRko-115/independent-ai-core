# Memory and text knowledge

## Conversation persistence

When D1 or local SQLite is configured and the migration is applied, chat stores user/assistant turns and reads up to 12 recent messages into the next model request. The database query is bounded to 20 messages. The current API authentication is a single shared bearer token and owner scope, not multi-user identity.

## Explicit memories

- POST /v1/memories saves a user-provided memory (up to 4000 characters).
- GET /v1/memories?q=... performs case-insensitive literal substring matching.
- DELETE /v1/memories/:id deletes only within the configured owner scope.

Memory extraction is not automatic. There is no embedding or semantic retrieval.\n\n## Local-first chat retrieval\n\nBefore attempting a configured AI provider, `/v1/chat` searches saved memories and indexed text chunks using a bounded set of literal words from the new message. If matches exist, it returns up to four ranked excerpts and source metadata without calling a remote provider. The response identifies itself as `provider: local-retrieval` and `model: literal-search-v1`; it explicitly states that this is text retrieval, not language-model reasoning. If there are no matches, normal provider routing continues. This is not semantic search and can miss paraphrases or return only partial context.

## Text knowledge endpoints

- POST /v1/knowledge accepts a title and plain text (maximum 100,000 characters), splits it into overlapping chunks (1500 characters with 150-character overlap), and stores document metadata plus chunks.
- GET /v1/knowledge lists documents when no q parameter is provided; with q it searches chunk text using literal substring matching.
- DELETE /v1/knowledge/:id removes the document and its chunks through the composite owner/document foreign key.

These endpoints do not upload or parse PDF, DOCX, images, or other files. PDF ingestion, OCR, semantic/vector search, ranking, and citations are future work.

## Apply and operate safely

Apply migrations/0001_memory.sql to D1 before configuring a Worker binding named DB. This repository change does not create a database, change Cloudflare settings, add secrets, or deploy a Worker.

D1 foreign-key enforcement is required for cascading document/chunk deletion. Verify the database's foreign-key behavior during deployment. Do not rely on this migration alone to activate the service.

Conversation text and saved memory are private application data. Never log message bodies, memory contents, or document chunks. Define retention, export, and deletion policy before production. Do not expose this shared-token setup to multiple users without individual identity and authorization.
