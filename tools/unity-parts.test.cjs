const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { setTimeout: delay } = require("node:timers/promises");

const source = fs.readFileSync(path.join(__dirname, "../library-source/html5-games/unity-parts.js"), "utf8");
const recovery = fs.readFileSync(path.join(__dirname, "../vendor/games/source-recovery.js"), "utf8");
const fast = { retryBaseMs: 1, jitter: false };
function loader(fetch) {
  // The sandbox has no CacheStorage. Keep the blobs so their byte order and MIME types can be checked.
  const sandbox = {
    fetch, AbortController, setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, Headers, Response, DOMException, URL: { createObjectURL: blob => blob }
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(recovery, context);
  vm.runInContext(source, context);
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

test("split files only check their own signature on the first part", async () => {
  const data = [85, 110, 105, 116, 121];
  const wasm = [0, 97, 115, 109];
  const files = [
    { path: "data.br", count: 2, start: 0, expectedMagic: data },
    { path: "code.wasm.br", count: 2, start: 0, expectedMagic: "wasm" }
  ];
  const bytes = {
    "data.br.part0": data, "data.br.part1": [45, 46],
    "code.wasm.br.part0": wasm, "code.wasm.br.part1": [1, 0, 0, 0]
  };
  const player = loader(async url => new Response(new Uint8Array(bytes[url])));
  const [content, code] = await player.loadUnityParts(files, undefined, undefined, fast);
  assert.deepEqual([...new Uint8Array(await content.arrayBuffer())], [...data, 45, 46]);
  assert.deepEqual([...new Uint8Array(await code.arrayBuffer())], [...wasm, 1, 0, 0, 0]);
  assert.equal(code.type, "application/wasm");
  for (const key of ["data.br.part0", "code.wasm.br.part0"]) {
    const original = bytes[key];
    bytes[key] = [1, 2, 3, 4, 5];
    await assert.rejects(player.loadUnityParts(files, undefined, undefined, fast), /unexpected file contents/);
    bytes[key] = original;
  }
});

test("the recovery panel replaces the fixed loading label only for the download", async () => {
  const status = { hidden: false };
  let removed = false;
  const player = loader(async () => {
    assert.equal(status.hidden, true);
    return new Response("ready");
  });
  player.document = { body: {}, createElement: () => ({ style: {}, setAttribute() {} }) };
  player.TurboSourceRecovery = {
    ...player.TurboSourceRecovery,
    createPanel() {
      return {
        onRetryAll() {}, onRetryFile() {}, onCancel() {}, showRetryAll() {}, showCancel() {},
        setTitle() {}, setBytes() {}, setStage() {}, setFile() {}, remove() { removed = true; }
      };
    }
  };
  const [data] = await player.downloadUnityBuild([{ path: "x", count: 1 }], status);
  assert.equal(await data.text(), "ready");
  assert.equal(removed, true);
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, "Starting game…");
});

test("numbered Unity files preserve the publisher's zero padding", async () => {
  const player = loader(async url => new Response(url + "|"));
  const [data, code] = await player.loadUnityParts([
    { path: "Game.data", count: 2, pad: 3 },
    { path: "code.{part}.wasm", count: 2, start: 9, pad: 2 }
  ]);
  assert.equal(await data.text(), "Game.data.part001|Game.data.part002|");
  assert.equal(await code.text(), "code.09.wasm|code.10.wasm|");
  assert.equal(code.type, "application/wasm");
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
    await assert.rejects(player.loadUnityParts([{ path: "x", count: 1 }], undefined, undefined, fast), /empty|download/);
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

test("Unity detects raw WebAssembly in compressed-looking files without mislabelling compressed contents", async () => {
  const files = ["A.wasm.gz", "A.wasm.unityweb", "wasm.br", "compressed.wasm.gz", "game.data.br"];
  const player = loader(async url => new Response(Uint8Array.from(
    url.startsWith("compressed") ? [31, 139, 8, 0] : [0, 97, 115, 109, 1, 0, 0, 0]
  )));
  const result = await player.loadUnityParts(files.map(path => ({ path })));
  assert.deepEqual(Array.from(result, blob => blob.type), [
    "application/wasm", "application/wasm", "application/wasm",
    "application/octet-stream", "application/octet-stream"
  ]);
});

function unityPage(fetch) {
  const player = loader(fetch);
  // A failed loader script retries after a short delay in a real browser.
  player.setTimeout = fn => fn();
  const status = { style: {}, setAttribute() {}, remove() { this.removed = true; } };
  const canvas = { style: {}, parentElement: { style: {} } };
  const script = { dataset: {} };
  const released = [];
  player.document = {
    head: { appendChild(element) { assert.equal(element, script); } },
    createElement: () => script,
    getElementById: id => id === "loading-text" ? status : canvas
  };
  player.window = {};
  player.URL.revokeObjectURL = url => released.push(url);
  return { player, status, canvas, script, released };
}

const sample = {
  loader: "Build/game.loader.js",
  data: { path: "Build/game.data", count: 2 },
  code: { path: "Build/game.wasm", count: 2 },
  framework: "Build/game.framework.js",
  fit: true, config: { companyName: "Example" }
};

test("Unity fetches each file once while the loader starts, retaining files only through initialization", async () => {
  const requested = [];
  const { player, status, canvas, script, released } = unityPage(async (url, opts) => {
    assert.equal(opts.method ?? "GET", "GET");
    requested.push(url);
    return new Response(url);
  });
  const result = { Module: {} };
  player.createUnityInstance = async (node, config, progress) => {
    assert.equal(node, canvas);
    assert.equal(config.companyName, "Example");
    assert.equal(config.frameworkUrl.type, "application/javascript");
    assert.equal(config.codeUrl.type, "application/wasm");
    assert.equal(await config.dataUrl.text(), "Build/game.data.part1Build/game.data.part2");
    progress(.25);
    assert.match(status.textContent, /25%/);
    assert.equal(released.length, 0);
    return result;
  };
  const ready = player.startSplitUnity(sample);
  assert.equal(script.src, sample.loader);
  assert.equal(requested.length, 4);
  script.onload();
  await ready;
  assert.equal(new Set(requested).size, 5);
  assert.equal(requested.length, 5);
  assert.equal(player.window.gameInstance, result);
  assert.equal(released.length, 3);
  assert.equal(status.removed, true);
  assert.equal(canvas.style.width, "100%");
});

test("a temporary Unity loader error reuses completed assets and initializes once", async () => {
  let downloads = 0, starts = 0;
  const { player, script, status, released } = unityPage(async () => {
    downloads++;
    return new Response("asset");
  });
  const retry = {};
  player.createUnityInstance = async () => { starts++; return { Module: {} }; };
  const started = player.startSplitUnity(sample);
  player.document.createElement = () => retry;
  player.document.head.appendChild = tag => assert.equal(tag, retry);
  script.onerror();
  assert.equal(retry.src, sample.loader);
  assert.equal(retry.dataset?.turboUnityLoader, undefined);
  retry.onload();
  await started;
  assert.equal(downloads, 5);
  assert.equal(starts, 1);
  assert.equal(status.removed, true);
  assert.equal(released.length, 3);
});

test("a broken loader aborts the parallel requests and a rejected engine leaves the retry action visible", async () => {
  const { player, script, status } = unityPage((url, { signal }) =>
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
  const ready = player.startSplitUnity(sample);
  const firstFailure = script.onerror;
  firstFailure();
  assert.notEqual(script.onerror, firstFailure);
  script.onerror();
  await ready;
  assert.match(status.textContent, /Restart game/);
  assert.equal(status.hidden, false);
  const broken = unityPage(async () => new Response("body"));
  broken.player.createUnityInstance = () => Promise.reject(new Error("test engine failure"));
  const initialized = broken.player.startSplitUnity(sample);
  broken.script.onload();
  await initialized;
  assert.match(broken.status.textContent, /Restart game/);
  assert.equal(broken.status.hidden, false);
  assert.equal(broken.released.length, 3);
});

test("Unity overlaps host startup and downloads but waits for the profile before launch", async () => {
  let hostFinished, downloads = 0, starts = 0;
  const hostReady = new Promise(resolve => { hostFinished = resolve; });
  const { player, script, status, released } = unityPage(async () => {
    downloads++;
    return new Response("data");
  });
  player.createUnityInstance = async () => { starts++; return {}; };
  const started = player.startSplitUnity({ ...sample, hostReady });
  script.onload();
  await delay(25);
  assert.equal(downloads, 5);
  assert.equal(starts, 0);
  assert.equal(released.length, 0);
  hostFinished();
  await started;
  assert.equal(starts, 1);
  assert.equal(status.removed, true);
  assert.equal(released.length, 3);
});

test("Gorilla Tag reports full multiplayer once and leaves chat and other errors alone", () => {
  const source = fs.readFileSync(path.join(__dirname, "../library-source/html5-games/clgorillatag.html"), "utf8");
  const notice = { hidden: true }, calls = [], errors = [];
  let onError;
  vm.runInNewContext(source.split("<script>")[1].split("</script>")[0], {
    startSplitUnity({ config }) { onError = config.printErr; },
    console: { error: text => errors.push(text) },
    document: { getElementById(name) { assert.equal(name, "server-status"); return notice; } },
    setTimeout(cb) { calls.push(cb); }
  });
  onError("An unrelated warning");
  onError("[PhotonChat] OperationResponse 230: ReturnCode: 32757 (Max CCU of 1 t:1 d:0  reached for app)");
  assert.equal(notice.hidden, true);
  const capacity = "OperationResponse 230: ReturnCode: 32757 (Max CCU of 20 reached.). Parameters: {}";
  onError(capacity);
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /Multiplayer is full/);
  calls[0]();
  onError(capacity);
  assert.equal(notice.hidden, true);
  assert.equal(calls.length, 1);
  assert.equal(errors.length, 4);
});

test("Unity retries only the missing pieces after a temporary drop, without double-counting", async () => {
  const counts = {};
  const progress = [];
  const player = loader(async url => {
    counts[url] = (counts[url] || 0) + 1;
    if (url === "test.part1" && counts[url] === 1) throw new TypeError("network error");
    if (url === "test.part2" && counts[url] === 1) return new Response(null, { status: 503 });
    return new Response(url.slice(-1));
  });
  const [result] = await player.loadUnityParts([{ path: "test", count: 3 }], (...args) => progress.push(args));
  assert.equal(await result.text(), "123");
  assert.deepEqual(counts, { "test.part1": 2, "test.part2": 2, "test.part3": 1 });
  assert.deepEqual(progress, [[1, 3, 1], [2, 3, 2], [3, 3, 3]]);
});

test("continued server errors stop after bounded retries", async () => {
  let calls = 0;
  const player = loader(async () => {
    calls++;
    return new Response(null, { status: 502 });
  });
  await assert.rejects(player.loadUnityParts([{ path: "test" }], undefined, undefined, fast), /HTTP 502/);
  assert.equal(calls, 4);
});

function godotLoader(fetch) {
  const sandbox = {
    document: { baseURI: "https://assets.example/test/" },
    URL, Response, AbortController, setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, Headers, DOMException, navigator: {},
  };
  sandbox.fetch = fetch;
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(recovery, context);
  vm.runInContext(source, context);
  return sandbox;
}

test("Godot mouse capture starts on click, handles denial and stays released after Escape", async () => {
  const player = godotLoader(async () => new Response("ok"));
  const events = new EventTarget();
  player.document.addEventListener = events.addEventListener.bind(events);
  const button = Object.assign(new EventTarget(), { textContent: "Click to control", hidden: true });
  let attempts = 0;
  const canvas = {
    focus() {},
    async requestPointerLock() {
      if (++attempts === 1) throw new DOMException("Blocked", "NotAllowedError");
      player.document.pointerLockElement = this;
      events.dispatchEvent(new Event("pointerlockchange"));
    }
  };
  player.offerGodotMouseCapture(canvas, button);
  canvas.requestPointerLock();
  assert.equal(attempts, 0);
  assert.equal(button.hidden, false);
  button.dispatchEvent(new Event("click"));
  await delay(0);
  assert.equal(attempts, 1);
  assert.match(button.textContent, /retry/);
  button.dispatchEvent(new Event("click"));
  assert.equal(attempts, 2);
  assert.equal(button.hidden, true);
  player.document.pointerLockElement = null;
  events.dispatchEvent(new Event("pointerlockchange"));
  canvas.requestPointerLock();
  assert.equal(attempts, 2);
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, "Click to control");
});

test("Soda Simulator groups only the exact repeated mouse trace and keeps different errors", () => {
  const html = fs.readFileSync(path.join(__dirname, "../library-source/html5-games/clsodasimulator.html"), "utf8");
  const errors = [];
  const warnings = [];
  let print;
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    console: { error: (...args) => errors.push(args.join(" ")), warn: (...args) => warnings.push(args) },
    startSplitGodot: options => { print = options.config.onPrintError; }
  });
  const trace = [
    "ERROR: MOUSE_MODE_CONFINED is not supported for the Web platform.",
    "   at: _mouse_update_mode (platform/web/display_server_web.cpp:553)",
    "   GDScript backtrace (most recent call first):",
    "       [0] _physics_process (res://game/player.gd:102)"
  ];
  for (let i = 0; i < 1000; i++) for (const line of trace) print(line);
  assert.deepEqual(errors, [trace.join("\n")]);
  assert.deepEqual(warnings.map(entry => entry[1]), [1, 250, 500, 750]);
  print(trace[0]);
  print("another stack");
  print("unrelated error", "with details");
  assert.deepEqual(errors.slice(1), [trace[0], "another stack", "unrelated error with details"]);
});

test("Godot gets the original file names at startup and other fetches pass through", async () => {
  const requested = [];
  const progress = [];
  const original = async (request, options) => {
    requested.push([request, options.method || "GET"]);
    return new Response(String(request).split("/").pop());
  };
  const player = godotLoader(original);
  const files = [
    { path: "Test Pack.pck", count: 2, pad: 2 },
    { path: "https://host.example/build.wasm", name: "Test Pack.wasm" }
  ];
  const engine = {
    async startGame({ canvas, onProgress }) {
      assert.equal(canvas, "test");
      const data = await player.window.fetch(new Request("https://assets.example/test/Test%20Pack.pck"));
      assert.equal(await data.text(), "Test Pack.pck.part01Test Pack.pck.part02");
      assert.equal(data.headers.get("Content-Length"), "40");
      const code = await player.window.fetch("Test Pack.wasm");
      assert.equal(code.headers.get("Content-Type"), "application/wasm");
      assert.equal(await code.text(), "build.wasm");
      await player.window.fetch("/other/Test Pack.wasm", {});
      await player.window.fetch("Test Pack.wasm", { method: "POST" });
      onProgress(0, 0);
      onProgress(6, 12);
      onProgress(12, 12);
      return "started";
    }
  };
  assert.equal(await player.startGodotBuild(engine, files, {
    canvas: "test", onProgress: (...args) => progress.push(args)
  }), "started");
  assert.deepEqual(requested, [
    ["Test Pack.pck.part01", "GET"], ["Test Pack.pck.part02", "GET"],
    ["https://host.example/build.wasm", "GET"], ["/other/Test Pack.wasm", "GET"],
    ["Test Pack.wasm", "POST"]
  ]);
  assert.deepEqual(progress, [[1, 4], [2, 4], [3, 4], [3, 4], [3.5, 4], [4, 4]]);
  assert.equal(player.window.fetch, original);
});

test("Godot restores fetch after a rejected start and won't start with missing parts", async () => {
  const original = async path => path === "broken" ? new Response(null, { status: 404 }) : new Response("ok");
  const player = godotLoader(original);
  let starts = 0;
  const engine = {
    async startGame() {
      starts++;
      assert.notEqual(player.window.fetch, original);
      throw new Error("failed during initialization");
    }
  };
  await assert.rejects(player.startGodotBuild(engine, [{ path: "game" }], {}), /failed during initialization/);
  assert.equal(player.window.fetch, original);
  await assert.rejects(player.startGodotBuild(engine, [{ path: "broken" }], {}), /404/);
  assert.equal(starts, 1);
  assert.equal(player.window.fetch, original);
});

test("GameMaker mounts only requested files, runs scripts in order and preserves real fullscreen exits", async () => {
  const events = [];
  const page = loader(async input => {
    events.push(input instanceof Request ? input.url : input);
    return new Response(String(input));
  });
  const progress = {};
  class XHR {
    open(method, url, async) { events.push([method, url, async]); }
  }
  Object.assign(page, {
    window: page, Request, XMLHttpRequest: XHR,
    URL: class extends URL {
      static createObjectURL(blob) {
        assert.ok(blob.size);
        return "blob:test/assembled";
      }
    },
    document: {
      baseURI: "https://example.com/game/",
      getElementById(id) { return id === "status" ? progress : null; },
      createElement() { return {}; },
      head: { appendChild(link) { events.push(link.rel + ":" + link.href); } },
      body: { appendChild(script) {
        if (script.id === "output-container") {
          assert.equal(script.hidden, true);
          events.push("mobile-panel");
          return;
        }
        events.push("start:" + script.src);
        setImmediate(() => {
          events.push("done:" + script.src);
          script.onload();
        });
      }},
      async exitFullscreen() { events.push("exit"); }
    }
  });
  await page.startGameMakerBuild([{ path: "game.unx", count: 2 }], ["index.js", "runner.js"]);
  assert.deepEqual(events.splice(0), [
    "mobile-panel", "preload:index.js", "preload:runner.js", "game.unx.part1", "game.unx.part2",
    "start:index.js", "done:index.js", "start:runner.js", "done:runner.js"
  ]);
  assert.ok(progress.textContent.includes("2/2"));
  await page.fetch("./game.unx?v=1");
  await page.fetch(new Request("https://example.com/game/game.unx"));
  await page.fetch("https://other.example/game/game.unx");
  await page.fetch("music.dat");
  new XHR().open("GET", "game.unx#main", true);
  new XHR().open("GET", "../game.unx", false);
  assert.deepEqual(events.splice(0), [
    "blob:test/assembled", "blob:test/assembled", "https://other.example/game/game.unx", "music.dat",
    ["GET", "blob:test/assembled", true], ["GET", "../game.unx", false]
  ]);
  await page.document.exitFullscreen();
  assert.deepEqual(events, []);
  page.document.fullscreenElement = {};
  await page.document.exitFullscreen();
  assert.deepEqual(events, ["exit"]);
});
