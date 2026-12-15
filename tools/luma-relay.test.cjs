const test = require("node:test");
const assert = require("node:assert/strict");
const { levels, create, step } = require("../games/arcade/luma-relay.js");

// Each pair of numbers is a pilot and a target x. "j" jumps at the start
// of a move. These paths use ordinary acceleration and steering, with no
// changes to positions, velocity, collisions, switch states or collectibles.
const routes = [
  '0 5 j8 14 1 2',
  '0 5 j8 j12 14.4 1 11 j8 j4 1.6',
  '0 8 5 j5 j1.6 1 11 j11 j14.4',
  '0 10.5 j11 j13.6 12.35 j9.25 1 5 j5 j2.45 3.7 j6.75',
  '0 3 j5.35 j8 j11.6 12.5 1 13 j10.65 j8 j4.4 3.5',
  '0 2.7 1 4 j7 9.9 j13 14.5 0 1.5',
  '0 2.1 1 12.5 j10 j6.35 j3 2.1 0 3.6 j6 j9.6 j13 14.7 1 1.3',
  '1 2.6 0 4 j7 8.8 j12 j14.5 1 4 j7 8.7 j11.5 j8',
  '0 8 4.3 j3.7 1.6 1 11.7 j12.3 14.4',
  '0 3.2 j8 9.5 j12.9 14.4 1 12.8 j8 6.5 j3.1 1.6',
  '0 2 1 4 j6 j9.6 10.8 j13 0 4 j6 j9.6 j6.5 1 14.7 j14.5',
  '1 14 j13 0 4.55 j8 6.55 j3.3 4.8 j7.5',
  '1 1.5 0 3.4 j8 14.7 12.8 j8 9.4 j12.8 14.3 1 3.4 j8 6.5 j3.2 1.7',
  '0 13.8 j14 12.6 1 2.2 j2 3.4 0 11.75 j9.7 j6.25 1 4.4 j6.4 j9.75',
  '0 2.2 1 4 j6.6 7.2 j9.2 10.75 j14 j14 0 4 j6.6 7.2 j10 j7 5.85 j2.7 1.6'
];

test("Every stage can be solved one pilot at a time with no falls", () => {
  assert.equal(routes.length, levels.length);
  for (const [index, route] of routes.entries()) {
    const world = create(index);
    let pilot, falls = 0, events = 0;
    for (const instruction of route.split(" ")) {
      if (instruction === "0" || instruction === "1") {
        pilot = Number(instruction);
        continue;
      }
      const goal = Number(instruction.replace("j", ""));
      const p = world.pilots[pilot];
      for (let tick = 0; tick < 364 && !world.won; tick++) {
        const toStop = goal - p.x - p.vx * Math.abs(p.vx) / (2 * 58);
        const directions = [0, 0], jumps = [false, false];
        directions[pilot] = Math.abs(toStop) > .04 ? Math.sign(toStop) : 0;
        jumps[pilot] = tick === 0 && instruction.startsWith("j");
        step(world, directions, jumps, type => {
          if (type === "return") falls++;
          if (type === "complete") events++;
        });
        if (tick > 4 && Math.abs(p.x - goal) < .09 && Math.abs(p.vx) < .05 && p.grounded) break;
      }
    }
    assert.equal(falls, 0, world.map.name);
    assert.equal(world.won, true, world.map.name);
    assert.equal(events, 1);
    assert.ok(world.pilots.every(p => p.docked));
    assert.ok(world.collected.every(Boolean));
    const locked = structuredClone(world);
    step(world, [1, -1], [true, true]);
    assert.deepEqual(world, locked);
  }
});

test("Two pilots can move and jump independently and the clock waits for input", () => {
  const w = create(0);
  const [a, b] = w.pilots;
  const idle = [false, false];
  for (let i = 0; i < 90; i++) step(w, [0, 0], idle);
  assert.equal(w.time, 0);
  for (let i = 0; i < 45; i++) step(w, [1, -1], idle);
  assert.deepEqual(w.collected, [true, false, true]);
  for (let i = 0; i < 44; i++) step(w, [0, 0], [i === 0, false]);
  assert.ok(a.y > 1.5);
  assert.equal(b.y, 0);
  assert.ok(w.time > .7);
  assert.equal(w.won, false);
});

test("Falling keeps sparks and returns only the missing pilot", () => {
  const w = create(1);
  let falls = 0;
  for (let i = 0; i < 135; i++) step(w, [1, 0], [false, false], type => {
    if (type === "return") falls++;
  });
  assert.equal(falls, 1);
  assert.equal(w.collected[0], true);
  assert.equal(w.pilots[1].x, w.map.start[1]);
  assert.equal(w.pilots[0].grounded, true);
});
