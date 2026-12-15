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

test("Unity starts once whether the SDK, loader or timeout finishes first", () => {
  const { createUnityStartup } = loader();
  for (const order of ["loader-first", "request-first"]) {
    let launches = 0;
    const startup = createUnityStartup();
    const start = () => { launches++; startup.request(); };
    if (order === "loader-first") {
      startup.ready(start);
      assert.equal(launches, 0);
      startup.request();
    } else {
      startup.request();
      startup.request();
      assert.equal(launches, 0);
      startup.ready(start);
    }
    startup.request();
    startup.ready(start);
    assert.equal(launches, 1);
  }
});

test("Unity multipart URLs support a part number before the file extension", async () => {
  const requests = [];
  const player = loader(async url => {
    requests.push(url);
    await delay(url.includes("part1") ? 10 : 1);
    return new Response(url.includes("part1") ? "a" : "b");
  });
  const [data] = await player.loadUnityParts([{ path: "Final_part{part}.data.unityweb", count: 2 }]);
  assert.deepEqual(requests, ["Final_part1.data.unityweb", "Final_part2.data.unityweb"]);
  assert.equal(await data.text(), "ab");
});

test("Unity waits for both data and script and reports failed script downloads", async () => {
  const player = loader();
  const script = {}, status = {}, seen = [];
  let finish;
  const build = new Promise(resolve => { finish = resolve; });
  const started = player.prepareUnityBuild(script, build, status, urls => seen.push(urls));
  script.onload();
  await delay(1);
  assert.deepEqual(seen, []);
  finish(["blob:game"]);
  await started;
  assert.equal(status.hidden, true);
  assert.deepEqual(seen, [["blob:game"]]);
  const failed = player.prepareUnityBuild(script, build, status, () => seen.push("wrong"));
  script.onerror();
  await failed;
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /Restart game/);
  assert.equal(seen.length, 1);
});
