const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const context = { window: {} };
vm.runInNewContext(read("catalog.js"), context);
const games = context.window.TURBO_CATALOG;

test("Local file recovery uses only a missing game's original supported system", () => {
  const systems = new Set(["nes", "snes", "gba", "mgba", "nds", "segaMD", "parallel_n64", "psx"]);
  for (const item of games) {
    if (!item.fileCore && (item.sourceStatus !== "unavailable" || item.category !== "emulator")) continue;
    assert.equal(item.sourceStatus, "unavailable", item.id);
    assert.ok(item.emulatorLauncher || item.category === "emulator", item.id);
    const source = read(item.source);
    const core = source.match(/\b(?:EJS_core\s*=|core\s*:)\s*["'](\w+)["']/)?.[1];
    const arcade = core === "arcade" && source.includes('/simpsons.zip"');
    assert.equal(item.fileCore, systems.has(core) || arcade ? core : undefined, item.id);
  }
});

test("Check the standalone file player script too, as it has no catalog entry", () => {
  const html = read("games/file-player.html");
  const js = html.match(/<script>([^]*?)<\/script>/)?.[1];
  assert.ok(js);
  new vm.Script(js, { filename: "games/file-player.html" });
});
