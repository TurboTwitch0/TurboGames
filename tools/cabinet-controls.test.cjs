const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const context = { window: {} };
vm.runInNewContext(read("catalog.js"), context);
const games = context.window.TURBO_CATALOG;

test("Cabinet controls target arcade launchers and preserve game-specific hooks", () => {
  const cabinets = games.filter(item => item.playerAssets === "cabinet");
  for (const name of ["clpacmana", "cldonkeykong", "clqbertarcade", "cljourneyarcade", "clspaceinvaders95"]) {
    assert.ok(cabinets.some(item => item.source.endsWith("/" + name + ".html")), name);
  }
  for (const item of cabinets) {
    const html = read(item.source);
    assert.match(html, /\b(?:EJS_core\s*=|core\s*:)\s*["'](?:arcade|fbneo)["']/, item.source);
    assert.doesNotMatch(html, /EJS_onGameStart\s*=/, item.source);
  }
});

test("The SNES mouse helper targets a mouse game without changing other SNES controls", () => {
  const gamesUsingMouse = games.filter(item => item.playerAssets === "snesMouse");
  assert.ok(gamesUsingMouse.some(item => item.source.endsWith("/clmariopaint.html")));
  for (const item of gamesUsingMouse) {
    const html = read(item.source);
    assert.match(html, /EJS_core\s*=\s*["']snes["']/);
    assert.match(html, /"controller-port-device-p1"\s*:\s*"2"/);
    assert.match(html, /<script data-turbo-local src=".+\/snes-mouse.js">/);
  }
});
