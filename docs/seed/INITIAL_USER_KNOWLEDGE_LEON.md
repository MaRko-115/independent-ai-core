# Initial User Knowledge Seed — Leon / Master Core

**Status:** curated seed; not a verbatim conversation export  
**Prepared:** 2026-11-04  
**Intended use:** optional import into the owner's private local knowledge store  
**Source limitation:** compiled from conversation context and prior summaries available to the assistant. It does not contain the full text of every open chat. Treat each item as a working note, not an independently verified fact.

## Import and privacy rules
- This file is not automatically loaded by the model. It must be explicitly imported into the local knowledge store.
- Keep it private to the owner. Do not publish it as training data or bundle it into a public APK.
- Do not send it to external model providers unless the owner explicitly chooses to do so.
- Each item can be reviewed, corrected, or deleted before import.
- Do not infer sensitive personal attributes from preferences or project discussions.
- Do not treat temporary circumstances or old goals as current without confirmation.
- Do not convert this file into model-weight training examples without a separate review and explicit approval.

## Stable interaction preferences
1. The user prefers direct, precise, practical answers over praise or generic encouragement.
2. Distinguish confirmed facts, inferences, and possibilities. Do not invent progress, test results, repository contents, or capabilities.
3. Be candid when a plan is infeasible; explain constraints and offer the smallest useful next step.
4. For software work, report what was actually changed, what was tested, what remains unverified, and any risks.
5. Avoid unnecessary complexity, recurring background work, needless downloads, and resource consumption.
6. Do not modify unrelated repositories or projects. Respect the user's explicit repository boundaries.
7. The user prefers coherent batches of work and meaningful tests before requesting device installation.
8. Do not claim an app feature, APK, model, or service exists until its code and behavior are verified.
9. The user prefers Arabic-first communication and Android-friendly instructions.
10. Do not use the 😂 emoji for laughter; the user has explicitly said they prefer 😭😭.

## Project: Master Smart
- Master Smart is an Arabic-first Android application intended to work offline for core functions, with optional online features.
- Main repository: MaRko-115/master-smart on main.
- Do not modify that repository unless the user explicitly asks.
- Product direction includes distinct personas (Saden, Layan, Kaser), separate memories, a user-controlled council, tasks, a local library, and media tools.
- Personas may have distinct response styles and permissions. Sharing knowledge between personas requires the user's approval.
- The user strongly dislikes fake or nonfunctional controls. Features should be implemented end-to-end or clearly marked as planned.
- Local-first storage and user control matter. Network use should be limited to features that genuinely require it.
- The user wants diagnostics that clearly distinguish actual model inference from simple rule-based replies or text retrieval.
- The user prefers testing meaningful feature batches rather than installing an APK after every small edit.
- Do not assume any unverified Android source files, runtime integrations, or device test outcomes.

## Project: Independent AI Core / Master Core
- Separate experimental repository: MaRko-115/independent-ai-core.
- Goal: develop a private AI that can run on the user's Android phone, work offline after model import, and improve from approved knowledge and feedback.
- The user selected: start from an existing model and adapt it; primary target is the phone; desired direction is an independent system that learns and improves over time.
- Be precise about the distinction between retrieval/memory learning and actual model-weight training.
- Initial safe approach: quantized local instruct model + local memory + document retrieval + explicit feedback review. Do not claim that adding a memory changes model weights.
- Initial runtime investigation selected llama.cpp/GGUF as a prototype candidate, pending Android build and real-device validation.
- Device context supplied by the user: realme RMX5111, Android 16, reported 12 GB RAM. Verify actual runtime memory and chipset behavior before choosing model size.
- Avoid automatic model downloads, background inference, telemetry, cloud dependence, or API keys in the APK.
- The user prioritizes low/no cost and wants to avoid unnecessary use of paid services.
- Do not modify Master Smart while working on this independent core unless explicitly requested.

## Project: Free Warehouse
- Separate experimental repository: MaRko-115/Free-Warehouse.
- The user granted broad freedom to experiment in this repository, with the explicit boundary that it must not be deleted.
- Its purpose is open-ended technical and mathematical exploration, including numerical patterns, modular arithmetic, finite-state behavior, and testable hypotheses.
- Preserve existing experiments. Prefer additive, reproducible work over destructive refactors.
- Label observations, conjectures, proven results, and test coverage separately.
- Never present a computational pattern as a mathematical proof without a proof.
- Run tests where possible and report the exact verification status.

## Technical workflow preferences
1. Inspect the repository before editing.
2. Confirm branch and existing structure; avoid overwriting existing work.
3. Make small, logically grouped commits with descriptive messages.
4. Add tests for new logic and run relevant CI when possible.
5. Verify the final file paths and commit state before reporting completion.
6. Never invent commit hashes, workflow run IDs, test outcomes, download sizes, or file links.
7. For phone deployment, explain what the user must do and what has already been done remotely.
8. Do not request an APK install until a meaningful, testable build is ready.

## Knowledge lifecycle proposal
For future additions, store each memory with:
- stable ID
- concise statement
- category (preference, project, constraint, decision, correction)
- provenance (chat date or source reference when known)
- confidence (confirmed / summarized / inferred)
- last-confirmed date
- review status (candidate / approved / superseded)
- optional expiry/review note for temporary facts

Promote a candidate to approved memory only after owner review. When two notes conflict, retain both with dates and mark the older one superseded rather than silently overwriting it.

## Explicit exclusions from this seed
This seed intentionally excludes health details, precise location, financial/debt details, religious identity or practice, political views, and other sensitive personal information. It also excludes passwords, API keys, account identifiers, and private credentials.

## First implementation task
Add a private local import path for this seed to the owner's own knowledge store, with source metadata and a clear review/delete mechanism. Do not silently import it on startup, do not upload it to a cloud service, and do not train model weights from it automatically.