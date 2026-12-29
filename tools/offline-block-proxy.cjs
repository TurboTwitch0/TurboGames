#!/usr/bin/env node
/* Test-only forward proxy with a network cut switch. Hosted offline checks use
   it so service-worker network fetches through HTTPS cannot bypass Playwright's
   browser-context offline emulation. Online it only tunnels HTTP and CONNECT
   traffic; blocked it rejects new connections and closes open tunnels. */
"use strict";
const http = require("node:http");
const net = require("node:net");

function createBlockProxy(site) {
  const target = new URL(site);
  // Keep the runner's configured HTTPS route. The local test switch closes
  // the browser's sockets without changing the host network or reading TLS.
  const relay = target.protocol === "https:" && process.env.HTTPS_PROXY ? new URL(process.env.HTTPS_PROXY) : null;
  if (relay && (relay.protocol !== "http:" || relay.username || relay.password)) {
    throw new Error("The offline test switch requires an HTTP CONNECT transport without credentials.");
  }
  const state = { blocked: false, blockedConnections: 0, tunnels: 0, sockets: new Set() };
  const track = socket => {
    state.sockets.add(socket);
    socket.once("close", () => state.sockets.delete(socket));
  };
  const server = http.createServer((req, res) => {
    if (state.blocked) {
      state.blockedConnections += 1;
      req.socket.destroy();
      return;
    }
    let url;
    try { url = new URL(req.url); } catch { res.writeHead(400, { "Content-Type": "text/plain" }); res.end("Bad proxy request"); return; }
    if (url.protocol !== "http:" || url.origin !== target.origin) { res.writeHead(403); res.end(); return; }
    const headers = { ...req.headers, host: target.host };
    const upstream = http.request({ hostname: target.hostname, port: target.port || 80, path: url.pathname + url.search, method: req.method, headers }, response => {
      res.writeHead(response.statusCode || 502, response.headers);
      response.pipe(res);
    });
    upstream.on("error", () => { try { res.writeHead(502, { "Content-Type": "text/plain" }); res.end("Proxy upstream error"); } catch {} });
    req.pipe(upstream);
  });
  server.on("connection", track);
  server.on("connect", (req, clientSocket, head) => {
    // CONNECT detaches the socket from Node's HTTP parser. A browser can
    // reset it as soon as a test denies a connection, before a tunnel exists.
    clientSocket.on("error", () => clientSocket.destroy());
    if (state.blocked) {
      state.blockedConnections += 1;
      clientSocket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
      return;
    }
    const host = target.hostname;
    const port = Number(target.port) || 443;
    if (target.protocol !== "https:" || req.url !== host + ":" + port) {
      clientSocket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    state.tunnels += 1;
    const upstream = net.connect(relay ? Number(relay.port) || 80 : port, relay ? relay.hostname : host, () => {
      if (relay) upstream.write(`CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\n\r\n`);
      else clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head && head.length) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    track(upstream);
    const closeBoth = () => { try { clientSocket.destroy(); } catch {} try { upstream.destroy(); } catch {} };
    upstream.on("error", closeBoth);
    upstream.on("close", closeBoth);
    clientSocket.on("close", closeBoth);
  });
  const started = new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      resolve({ port, url: `http://127.0.0.1:${port}` });
    });
  });
  function block() {
    state.blocked = true;
    for (const socket of [...state.sockets]) { try { socket.destroy(); } catch {} }
  }
  function unblock() { state.blocked = false; }
  async function close() {
    unblock();
    for (const socket of [...state.sockets]) { try { socket.destroy(); } catch {} }
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(() => resolve()));
  }
  return { started, state, block, unblock, close };
}

module.exports = { createBlockProxy };
