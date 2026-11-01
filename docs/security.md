# Security baseline

- Never commit API keys, bearer tokens, passwords, or local `.dev.vars` files.
- Configure `API_BEARER_TOKEN` as a platform secret; do not put its value in Wrangler configuration.
- Configure `ALLOWED_ORIGINS` as a comma-separated allowlist. Do not use a wildcard for authenticated browser access.
- The chat route fails closed with HTTP 503 when its authentication secret is missing.
- Request bodies are limited to 32 KiB and message text to 12,000 characters.
- Responses use JSON, disable caching, and avoid returning internal exception details.
- Health checks disclose capability flags, not secrets or environment values.

## Before production

Add user-level authentication, authorization scopes, rate limiting, abuse controls, secret rotation, data-retention rules, privacy review, structured redacted logs, and security tests. A single shared bearer token is only a temporary bootstrap gate, not a multi-user identity system.
