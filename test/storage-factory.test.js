import test from "node:test";
import assert from "node:assert/strict";
import { createStore, assertStoreAdapter } from "../src/storage/factory.js";

function makeDb() {
  return { prepare() { return { bind() { return this; }, async all() { return { results: [] }; } }; } };
}
const methods = ["listMessages","saveExchange","addMemory","searchMemories","deleteMemory","addTextDocument","searchKnowledge","listDocuments","deleteDocument"];
function makeAdapter() { return Object.fromEntries(methods.map((name) => [name, async () => null])); }

test("storage factory defaults to no storage when no backend is configured", () => assert.equal(createStore({}), null));
test("storage factory creates D1 adapter when binding is present", () => {
  const store = createStore({ DB: makeDb(), OWNER_SCOPE_ID: "owner-x" });
  assert.equal(store.constructor.name, "D1Store");
  assert.equal(store.ownerId, "owner-x");
});
test("storage factory rejects D1 selection without binding", () => assert.throws(() => createStore({ STORAGE_BACKEND: "d1" }), /DB binding is missing/));
test("storage factory rejects unknown backends rather than silently falling back", () => assert.throws(() => createStore({ STORAGE_BACKEND: "sqlite" }), /Unsupported storage backend/));
test("factory accepts an injected compatible adapter without Cloudflare bindings", () => {
  const adapter = makeAdapter();
  assert.equal(createStore({ STORE: adapter }), adapter);
});
test("injected adapter must implement the complete storage contract", () => {
  assert.throws(() => assertStoreAdapter({ addMemory() {} }), /missing methods/);
});
