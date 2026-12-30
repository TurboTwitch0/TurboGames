const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const page = readFileSync(path.resolve(__dirname, "../library-source/html5-games/clnubbysnumberfactory.html"), "utf8");
const code = page.match(/<script id="nubby-touch">([\s\S]*?)<\/script>/)[1];

function launch() {
  const log = [], handlers = {};
  const canvas = {
    style: {}, focus() {},
    getBoundingClientRect: () => ({ left: 20, top: 30, right: 420, bottom: 290 }),
    dispatchEvent: e => log.push([e.type, e.button, e.buttons, e.clientX, e.clientY])
  };
  const addEventListener = (name, fn) => { handlers[name] = fn; };
  let release;
  vm.runInNewContext(code, {
    window: { addEventListener },
    document: { addEventListener, getElementById: () => canvas },
    MouseEvent: class { constructor(type, opts) { Object.assign(this, { type }, opts); } },
    setTimeout: fn => (release = fn),
    clearTimeout: () => { release = undefined; }
  });
  function touch(type, x, y, id = 1, target = canvas) {
    const point = { identifier: id, clientX: x, clientY: y };
    handlers[type]({
      type, target, preventDefault() {}, stopImmediatePropagation() {},
      changedTouches: [point], touches: [point]
    });
  }
  return { touch, log, handlers, finish: () => release?.() };
}

test("A tap stays a left click and releases before the next menu action", () => {
  const { touch, log, finish } = launch();
  touch("touchstart", 91, 100);
  touch("touchmove", 92, 101);
  touch("touchend", 93, 101);
  assert.deepEqual(log.at(-1), ["mousedown", 0, 1, 93, 101]);
  touch("touchstart", 124, 155);
  touch("touchend", 124, 155);
  finish();
  assert.deepEqual(log.filter(row => row[0] !== "mousemove").map(row => row[2]), [1, 0, 1, 0]);
});

test("Dragging holds aim through launch and releases both buttons at the final position", () => {
  const { touch, log, finish } = launch();
  touch("touchstart", 90, 110);
  touch("touchmove", 150, 141);
  touch("touchmove", 201, 188);
  touch("touchend", 209, 191);
  finish();
  assert.deepEqual(log.filter(row => row[0] !== "mousemove"), [
    ["mousedown", 2, 2, 150, 141], ["mousedown", 0, 3, 209, 191],
    ["mouseup", 0, 2, 209, 191], ["mouseup", 2, 0, 209, 191]
  ]);
});

test("Interruptions and leaving the board cancel aim without an accidental shot", () => {
  for (const cancel of ["blur", "visibilitychange", "touchcancel", "outside"]) {
    const { touch, log, handlers, finish } = launch();
    touch("touchstart", 30, 110, 1, {});
    assert.equal(log.length, 0);
    touch("touchstart", 97, 110);
    touch("touchmove", 200, 142);
    touch("touchend", 300, 111, 2);
    if (cancel === "touchcancel") touch(cancel, 202, 144);
    else if (cancel === "outside") touch("touchend", 15, 29);
    else handlers[cancel]();
    touch("touchend", 204, 145);
    finish();
    assert.deepEqual(log.filter(row => row[0] !== "mousemove").map(row => row[2]), [2, 0], cancel);
  }
});
