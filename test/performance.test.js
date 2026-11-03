import test from "node:test";
import assert from "node:assert/strict";
import { runSafeBenchmark } from "../src/core/performance.js";

test("safe benchmark returns latency, memory and explicit safety limits", async () => {
  let count = 0;
  const result = await runSafeBenchmark({
    operation: async () => { count += 1; },
    warmup: 1,
    iterations: 5,
    maxIterations: 10,
    maxDurationMs: 500
  });
  assert.equal(count, 6);
  assert.equal(result.iterations_completed, 5);
  assert.equal(result.safety.bounded, true);
  assert.equal(result.safety.thermal_measurement, false);
  assert.ok(result.latency_ms.p95 >= 0);
  assert.ok(result.memory_bytes.heap_used_after > 0);
});

test("safe benchmark rejects unbounded or invalid settings", async () => {
  await assert.rejects(runSafeBenchmark({ operation: () => {}, iterations: 101 }), RangeError);
  await assert.rejects(runSafeBenchmark({ operation: () => {}, maxDurationMs: 20 }), RangeError);
});
