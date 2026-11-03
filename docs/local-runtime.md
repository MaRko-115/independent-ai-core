# Local runtime (Node.js + SQLite)

This runtime reuses the API and provider router, but injects a local SQLite adapter. It does not require Cloudflare Workers or D1.

## Requirements

- Node.js **22.5 or newer** (built-in `node:sqlite`; Node may print an experimental warning).
- An AI chat provider for generated replies. Embeddings are a separate optional capability.
- A private bearer token. Never commit it.
- Optional: Ollama running on the same machine for local chat and/or embeddings.

## Windows PowerShell

From the repository directory:

```powershell
npm install
$env:LOCAL_API_TOKEN = "replace-this-with-a-long-random-secret"
npm run start:local
```

The API listens at `http://127.0.0.1:8787`; the database is created at `data/independent-ai-core.sqlite`.

Optional environment variables: `PORT`, `LOCAL_DB_PATH`, `OWNER_SCOPE_ID`, `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL`, `LOCAL_MODEL_BASE_URL`, `LOCAL_MODEL_NAME`, and `LOCAL_EMBEDDING_MODEL`.

## Local semantic embeddings (optional)

Install and start Ollama separately. Then pull a multilingual embedding model:

```powershell
ollama pull bge-m3
$env:LOCAL_EMBEDDING_MODEL = "bge-m3"
```

Set the environment variable in the same PowerShell session used to start the API. The adapter calls Ollama's local `/api/embed` endpoint at `127.0.0.1:11434`. Stored memories and document chunks are embedded on write; each search query is embedded before vector ranking. Failed or unavailable embedding calls do not block writes or searches: the store falls back to lexical ranking. Previously saved records without vectors remain discoverable through lexical backfill.

The embedding model is not a chat model. For local generated replies, configure `LOCAL_MODEL_NAME` with a separate chat model. The application does not download model weights automatically and does not require a cloud embedding API.

## Health check

```powershell
Invoke-RestMethod http://127.0.0.1:8787/healthz
```

The `semantic_embeddings` capability reports whether an embedding provider is configured; it does not prove that Ollama is running or that a live embedding request succeeded.

## Memory API example

```powershell
$headers = @{ Authorization = "Bearer $env:LOCAL_API_TOKEN" }
$body = @{ content = "A local memory"; tags = @("test") } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8787/v1/memories -Headers $headers -ContentType "application/json" -Body $body
```

The server binds only to loopback, not the public internet. Do not expose it publicly without HTTPS, access controls, rate limiting, and security review. SQLite is local persistence, not cloud hosting. Back up the database file if needed.
