import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EvidenceVault } from "../src/evidence/evidence-vault.js";

function addEvidence(vault, bytes = Buffer.from("synthetic evidence")) {
  return vault.storeEvidence({
    sourceAsset: "decoy-web-01",
    kind: "file-sample",
    bytes
  });
}

test("analysis report is bounded, provenance-linked, and non-executable metadata", () => {
  const vault = new EvidenceVault();
  try {
    const evidence = addEvidence(vault);
    const report = vault.createAnalysisReport({
      evidenceId: evidence.id,
      classification: "suspicious",
      confidence: 82,
      summary: "Repeated authentication probing observed in synthetic fixture.",
      findings: [
        { type: "auth-pattern", value: "repeated-invalid-login", severity: "medium", detail: "Synthetic test indicator." },
        { type: "file-hash", value: evidence.sha256, severity: "low" }
      ],
      createdAt: "2026-11-02T09:00:00.000Z"
    });

    assert.equal(report.evidence_id, evidence.id);
    assert.equal(report.evidence_sha256, evidence.sha256);
    assert.equal(report.status, "draft");
    assert.equal(report.findings.length, 2);
    assert.equal(Object.hasOwn(report, "bytes"), false);
    assert.equal(Object.hasOwn(report, "payload"), false);
    assert.equal(vault.listAnalysisReports()[0].id, report.id);
  } finally {
    vault.close();
  }
});

test("analysis report rejects unbounded, executable-shaped, or invalid fields", () => {
  const vault = new EvidenceVault();
  try {
    const evidence = addEvidence(vault);
    const base = {
      evidenceId: evidence.id,
      classification: "unknown",
      confidence: 50,
      summary: "Manual review pending."
    };

    assert.throws(() => vault.createAnalysisReport({ ...base, confidence: 101 }), /confidence/);
    assert.throws(() => vault.createAnalysisReport({ ...base, classification: "execute" }), /classification/);
    assert.throws(() => vault.createAnalysisReport({ ...base, summary: " " }), /summary/);
    assert.throws(() => vault.createAnalysisReport({
      ...base,
      findings: [{ type: "other", value: "x", severity: "low", command: "run-me" }]
    }), /unsupported fields/);
    assert.throws(() => vault.createAnalysisReport({
      ...base,
      findings: [{ type: "url", value: "https://example.invalid", severity: "high" }]
    }), /type or severity/);
    assert.throws(() => vault.createAnalysisReport({
      ...base,
      findings: [{ type: "other", value: "bad\u0001value", severity: "low" }]
    }), /control characters/);
    assert.throws(() => vault.createAnalysisReport({
      ...base,
      findings: Array.from({ length: 21 }, () => ({ type: "other", value: "x", severity: "info" }))
    }), /at most 20/);
  } finally {
    vault.close();
  }
});

test("reports are owner-scoped, review is one-way, and evidence deletion removes reports", () => {
  const directory = mkdtempSync(join(tmpdir(), "evidence-reports-"));
  const path = join(directory, "evidence.sqlite");
  const ownerA = new EvidenceVault(path, "owner-a");
  const ownerB = new EvidenceVault(path, "owner-b");
  try {
    const evidence = addEvidence(ownerA);
    const report = ownerA.createAnalysisReport({
      evidenceId: evidence.id,
      classification: "malicious",
      confidence: 91,
      summary: "Synthetic fixture matches a known defensive test pattern.",
      findings: [{ type: "behavior", value: "credential-guessing-pattern", severity: "high" }]
    });

    assert.equal(ownerB.readAnalysisReport(report.id), null);
    assert.equal(ownerB.listAnalysisReports().length, 0);
    assert.equal(ownerB.reviewAnalysisReport(report.id, {
      decision: "reviewed", reviewerId: "owner-review"
    }), false);

    assert.equal(ownerA.reviewAnalysisReport(report.id, {
      decision: "reviewed", reviewerId: "owner-review",
      reviewedAt: "2026-11-02T09:10:00.000Z"
    }), true);
    assert.equal(ownerA.readAnalysisReport(report.id).status, "reviewed");
    assert.equal(ownerA.reviewAnalysisReport(report.id, {
      decision: "rejected", reviewerId: "owner-review"
    }), false);

    assert.equal(ownerA.deleteEvidence(evidence.id), true);
    assert.equal(ownerA.readAnalysisReport(report.id), null);
    assert.equal(ownerA.listAnalysisReports().length, 0);
  } finally {
    ownerA.close();
    ownerB.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
