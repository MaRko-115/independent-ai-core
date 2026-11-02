const TOOL_DEFINITIONS = Object.freeze([
  {
    type: "function",
    function: {
      name: "search_knowledge",
      description: "Search the owner's saved documents for relevant passages. Use this when a question may be answered by uploaded knowledge.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", minLength: 2, maxLength: 200 } },
        required: ["query"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "search_memories",
      description: "Search the owner's explicitly saved memories for relevant facts or preferences.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", minLength: 2, maxLength: 200 } },
        required: ["query"],
        additionalProperties: false
      }
    }
  }
]);

export class ToolRegistry {
  constructor(store) {
    this.store = store;
    this.tools = new Map([
      ["search_knowledge", async ({ query }) => {
        if (typeof query !== "string" || query.trim().length < 2 || query.length > 200) {
          throw new TypeError("Tool query must contain 2–200 characters.");
        }
        if (!this.store) return { available: false, results: [] };
        return { available: true, results: await this.store.searchKnowledge(query, 5) };
      }],
      ["search_memories", async ({ query }) => {
        if (typeof query !== "string" || query.trim().length < 2 || query.length > 200) {
          throw new TypeError("Tool query must contain 2–200 characters.");
        }
        if (!this.store) return { available: false, results: [] };
        return { available: true, results: await this.store.searchMemories(query, 5) };
      }]
    ]);
  }

  definitions() {
    return TOOL_DEFINITIONS.map((tool) => structuredClone(tool));
  }

  async execute(name, rawArguments) {
    const handler = this.tools.get(name);
    if (!handler) return { error: "unknown_tool" };
    let args;
    try {
      args = typeof rawArguments === "string" ? JSON.parse(rawArguments) : rawArguments;
    } catch {
      return { error: "invalid_arguments" };
    }
    if (!args || typeof args !== "object" || Array.isArray(args) ||
        Object.keys(args).some((key) => key !== "query") ||
        typeof args.query !== "string") return { error: "invalid_arguments" };
    try {
      return await handler(args);
    } catch {
      return { error: "tool_execution_failed" };
    }
  }
}

export const MAX_TOOL_ROUNDS = 3;
