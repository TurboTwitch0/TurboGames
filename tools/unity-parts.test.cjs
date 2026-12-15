const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { setTimeout: delay } = require("node:timers/promises");

const source = fs.readFileSync(path.join(__dirname, "../library-source/html5-games/unity-parts.js"), "utf8");
function loader(fetch) {
  // The sandbox has no CacheStorage. Keep the blobs so their byte order and MIME types can be checked.
  const sandbox = { fetch, AbortController, Blob, URL: { createObjectURL: blob => blob } };
  vm.runInNewContext(source, sandbox);
  return sandbox;
}

test("Unity downloads each part once, limits concurrency and assembles each file in order", async () => {
  let active = 0;
  let peak = 0;
  const paths = [];
  const progress = [];
  const player = loader(async url => {
    peak = Math.max(peak, ++active);
    paths.push(url);
    await delay(url.endsWith("1") ? 15 : 1);
    --active;
    return new Response(url + "\n");
  });
  const [data, code, framework] = await player.loadUnityParts([
    { path: "game.data", count: 3 },
    { path: "game.wasm", count: 2, start: 0 },
    { path: "framework.js.gz", type: "text/javascript" }
  ], (...args) => progress.push(args));
  assert.equal(peak, 4);
  assert.deepEqual(paths, ["game.data.part1", "game.data.part2", "game.data.part3",
    "game.wasm.part0", "game.wasm.part1", "framework.js.gz"]);
  assert.equal(await data.text(), "game.data.part1\ngame.data.part2\ngame.data.part3\n");
  assert.equal(await code.text(), "game.wasm.part0\ngame.wasm.part1\n");
  assert.equal(await framework.text(), "framework.js.gz\n");
  assert.equal(code.type, "application/wasm");
  assert.equal(data.type, "application/octet-stream");
  assert.equal(framework.type, "text/javascript");
  assert.deepEqual(progress.map(p => p[0]), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(progress.at(-1), [6, 6, data.size + code.size + framework.size]);
});

test("a failed Unity part cancels in-flight requests and leaves a useful retry message", async () => {
  const requested = [];
  const player = loader((url, { signal }) => {
    requested.push(url);
    if (url.endsWith("2")) return Promise.resolve(new Response("missing", { status: 404 }));
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  });
  const status = {};
  await assert.rejects(player.downloadUnityBuild([{ path: "x", count: 12 }], status), /HTTP 404/);
  assert.equal(requested.length, 4);
  assert.match(status.textContent, /Restart game/);
});

test("a successful HTTP response must still contain game data", async () => {
  for (const invalid of [new Response(""), new Response("<html>", { headers: { "content-type": "text/html" } })]) {
    const player = loader(async () => invalid);
    await assert.rejects(player.loadUnityParts([{ path: "x", count: 1 }]), /empty|download/);
  }
});
