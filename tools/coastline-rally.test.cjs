const test = require("node:test");
const assert = require("node:assert/strict");
const { dt, courses, circuit, grid, advance, medal, validLap, ghostAt } = require("../games/arcade/coastline-rally.js");

test("A stationary car or a reverse crossing cannot finish a race", () => {
  for (const course of courses) {
    const road = circuit(course);
    const car = grid(road);
    for (let i = 0; i < 240; i++) advance(road, car, course.half, false, 1);
    assert.deepEqual(car, grid(road));
    car.heading = car.drift = Math.PI + car.heading;
    for (let i = 0; i < 65; i++) advance(road, car, course.half, true, 0);
    assert.ok(car.index < 0);
    assert.equal(car.sector, 0);
    assert.equal(car.done, false);
  }
});

test("All three gold laps are possible with ordinary digital steering", () => {
  assert.equal(courses.length, 3);
  for (const course of courses) {
    const road = circuit(course);
    const car = grid(road);
    const samples = [];
    let turn = 0;
    for (let i = 0; !car.done && i < 2400; i++) {
      if (!(i % 12)) samples.push([car.x, car.y]);
      // Hold each steering choice for a fifth of a second.
      if (!(i % 24)) {
        const target = road.path[(road.count + car.index + 15) % road.count];
        const d = Math.atan2(target.y - car.y, target.x - car.x) - car.heading;
        const yaw = Math.atan2(Math.sin(d), Math.cos(d));
        turn = Math.abs(yaw) < .24 ? 0 : Math.sign(yaw);
      }
      advance(road, car, course.half, true, turn);
    }
    assert.equal(car.done, true, course.name);
    assert.equal(car.recoveries, 0);
    assert.equal(medal(course, car.ticks * dt), "Gold");
    assert.ok(validLap(car));
    assert.equal(ghostAt(car, car.ticks), undefined);
    for (const [i, [x,y]] of samples.entries()) {
      const ghost = ghostAt(car, i * 12);
      assert.ok(Math.abs(ghost.x - x) <= .5 && Math.abs(ghost.y - y) <= .5);
    }
    const easy = grid(road);
    while (!easy.done && easy.ticks < 4800) advance(road, easy, course.half, true, 0);
    assert.ok(easy.done && easy.recoveries > 0);
    assert.ok(easy.ticks > car.ticks + 4 / dt);
    assert.notEqual(medal(course, easy.ticks * dt), "Gold");
  }
});

test("Ghost playback rejects incomplete records and interpolates over the heading seam", () => {
  assert.equal(validLap({ticks: 920, trace: []}), false);
  assert.equal(validLap({ticks: 1000, trace: Array(252).fill(6500)}), false);
  const lap = {ticks: 18, trace: [4,9,3110, 14,13,-3110]};
  const mid = ghostAt(lap, 6);
  assert.ok(Math.abs(mid.heading - Math.PI) < 1e-6);
  assert.deepEqual([mid.x, mid.y], [9,11]);
});
