#!/usr/bin/env node
/* Test-only static server with deterministic fault injection for offline checks.
   It serves the workspace files and lets a test hold, fail or replace selected
   responses. It is never used by the deployed site. */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".woff": "font/woff", ".woff2": "font/woff2"
};
const CORS_PREFIXES = ["/vendor/", "/library-source/", "/games/backrooms3d/"];

function createOfflineTestServer(options = {}) {
  const state = {
    overrides: new Map(),
    failureQueues: new Map(),
    gates: new Map(),
    requests: [],
    manifest: null,
    blackout: false,
    blackoutRequests: []
  };
  const logger = options.logger || (() => {});
  const server = http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, "http://127.0.0.1"); } catch { res.writeHead(400); res.end("Bad request"); return; }
    const pathname = url.pathname;
    const method = req.method || "GET";
    // While blacked out the server acts like an unreachable network: every
    // incoming request is cut. This covers service-worker network fetches,
    // which Chromium can exempt from Playwright's context offline emulation.
    if (state.blackout) {
      state.blackoutRequests.push({ path: pathname, method, at: Date.now() });
      req.socket.destroy();
      return;
    }
    const dest = String(req.headers["sec-fetch-dest"] || "");
    const accept = String(req.headers.accept || "");
    const isImage = dest === "image" || /^image\//i.test(accept) || /image\/webp|image\/svg\+xml/i.test(accept);
    state.requests.push({ path: pathname, method, at: Date.now(), dest, accept, isImage });
    if (pathname === "/api/proxy") {
      res.writeHead(501, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "test_server_no_proxy" }));
      return;
    }
    // Faults and holds model only downloads (fetch), never card images or other page resources.
    const isDownload = !isImage;
    const gateQueue = isDownload ? state.gates.get(pathname) : null;
    if (gateQueue && gateQueue.length) {
      const gate = gateQueue.shift();
      gate.entered = true;
      gate.req = req;
      await Promise.race([gate.promise, new Promise(resolve => res.once("close", resolve))]);
      if (gate.dropped) { try { req.socket.destroy(); } catch {} return; }
      if (res.destroyed || res.writableEnded || req.destroyed) return;
    }
    const failures = isDownload ? state.failureQueues.get(pathname) : null;
    if (failures && failures.length) {
      const mode = failures.shift();
      logger(`fault ${mode} ${pathname}`);
      if (mode === "abort") { req.socket.destroy(); return; }
      if (mode === "500") { res.writeHead(500, { "Content-Type": "text/plain" }); res.end("Injected failure"); return; }
      if (mode === "empty") { res.writeHead(200, { "Content-Type": "text/plain", "Content-Length": 0 }); res.end(); return; }
      if (mode === "truncate") {
        const body = Buffer.from("partial");
        res.writeHead(200, { "Content-Type": TYPES[path.extname(pathname).toLowerCase()] || "application/octet-stream", "Content-Length": 500000, "Cache-Control": "no-cache" });
        res.write(body, () => res.destroy());
        return;
      }
    }
    let body = null;
    let typePath = pathname;
    if (pathname === "/offline-manifest.json" && state.manifest) {
      body = Buffer.from(JSON.stringify(state.manifest));
    } else if (state.overrides.has(pathname)) {
      const value = state.overrides.get(pathname);
      body = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
    } else {
      let relative;
      try { relative = decodeURIComponent(pathname); } catch { res.writeHead(400); res.end("Bad path"); return; }
      if (relative.endsWith("/")) relative += "index.html";
      typePath = relative;
      const file = path.resolve(ROOT, "." + relative);
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end("Forbidden"); return; }
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile()) throw new Error("not a file");
        body = fs.readFileSync(file);
      } catch {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
    }
    const type = TYPES[path.extname(typePath).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "no-cache" };
    if (CORS_PREFIXES.some(prefix => pathname.startsWith(prefix))) headers["Access-Control-Allow-Origin"] = "*";
    res.writeHead(200, headers);
    if (method === "HEAD") { res.end(); return; }
    res.end(body);
  });

  function holdNext(pathname, count = 1) {
    const gates = [];
    if (!state.gates.has(pathname)) state.gates.set(pathname, []);
    for (let i = 0; i < count; i += 1) {
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      const gate = { promise, resolve: () => resolve(), entered: false, released: false };
      state.gates.get(pathname).push(gate);
      gates.push(gate);
    }
    return {
      gates,
      get entered() { return gates.some(gate => gate.entered); },
      release() { for (const gate of gates) { gate.released = true; gate.resolve(); } },
      drop() {
        for (const gate of gates) {
          gate.dropped = true;
          gate.released = true;
          try { gate.req?.socket?.destroy(); } catch {}
          gate.resolve();
        }
      }
    };
  }
  function failNext(pathname, mode = "abort", count = 1) {
    if (!state.failureQueues.has(pathname)) state.failureQueues.set(pathname, []);
    for (let i = 0; i < count; i += 1) state.failureQueues.get(pathname).push(mode);
  }
  function override(pathname, body) { state.overrides.set(pathname, body); }
  function clearOverride(pathname) { state.overrides.delete(pathname); }
  function setManifest(manifest) { state.manifest = manifest; }
  function clearManifest() { state.manifest = null; }
  function requestsFor(pathname, method = "GET") {
    return state.requests.filter(entry => entry.path === pathname && entry.method === method && !entry.isImage);
  }
  function clearRequests() { state.requests.length = 0; }
  function clearFaults() {
    state.overrides.clear(); state.failureQueues.clear(); state.manifest = null;
    state.blackout = false; state.blackoutRequests.length = 0;
    for (const queue of state.gates.values()) for (const gate of queue) { gate.released = true; gate.resolve(); }
    state.gates.clear();
  }
  function blackout() { state.blackout = true; }
  function restore() { state.blackout = false; }
  function releaseAll() {
    for (const queue of state.gates.values()) for (const gate of queue) { gate.released = true; gate.resolve(); }
    state.gates.clear();
  }

  const started = new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port || 0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ port: address.port, origin: `http://127.0.0.1:${address.port}`, url: `http://127.0.0.1:${address.port}/` });
    });
  });

  return {
    state, server, started,
    holdNext, failNext, override, clearOverride, setManifest, clearManifest,
    requestsFor, clearRequests, clearFaults, releaseAll, blackout, restore,
    async close() {
      releaseAll();
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(() => resolve()));
    }
  };
}

module.exports = { createOfflineTestServer };

if (require.main === module) {
  const port = Number(process.env.PORT || 8012);
  createOfflineTestServer({ port }).started.then(info => {
    console.log(`TurboGames offline test server: ${info.url} (test only)`);
  }).catch(error => { console.error(error); process.exit(1); });
}
