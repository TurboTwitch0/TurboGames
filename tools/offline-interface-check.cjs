// Optional Linux integration test. Give only a disposable test browser a
// private interface, then bring the link down and up during a real session.
// Run directly, or pass --wake to cut the link while Chromium is frozen.
"use strict";
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { createBlockProxy } = require("./offline-block-proxy.cjs");

// Both ends live in throwaway namespaces. These addresses belong to TEST-NET-1.
const gateway = "192.0.2.1";
const port = 3821;
const relayURL = "http://" + gateway + ":" + port;
const namespace = () => fs.readlinkSync("/proc/self/ns/net");
const ip = (...args) => execFileSync("ip", args, { encoding: "utf8" }).trim();
const start = (bin, args, env = process.env) => spawn(bin, args, {
  env, stdio: ["ignore", "inherit", "inherit", "ipc"]
});

function testRoute() {
  return new Promise(resolve => {
    const socket = net.connect(port, gateway);
    const finish = result => { socket.destroy(); resolve(result); };
    socket.once("connect", () => finish("connected"));
    socket.once("error", error => finish(error.code));
    socket.setTimeout(5000, () => finish("timeout"));
  });
}

// Imported by the usual restart and suspension tests. Without the private
// test controller, leave their regular socket-loss scenarios unchanged.
function testInterface() {
  if (!process.send || process.env.TURBO_TEST_INTERFACE !== "1") return null;
  const state = { blocked: false, links: [], events: [] };
  async function inspect(action = "inspect") {
    const reply = onMessage(process);
    process.send(action);
    const sample = await reply;
    sample.connection = await testRoute();
    state.links.push(sample);
    console.log("Network interface", sample.link, sample.connection);
    if (action !== "inspect") state.blocked = action === "down";
    assert.equal(sample.link, state.blocked ? "DOWN" : "UP");
    assert.equal(sample.connection, state.blocked ? "ENETUNREACH" : "connected");
    if (state.blocked) {
      assert.equal(sample.ipv4, "");
      assert.equal(sample.ipv6, "");
    }
  }
  async function observe(page) {
    page.on("console", message => {
      const prefix = "tg-interface-event ";
      if (message.text().startsWith(prefix)) {
        state.events.push(JSON.parse(message.text().slice(prefix.length)));
      }
    });
    await page.addInitScript(() => {
      if (window !== window.top) return;
      for (const type of ["offline", "online"]) {
        window.addEventListener(type, event => console.log("tg-interface-event " + JSON.stringify({
          type, trusted: event.isTrusted, online: navigator.onLine, at: Date.now()
        })));
      }
    });
  }
  return {
    state, observe, inspect, started: Promise.resolve({ url: relayURL }),
    block: () => inspect("down"), unblock: () => inspect("up"), close() {}
  };
}

module.exports = { testInterface };

function bridge(client, target) {
  const upstream = net.connect(target);
  const close = () => { client.destroy(); upstream.destroy(); };
  for (const socket of [client, upstream]) {
    socket.once("error", close);
    socket.once("close", close);
  }
  client.pipe(upstream);
  upstream.pipe(client);
}

async function onMessage(child) {
  const signal = AbortSignal.timeout(20000);
  const [message] = await once(child, "message", { signal });
  return message;
}

async function run(wake) {
  assert.equal(process.platform, "linux", "This check uses Linux network namespaces");
  const site = new URL(process.env.TURBO_TEST_URL || "about:blank");
  assert.ok(!site.username && !site.password &&
    ["https://turbogames.vercel.app", "https://turbouniversegames.vercel.app"].includes(site.origin),
    "Choose a TurboGames production URL");
  // This endpoint accepts CONNECT to the one selected site. It never
  // decrypts HTTPS. Only the private control directory exposes its socket.
  const gate = createBlockProxy(site);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tg-link-"));
  const endpoint = path.join(dir, "relay.sock");
  const server = net.createServer();
  try {
    const target = await gate.started;
    server.on("connection", client => bridge(client, { host: "127.0.0.1", port: target.port }));
    server.listen(endpoint);
    await once(server, "listening");
    const controller = start("unshare", [
      "--user", "--map-current-user", "--keep-caps", "--net", "--",
      process.execPath, __filename, "--device"
    ], {
      ...process.env, TG_LINK_SOCKET: endpoint, TG_ORIGINAL_NET: namespace(),
      TG_LINK_TEST: wake ? "wake" : "restart"
    });
    const [code, signal] = await once(controller, "exit");
    assert.equal(code, 0, "Interface test failed (" + (signal || code) + ")");
    assert.ok(gate.state.tunnels > 0, "Expected a connection to the public site");
  } finally {
    server.close();
    await gate.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// The peer has a private link to the browser, plus a Unix socket to the
// one-site tunnel. It has no route onto the host network.
async function uplink() {
  process.on("disconnect", () => process.exit());
  process.send(namespace());
  assert.equal(await onMessage(process), "attach");
  ip("addr", "add", gateway + "/30", "dev", "tg-peer");
  ip("link", "set", "tg-peer", "up");
  const server = net.createServer(client => bridge(client, process.env.TG_LINK_SOCKET));
  server.listen(port, gateway);
  await once(server, "listening");
  process.send("ready");
}

function changeLink(action) {
  assert.ok(["up", "down", "inspect"].includes(action));
  if (action !== "inspect") {
    ip("link", "set", "tg-device", action);
    if (action === "up") ip("route", "replace", "default", "via", gateway, "dev", "tg-device");
  }
  const info = JSON.parse(ip("-j", "link", "show", "dev", "tg-device"))[0];
  return {
    at: Date.now(), link: info.operstate, ipv4: ip("-4", "route", "show"),
    ipv6: ip("-6", "route", "show").split("\n").filter(route => !route.startsWith("fe80:")).join("\n")
  };
}

async function device() {
  assert.deepEqual(JSON.parse(ip("-j", "link")).map(item => item.ifname), ["lo"]);
  ip("link", "set", "lo", "up");
  ip("link", "add", "tg-device", "type", "veth", "peer", "name", "tg-peer");
  const peer = start("unshare", ["--net", "--", process.execPath, __filename, "--uplink"]);
  let test;
  try {
    const other = await onMessage(peer);
    assert.ok(other && other !== namespace() && other !== process.env.TG_ORIGINAL_NET);
    ip("link", "set", "tg-peer", "netns", peer.pid);
    ip("addr", "add", "192.0.2.2/30", "dev", "tg-device");
    peer.send("attach");
    assert.equal(await onMessage(peer), "ready");
    changeLink("up");
    const wake = process.env.TG_LINK_TEST === "wake";
    const script = path.join(__dirname, wake ? "player-suspension-check.cjs" : "offline-restart-check.cjs");
    const env = { ...process.env, TURBO_TEST_INTERFACE: "1" };
    for (const key of Object.keys(env)) {
      if (/^(?:https?|all|no)_proxy$|^TG_LINK_|^TG_ORIGINAL_NET$/i.test(key)) delete env[key];
    }
    // Only setup inside a new user namespace needs network administration.
    // Drop all of its capabilities before running Playwright or a browser.
    test = start("setpriv", ["--inh-caps=-all", "--ambient-caps=-all", "--bounding-set=-all",
      "--no-new-privs", process.execPath, script], env);
    test.on("message", action => test.send(changeLink(action)));
    const [code] = await once(test, "exit");
    process.exitCode = code ?? 1;
  } finally {
    if (test && test.exitCode === null) test.kill();
    peer.kill();
  }
}

async function main() {
  const mode = process.argv[2];
  if (mode === "--device" || mode === "--uplink") {
    assert.ok(process.send && process.env.TG_ORIGINAL_NET && process.env.TG_ORIGINAL_NET !== namespace(),
      "Only a private test network can set up the interface");
    return mode === "--device" ? device() : uplink();
  }
  assert.ok(!mode || mode === "--wake", "Optional argument is --wake");
  return run(mode === "--wake");
}

if (require.main === module) main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  process.disconnect?.();
});
