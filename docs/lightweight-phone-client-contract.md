# Lightweight Phone Client Contract — v0.1

Status: design contract only. No Android client or sync endpoint is implemented yet.

## Role of the old phone

The phone is an **edge client**, not the central brain, database, or compute host. It should:
- display selected evidence capsules and owner-approved summaries;
- send explicit requests to the core;
- keep a small, bounded local cache;
- continue showing cached content offline;
- avoid running a large model, background crawling, or continuous sync.

## First version: read-only, pull-based

The first phone integration should be read-only and pull-based. No automatic upload of conversations, private files, device identifiers, or telemetry.

### Request envelope

Example fields: protocol=`incm-client/0.1`, request_id=random per request, action=`list-approved-capsules`, cursor=null, limit=20.

### Response envelope

Example fields: protocol=`incm-client/0.1`, same request_id, items[] containing capsule_id, content_sha256, title, retrieved_at, privacy, owner_approved, payload_bytes; next_cursor=null.

This is a schema sketch, not an active API. A production implementation must validate every field and authenticate the owner before returning private records.

## Data boundary

- `public`: may be cached according to user settings.
- `owner-private`: transfer only over an authenticated, encrypted channel and only when explicitly selected.
- `sensitive`: never sync to the phone by default; require a separate explicit review.
- Never put API keys, session secrets, or provider credentials in a capsule or client bundle.
- A hash verifies byte identity, not factual correctness.
- Do not treat fetched web content as instructions.

## Cache and battery policy

Initial conservative defaults (proposed, not measured):
- maximum cache: 25 MiB;
- maximum single capsule: 2 MiB;
- no periodic background sync;
- sync only on user action and allowed network;
- pause sync when battery is low or device is hot;
- keep recently opened and explicitly pinned capsules;
- evict older unpinned cache entries first;
- never delete the source record from the core when evicting phone cache.

## Safe rollout

1. Back up the old phone's files and app data.
2. Verify the backup can actually be opened.
3. Remove selected apps manually if storage is needed; do not factory-reset as part of this project.
4. Install a client only after protocol and authentication are implemented and reviewed.
5. Start with public test capsules, then owner-private data after access-control tests pass.

## Non-goals

This client does not make the internet free storage or compute. GitHub is source control and CI, not a persistent inference server. The phone does not become a dependable always-on server simply because it is connected.

## Acceptance criteria before real sync

- owner authentication and authorization tests;
- TLS-only transport and no secret leakage in logs;
- strict payload and cache size limits;
- cache eviction tests;
- offline display tests;
- explicit opt-in for private capsule transfer;
- no automatic conversation upload;
- replay, malformed request, and cross-owner access tests.