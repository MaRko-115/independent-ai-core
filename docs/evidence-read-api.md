# Evidence read API contract

Status: implemented in the core API; Android transport integration is not implemented yet.

## Purpose

Provide the phone client with a bounded, authenticated, read-only way to retrieve evidence capsules. The first integration is pull-based: the phone requests records when the user opens or refreshes the evidence view. The core never pushes conversations, files, device identifiers, or telemetry to the phone.

## Authentication and authorization

- Every request requires the configured owner bearer credential over HTTPS.
- The authenticated owner is derived from trusted server configuration, never from request headers or request JSON.
- The route requires the dedicated `evidence:read` scope.
- Requests are audited without recording bearer credentials.
- Storage owner mismatch fails closed.
- Only GET is supported. POST, PUT, PATCH, and DELETE are not supported.

## Routes

### List capsules

`GET /v1/evidence?limit=25&privacy=public`

- `limit`: optional integer from 1 through 100; default 25.
- `privacy`: `public`, `owner-private`, or `sensitive`; default `public`.
- Requesting `owner-private` or `sensitive` is an explicit client opt-in for that request.
- The response contains capsule IDs, immutable capsule snapshots, and creation timestamps.
- No pagination cursor is provided in this initial version; clients should use a bounded limit.

### Read one capsule

`GET /v1/evidence/{id}?privacy=public`

- The privacy selector defaults to `public`.
- The record is returned only when its stored privacy classification matches the requested selector.
- A missing record and a record outside the requested privacy scope both return 404.

## Privacy and cache rules

- The client must not request private or sensitive records automatically during background refresh.
- Private and sensitive retrieval requires an explicit user action and an explicit privacy selector on that request.
- The client must not upload chat history, private documents, device identifiers, or telemetry as part of evidence retrieval.
- Cache eviction removes only the local cache copy, never the source record.
- Cache encryption and Android Keystore integration remain client-side implementation requirements.

## Transport deployment requirement

The current Node local server binds to `127.0.0.1` and uses a local HTTP listener. It is not reachable by another device and must not be exposed directly to a LAN or the public internet as plain HTTP. Phone connectivity requires a separately reviewed TLS-protected private transport (for example, a user-controlled VPN or an HTTPS reverse proxy) before any bearer credential is sent from Android.

## Verification

Automated API tests cover:
- public-only default listing;
- explicit owner-private and sensitive retrieval;
- privacy enforcement for individual capsule reads;
- authentication and read-only method restrictions;
- privacy and limit validation;
- owner/storage isolation.

This contract does not claim Android integration, TLS deployment, encrypted on-device caching, or live phone testing.
