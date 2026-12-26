#!/usr/bin/env node
/* Test-only forward proxy with a network cut switch. Hosted offline checks use
   it so service-worker network fetches through HTTPS cannot bypass Playwright's
   browser-context offline emulation. Online it only tunnels HTTP and CONNECT
   traffic; blocked it rejects new connections and closes open tunnels. */
"use strict";
const http = require("node:http");
const net = require("node:net");

function createBlockProxy() {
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
    let target;
    try { target = new URL(req.url); } catch { res.writeHead(400, { "Content-Type": "text/plain" }); res.end("Bad proxy request"); return; }
    if (target.protocol !== "http:") { res.writeHead(502, { "Content-Type": "text/plain" }); res.end("Only http and CONNECT are supported"); return; }
    const headers = { ...req.headers, host: target.host };
    const upstream = http.request({ hostname: target.hostname, port: target.port || 80, path: target.pathname + target.search, method: req.method, headers }, response => {
      res.writeHead(response.statusCode || 502, response.headers);
      response.pipe(res);
    });
    upstream.on("error", () => { try { res.writeHead(502, { "Content-Type": "text/plain" }); res.end("Proxy upstream error"); } catch {} });
    req.pipe(upstream);
  });
  server.on("connect", (req, clientSocket, head) => {
    track(clientSocket);
    if (state.blocked) {
      state.blockedConnections += 1;
      clientSocket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
      return;
    }
    const [host, portText] = String(req.url).split(":");
    const port = Number(portText) || 443;
    state.tunnels += 1;
    const upstream = net.connect(port, host, () => {
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head && head.length) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    track(upstream);
    const closeBoth = () => { try { clientSocket.destroy(); } catch {} try { upstream.destroy(); } catch {} };
    upstream.on("error", closeBoth);
    clientSocket.on("error", closeBoth);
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
