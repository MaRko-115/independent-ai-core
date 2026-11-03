# Android-First Runtime Decision — v0.1

Status: architecture decision for the next implementation phase. This document does not claim that an Android runtime or APK exists.

## Decision

The Infinix GT 20 Pro is the primary and self-contained host for the first usable version of Independent AI Core. A PC is not required for normal operation, inference, storage, or startup. Internet access is optional and must be explicitly enabled by the owner for features that need it.

The phone is not a thin client for a remote server. It owns the local runtime, local database, model files, and user-controlled network state.

## Why the current implementation cannot simply be installed on Android

The current core is a Node.js ES-module application. Its local persistence path uses Node's built-in `node:sqlite`, and the documented local server uses Node's HTTP runtime. The current phone-client contract describes a remote core and a read-only cache. Neither is an Android application.

Therefore, do not attempt to make the phone host the current Node server by installing Termux, and do not describe the current repository as already Android-compatible.

## Target Android architecture

- **Application shell:** native Android app (Kotlin; UI framework to be selected with the first app skeleton).
- **Runtime coordinator:** Android service/component with explicit start/stop controls; no always-on background inference by default.
- **Local persistence:** SQLite through Android-supported APIs (Room is the default candidate), with schema migrations and transactional writes.
- **Model runtime:** an isolated adapter interface. Evaluate an Android-compatible on-device inference engine and model format against the actual device before selecting or bundling weights. No model size or tokens/second claim until measured on the Infinix.
- **Knowledge pipeline:** local document metadata, bounded extraction, indexing, and retrieval; imported content remains on-device unless the owner explicitly invokes a network feature.
- **Secrets:** Android Keystore-backed encryption for app-held secrets; no provider key or permanent bearer token in source, APK assets, logs, or exported backups.
- **Network boundary:** disabled/offline mode is a first-class state. Network providers and web retrieval are unavailable when the owner turns connectivity off. No inbound listener or public endpoint is required for the phone-hosted design.
- **Resource governor:** use live Android memory, storage, battery, charging, and thermal APIs before scheduling work. Stop or defer inference under thermal pressure or low battery; do not infer safety from the phone's advertised RAM alone.

## Operating modes

1. **Offline local mode:** local UI, local memory, local knowledge retrieval, and any locally installed model that passes device benchmarks.
2. **Online opt-in mode:** explicitly enabled network retrieval or remote provider calls. The UI must identify when a request leaves the device and must not silently upload conversations or files.
3. **Paused mode:** stop inference and background work; retain local data.

Turning off Wi-Fi/mobile data must not break local storage or local-only features.

## Migration strategy

1. Keep the existing Node.js test harness and server separate from the Android runtime. Do not require a PC for the final product.
2. Inventory reusable, platform-neutral algorithms and define language-neutral contracts for storage, inference, retrieval, and permissions.
3. Create a native Android application module and a minimal offline smoke test before integrating models.
4. Implement encrypted local persistence and explicit import/export boundaries.
5. Add the inference adapter only after a benchmark on the target phone establishes a safe model/runtime combination.
6. Add opt-in network adapters last. No cloud host, Cloudflare dependency, or always-on external server is part of the target architecture.

## Acceptance criteria

- App launches and opens its local database with airplane mode enabled.
- User can create, read, and delete a local test memory while offline.
- Local data survives force-stop and device restart.
- No network request occurs in offline mode (verified by tests or instrumentation).
- Runtime coordinator respects live thermal, memory, storage, and battery gates.
- Model inference is disabled until a measured device profile and stress test are recorded.
- No background model loop or periodic sync runs without explicit owner action.
- CI builds the Android module and runs unit tests before any APK is presented as usable.

## Explicit non-goals

- No PC-hosted brain or PC requirement for normal use.
- No Termux dependency.
- No Cloudflare dependency.
- No automatic upload of conversations, private files, or device telemetry.
- No claim of unlimited free compute, storage, or battery.
- No APK release claim until an Android build and on-device smoke test succeed.
