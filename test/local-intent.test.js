import test from "node:test";
import assert from "node:assert/strict";
import { LocalIntentProvider } from "../src/providers/local-intent.js";
import { ProviderError } from "../src/providers/contracts.js";

const provider = new LocalIntentProvider();

test("local provider answers a simple Arabic greeting without external services", async () => {
  const result = await provider.generate({ messages: [{ role: "user", content: "السلام عليكم" }] });
  assert.equal(result.provider, "local-intent");
  assert.match(result.text, /النواة المحلية/);
});

test("local provider performs bounded simple arithmetic", async () => {
  const result = await provider.generate({ messages: [{ role: "user", content: "7 * 8" }] });
  assert.equal(result.text, "النتيجة: 56");
});

test("local provider handles division by zero safely", async () => {
  const result = await provider.generate({ messages: [{ role: "user", content: "9 / 0" }] });
  assert.match(result.text, /القسمة على صفر/);
});

test("local provider declines unsupported prompts for remote fallback", async () => {
  await assert.rejects(
    provider.generate({ messages: [{ role: "user", content: "Explain quantum mechanics" }] }),
    (error) => error instanceof ProviderError && error.retryable && error.code === "local_intent_not_matched"
  );
});

test("local provider ignores assistant history when selecting the current prompt", async () => {
  const result = await provider.generate({ messages: [
    { role: "user", content: "hello" },
    { role: "assistant", content: "hello back" },
    { role: "user", content: "thanks" }
  ] });
  assert.match(result.text, /العفو/);
});
