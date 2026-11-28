import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TASKS = Object.freeze({
  check: { command: "npm", args: ["run", "check"], description: "Run JavaScript syntax checks" },
  test: { command: "npm", args: ["test"], description: "Run the project test suite" },
  status: { command: "git", args: ["status", "--short", "--branch"], description: "Show repository status" }
});

export function listTasks() {
  return Object.entries(TASKS).map(([id, task]) => ({
    id,
    description: task.description
  }));
}

/**
 * Run one predefined, non-interactive task.
 * No caller-supplied command, arguments, shell syntax, or working directory is accepted.
 */
export function runTask(taskId, options = {}) {
  if (typeof taskId !== "string" || !Object.hasOwn(TASKS, taskId)) {
    return { ok: false, code: "task_not_allowed", message: "Task is not in the allowlist." };
  }
  const task = TASKS[taskId];
  const requestedTimeout = options?.timeoutMs;
  const timeout = Number.isInteger(requestedTimeout)
    ? Math.min(Math.max(requestedTimeout, 1_000), 120_000)
    : 60_000;

  const result = spawnSync(task.command, task.args, {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
    timeout,
    maxBuffer: 1024 * 1024,
    shell: false,
    windowsHide: true,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      TMPDIR: process.env.TMPDIR ?? "",
      LANG: process.env.LANG ?? "C.UTF-8",
      CI: "1"
    }
  });

  if (result.error) {
    return {
      ok: false,
      task: taskId,
      code: result.error.code ?? "execution_error",
      message: result.error.message
    };
  }

  return {
    ok: result.status === 0,
    task: taskId,
    exitCode: result.status,
    signal: result.signal ?? null,
    stdout: (result.stdout ?? "").slice(0, 20_000),
    stderr: (result.stderr ?? "").slice(0, 20_000)
  };
}
