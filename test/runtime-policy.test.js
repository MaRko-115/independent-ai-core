import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLocalTask } from "../src/device/runtime-policy.js";

const profile = (overrides = {}) => ({
  availableMemoryMb: 4096,
  freeStorageMb: 20_000,
  batteryPercent: 80,
  charging: false,
  thermalStatus: "none",
  networkMetered: true,
  ...overrides
});

test("low-intensity local reads and metadata filters do not require charging or unmetered network", () => {
  assert.equal(evaluateLocalTask({ task: "cache-read", profile: profile() }).allowed, true);
  assert.equal(evaluateLocalTask({ task: "metadata-filter", profile: profile({ networkMetered: true }) }).allowed, true);
});

test("hash verification pauses at severe thermal status", () => {
  const result = evaluateLocalTask({ task: "hash-verify", profile: profile({ thermalStatus: "severe" }) });
  assert.deepEqual(result, { allowed: false, reason: "device-thermal-severe", retryable: true });
});

test("critical thermal states stop every task", () => {
  for (const thermalStatus of ["critical", "emergency", "shutdown"]) {
    assert.equal(evaluateLocalTask({ task: "cache-read", profile: profile({ thermalStatus }) }).allowed, false);
  }
});

test("medium local tasks require an explicit user action", () => {
  const result = evaluateLocalTask({ task: "local-index", profile: profile(), userInitiated: false });
  assert.equal(result.reason, "user-action-required");
});

test("medium local tasks require safe thermal, memory, storage and battery conditions", () => {
  const cases = [
    [profile({ thermalStatus: "moderate" }), "device-thermal-elevated"],
    [profile({ availableMemoryMb: 900 }), "insufficient-available-memory"],
    [profile({ freeStorageMb: 128 }), "insufficient-free-storage"],
    [profile({ batteryPercent: 20 }), "battery-below-local-task-floor"]
  ];
  for (const [deviceProfile, reason] of cases) {
    const result = evaluateLocalTask({ task: "text-extract", profile: deviceProfile, userInitiated: true });
    assert.equal(result.allowed, false);
    assert.equal(result.reason, reason);
    assert.equal(result.retryable, true);
  }
});

test("charging permits a medium task below the battery floor when other gates pass", () => {
  const result = evaluateLocalTask({
    task: "small-classification",
    profile: profile({ batteryPercent: 15, charging: true }),
    userInitiated: true
  });
  assert.equal(result.allowed, true);
});

test("small model inference remains disabled until device benchmarks exist", () => {
  const result = evaluateLocalTask({
    task: "small-model-inference",
    profile: profile(),
    userInitiated: true
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "model-inference-disabled-pending-device-benchmarks");
});

test("invalid runtime profiles and unknown tasks are rejected", () => {
  assert.throws(() => evaluateLocalTask({ task: "local-index", profile: null }), /profile/);
  assert.throws(() => evaluateLocalTask({ task: "unknown", profile: profile() }), /Unknown local task/);
  assert.throws(() => evaluateLocalTask({ task: "cache-read", profile: profile({ batteryPercent: 101 }) }), /invalid resource values/);
});
