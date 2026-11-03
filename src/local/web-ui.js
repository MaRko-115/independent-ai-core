import { readFile } from "node:fs/promises";

const ASSETS = new Map([
  ["/", { file: "../../web/index.html", type: "text/html; charset=utf-8" }],
  ["/index.html", { file: "../../web/index.html", type: "text/html; charset=utf-8" }],
  ["/app.js", { file: "../../web/app.js", type: "text/javascript; charset=utf-8" }],
  ["/styles.css", { file: "../../web/styles.css", type: "text/css; charset=utf-8" }]
]);

const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};

export async function serveLocalWebUi(request) {
  const url = new URL(request.url);
  if (!["GET", "HEAD"].includes(request.method)) return null;
  const asset = ASSETS.get(url.pathname);
  if (!asset) return null;

  const body = await readFile(new URL(asset.file, import.meta.url));
  return new Response(request.method === "HEAD" ? null : body, {
    status: 200,
    headers: { ...HEADERS, "content-type": asset.type, "content-length": String(body.byteLength) }
  });
}