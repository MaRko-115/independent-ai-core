import { ToolRegistry, MAX_TOOL_ROUNDS } from "./tool-registry.js";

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

    workingMessages.push({
      role: "assistant",
      content: result.text || null,
      tool_calls: result.tool_calls
    });

    for (const call of result.tool_calls.slice(0, 4)) {
      const output = await tools.execute(call.function?.name, call.function?.arguments ?? "{}");
      workingMessages.push({
        role: "tool",
        tool_call_id: call.id || crypto.randomUUID(),
        content: JSON.stringify(output).slice(0, 8_000)
      });
    }
  }

  // A final call without tools bounds the loop even if the model keeps requesting tools.
  return router.run({ task: "chat", messages: workingMessages, preferredProvider });
}
