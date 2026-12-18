const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("12 Mini Battles uses its vendored build and provides local ad stubs", () => {
  const html = read("library-source/html5-games/cl12minibattles.html");
  assert.match(html, /<base href="\.\.\/\.\.\/vendor\/12minibattles\/"/);
  assert.ok(fs.existsSync(path.join(root, "vendor/12minibattles/html5game/12mb_for_html5.js")));
  assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//);

  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.ok(scripts.length >= 2);
  const sandbox = { window: {} };
  vm.runInNewContext(scripts[0], sandbox);
  for (const name of ["sdk", "poki_log", "poki_loading", "poki_loading_update", "poki_loading_finished", "poki_test", "poki_break", "poki_gameplay_start", "poki_gameplay_stop", "poki_happy"]) {
    assert.ok(sandbox.window[name] || sandbox[name], name);
  }
  assert.equal(typeof sandbox.window.sdk.init, "function");
  assert.equal(typeof sandbox.window.sdk.gameplayStart, "function");
});

test("12 Mini Battles inline launcher scripts parse", () => {
  const html = read("library-source/html5-games/cl12minibattles.html");
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    new vm.Script(match[1], { filename: "cl12minibattles.html" });
  }
});
