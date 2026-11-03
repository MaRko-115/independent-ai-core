# Offline-first network and data budget

Status: policy plus a transport-independent byte-accounting primitive. The Android app still has no INTERNET permission and no network adapter.

## Defaults

- Offline mode is the default. Local UI, memory, storage, retrieval, and eligible local inference must not require connectivity.
- No persistent connection, polling, telemetry upload, background sync, prefetching, or automatic model download.
- A network operation must originate from a visible, user-initiated action while online mode is enabled.
- Metered networks are denied unless the owner approves that individual request. Android Data Saver blocks metered traffic even when the app has online mode enabled.
- Wi-Fi is not automatically assumed to be unlimited: Android's metered-network classification must be respected.
- No conversation history, imported documents, images, or videos are uploaded by default. A future feature must show the exact data scope before sending.
- Model downloads require a separate explicit flow, a known file size, checksum verification, and a storage preflight.

## Initial conservative policy limits

- Maximum measured transfer per ordinary request: 1 MiB (sent plus received).
- Default session transfer budget: 5 MiB.
- `SessionByteBudget` now accounts actual byte counts reported by a future transport adapter. It allows one active request lease, caps each lease, accumulates measured bytes, and refuses further chunks that exceed the remaining allowance.
- This is not yet transport enforcement: there is no HTTP adapter, no socket, no INTERNET permission, and no automatic interception of network bytes. A future adapter must count every sent and received chunk and abort immediately when `recordBytes` returns false.
- The UI must show estimated and actual data usage before and after a network action.
- If the request size cannot be bounded, deny it rather than silently sending it.

## Network purpose separation

- Web search and remote inference may be allowed only through the foreground request gate.
- Model download is blocked by the ordinary request gate and requires a dedicated owner-confirmed workflow.
- Background sync and telemetry uploads are disabled.
- No network request may be retried indefinitely. Future adapters must use a small retry count, bounded timeouts, and cancellation.

## Acceptance tests before networking is enabled

1. Airplane mode supports all local features and produces zero network attempts.
2. No network request occurs when online mode is off.
3. Metered traffic is denied unless approved per request.
4. Data Saver blocks metered traffic.
5. Background sync, telemetry, and model downloads remain denied by the ordinary gate.
6. Every transport enforces actual sent/received byte ceilings, timeouts, and cancellation.
7. No private content is uploaded without an explicit data-scope confirmation.

Do not add Android INTERNET permission or a network client until a concrete transport uses this byte budget and its tests pass.
