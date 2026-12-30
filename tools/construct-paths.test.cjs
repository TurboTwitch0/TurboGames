const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const base = "https://example.org/arcade/Example%20Game/";
function engine(dataset = {}, create = (...args) => args, window = {}) {
  const document = { baseURI: base, currentScript: { dataset } };
  vm.runInNewContext(fs.readFileSync(require.resolve("../vendor/games/construct-paths.js"), "utf8"),
    { window, document, URL, setTimeout: resolve => resolve() });
  window.RuntimeInterface = class {
    constructor(options) { this.options = options; }
    static exportType() { return "html5"; }
    CreateWorker(...args) { return create(...args); }
    _OnBeforeCreateRuntime(...args) { return args; }
  };
  return window;
}

test("only opted-in exports run the main runtime on the page and keep job workers", () => {
  const options = Object.freeze({ useWorker: true, scriptFolder: "scripts/" });
  for (const mainThread of [undefined, "0", "1"]) {
    const host = engine({ mainThread });
    const runtime = new host.RuntimeInterface(options);
    assert.equal(runtime.options.useWorker, mainThread !== "1");
    assert.equal(runtime.options.runtimeBaseUrl, base);
    const args = ["jobworker.js", base + "scripts/", { name: "JobWorker" }];
    assert.deepEqual(runtime.CreateWorker(...args), args);
  }
  assert.equal(options.useWorker, true);
});

test("legacy Construct exports get a real root and relative worker folder", () => {
  const host = engine({ project: "scripts/project/main2.js" });
  const opts = {
    scriptFolder: base + "scripts/",
    projectScripts: [["scripts/main.js"], ["scripts/events.js"]],
    mainProjectScript: "scripts/main.js"
  };
  const runtime = new host.RuntimeInterface(opts);
  assert.equal(host.RuntimeInterface.exportType(), "html5");
  assert.equal(runtime.options.baseUrl, base);
  assert.equal(runtime.options.runtimeBaseUrl, base);
  assert.equal(runtime.options.scriptFolder, "scripts/");
  assert.equal(runtime.options.projectScripts[0][1], "scripts/project/main2.js");
  assert.equal(runtime.options.projectScripts[1], opts.projectScripts[1]);
  assert.equal(opts.projectScripts[0].length, 1);
  const args = ["jobworker.js", base + "scripts/", { name: "JobWorker" }];
  assert.deepEqual(runtime.CreateWorker(...args), args);
});

test("current Construct workers resolve against the base and never against about:srcdoc", () => {
  const host = engine();
  const runtime = new host.RuntimeInterface({ scriptFolder: "scripts/" });
  const options = { name: "DispatchWorker" };
  for (const url of ["scripts/dispatchworker.js", "scripts/" + base + "dispatchworker.js"]) {
    assert.deepEqual(runtime.CreateWorker(url, options), [base + "scripts/dispatchworker.js", options]);
  }
  const blob = "blob:null/33b23d62-b252-49c9-87e2-b7d195b92375";
  assert.deepEqual(runtime.CreateWorker(blob, options), [blob, options]);
});

test("only the pathfinding export resolves extra worker imports", () => {
  for (const pathfinding of [undefined, "1"]) {
    const host = engine({ pathfinding });
    host.C3 = { Runtime: class { AddJobWorkerScripts(urls) { return urls; } } };
    const runtime = new host.RuntimeInterface({});
    assert.deepEqual(runtime._OnBeforeCreateRuntime(1), [1]);
    const urls = new host.C3.Runtime().AddJobWorkerScripts(["pathfind.js", base + "redblackset.js"]);
    assert.deepEqual(urls, [(pathfinding ? base : "") + "pathfind.js", base + "redblackset.js"]);
  }
});

test("a network error retries only the failed worker and preserves the original game settings", async () => {
  for (const file of ["dispatchworker.js", "jobworker.js"]) {
    const calls = [];
    const host = engine({ workersOnly: "1" }, async (...args) => {
      calls.push(args);
      if (calls.length === 1) throw new TypeError("Failed to fetch");
      return "running";
    });
    const original = { scriptFolder: base + "scripts/" };
    const runtime = new host.RuntimeInterface(original);
    const args = [base + "scripts/" + file, base, { name: "Worker" }];
    assert.equal(runtime.options, original);
    assert.equal(await runtime.CreateWorker(...args), "running");
    assert.deepEqual(calls, [args, args]);
  }
});

test("worker recovery is bounded and leaves other launch failures intact", async () => {
  for (const [url, error, attempts] of [
    ["scripts/jobworker.js", new TypeError("Load failed"), 2],
    ["scripts/dispatchworker.js", new Error("failed to fetch worker script"), 1],
    ["scripts/dispatchworker.js", new TypeError("Invalid URL"), 1],
    ["scripts/other.js", new TypeError("Failed to fetch"), 1]
  ]) {
    let calls = 0;
    const host = engine({}, async () => { calls++; throw error; });
    const runtime = new host.RuntimeInterface({});
    await assert.rejects(runtime.CreateWorker(url, {}), issue => issue === error);
    assert.equal(calls, attempts);
  }
});

test("only broken frame exports schedule callbacks and numeric handles still cancel", () => {
  const calls = [];
  const cancel = id => { calls.push(["cancel", id]); };
  const request = fn => { calls.push(["request", fn]); return 17; };
  const normal = engine({ workersOnly: "1" }, undefined, { cancelAnimationFrame: cancel });
  assert.equal(normal.cancelAnimationFrame, cancel);
  const host = engine({ workersOnly: "1", frameCallbacks: "1" }, undefined, {
    cancelAnimationFrame: cancel, requestAnimationFrame: request
  });
  const callback = () => {};
  const id = host.cancelAnimationFrame(callback);
  assert.equal(id, 17);
  host.cancelAnimationFrame(id);
  assert.deepEqual(calls, [["request", callback], ["cancel", 17]]);
});
