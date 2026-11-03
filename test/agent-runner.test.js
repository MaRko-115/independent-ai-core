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

test("agent declares and executes the same bounded set of tool calls", async () => {
  let firstCall = true;
  const router = {
    async run(args) {
      if (firstCall) {
        firstCall = false;
        return {
          text: "Batch lookup",
          tool_calls: Array.from({ length: 6 }, (_, index) => ({
            id: index < 2 ? "duplicate-id" : index === 2 ? "" : `call-${index}`,
            function: {
              name: "search_memories",
              arguments: JSON.stringify({ query: `memory ${index}` })
            }
          }))
        };
      }
      const assistant = args.messages.find((message) => message.role === "assistant" && message.tool_calls);
      const toolMessages = args.messages.filter((message) => message.role === "tool");
      assert.equal(assistant.tool_calls.length, 4, "only the bounded calls are declared");
      assert.equal(toolMessages.length, 4, "every declared call receives one result");
      assert.deepEqual(
        toolMessages.map((message) => message.tool_call_id),
        assistant.tool_calls.map((call) => call.id),
        "tool result IDs must exactly match declared call IDs"
      );
      assert.equal(new Set(assistant.tool_calls.map((call) => call.id)).size, 4, "IDs are unique");
      return { text: "Bounded and consistent." };
    }
  };
  const store = {
    async searchMemories() { return []; },
    async searchKnowledge() { return []; }
  };

  const result = await runAgent(router, [{ role: "user", content: "Search memories" }], store);
  assert.equal(result.text, "Bounded and consistent.");
});
