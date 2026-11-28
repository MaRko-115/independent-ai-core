# Termux + WhatsApp companion (initial scaffold)

This branch adds a Termux setup path and a deliberately narrow local task runner. It does not modify the existing Leon WhatsApp bot, its Baileys session, or its database.

## Intended layout

- GitHub stores source code, reviewed changes, and test history.
- Termux is the execution environment on the Android device.
- Leon remains the WhatsApp transport and existing bot.
- The local core is a separate process bound to `127.0.0.1`.
- A future Leon plugin may call the exported task runner directly after explicit owner authorization.

## Termux setup

Install the minimum packages in Termux:

```bash
pkg update
pkg install git nodejs-lts
git clone https://github.com/MaRko-115/independent-ai-core.git
cd independent-ai-core
git checkout termux-whatsapp-agent
bash scripts/setup-termux.sh
```

The setup script checks Node.js >=22.5, checks Git, and installs dependencies. If the Termux package repository provides an older Node.js version, stop and update Termux/package sources rather than bypassing the version check.

## Start the local API

Create a private token in the current Termux shell; do not paste it into WhatsApp, source files, GitHub, or screenshots:

```bash
export API_BEARER_TOKEN="$(openssl rand -hex 32)"
npm run start:local
```

The service binds only to `127.0.0.1:8787`. Keep it on the same device. Do not change the bind address to `0.0.0.0` or expose it through a tunnel.

Health check from another Termux session:

```bash
curl -sS http://127.0.0.1:8787/healthz
```

## Allowed local tasks

The runner exports `listTasks()` and `runTask(taskId)` from `src/local/task-runner.js`.

| Task ID | Action |
| --- | --- |
| `check` | `npm run check` |
| `test` | `npm test` |
| `status` | `git status --short --branch` |

Only these fixed tasks are accepted. The caller cannot provide shell commands, arguments, paths, environment variables, or a working directory. Execution uses `shell: false`, a bounded timeout, and capped output. This is a starter allowlist, not a general-purpose remote shell.

## WhatsApp integration status

The existing `POST /v1/bridge/message` route is an authenticated message-receipt handshake only. It echoes a received message; it does not run tasks, generate AI replies, or store a job queue.

The next integration step is a small plugin inside the existing Leon project that:
1. authorizes only the bot owner,
2. accepts a task ID from the fixed allowlist (never raw shell text),
3. invokes `runTask(taskId)` locally,
4. returns a truncated result to the same WhatsApp chat,
5. logs task ID, requester, time, and exit code without logging tokens or message contents.

Do not wire arbitrary WhatsApp text to a shell process. Do not alter Leon's auth/session files or `database.json` as part of this scaffold.

## Verification

From the project directory:

```bash
npm run check
npm test
```

This branch has not yet been installed or executed on the user's Android device. GitHub-side file commits are not proof of a Termux runtime test.
