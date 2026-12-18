#!/usr/bin/env node
/* Local TurboGames server for real-browser checks. It serves the static site
   and runs the same api/proxy.js handler that Vercel deploys. */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const proxyHandler = require("../api/proxy.js");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".ico": "image/x-icon", ".wasm": "application/wasm", ".swf": "application/x-shockwave-flash",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8",
  ".zip": "application/zip", ".7z": "application/x-7z-compressed", ".mp4": "video/mp4"
};
const CORS_PREFIXES = ["/vendor/", "/library-source/", "/games/backrooms3d/"];

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || "localhost"}`); }
  catch { res.writeHead(400); res.end("Bad request"); return; }
  if (url.pathname === "/api/proxy") {
    req.url = url.pathname + url.search;
    Promise.resolve(proxyHandler(req, res)).catch(error => {
      if (!res.headersSent) { res.writeHead(500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "local_proxy_error", message: String(error?.message || error) })); }
      else res.end();
    });
    return;
  }
  let relative;
  try { relative = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400); res.end("Bad path"); return; }
  if (relative.endsWith("/")) relative += "index.html";
  const file = path.resolve(ROOT, "." + relative);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Not found"); return; }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": type, "Content-Length": stat.size, "Cache-Control": "no-cache" };
    if (CORS_PREFIXES.some(prefix => relative.startsWith(prefix))) headers["Access-Control-Allow-Origin"] = "*";
    res.writeHead(200, headers);
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
});
server.listen(PORT, HOST, () => console.log(`TurboGames dev server: http://${HOST}:${PORT}`));
