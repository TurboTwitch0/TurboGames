// Service-worker fallback rules for cached shell files when the network
// returns an HTTP error (captive portal, CDN or server outage).
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const origin = "https://example.test";
const source = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");

class FakeResponse {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.url = init.url || "";
    this.headers = new Headers(init.headers);
  }
  async text() { return String(this.body ?? ""); }
  async json() { return JSON.parse(await this.text()); }
}

function boot({ cached = true, fetchResults = [], clock = globalThis } = {}) {
  const store = new Map();
  if (cached) {
    store.set(`${origin}/__tg_offline__/shell`, new FakeResponse(JSON.stringify({ version: "test", cache: "shell-cache" }), { url: `${origin}/__tg_offline__/shell` }));
    store.set(`${origin}/index.html`, new FakeResponse("cached index", { url: `${origin}/index.html` }));
    store.set(`${origin}/app.js`, new FakeResponse("cached app", { url: `${origin}/app.js` }));
  }
  const calls = [];
  const caches = {
    async open(name) {
      return {
        async match(key) { return store.get(String(key)) || null; },
        async put(key, value) { store.set(String(key), value); }
      };
    },
    async delete() { return true; },
    async keys() { return []; }
  };
  const fetch = async (request, init) => {
    calls.push({ request, init });
    const next = fetchResults.shift();
    if (!next) return new FakeResponse("network ok", { status: 200, url: `${origin}/network` });
    if (next instanceof Error) throw next;
    return next;
  };
  const listeners = {};
  const self = {
    location: { origin },
    TurboOfflineCore: {
      SHELL_VERSION: "test",
      SHELL_FILES: ["/index.html", "/app.js"],
      GAMES: [{ files: ["/games/glow-circuit.html", "/assets/covers/arcade/glow-circuit.svg"] }],
      shellCacheName: version => `shell-${version}`,
      REGISTRY_CACHE: "tg-offline-registry",
      REGISTRY_KEYS: { shell: "/__tg_offline__/shell", games: "/__tg_offline__/games" },
      normalizeShell: value => value && value.version ? value : null,
      normalizeRegistry: () => ({ games: {} }),
      isTrustedResource: () => true,
      MAX_FILE_BYTES: 1024 * 1024
    },
    addEventListener(type, fn) { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };
  const context = vm.createContext({
    AbortController, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    self, caches, fetch, Response: FakeResponse, URL, console, Date, JSON, Math, Map, Set, Object, Array, Promise, Error, String, Number
  });
  context.importScripts = () => {};
  vm.runInContext(source, context, { filename: "sw.js" });
  return { context, calls, store, listeners };
}

test("the service worker leaves online thumbnails and fresh game downloads to the browser", async () => {
  const { listeners, calls } = boot();
  const intercept = (path, cache = "default", mode = "same-origin") => {
    let response;
    listeners.fetch({
      request: { url: origin + path, method: "GET", cache, mode },
      respondWith(value) { response = value; }
    });
    return response;
  };
  assert.equal(intercept("/assets/covers/thumbs/other.webp"), undefined);
  assert.equal(intercept("/library-source/html5-games/other.html"), undefined);
  assert.equal(intercept("/assets/covers/arcade/glow-circuit.svg", "reload"), undefined);
  assert.equal(intercept("/games/glow-circuit.html", "no-store"), undefined);
  assert.equal(calls.length, 0);
  assert.equal((await intercept("/assets/covers/arcade/glow-circuit.svg")).status, 200);
  assert.equal((await intercept("/app.js", "reload")).status, 200);
  assert.equal((await intercept("/?play=glow-circuit", "default", "navigate")).status, 200);
  assert.equal(calls.length, 3);
});

test("an uninstalled cover fails as an image when offline and a game code error still propagates", async () => {
  const { listeners } = boot({ fetchResults: [new TypeError("Load failed"), new TypeError("Load failed")] });
  const read = (destination, path) => {
    let response;
    listeners.fetch({
      request: { url: origin + path, method: "GET", cache: "default", mode: "no-cors", destination },
      respondWith(value) { response = value; }
    });
    return response;
  };
  const result = await read("image", "/assets/covers/arcade/glow-circuit.svg");
  assert.equal(result.status, 503);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.ok, false);
  await assert.rejects(read("", "/games/glow-circuit.html"), /Load failed/);
});

test("a cached shell file wins over an HTTP error response from the network", async () => {
  const failing = new FakeResponse("server error", { status: 503, url: `${origin}/app.js` });
  const { context, calls } = boot({ fetchResults: [failing] });
  const result = await context.networkFirst({ cache: "default" }, "/app.js");
  assert.equal(await result.text(), "cached app");
  assert.equal(result.status, 200);
  assert.equal(calls.length, 1, "network is asked once and the cached shell is used");
});

test("a stalled shell request gives way to the installed copy and releases the socket", async () => {
  const clock = { setTimeout(f, delay) { assert.equal(delay, 4000); f(); }, clearTimeout() {} };
  for (const path of ["/index.html", "/app.js"]) {
    const { context, calls } = boot({ clock, fetchResults: [new Promise(() => {})] });
    const result = await context.networkFirst({ mode: "same-origin" }, path);
    assert.equal(await result.text(), path === "/app.js" ? "cached app" : "cached index");
    assert.equal(calls.length, 1);
    assert.ok(calls[0].init.signal.aborted);
  }
});

test("a slow first visit without a cache keeps the original request alive", async () => {
  const clock = { setTimeout(f) { f(); }, clearTimeout() {} };
  let finish;
  const response = new Promise(resolve => { finish = resolve; });
  const { context, calls } = boot({ clock, cached: false, fetchResults: [response] });
  const navigation = context.offlineNavigation({ mode: "navigate" }, "/");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.signal.aborted, false);
  finish(new FakeResponse("new release", { url: origin + "/" }));
  assert.equal(await (await navigation).text(), "new release");
});

test("an HTTP error without a cached shell is returned, not hidden", async () => {
  const failing = new FakeResponse("missing", { status: 404, url: `${origin}/app.js` });
  const { context, calls } = boot({ cached: false, fetchResults: [failing] });
  const result = await context.networkFirst({ cache: "default" }, "/app.js");
  assert.equal(result.status, 404);
  assert.equal(await result.text(), "missing");
  assert.equal(calls.length, 1);
});

test("offline navigation falls back to the installed index when the network returns 503", async () => {
  const failing = new FakeResponse("service unavailable", { status: 503, url: `${origin}/` });
  const { context, calls } = boot({ fetchResults: [failing] });
  const result = await context.offlineNavigation({ cache: "default", mode: "navigate" }, "/");
  assert.equal(await result.text(), "cached index");
  assert.equal(result.status, 200);
  assert.equal(calls.length, 1);
});

test("offline navigation returns a real error when no shell is installed", async () => {
  const failing = new FakeResponse("service unavailable", { status: 503, url: `${origin}/` });
  const { context, calls } = boot({ cached: false, fetchResults: [failing] });
  const result = await context.offlineNavigation({ cache: "default", mode: "navigate" }, "/");
  assert.equal(result.status, 503);
  assert.equal(await result.text(), "service unavailable");
  assert.equal(calls.length, 1);
});
