import { performance } from "node:perf_hooks";

/**
 * Run a bounded, low-impact benchmark. It measures latency and memory only;
 * it does not attempt to heat the device, allocate large buffers, or stress all cores.
 */
export async function runSafeBenchmark({
  operation,
  warmup = 2,
  iterations = 20,
  maxIterations = 100,
  maxDurationMs = 2_000
} = {}) {
  if (typeof operation !== "function") throw new TypeError("operation must be a function.");
  if (!Number.isInteger(warmup) || warmup < 0 || warmup > 5) throw new RangeError("warmup must be between 0 and 5.");
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > maxIterations) {
    throw new RangeError(`iterations must be between 1 and ${maxIterations}.`);
  }
  if (!Number.isFinite(maxDurationMs) || maxDurationMs < 100 || maxDurationMs > 10_000) {
    throw new RangeError("maxDurationMs must be between 100 and 10000.");
  }

  for (let i = 0; i < warmup; i += 1) await operation();

  const latencies = [];
  const start = performance.now();
  const cpuStart = process.cpuUsage();
  const memoryBefore = process.memoryUsage();

  for (let i = 0; i < iterations; i += 1) {
    if (performance.now() - start >= maxDurationMs) break;
    const sampleStart = performance.now();
    await operation();
    latencies.push(performance.now() - sampleStart);
  }

  const elapsedMs = performance.now() - start;
  const cpu = process.cpuUsage(cpuStart);
  const memoryAfter = process.memoryUsage();
  const sorted = [...latencies].sort((a, b) => a - b);
  const percentile = (p) => sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]
    : 0;

  return {
    iterations_completed: latencies.length,
    elapsed_ms: Number(elapsedMs.toFixed(2)),
    latency_ms: {
      min: Number((sorted[0] ?? 0).toFixed(3)),
      median: Number(percentile(0.5).toFixed(3)),
      p95: Number(percentile(0.95).toFixed(3)),
      max: Number((sorted.at(-1) ?? 0).toFixed(3))
    },
    cpu_ms: Number(((cpu.user + cpu.system) / 1000).toFixed(2)),
    memory_bytes: {
      heap_used_before: memoryBefore.heapUsed,
      heap_used_after: memoryAfter.heapUsed,
      rss_before: memoryBefore.rss,
      rss_after: memoryAfter.rss
    },
    safety: {
      bounded: true,
      max_iterations: maxIterations,
      max_duration_ms: maxDurationMs,
      thermal_measurement: false,
      device_stress_test: false
    }
  };
}
