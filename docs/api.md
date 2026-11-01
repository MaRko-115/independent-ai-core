# API contract (phase 1)

Base URL: the deployed Worker URL, once deployment is explicitly configured.

## GET /healthz

Returns service health and a truthful list of implemented capabilities.

## POST /v1/chat

Requires `Authorization: Bearer <token>` and `Content-Type: application/json`.

Request:

```json
{
  "message": "Hello",
  "conversation_id": "optional-client-generated-id"
}
```

The route currently validates authentication and input, then returns HTTP 501 with `inference_not_implemented`. No model is called and no message is stored in this phase.

## Error format

```json
{
  "error": {
    "code": "stable_error_code",
    "message": "Safe description"
  }
}
```

Common statuses: 400 invalid request, 401 unauthorized, 403 origin rejected, 405 method not allowed, 413 body too large, 415 unsupported media type, 500 internal error, 501 inference not implemented, and 503 missing server configuration.
