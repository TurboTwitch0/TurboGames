const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

function loadHost() {
  const source = fs.readFileSync(require.resolve("../library-source/html5-games/cl12minibattles.html"), "utf8");
  const code = source.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const window = {};
  const pending = new Set();
  vm.runInNewContext(code, {
    window,
    document: { getElementsByTagName: () => [], getElementById: () => ({}) },
    setTimeout(fn) { pending.add(fn); return fn; },
    clearTimeout: fn => pending.delete(fn)
  });
  return {
    window, pending,
    emit: name => window.SDK_OPTIONS.onEvent({ name }),
    tick() { for (const fn of [...pending]) { pending.delete(fn); fn(); } }
  };
}

test("12 Mini Battles waits for both extensions and honors the latest SDK state", () => {
  const { window, pending, emit, tick } = loadHost();
  const calls = [];
  emit("SDK_GAME_START");
  tick();
  emit("SDK_GAME_PAUSE");
  window.gmonetize_pause = () => calls.push("pause");
  window.gmonetize_resume = () => calls.push("resume");
  tick();
  assert.deepEqual(calls, []);
  assert.equal(pending.size, 1);
  window.gmCallback = { game_callback() {} };
  tick();
  assert.deepEqual(calls, ["pause"]);
  emit("SDK_READY");
  emit("SDK_GAME_START");
  assert.deepEqual(calls, ["pause", "resume"]);
  assert.equal(pending.size, 0);
});

test("12 Mini Battles gives up polling if a game script never arrives", () => {
  const { pending, emit, tick } = loadHost();
  emit("SDK_GAME_PAUSE");
  for (let i = 0; i < 121; ++i) tick();
  assert.equal(pending.size, 0);
});
