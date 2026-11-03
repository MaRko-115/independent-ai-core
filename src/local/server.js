import { createServer } from "node:http";
import { createRateLimiter } from "../security.js";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Readable, Writable } from "node:stream";
import app from "../index.js";
import { SQLiteStore } from "../storage/sqlite-store.js";
import { serveLocalWebUi } from "./web-ui.js";

const token = process.env.API_BEARER_TOKEN ?? process.env.LOCAL_API_TOKEN;
if (!token) throw new Error("Set API_BEARER_TOKEN (or LOCAL_API_TOKEN) before starting the local API.");

const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port.");

const dbPath = resolve(process.env.LOCAL_DB_PATH ?? "./data/independent-ai-core.sqlite");
await mkdir(dirname(dbPath), { recursive: true });
const store = new SQLiteStore(dbPath, process.env.OWNER_SCOPE_ID ?? "local-owner");
const configuredOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
const env = {
  API_BEARER_TOKEN: token, STORE: store,
  CF_AI_MODEL: process.env.CF_AI_MODEL,
  OPENAI_COMPAT_BASE_URL: process.env.OPENAI_COMPAT_BASE_URL,
  OPENAI_COMPAT_API_KEY: process.env.OPENAI_COMPAT_API_KEY,
  OPENAI_COMPAT_MODEL: process.env.OPENAI_COMPAT_MODEL,
  ALLOWED_ORIGINS: [...new Set([`http://127.0.0.1:${port}`, ...configuredOrigins])].join(",")
};

const rateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120, maxEntries: 2048 });
const server = createServer({ maxHeaderSize: 16 * 1024 }, async (incoming, outgoing) => {
  const clientKey = incoming.socket.remoteAddress ?? "local";
  const rate = rateLimiter.check(clientKey);
  if (!rate.allowed) {
    outgoing.writeHead(429, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": String(rate.retryAfterSeconds),
      "x-content-type-options": "nosniff"
    });
    outgoing.end(JSON.stringify({ error: { code: "rate_limited", message: "Too many requests. Please wait before retrying." } }));
    return;
  }
  try {
    const webResponse = await serveLocalWebUi(new Request(`http://127.0.0.1:${port}${incoming.url ?? "/"}`, {
      method: incoming.method ?? "GET"
    }));
    if (webResponse) {
      outgoing.writeHead(webResponse.status, Object.fromEntries(webResponse.headers.entries()));
      if (!webResponse.body) outgoing.end();
      else await webResponse.body.pipeTo(Writable.toWeb(outgoing));
      return;
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
      else if (value !== undefined) headers.set(name, value);
    }
    const hasBody = !["GET", "HEAD"].includes(incoming.method ?? "GET");
    const request = new Request(`http://127.0.0.1:${port}${incoming.url ?? "/"}`, {
      method: incoming.method, headers,
      ...(hasBody ? { body: Readable.toWeb(incoming), duplex: "half" } : {})
    });
    const response = await app.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    if (!response.body) outgoing.end();
    else await response.body.pipeTo(Writable.toWeb(outgoing));
  } catch (error) {
    if (!outgoing.headersSent) outgoing.writeHead(500, { "content-type": "application/json; charset=utf-8" });
    outgoing.end(JSON.stringify({ error: { code: "local_server_error", message: "Local API request failed." } }));
    if (process.env.NODE_ENV !== "production") console.error(error);
  }
});
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 100;

server.listen(port, "127.0.0.1", () => {
  console.log(`Independent AI Core local API listening at http://127.0.0.1:${port}`);
  console.log(`SQLite database: ${dbPath}`);
});