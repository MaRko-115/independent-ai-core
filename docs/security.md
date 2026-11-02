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

Add user-level authentication, authorization scopes, rate limiting, abuse controls, secret rotation, data-retention rules, privacy review, structured redacted logs, and security tests. A single shared bearer token is only a temporary bootstrap gate, not a multi-user identity system.


## Local runtime hardening

- The local Node.js server binds only to 127.0.0.1; do not change this to 0.0.0.0 without a separate network threat review.
- Local requests are rate-limited per loopback client address (120 requests per 60 seconds), with a bounded in-memory limiter table.
- The local HTTP server caps header size, request duration, header timeout, keep-alive duration, and requests per socket.
- API bearer-secret comparison uses Web Crypto SHA-256 digests and a fixed-length byte comparison rather than direct string equality.
- API responses add browser security headers; HSTS is emitted only for HTTPS requests.
- This local rate limiter is process-local and is not a distributed rate limiter for a future multi-instance deployment.
