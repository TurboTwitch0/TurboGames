const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../vendor/games/nds-input.js"), "utf8");

function stylus(coreOptions) {
  const events = [], timers = new Map();
  let sequence = 0;
  class MockPointerEvent extends Event {
    constructor(type, init) {
      super(type, init);
      for (const key of ["clientX", "clientY", "buttons", "pointerId", "pointerType"]) this[key] = init[key];
    }
  }
  const canvas = Object.assign(new EventTarget(), { dataset: {}, style: {}, setPointerCapture() {} });
  for (const name of ["mousedown", "mousemove", "mouseup"]) {
    canvas.addEventListener(name, e => events.push([e.type, e.buttons, e.clientX, e.pointerType]));
  }
  const emulator = { canvas, enableMouseLock: true, gameManager: { getCoreOptions: () => coreOptions } };
  const window = Object.assign(new EventTarget(), { EJS_emulator: emulator });
  const document = Object.assign(new EventTarget(), { createElement: () => ({}), head: { append() {} } });
  vm.runInNewContext(source, {
    window, document, performance: { now: () => 10 }, navigator: { maxTouchPoints: 0 },
    PointerEvent: MockPointerEvent,
    setTimeout(fn) { timers.set(++sequence, fn); return sequence; },
    clearTimeout(id) { timers.delete(id); }
  });
  window.EJS_onGameStart();
  const input = (type, x, id = 1, pointerType = "touch") =>
    canvas.dispatchEvent(new MockPointerEvent("pointer" + type, { clientX: x, pointerId: id, pointerType, cancelable: true }));
  return { emulator, window, events, input, tick() { for (const fn of timers.values()) fn(); } };
}

test("DS preferences for joystick and mouse stay in effect", () => {
  for (const mode of ["melonds_touch_mode|Joystick;", "desmume_pointer_type|mouse;", ""]) {
    const game = stylus(mode);
    assert.equal(game.emulator.enableMouseLock, true);
    game.input("down", 5);
    assert.deepEqual(game.events, []);
  }
});

test("A DS drag keeps its coordinates, ignores other fingers and releases on cancel", () => {
  const { window, input, events, emulator } = stylus("other|enabled;\nmelonds_touch_mode|Touch; Mouse|Touch");
  window.EJS_onGameStart(); // Restarting the same canvas must not double-bind input.
  assert.equal(emulator.enableMouseLock, false);
  input("down", 12, 1, "mouse");
  input("down", 30);
  input("down", 111, 2);
  input("move", 222, 2);
  input("up", 333, 2);
  input("move", 50);
  input("cancel", 60);
  input("move", 80);
  assert.deepEqual(events, [
    ["mousemove", 0, 30, "touch"], ["mousedown", 1, 30, "touch"],
    ["mousemove", 1, 50, "touch"], ["mouseup", 0, 50, "touch"]
  ]);
});

test("A quick DS tap lasts through a frame and cannot stick on blur or the next press", () => {
  const { window, input, events, tick } = stylus("desmume_pointer_type|touch; mouse|touch");
  input("down", 10);
  input("up", 10);
  assert.equal(events.at(-1)[0], "mousedown");
  input("down", 20);
  tick();
  window.dispatchEvent(new Event("blur"));
  input("down", 30, 2, "pen");
  input("up", 30, 2, "pen");
  tick();
  assert.deepEqual(events.filter(([name]) => name === "mouseup").map(e => e[2]), [10, 20, 30]);
});

test("The stylus helper only runs for actual DS launchers", () => {
  const context = { window: {} };
  const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  vm.runInNewContext(read("catalog.js"), context);
  const games = context.window.TURBO_CATALOG;
  const flagged = games.filter(item => item.playerAssets === "nds");
  for (const name of ["clbejeweledtwistds", "clkirbymassattack", "clscribblenauts", "clpokeblack2"]) {
    assert.ok(flagged.some(item => item.source.endsWith("/" + name + ".html")), name);
  }
  for (const item of flagged) {
    const html = read(item.source);
    assert.match(html, /\b(?:EJS_core\s*=|core\s*:)\s*["'](?:nds|melonds|desmume(?:2015)?)["']/, item.source);
    assert.doesNotMatch(html, /EJS_onGameStart\s*=/, item.source);
  }
});
