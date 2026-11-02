# Security baseline

- Never commit API keys, bearer tokens, passwords, or local `.dev.vars` files.
- Configure `API_BEARER_TOKEN` as a platform secret; do not put its value in Wrangler configuration.
- Configure `ALLOWED_ORIGINS` as a comma-separated allowlist. Do not use a wildcard for authenticated browser access.
- The chat route fails closed with HTTP 503 when its authentication secret is missing.
- Request bodies are bounded while being read for raw text/PDF uploads; JSON bodies remain protected by the shared HTTP body limit.
- PDF parsing is opt-in, capped at 1 MB / 10 pages / 100,000 extracted characters, disables PDF JavaScript evaluation, and caps image size.
- The original PDF is not persisted; only extracted text chunks and metadata are written to D1.
- Health checks disclose capability flags, not secrets or environment values.
- Responses use JSON, disable caching, and avoid returning internal exception details.

## Before production

Current identity model: one configured owner authenticated by API_BEARER_TOKEN. After exact bearer verification, the server derives an immutable owner principal from trusted OWNER_SCOPE_ID configuration (or the configured storage adapter's ownerId for local injection). Request headers and JSON fields cannot choose owner identity or role. Protected routes fail closed if the authenticated owner does not match the storage adapter's owner scope. Any injected STORE adapter must expose its trusted ownerId property; adapters without an explicit owner scope are not accepted for protected API operations. The principal exposes a fixed owner role and the API enforces separate chat-write, memory-read/write, and knowledge-read/write scopes; this is a single-owner authorization boundary, not multi-user accounts, per-device credentials, delegated access, or token rotation. Never treat OWNER_SCOPE_ID as a secret or as proof of identity. Keep API_BEARER_TOKEN in the platform secret store. Multi-user identity, credential rotation/revocation, and per-token scopes remain future work.


## Local runtime hardening

- The local Node.js server binds only to 127.0.0.1; do not change this to 0.0.0.0 without a separate network threat review.
- Local requests are rate-limited per loopback client address (120 requests per 60 seconds), with a bounded in-memory limiter table.
- The local HTTP server caps header size, request duration, header timeout, keep-alive duration, and requests per socket.
- API bearer-secret comparison uses Web Crypto SHA-256 digests and a fixed-length byte comparison rather than direct string equality.
- API responses add browser security headers; HSTS is emitted only for HTTPS requests.
- This local rate limiter is process-local and is not a distributed rate limiter for a future multi-instance deployment.
