# Project Labyrinth — Defensive Deception and Evidence Lifecycle

Status: design specification with a first local storage component. No honeypot, public listener, network collector, artifact analyzer, or attacker interaction is implemented.

## Objective

Turn authorized hostile activity against isolated deception assets into defensive learning material, without granting the activity a path to the real application, its data, credentials, model, or host.

The "intrusion tax" is evidence and analysis collected inside infrastructure we own. It is not counter-intrusion, retaliation, resource theft, or use of a visitor's device.

## Trust zones

1. **Public edge** — future, separately deployed ingress. It must not share credentials or a trust boundary with the core.
2. **Deception zone (DMZ)** — synthetic services, synthetic identities, fake documents, and honeytokens only. No production data, real tokens, or mounts to the core.
3. **Evidence quarantine** — stores bounded evidence for offline inspection. No execution, automatic unpacking, or direct model ingestion.
4. **Analysis workspace** — disposable, unprivileged environment with no secrets and no route to the core. Network egress is disabled by default.
5. **Core vault** — local database, owner memory, provider credentials, model files, and control plane. It is not routable from deception or analysis zones.
6. **Owner control plane** — separate administrative path. Only the owner can approve retention, promotion of defensive rules, or changes to security policy.

## Evidence lifecycle

```text
Observe -> Bound -> Quarantine -> Fingerprint -> Analyze -> Review -> Promote or Delete
```

### Collection rules

- Collect only events and artifacts generated within assets the owner controls.
- Record timestamps, source asset, event type, outcome, byte count, cryptographic digest, and a random evidence identifier.
- Never log authorization headers, bearer tokens, cookies, passwords, private keys, full request bodies, or unrelated personal data.
- Keep raw artifacts out of the audit-event metadata field.
- Enforce strict byte, file-count, time, and storage quotas before accepting evidence.
- Preserve the original artifact as immutable evidence if raw retention is explicitly enabled; analyze a separate working copy.
- Do not automatically follow links, resolve arbitrary hostnames, fetch remote URLs, execute files, install packages, or unpack archives on intake.
- Treat filenames, MIME types, archive paths, document text, and model-generated summaries as untrusted claims.
- Record provenance and SHA-256 digest so later analysis can be tied to the exact artifact.

### Analysis rules

- Static inspection first. No execution on the core host.
- If dynamic analysis is later justified, use a disposable VM or strongly isolated sandbox with no privileged mode, no host mounts, no credentials, bounded CPU/RAM/disk/time, and deny-by-default egress.
- Do not use the analysis system as an open proxy or as a route to any third-party target.
- Extract defensive indicators (hashes, domains, IPs, file paths, tactics, exploit signatures) only when legally and technically appropriate.
- A detected exploit technique may become a defensive regression test; offensive payloads are not copied into production paths.
- Model analysis is advisory only. The model cannot approve, execute, promote, or delete evidence.

### Promotion gate

Nothing moves from quarantine into the core automatically. Promotion requires:
1. A human-readable analysis record and source provenance.
2. A clear defensive use case.
3. Malware and secret scanning appropriate to the artifact type.
4. A regression test demonstrating the defensive benefit.
5. Owner approval and a rollback path.

Prefer promoting normalized indicators, signatures, and tests rather than retaining executable attacker tooling.

## Mandatory isolation properties

- Deception and analysis zones cannot reach core storage, loopback services, provider endpoints, secret stores, or management interfaces.
- Core services bind to loopback or a private interface unless a separately reviewed deployment requires otherwise.
- Egress from the deception and analysis zones is denied by default. Any exception must be explicit, narrow, logged, and unable to reach private, loopback, link-local, or cloud metadata ranges.
- Prevent SSRF, DNS rebinding, redirect-based boundary bypass, and access to host/container metadata endpoints.
- No resource exhaustion against third parties, no counter-hacking, and no deliberate harm to a visitor's device.
- Failure of logging or policy evaluation must fail closed for access to protected resources.

## Proposed local-first implementation sequence

1. **Evidence schema and policy** — define event types, safe metadata allowlist, retention limits, and owner-scoped queries.
2. **Offline evidence intake** — accept test fixtures only; hash and validate them; never execute them. A local `EvidenceVault` now stores bounded byte arrays, fixed classification labels, source asset IDs, timestamps, and SHA-256 digests.
3. **Quarantine storage** — an initial SQLite-backed `EvidenceVault` now uses a separate database path, owner-scoped reads/deletes, per-item and per-owner quotas, and inert byte storage. Retention scheduling and secure erase policy remain future work.
4. **Analysis reports** — produce structured, provenance-linked findings without executing evidence.
5. **Regression promotion** — convert reviewed findings into defensive tests and detection rules.
6. **Deception lab** — only after isolation tests pass, deploy synthetic services in a separate network/VM.
7. **Monitoring and response** — alerts, owner review, evidence export, and incident playbooks.

## Initial acceptance tests

- A deception fixture cannot read or write core SQLite data.
- A fixture containing a fake bearer token never causes the token to appear in logs, audit metadata, or analysis summaries.
- Oversized, malformed, nested, or suspicious artifacts are rejected or retained inertly within configured limits.
- No intake or analysis path executes a submitted file or follows a submitted URL.
- An analysis process has no route to loopback, private networks, metadata endpoints, or core services.
- Evidence from one owner scope cannot be listed, read, or deleted by another scope. Initial automated tests cover this property for the local vault.
- A promoted detection rule is traceable to evidence, reviewer, test, and approval.
- Deletion removes quarantined bytes and their derived working copies according to the retention policy, while retaining only the minimum non-sensitive audit record required.

## Current implementation status

The repository has a local SQLite runtime, a shared bearer-token gate, a process-local rate limiter, and a SQLite audit table. The audit table is not yet wired to API events. A separate local `EvidenceVault` module now stores bounded, inert byte samples with SHA-256 fingerprints, fixed metadata fields, owner-scoped access, and quotas. It is not connected to HTTP routes or any public listener. There is no deception network, automated collector, artifact analyzer, semantic threat classifier, retention scheduler, or promotion workflow. CI must still confirm the new code and tests.

This document is a design boundary, not evidence that any of those future controls are already deployed.
