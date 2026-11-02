import test from "node:test";
import assert from "node:assert/strict";
import { runAgent } from "../src/core/agent-runner.js";

test("agent executes a knowledge tool call and returns the model's follow-up answer", async () => {
  const calls = [];
  const store = {
    async searchKnowledge(query, limit) {
      calls.push({ tool: "searchKnowledge", query, limit });
      return [{ title: "Project notes", content: "The project uses a local-first design." }];
    },
    async searchMemories() { return []; }
  };
  const router = {
    async run(args) {
      calls.push({ router: true, messages: args.messages, toolsEnabled: Boolean(args.tools) });
      if (calls.filter((item) => item.router).length === 1) {
        return {
          text: "",
          tool_calls: [{
            id: "call-knowledge-1",
            function: { name: "search_knowledge", arguments: JSON.stringify({ query: "local-first" }) }
          }]
        };
      }
      assert.equal(args.tools, undefined, "tool-free final response is not expected in this two-turn scenario");
      const toolMessage = args.messages.find((message) => message.role === "tool");
      assert.ok(toolMessage);
      assert.match(toolMessage.content, /Project notes/);
      return { text: "The project is local-first.", provider: "mock", model: "mock-model" };
    }
  };

  const result = await runAgent(router, [{ role: "user", content: "What design does it use?" }], store);
  assert.equal(result.text, "The project is local-first.");
  assert.deepEqual(calls.find((item) => item.tool === "searchKnowledge"), {
    tool: "searchKnowledge", query: "local-first", limit: 5
  });
  assert.equal(calls.filter((item) => item.router).length, 2);
});

test("agent stops after the configured tool rounds and makes one tool-free final call", async () => {
  let calls = 0;
  const router = {
    async run(args) {
      calls += 1;
      if (args.tools) {
        return {
          text: "",
          tool_calls: [{
            id: `call-${calls}`,
            function: { name: "search_memories", arguments: JSON.stringify({ query: "preference" }) }
          }]
        };
      }
      return { text: "Stopped safely." };
    }
  };
  const store = { async searchMemories() { return []; }, async searchKnowledge() { return []; } };
  const result = await runAgent(router, [{ role: "user", content: "Find preference" }], store);
  assert.equal(result.text, "Stopped safely.");
  assert.equal(calls, 4, "3 bounded tool rounds plus one final response");
});
