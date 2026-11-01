# API contract

## GET /healthz

Returns service health, configured provider identifiers, and implemented capability flags. Provider configuration does not prove remote availability.

## POST /v1/chat

Requires `Authorization: Bearer <token>` and `Content-Type: application/json`.

Request:

```json
{
  "message": "Hello",
  "conversation_id": "optional-client-generated-id",
  "provider": "optional-provider-preference"
}
```

The `provider` field is optional and only changes provider preference. It cannot specify a URL or credentials. The router tries configured providers that support chat and falls back only after retryable failures.

Success response:

```json
{
  "conversation_id": null,
  "reply": "Provider response",
  "provider": "provider-id",
  "model": "model-id",
  "routing": {
    "selected_provider": "provider-id",
    "attempted_providers": ["provider-id"],
    "fallback_used": false
  }
}
```

If no provider is configured, the endpoint returns HTTP 503 with `no_provider_available`. Provider credentials must remain server-side.
