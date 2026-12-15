const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const base = "https://example.org/arcade/Example%20Game/";
function engine(dataset = {}) {
  const window = {};
  const document = { baseURI: base, currentScript: { dataset } };
  vm.runInNewContext(fs.readFileSync(require.resolve("../vendor/games/construct-paths.js"), "utf8"),
    { window, document, URL });
  window.RuntimeInterface = class {
    constructor(options) { this.options = options; }
    static exportType() { return "html5"; }
    CreateWorker(...args) { return args; }
    _OnBeforeCreateRuntime(...args) { return args; }
  };
  return window;
}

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
