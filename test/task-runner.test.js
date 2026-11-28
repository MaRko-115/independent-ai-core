import test from "node:test";
import assert from "node:assert/strict";
import { listTasks, runTask } from "../src/local/task-runner.js";

test("task runner exposes only fixed safe tasks", () => {
  assert.deepEqual(listTasks().map((task) => task.id), ["check", "test", "status"]);
});

test("task runner rejects arbitrary commands and inherited object properties", () => {
  for (const value of ["", "npm test", "rm -rf ~", "../test", null, "status;whoami", "constructor", "__proto__"]) {
    const result = runTask(value);
    assert.equal(result.ok, false);
    assert.equal(result.code, "task_not_allowed");
  }
});

test("task runner tolerates absent options", () => {
  assert.equal(runTask("not-allowed", null).code, "task_not_allowed");
});
