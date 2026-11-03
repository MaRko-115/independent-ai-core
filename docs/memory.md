# Memory and text knowledge

## Conversation persistence

When D1 or local SQLite is configured and the migrations are applied, chat stores user/assistant turns and reads up to 12 recent messages into the next model request. The database query is bounded to 20 messages. The current API authentication is a single shared bearer token and owner scope, not multi-user identity.

## Explicit memories

- POST /v1/memories saves a user-provided memory (up to 4000 characters).
- GET /v1/memories?q=... ranks saved memories using local vector similarity when an embedding provider is configured, otherwise BM25-style lexical ranking with Arabic normalization.
- DELETE /v1/memories/:id deletes only within the configured owner scope.
- Memory extraction is explicit; the application does not silently invent or auto-save personal memories.

## Text knowledge endpoints

- POST /v1/knowledge accepts a title and plain text (maximum 100,000 characters), splits it into overlapping chunks (1500 characters with 150-character overlap), and stores document metadata plus chunks.
- GET /v1/knowledge lists documents when no q parameter is provided; with q it ranks relevant chunks.
- DELETE /v1/knowledge/:id removes the document and its chunks through the composite owner/document foreign key.

## Embedding and fallback behavior

SQLite and D1 can persist an optional `embedding_json` vector and its `embedding_model` identity for each memory and knowledge chunk. Memory embeddings include the saved tags; knowledge chunk embeddings include the document title. When a provider is injected, writes generate vectors and searches embed the query, rank compatible vectors with cosine similarity, then append lexical matches to retain discoverability for older or partially embedded rows.

Vectors are compared only when their stored provider/model identity matches the active provider/model. Changing models will not compare incompatible vector spaces; older vectors remain stored but are treated as unindexed for semantic ranking until re-embedded. Without a provider, or when an embedding request fails, search remains lexical. Raw vectors and model metadata are not returned from vector-ranked search results.

The local Node.js runtime can inject the loopback-only Ollama embedding adapter using `LOCAL_EMBEDDING_MODEL`. This requires Ollama and a downloaded embedding model on the same machine. No remote embeddings service is required. Unit tests use deterministic mock vectors; they do not establish the quality of a real model's Arabic retrieval.

## Apply and operate safely

SQLite adds the optional vector columns idempotently when it opens the database, including existing database files. For D1, apply `migrations/0001_memory.sql`, `migrations/0002_security_audit.sql`, and `migrations/0003_vector_embeddings.sql` before deploying code that uses them.

D1 foreign-key enforcement is required for cascading document/chunk deletion. Verify the database's foreign-key behavior during deployment. Do not rely on this migration alone to activate the service.

Conversation text and saved memory are private application data. Never log message bodies, memory contents, or document chunks. Define retention, export, and deletion policy before production. Do not expose this shared-token setup to multiple users without individual identity and authorization.
