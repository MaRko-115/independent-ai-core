import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/storage/factory.js";

function makeDb() {
  return { prepare() { return { bind() { return this; }, async all() { return { results: [] }; } }; } };
}

test("storage factory defaults to no storage when no backend is configured", () => {
  assert.equal(createStore({}), null);
});

test("storage factory creates D1 adapter when binding is present", () => {
  const store = createStore({ DB: makeDb(), OWNER_SCOPE_ID: "owner-x" });
  assert.equal(store.constructor.name, "D1Store");
  assert.equal(store.ownerId, "owner-x");
});

test("storage factory rejects D1 selection without binding", () => {
  assert.throws(() => createStore({ STORAGE_BACKEND: "d1" }), /DB binding is missing/);
});

test("storage factory rejects unknown backends rather than silently falling back", () => {
  assert.throws(() => createStore({ STORAGE_BACKEND: "sqlite" }), /Unsupported storage backend/);
});
