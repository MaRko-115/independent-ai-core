# Architecture

## Current foundation

The project is a Cloudflare Workers-compatible JavaScript service with no runtime dependencies.

- `src/index.js`: HTTP routing, authentication gate, request validation, and explicit capability reporting.
- `src/http.js`: JSON responses, bounded JSON body parsing, and origin allowlisting.
- `test/api.test.js`: Node.js built-in tests.
- `.github/workflows/ci.yml`: syntax checks and tests on pushes and pull requests.

## Intended evolution

The core will grow behind stable interfaces rather than binding business logic to one AI vendor:

1. Provider interface and model registry.
2. Task router and bounded orchestration.
3. Conversation and memory stores.
4. Retrieval and file-processing services.
5. Tool execution with explicit permissions and audit records.
6. Multimodal adapters for image, audio, and video.

Each capability must have a defined interface, tests, documented limits, and a fallback policy before it is advertised as available.

## Current limitations

No model provider, database, vector index, file store, queue, agent runtime, or user interface is connected. The chat endpoint deliberately returns `501 inference_not_implemented` after authentication and validation. This is a foundation, not a working AI assistant yet.
