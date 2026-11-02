import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EvidenceVault } from "../src/evidence/evidence-vault.js";

test("evidence vault stores inert bytes with a verifiable digest", () => {
  const vault = new EvidenceVault();
  try {
    const sample = Buffer.from("synthetic hostile sample");
    const stored = vault.storeEvidence({
      sourceAsset: "decoy-web-01",
      kind: "file-sample",
      bytes: sample,
      observedAt: "2026-11-02T08:00:00.000Z",
      storedAt: "2026-11-02T08:01:00.000Z"
    });
    const read = vault.readEvidence(stored.id);
    assert.equal(stored.sha256, createHash("sha256").update(sample).digest("hex"));
    assert.deepEqual(read.bytes, sample);
    assert.equal(read.byte_length, sample.length);
    assert.equal(vault.listEvidence()[0].id, stored.id);
    assert.equal(Object.hasOwn(vault.listEvidence()[0], "bytes"), false);
  } finally {
    vault.close();
  }
});

test("evidence vault enforces per-item and total quotas", () => {
  const vault = new EvidenceVault(":memory:", "quota-owner", {
    maxBytes: 8,
    maxEntries: 1,
    maxTotalBytes: 8
  });
  try {
    assert.throws(() => vault.storeEvidence({
      sourceAsset: "decoy-01", kind: "other", bytes: Buffer.alloc(9)
    }), /per-item limit/);
    const item = vault.storeEvidence({
      sourceAsset: "decoy-01", kind: "other", bytes: Buffer.alloc(8)
    });
    assert.throws(() => vault.storeEvidence({
      sourceAsset: "decoy-01", kind: "other", bytes: Buffer.from([1])
    }), /entry quota/);
    assert.equal(vault.deleteEvidence(item.id), true);
  } finally {
    vault.close();
  }
});

test("evidence vault rejects unbounded metadata and invalid artifacts", () => {
  const vault = new EvidenceVault();
  try {
    assert.throws(() => vault.storeEvidence({
      sourceAsset: "../core", kind: "other", bytes: Buffer.from([1])
    }), /valid sourceAsset/);
    assert.throws(() => vault.storeEvidence({
      sourceAsset: "decoy-01", kind: "unknown", bytes: Buffer.from([1])
    }), /valid sourceAsset/);
    assert.throws(() => vault.storeEvidence({
      sourceAsset: "decoy-01", kind: "other", bytes: Buffer.alloc(0)
    }), /non-empty byte array/);
    assert.throws(() => vault.storeEvidence({
      sourceAsset: "decoy-01", kind: "other", bytes: Buffer.from([1]), observedAt: "not-a-date"
    }), /valid timestamp/);
  } finally {
    vault.close();
  }
});

test("evidence access is scoped to the configured owner", () => {
  const directory = mkdtempSync(join(tmpdir(), "evidence-vault-"));
  const path = join(directory, "evidence.sqlite");
  const ownerA = new EvidenceVault(path, "owner-a");
  const ownerB = new EvidenceVault(path, "owner-b");
  try {
    const item = ownerA.storeEvidence({
      sourceAsset: "decoy-01", kind: "auth-probe", bytes: Buffer.from("synthetic")
    });
    assert.equal(ownerA.readEvidence(item.id).id, item.id);
    assert.equal(ownerB.readEvidence(item.id), null);
    assert.equal(ownerB.deleteEvidence(item.id), false);
    assert.equal(ownerB.listEvidence().length, 0);
    assert.equal(ownerA.deleteEvidence(item.id), true);
  } finally {
    ownerA.close();
    ownerB.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
