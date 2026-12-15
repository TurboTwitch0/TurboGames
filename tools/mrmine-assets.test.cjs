const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../library-source/html5-games/clmrmine.html"), "utf8");
const code = source.match(/<script id="turbo-asset-recovery">([\s\S]*?)<\/script>/)[1];

function fixture() {
  const window = { __TURBOGAMES_COMPAT_NONCE__: "demo", dispatchEvent: event => events.push(event.type) };
  const events = [], calls = [], timers = [];
  class Image {
    requests = [];
    set src(url) { this.requests.push(url); }
    get src() { return this.requests.at(-1); }
  }
  class AssetLoader {
    defaultImage = { src: "data:image/png;base64,placeholder" };
    totalAssets = 1800;
    assetsLoaded = 0;
    loadAsset(...args) { calls.push(args); }
  }
  const loader = new AssetLoader();
  vm.runInNewContext(code, { window, Image, Event, AssetLoader, setTimeout: fn => timers.push(fn) });
  function image(id, base = "https://cdn.mrmine.com/game/desktop/Shared/Assets/") {
    window[id] = new Image();
    window[id].src = base + id + ".webp";
    return window[id];
  }
  const failed = id => loader.loadAsset(id + ".webp", id, 1, 1, false, "");
  return { calls, loader, image, failed, events, timers };
}

test("Mr. Mine leaves successful requests and unrelated sources with the game's loader", () => {
  const { calls, loader, image, failed, timers } = fixture();
  const args = ["logo.webp", "logo", 3, 2];
  loader.loadAsset(...args);
  image("mirror", "https://example.com/");
  failed("mirror");
  assert.deepEqual(calls, [args, ["mirror.webp", "mirror", 1, 1, false, ""]]);
  assert.equal(timers.length, 0);
});

test("a dropped image retries once without registering another progress slot", () => {
  const { calls, loader, image, failed, events, timers } = fixture();
  const logo = image("logo");
  const url = logo.src;
  failed("logo");
  assert.equal(timers.length, 1);
  timers.shift()();
  assert.deepEqual(logo.requests, [url, url]);
  failed("logo");
  assert.equal(logo.src, loader.defaultImage.src);
  assert.deepEqual([timers, calls, events], [[], [], []]);
});

test("a widespread outage bounds the request count and offers one restart", () => {
  const { calls, image, failed, events, timers } = fixture();
  for (let i = 0; i < 1800; i++) {
    image(i);
    failed(i);
  }
  assert.equal(timers.length, 48);
  assert.deepEqual(calls, []);
  assert.deepEqual(events, ["turbogames:missing-assets"]);
});
