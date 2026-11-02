import { ToolRegistry, MAX_TOOL_ROUNDS } from "./tool-registry.js";

const MAX_TOOL_CALLS_PER_ROUND = 4;
const MAX_TOOL_OUTPUT_CHARS = 8_000;

function normalizeToolCalls(calls) {
  const selected = calls.slice(0, MAX_TOOL_CALLS_PER_ROUND);
  const seenIds = new Set();

  return selected.map((call, index) => {
    const rawId = typeof call?.id === "string" && call.id.trim() ? call.id.trim() : "";
    let id = rawId;
    if (!id || seenIds.has(id)) {
      id = `tool-call-${Date.now()}-${index}-${crypto.randomUUID()}`;
    }
    seenIds.add(id);

    const name = typeof call?.function?.name === "string" ? call.function.name.trim() : "";
    const args = typeof call?.function?.arguments === "string"
      ? call.function.arguments
      : "{}";

    return {
      id,
      type: "function",
      function: { name, arguments: args }
    };
  });
}

export async function runAgent(router, messages, store, preferredProvider) {
  const tools = new ToolRegistry(store);
  const workingMessages = [...messages];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const result = await router.run({
      task: "chat",
      messages: workingMessages,
      preferredProvider,
      tools: tools.definitions()
    });

    if (!Array.isArray(result.tool_calls) || result.tool_calls.length === 0) return result;

    // Keep the assistant's declared calls exactly aligned with the calls we execute.
    // This prevents orphaned tool_call IDs when a provider returns too many calls.
    const toolCalls = normalizeToolCalls(result.tool_calls);
    workingMessages.push({
      role: "assistant",
      content: result.text || null,
      tool_calls: toolCalls
    });

    for (const call of toolCalls) {
      const output = await tools.execute(call.function.name, call.function.arguments);
      let serialized;
      try {
        serialized = JSON.stringify(output);
      } catch {
        serialized = JSON.stringify({ error: "tool_output_serialization_failed" });
      }
      workingMessages.push({
        role: "tool",
        tool_call_id: call.id,
        content: (serialized ?? "null").slice(0, MAX_TOOL_OUTPUT_CHARS)
      });
    }
  }

  // A final call without tools bounds the loop even if the model keeps requesting tools.
  return router.run({ task: "chat", messages: workingMessages, preferredProvider });
}
