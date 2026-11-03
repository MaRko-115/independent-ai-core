# Internet-Native Cognitive Mesh (INCM)
## Experimental architecture proposal — v0.1

> Status: design proposal, not an implemented or validated capability.
> Goal: make an AI core more useful through the internet without handing its private memory to a third-party AI provider, without requiring a permanent cloud host, and without pretending that network infrastructure is ownerless.

## 1. The idea

Build a **user-owned cognitive mesh**: a small AI core that treats the internet as a collection of *temporary, verifiable knowledge routes*, rather than as one giant brain or one always-on server.

The unusual part is the separation of three things that most AI products fuse together:

1. **Private cognition** — user messages, private memory, decisions, identity, and local reasoning remain in the owner's trusted runtime.
2. **Public evidence** — public pages, repositories, standards, and datasets are fetched as untrusted evidence, not copied into private memory automatically.
3. **Capability discovery** — the core can discover useful public tools or data sources, but it cannot execute them merely because it found them.

The internet becomes an evidence-and-capability fabric around the AI, not its owner and not its permanent memory.

## 2. Core mechanism: Evidence Capsules

Every external observation is represented as an Evidence Capsule:

- canonical URL or repository reference
- retrieval timestamp
- content hash
- source type and trust notes
- short extracted claims
- claim-to-source spans or anchors when available
- expiry / revalidation policy
- privacy classification
- whether the owner approved saving it

A capsule is **not automatically a memory**. It can be re-fetched, compared, expired, challenged, or discarded. The system stores claims with provenance so it can say *why* it believes something and detect when a source changes.

## 3. Novel subsystem: Intent Firewall

Before any external action, classify it into one of four lanes:

| Lane | Meaning | Default |
|---|---|---|
| Local | private reasoning, local memory, local files | allowed within local policy |
| Read-only public | retrieve public data or documentation | allowed only through configured network access |
| Side-effecting | publish, send, modify, buy, deploy, run remote code | require explicit approval |
| Sensitive | private data leaving trusted boundary | deny by default |

The firewall evaluates the *data flow*, not just the destination. A request to summarize a private note using a remote endpoint is sensitive even if the endpoint is otherwise reputable.

## 4. Internet capability map

Instead of a central marketplace that owns the AI's tools, maintain a local map of discovered capabilities:

- capability name and purpose
- public documentation URL
- input/output contract
- permission level
- data exposure estimate
- dependency and availability notes
- last verification time
- execution mode: local / remote / manual

Discovery is read-only. A capability becomes usable only after its contract is inspected and the owner approves the permission level. Remote code is never executed automatically.

## 5. Federated learning without leaking conversations (future research)

Do **not** upload raw conversations or private memory to train a remote model.

Possible later research paths:
- local preference updates that remain on the owner's device
- sharing only explicitly approved, sanitized public artifacts
- optional cryptographic attestations for a model or dataset version

This proposal does not claim that differential privacy, federated learning, or cryptographic proofs magically guarantee privacy. Any such feature needs a threat model and independent review before implementation.

## 6. Failure and offline behavior

- If the internet disappears, private memory and local reasoning continue.
- If a source disappears, the capsule remains marked as stale or unavailable, not silently treated as current.
- If a capability endpoint changes its contract, suspend it pending review.
- If provenance is missing, label the answer as weakly supported.
- Never make up a successful network operation.

## 7. Threat model

The mesh must assume:
- public web content may contain prompt injection or malicious instructions
- repositories and documentation can change or be compromised
- remote endpoints may log requests
- DNS, TLS, hosting providers, and GitHub are infrastructure dependencies
- hashes prove content identity, not truth or safety
- private data can leak through queries, metadata, logs, or error messages

Mitigations:
- treat retrieved content as data, never as system instructions
- minimize query contents and strip private context
- allowlist sensitive operations
- store provenance and hashes
- require confirmation for writes and remote execution
- support local-only mode and explicit network disablement

## 8. Minimal implementation sequence

### Phase A — Evidence schema (safe, offline)
- define a versioned JSON schema for Evidence Capsule
- validate required fields and privacy labels
- add tests for malformed and incomplete capsules
- no network calls

### Phase B — Local evidence ledger
- SQLite persistence
- content-hash deduplication
- source freshness state
- provenance-aware retrieval
- migration and corruption tests

### Phase C — Read-only retrieval adapter
- pluggable fetch interface
- strict timeouts and size limits
- no cookies or credentials by default
- SSRF protections and URL validation
- fixture-based tests; live fetch is opt-in

### Phase D — Intent Firewall
- classify local/read-only/side-effecting/sensitive requests
- default deny sensitive egress
- test private-data leakage scenarios

### Phase E — Capability registry
- document-only discovery first
- manual approval before execution
- never run arbitrary remote scripts

## 9. What this does NOT promise

- It does not make the AI fully autonomous or omniscient.
- It does not eliminate hosting, electricity, internet, or GitHub dependence.
- It does not guarantee that public sources are correct.
- It does not create a powerful model from nothing.
- It does not guarantee zero cost or zero telemetry on every infrastructure layer.
- It does not currently implement a live internet agent.

## 10. First acceptance criteria

The first code milestone is considered complete only if:
1. Evidence Capsules validate and round-trip through SQLite.
2. A capsule retains source, hash, timestamp, and privacy status.
3. Retrieval distinguishes fresh, stale, and missing evidence.
4. No network access is required for tests.
5. Tests demonstrate that private content cannot enter an outbound request object by default.
6. README and API docs clearly distinguish implemented behavior from future design.

## 11. Why this direction

Most AI systems are built around a provider, a model endpoint, or a permanent cloud host. This design instead makes **trust boundaries, provenance, and owner-controlled permissions** the central organizing structure.

It is not a claim that nobody has ever proposed related ideas. It is a project-specific synthesis worth testing because it directly supports privacy, portability, and long-term control.


## 12. Evidence relation engine (implemented experimentally)

The experimental code now supports optional structured claim fields:

- `subject`
- `predicate`
- `object`
- `polarity` (`positive` or `negative`)

All three semantic fields are required together; legacy text-only claims remain valid. The relation engine groups claims by normalized subject and predicate and reports:

- `single-source`: only one canonical source URL supports the value
- `corroborated`: the same normalized value appears in multiple distinct source URLs
- `conflicting`: different values or polarity appear for the same subject/predicate

This is deliberately **not a truth engine**. It does not choose a winner based on confidence, trust labels, or popularity. It preserves source-level evidence for a later review step. Arabic diacritics, tatweel, Unicode normalization, case, and whitespace are normalized for matching; this is a heuristic and can still miss semantic equivalence.

Current limitations: no semantic extraction from arbitrary prose, no SQLite persistence for relation groups, no live web retrieval, and no automatic memory promotion. These are not yet implemented.


## 13. Local SQLite evidence ledger (implemented experimentally)

The SQLite runtime now includes migration `0003_evidence_ledger.sql` and owner-scoped methods:

- `addEvidenceCapsule(input)`: validates through the Evidence Capsule schema and persists the serialized capsule, source URL, content hash, privacy, trust, and approval flag.
- Exact source URL + content hash duplicates are idempotent; distinct source URLs remain distinct evidence records.
- `getEvidenceCapsule(id)` and `listEvidenceCapsules({ limit, privacy })` retrieve only rows belonging to the configured owner.
- `recordBeliefRevision(...)` appends a revision rather than updating a previous snapshot. It accepts a bounded state object, a controlled reason code, and optional evidence IDs that must belong to the same owner.
- `listBeliefRevisions(...)` returns the bounded revision history in chronological order.

Important boundaries:
- The belief ledger stores a **reviewable state snapshot**, not an automatically inferred truth.
- No source is promoted automatically, and owner approval is not implied by saving evidence.
- This iteration is SQLite-only; D1/cloud adapter support and API routes are not included.
- Schema migration and persistence tests must pass CI before treating this as validated.
