# Master Core — Android On-Device Development Plan

Status: planning and implementation baseline
Target device: realme RMX5111, Android 16, reported 12 GB RAM
Repository: MaRko-115/independent-ai-core
Scope: independent from Master Smart app repository

## Product goal

Build a private, owner-controlled AI that runs directly on Android, remains useful offline, and improves over time from user-approved knowledge and feedback. The phone is the primary runtime, not a remote server.

## Important distinction: learning vs. training

The first versions will **not** continuously fine-tune model weights on the phone. That would be costly, difficult to validate, and likely to degrade responses without curated training data.

Instead, continuous improvement will be implemented as a local learning loop:

1. User-approved memory capture.
2. Import of user-selected documents and notes.
3. Local retrieval of relevant knowledge at inference time.
4. Feedback labels (helpful / incorrect / correction).
5. Review queue for candidate memories and corrections.
6. Explicit approval before promoted knowledge becomes persistent.
7. Reversible edits, deletion, and export.

This is persistent knowledge learning, not claims of online weight training. Later, optional LoRA/fine-tuning can be investigated only if the device/runtime, dataset quality, and thermal/battery limits justify it.

## Non-negotiable constraints

- Offline-first; no internet access, model download, sync, or telemetry by default.
- No background learning jobs or background model inference.
- Network/model downloads require an explicit user action.
- No API keys or secrets embedded in the APK or repository.
- Local data remains on device; no cloud dependency for core chat.
- Keep Master Smart repository untouched.
- Avoid excessive battery, heat, memory pressure, and storage use.
- Clearly distinguish model-generated answers, retrieved memories, and simple fallback rules.
- Never claim the model has learned from a message unless a memory/feedback operation actually saved it.
- Provide controls to pause, inspect, export, and delete learned data.
- Model and runtime licenses must be checked before bundling or distributing weights.

## Architecture target

### Android application layer
- Kotlin + Android UI (Compose if the existing project supports it).
- Local model runtime adapter behind a small interface.
- Room or SQLite for conversations, memory records, feedback, and model metadata.
- WorkManager is **not** used for model inference or autonomous learning in the initial design.
- Foreground-only inference with cancellation and lifecycle cleanup.
- User-visible model state: not downloaded / downloaded / loading / ready / error / unloading.

### Inference layer
Define a runtime-neutral interface:
- load(modelPath, config)
- generate(prompt, options, cancellation)
- unload()
- state()
- capabilities()

Do not couple memory, persona logic, or chat UI directly to a particular inference engine.

### Knowledge and memory
Each record should include:
- stable ID
- content
- source type (user memory, imported document, feedback correction)
- source reference
- creation/update timestamps
- approval state
- optional tags
- confidence/provenance
- user-editable and deletable status

Retrieval must return source references and avoid silently overriding the base model's answer with unverified content.

### Persona layer
Personas such as Saden and Kaser are prompt/configuration profiles over the same model initially. Separate persona memories by default; shared memory requires explicit user approval. Persona instructions are not model training.

## Model selection policy

Do not select a model solely from parameter count or phone RAM. Before download, verify:
- Android runtime compatibility (Android ABI and supported acceleration)
- model format and quantization
- Arabic quality and tokenizer support
- actual model file size
- runtime peak memory, not just static weight size
- license and redistribution terms
- inference speed, thermal behavior, and battery use
- context length and KV-cache cost

First prototype should use a small quantized instruct model (roughly 1B–3B parameters) as a compatibility/performance baseline. A larger model is considered only after measured device tests. The app must support a user-selected model file rather than hard-code one model.

## Delivery phases

### Phase 0 — baseline and compatibility (current)
- Record current repository architecture and constraints.
- Keep existing Node/Cloudflare code separate from Android on-device inference.
- Document runtime/model requirements and failure states.
- No model download or device installation without user action.

### Phase 1 — Android runtime proof
- Build a minimal Android test harness independent of Master Smart.
- Import a user-selected model file.
- Load/unload safely in foreground.
- Generate one short Arabic response.
- Record load time, generation latency, peak memory if available, and errors.
- Verify airplane-mode operation.

### Phase 2 — local chat and memory
- Add local conversation history.
- Add user-approved memory save/edit/delete.
- Add retrieval into prompts with source attribution.
- Add persona-specific memory namespaces.

### Phase 3 — controlled improvement loop
- Collect optional user feedback locally.
- Turn corrections into reviewable candidate knowledge.
- Promote only after user approval.
- Add regression tests for accepted corrections.
- No automatic weight modification.

### Phase 4 — integration
- Define a versioned, local-only integration contract with Master Smart.
- Keep integration disabled until user explicitly enables it.
- No loopback assumptions unless the Android service is actually implemented and tested.

## Acceptance criteria for the first on-device prototype

- Runs with internet disabled after model import.
- Does not request network permission unless a later explicit feature requires it.
- Model load, inference, cancellation, and unload are observable.
- No inference continues after leaving the chat screen.
- App remains responsive and does not crash on model load failure.
- User can delete model files and learned data separately.
- No background inference or telemetry.
- Tests distinguish mocked runtime tests from real-device inference tests.

## Current limitations

The current repository is primarily a Node.js/SQLite API and local web console. It is **not yet** an Android on-device inference engine. Existing API/provider routing and local memory retrieval are useful foundations, but cannot be presented as a local LLM. The Android runtime proof is a separate deliverable and requires an actual Android project/runtime integration and device validation.
