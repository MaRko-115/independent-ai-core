# Local runtime (Node.js + SQLite)

This runtime reuses the API and provider router, but injects a local SQLite adapter. It does not require Cloudflare Workers or D1.

## Requirements

- Node.js **22.5 or newer** (built-in `node:sqlite`; Node may print an experimental warning).
- An AI provider for chat. Storage and health checks work without one.
- A private bearer token. Never commit it.

## Windows PowerShell

From the repository directory:

```powershell
npm install
$env:LOCAL_API_TOKEN = "replace-this-with-a-long-random-secret"
npm run start:local
```

The API listens at `http://127.0.0.1:8787`; the database is created at `data/independent-ai-core.sqlite`.

Optional environment variables: `PORT`, `LOCAL_DB_PATH`, `OWNER_SCOPE_ID`, `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, and `OPENAI_COMPAT_MODEL`.

Health check:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/healthz
```

Memory API example:

```powershell
$headers = @{ Authorization = "Bearer $env:LOCAL_API_TOKEN" }
$body = @{ content = "A local memory"; tags = @("test") } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8787/v1/memories -Headers $headers -ContentType "application/json" -Body $body
```

The server binds only to loopback, not the public internet. Do not expose it publicly without HTTPS, access controls, rate limiting, and security review. SQLite is local persistence, not cloud hosting. Back up the database file if needed.
