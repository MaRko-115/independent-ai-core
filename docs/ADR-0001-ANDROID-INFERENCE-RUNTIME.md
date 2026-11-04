# ADR-0001: Android Local Inference Runtime

Status: accepted for prototype, pending device benchmark
Date: 2026-11-04

## Decision

Use **llama.cpp with its Android/Kotlin binding path and GGUF models** as the first runtime proof. Keep it behind the runtime-neutral interface in ANDROID_ON_DEVICE_PLAN.md.

Primary references:
- Official llama.cpp Android documentation and Android GUI example:
  https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md
- Official Android example source:
  https://github.com/ggml-org/llama.cpp/tree/master/examples/llama.android

## Why this is the first choice

- Supports loading a GGUF model selected from Android shared storage and copying it into app-private storage.
- Provides a Kotlin-facing Android example and streaming generation.
- Supports CPU execution as a fallback and can be built for arm64-v8a.
- GGUF ecosystem gives us flexibility to test small quantized models without tying the product to one model vendor.
- It is open source and does not require a cloud account or hosted inference.

This is a runtime choice, not a claim that every backend or model will perform well on RMX5111. The actual chipset, GPU driver, memory pressure, and sustained thermal performance still need a device benchmark.

## Alternatives considered

### Google MediaPipe LLM Inference
Google's documentation says the MediaPipe LLM Inference API is in maintenance-only mode and recommends LiteRT-LM for new projects:
https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/android

Do not start a new implementation on the old MediaPipe API. LiteRT-LM may be revisited if its supported model formats and model ecosystem fit our Arabic model needs.

### Third-party llama.cpp Kotlin bindings
Community bindings may be useful, but the first proof should prefer the official llama.cpp Android example where feasible. Any third-party wrapper must be checked for source freshness, license, native build reproducibility, and device validation before adoption.

## Model candidate policy

No model is bundled or automatically downloaded in the first runtime proof.

Candidate selection must be done after the runtime builds. For the first performance test, compare at least one 0.5B–1.5B parameter instruct model in Q4 quantization, and then a larger 2B–3B candidate only if the smaller model fits memory and latency budgets.

Measure on the real device:
- cold load time
- first-token latency
- tokens/second
- peak process memory
- crash/OOM rate
- device temperature and battery impact over a short controlled session
- Arabic instruction-following quality on a fixed test set

Do not infer performance from the advertised 12 GB RAM alone. Android system memory, runtime overhead, context/KV cache, and native allocations all matter.

## Privacy and permission requirements

- The prototype must not have INTERNET permission unless a separate, user-requested download feature is introduced.
- Model import should use Android's Storage Access Framework file picker.
- Copy selected model into app-private storage; validate available disk space before copying.
- No background model downloads, inference, analytics, or sync.
- A model's license must be reviewed separately from the runtime's license.
