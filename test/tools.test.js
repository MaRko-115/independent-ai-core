import test from "node:test";
import assert from "node:assert/strict";
import { ToolRegistry } from "../src/core/tool-registry.js";

test("tool registry exposes only read-only owner knowledge and memory search", () => {
  const registry = new ToolRegistry(null);
  assert.deepEqual(registry.definitions().map((tool) => tool.function.name), [
    "search_knowledge", "search_memories"
  ]);
});

test("tool registry validates arguments and rejects unknown tools", async () => {
  const registry = new ToolRegistry(null);
  assert.deepEqual(await registry.execute("delete_memory", { query: "x" }), { error: "unknown_tool" });
  assert.deepEqual(await registry.execute("search_knowledge", "{bad"), { error: "invalid_arguments" });
  assert.deepEqual(await registry.execute("search_memories", { query: "x", ownerId: "other" }), { error: "invalid_arguments" });
  assert.deepEqual(await registry.execute("search_knowledge", { query: "project" }), { available: false, results: [] });
});

test("tool registry calls only the injected store search methods", async () => {
  const calls = [];
  const registry = new ToolRegistry({
    searchKnowledge: async (query, limit) => { calls.push(["knowledge", query, limit]); return [{ content: "passage" }]; },
    searchMemories: async (query, limit) => { calls.push(["memory", query, limit]); return []; }
  });
  const result = await registry.execute("search_knowledge", { query: "my project" });
  assert.equal(result.results[0].content, "passage");
  assert.deepEqual(calls, [["knowledge", "my project", 5]]);
});
