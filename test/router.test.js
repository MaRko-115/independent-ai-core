import test from "node:test";
import assert from "node:assert/strict";
import { ModelRegistry } from "../src/core/model-registry.js";
import { TaskRouter, NoProviderAvailableError } from "../src/core/task-router.js";
import { ProviderError } from "../src/providers/contracts.js";
import { OpenAICompatibleProvider } from "../src/providers/openai-compatible.js";
import { LocalOpenAICompatibleProvider } from "../src/providers/local-openai-compatible.js";

const provider = (id, generate, capabilities = ["chat"]) => ({
  id,
  label: id,
  capabilities,
  isAvailable: () => true,
  generate
});

test("registry rejects duplicate provider identifiers", () => {
  const registry = new ModelRegistry();
  registry.register(provider("one", async () => ({ text: "ok" })));
  assert.throws(() => registry.register(provider("one", async () => ({ text: "again" }))), /already registered/);
});

test("registry filters providers by task capability", () => {
  const registry = new ModelRegistry();
  registry.register(provider("chat-only", async () => ({ text: "ok" }), ["chat"]));
  registry.register(provider("vision-only", async () => ({ text: "ok" }), ["vision"]));
  assert.deepEqual(registry.candidates({ task: "chat" }).map((item) => item.id), ["chat-only"]);
});

test("router uses preferred provider first", async () => {
  const registry = new ModelRegistry();
  const calls = [];
  registry.register(provider("first", async () => { calls.push("first"); return { text: "A", provider: "first" }; }));
  registry.register(provider("preferred", async () => { calls.push("preferred"); return { text: "B", provider: "preferred" }; }));
  const result = await new TaskRouter(registry).run({
    messages: [],
    preferredProvider: "preferred"
  });
  assert.equal(result.text, "B");
  assert.deepEqual(calls, ["preferred"]);
  assert.equal(result.routing.fallback_used, false);
});


test("router prioritizes tool-capable providers and withholds tool schemas from plain providers", async () => {
  const registry = new ModelRegistry();
  const calls = [];
  registry.register(provider("plain-chat", async (args) => {
    calls.push({ provider: "plain-chat", tools: args.tools });
    return { text: "plain fallback" };
  }, ["chat"]));
  registry.register(provider("function-caller", async (args) => {
    calls.push({ provider: "function-caller", tools: args.tools });
    return { text: "tool-capable answer" };
  }, ["chat", "tools"]));

  const result = await new TaskRouter(registry).run({
    messages: [],
    tools: [{ type: "function", function: { name: "search_knowledge" } }]
  });
  assert.equal(result.text, "tool-capable answer");
  assert.deepEqual(calls, [{
    provider: "function-caller",
    tools: [{ type: "function", function: { name: "search_knowledge" } }]
  }]);
});

test("router strips tools before falling back to a provider without tool support", async () => {
  const registry = new ModelRegistry();
  const calls = [];
  registry.register(provider("function-caller", async () => {
    throw new ProviderError("tools unsupported by this model", { provider: "function-caller", retryable: true });
  }, ["chat", "tools"]));
  registry.register(provider("plain-chat", async (args) => {
    calls.push(args.tools);
    return { text: "fallback answer" };
  }, ["chat"]));

  const result = await new TaskRouter(registry).run({
    messages: [],
    tools: [{ type: "function", function: { name: "search_knowledge" } }]
  });
  assert.equal(result.text, "fallback answer");
  assert.deepEqual(calls, [undefined]);
  assert.equal(result.routing.fallback_used, true);
});

test("router falls back after a retryable provider failure", async () => {
  const registry = new ModelRegistry();
  registry.register(provider("down", async () => {
    throw new ProviderError("offline", { provider: "down", retryable: true });
  }));
  registry.register(provider("healthy", async () => ({
    text: "answer",
    provider: "healthy",
    model: "test-model"
  })));
  const result = await new TaskRouter(registry).run({ messages: [] });
  assert.equal(result.text, "answer");
  assert.equal(result.routing.fallback_used, true);
  assert.deepEqual(result.routing.attempted_providers, ["down", "healthy"]);
});

test("router stops on a non-retryable provider error", async () => {
  const registry = new ModelRegistry();
  let secondCalled = false;
  registry.register(provider("bad-config", async () => {
    throw new ProviderError("bad config", { provider: "bad-config", retryable: false });
  }));
  registry.register(provider("second", async () => {
    secondCalled = true;
    return { text: "should not run" };
  }));
  await assert.rejects(() => new TaskRouter(registry).run({ messages: [] }), /bad config/);
  assert.equal(secondCalled, false);
});

test("router reports when no provider can handle a task", async () => {
  const registry = new ModelRegistry();
  registry.register(provider("chat", async () => ({ text: "ok" }), ["chat"]));
  await assert.rejects(
    () => new TaskRouter(registry).run({ task: "vision", messages: [] }),
    NoProviderAvailableError
  );
});

test("OpenAI-compatible adapter requires HTTPS", async () => {
  const adapter = new OpenAICompatibleProvider({
    baseUrl: "http://api.example.com/v1",
    apiKey: "test",
    model: "test-model"
  });
  await assert.rejects(
    () => adapter.generate({ messages: [] }),
    (error) => error.code === "insecure_provider_url"
  );
});

test("OpenAI-compatible adapter parses a successful chat response", async () => {
  const adapter = new OpenAICompatibleProvider({
    baseUrl: "https://api.example.com/v1",
    apiKey: "test-secret",
    model: "test-model",
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://api.example.com/v1/chat/completions");
      assert.equal(options.headers.authorization, "Bearer test-secret");
      return new Response(JSON.stringify({
        model: "resolved-model",
        choices: [{ message: { content: "Hello from test" } }]
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  const result = await adapter.generate({ messages: [{ role: "user", content: "Hi" }] });
  assert.equal(result.text, "Hello from test");
  assert.equal(result.model, "resolved-model");
});

test("OpenAI-compatible adapter preserves bounded function calls", async () => {
  const adapter = new OpenAICompatibleProvider({
    baseUrl: "https://api.example.com/v1",
    apiKey: "test-secret",
    model: "test-model",
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.tools[0].function.name, "search_knowledge");
      return new Response(JSON.stringify({
        choices: [{ message: { content: null, tool_calls: [
          { id: "call-1", type: "function", function: { name: "search_knowledge", arguments: JSON.stringify({ query: "project" }) } }
        ] } }]
      }), { status: 200 });
    }
  });
  const result = await adapter.generate({
    messages: [{ role: "user", content: "Find my project notes" }],
    tools: [{ type: "function", function: { name: "search_knowledge", parameters: { type: "object" } } }]
  });
  assert.equal(result.tool_calls[0].function.name, "search_knowledge");
  assert.equal(result.text, "");
});

test("local provider accepts only loopback HTTP and needs no API key", async () => {
  assert.throws(() => new LocalOpenAICompatibleProvider({
    baseUrl: "http://remote.example/v1", model: "small-model"
  }), /loopback only/);
  const provider = new LocalOpenAICompatibleProvider({
    model: "small-model",
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.authorization, undefined);
      return new Response(JSON.stringify({
        model: "small-model",
        choices: [{ message: { content: "Local response" } }]
      }), { status: 200 });
    }
  });
  assert.equal(provider.isAvailable(), true);
  const result = await provider.generate({ messages: [{ role: "user", content: "hello" }] });
  assert.equal(result.text, "Local response");
});
