import { runSafeBenchmark } from "../src/core/performance.js";
import { LocalIntentProvider } from "../src/providers/local-intent.js";

const provider = new LocalIntentProvider();
const messages = [{ role: "user", content: "7 * 8" }];

const report = await runSafeBenchmark({
  operation: () => provider.generate({ messages }),
  warmup: 2,
  iterations: 20,
  maxIterations: 100,
  maxDurationMs: 2_000
});

console.log(JSON.stringify({
  benchmark: "independent-ai-core-local-intent",
  note: "This is a software latency/memory smoke test, not a phone thermal test.",
  ...report
}, null, 2));
