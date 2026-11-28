import test from "node:test";
import assert from "node:assert/strict";
import { listTasks, runTask } from "../src/local/task-runner.js";

test("task runner exposes only fixed safe tasks", () => {
  assert.deepEqual(listTasks().map((task) => task.id), ["check", "test", "status"]);
});

test("task runner rejects arbitrary commands and shell payloads", () => {
  for (const value of ["", "npm test", "rm -rf ~", "../test", null, "status;whoami"]) {
    const result = runTask(value);
    assert.equal(result.ok, false);
    assert.equal(result.code, "task_not_allowed");
  }
});
