const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../vendor/games/construct-touch.js"), "utf8");

function fixture(control, root = {}) {
  const events = [], listeners = {};
  let layout = "loading";
  class Input {
    constructor(type, init) { Object.assign(this, init, { type }); }
  }
  const window = {
    parent: {}, PointerEvent: Input,
    c3_runtimeInterface: { _localRuntime: { GetCurrentLayout: () => ({ GetName: () => layout }) } },
    addEventListener(type, fn) { listeners[type] = fn; }
  };
  const navigator = { userActivation: { isActive: false } };
  const document = { documentElement: root, currentScript: { dataset: { control } } };
  vm.runInNewContext(source, { window, document, navigator, PointerEvent: Input, KeyboardEvent: Input });
  const target = { tagName: "CANVAS", dispatchEvent: e => events.push(e) };
  const send = (type, x = 35, n = 1) => {
    const point = { identifier: 2, clientX: x, clientY: 100 };
    let cancelled = false;
    listeners["touch" + type]({
      target, touches: type === "end" ? [] : Array(n).fill(point), changedTouches: [point],
      preventDefault() { cancelled = true; }
    });
    return cancelled;
  };
  return { send, events, target, navigator, select(name) { layout = name; } };
}

test("Shot Out accepts one mouse tap at the finger position, never a drag or second finger", () => {
  const { send, events, target } = fixture("mouse");
  for (const cancel of [() => send("move", 110), () => send("start", 35, 2), () => send("cancel")]) {
    send("start");
    cancel();
    assert.equal(send("end"), false);
  }
  target.tagName = "BUTTON";
  send("start");
  assert.equal(send("end"), false);
  assert.equal(events.length, 0);
  target.tagName = "CANVAS";
  send("start");
  assert.equal(send("end", 37), true);
  assert.equal(send("end", 37), false);
  assert.deepEqual(events.map(e => [e.type, e.buttons]), [
    ["pointermove", 0], ["pointerdown", 1], ["pointerup", 0]
  ]);
  assert.ok(events.every(e => e.clientX === 37 && e.clientY === 100 && e.pointerType === "mouse"));
});

test("Super Oliver translates a tap to Enter only on its intro", () => {
  const { events, send, select } = fixture("intro");
  send("start");
  assert.equal(send("end"), true);
  select("menu");
  send("start");
  assert.equal(send("end"), false);
  assert.deepEqual(events.map(e => [e.type, e.key]), [["keydown", "Enter"], ["keyup", "Enter"]]);
});

test("Baby Chicco keeps the native fullscreen result and only handles its inactive request", async () => {
  let caught = 0;
  const root = { requestFullscreen: () => {
    const result = Promise.reject(new TypeError("Permissions check failed"));
    const handle = result.catch.bind(result);
    result.catch = fn => { caught++; return handle(fn); };
    return result;
  } };
  const { navigator } = fixture("fullscreen", root);
  await assert.rejects(root.requestFullscreen(), /Permissions check failed/);
  assert.equal(caught, 1);
  navigator.userActivation.isActive = true;
  await assert.rejects(root.requestFullscreen(), /Permissions check failed/);
  assert.equal(caught, 1);
});
