const test = require("node:test");
const assert = require("node:assert/strict");
const { routes, launch, advance, evolve, orbit, body, clone, system, balance, dt } = require("../games/arcade/gravity-garden.js");

test("All 12 gravity missions have a playable route using whole degrees and power units", () => {
  const shots = [[342, 150], [270, 100], [338, 79], [70, 76], [55, 119], [5, 104],
    [270, 84], [42, 104], [12, 92], [104, 124], [114, 108], [234, 112]];
  assert.equal(routes.length, shots.length);
  for (const [i, r] of routes.entries()) {
    const p = launch(r, ...shots[i]);
    let status = "";
    while (!status && p.time <= 14) status = advance(r, p);
    assert.equal(status, "Complete", r.name);
    assert.equal(p.found, 2 ** r.beacons.length - 1);
    assert.ok(p.time > 2 && p.time < 12);
  }
});

test("A missed flight can leave the board or hit a sun", () => {
  for (const [angle, outcome] of [[0, "Impact"], [180, "Out of range"]]) {
    const p = launch(routes[1], angle, 170);
    let status = "";
    for (let i = 0; !status && i < 1700; i++) status = advance(routes[1], p);
    assert.equal(status, outcome);
  }
});

test("The sandbox conserves momentum on impact without mutating a saved snapshot", () => {
  const world = [body(1, 0, 2, 2, 2, -1), body(3, 0, 5, 3, 3, 2)];
  const copy = clone(world);
  evolve(world, dt);
  assert.equal(world.length, 1);
  assert.equal(world[0].m, 7);
  assert.ok(Math.abs(world[0].vx * 7 - 19) < 1e-9);
  assert.ok(Math.abs(world[0].vy * 7 - 8) < 1e-9);
  assert.deepEqual(copy[1], body(3, 0, 5, 3, 3, 2));
});

test("Tap orbits and binary stars remain bound through two simulated minutes", () => {
  const world = system(2);
  world.push(body(0, 0, 112));
  const planet = body(180, 0, 1);
  orbit(world, planet);
  world.push(planet);
  balance(world);
  for (const sky of [world, system(1)]) {
    for (let i = 0; i < 120 / dt; i++) evolve(sky, dt);
    assert.equal(sky.length, 2);
    const [a, b] = sky;
    const separation = Math.hypot(a.x - b.x, a.y - b.y);
    assert.ok(Math.abs(separation - 180) < 1);
    assert.ok(Math.abs(a.vx * a.m + b.vx * b.m) < 1e-7);
  }
});
