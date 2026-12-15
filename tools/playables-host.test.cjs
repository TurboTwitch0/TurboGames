const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const adapter = fs.readFileSync(path.join(__dirname, "../vendor/games/playables-host.js"), "utf8");

// Each site player has a separate localStorage managed by player-compat.js.
function launch(store = new Map()) {
  const document = Object.assign(new EventTarget(), { hidden: false, documentElement: { dataset: {} } });
  const window = {};
  const localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value))
  };
  const globals = { document, window, localStorage, EventTarget, CustomEvent, navigator: { language: "es" } };
  vm.runInNewContext(adapter, globals);
  return { api: window.ytgame, document, store };
}

test("Local saves survive reopen without leaking across games or touching other keys", async () => {
  const { api, store } = launch();
  store.set("unrelated", "untouched");
  assert.equal(await api.game.loadData(), "");
  await api.game.saveData('{"stage":7}');
  await assert.rejects(api.game.saveData({ stage: 8 }), /serialized save data/);
  assert.equal(await launch(store).api.game.loadData(), '{"stage":7}');
  assert.equal(await launch().api.game.loadData(), "");
  assert.equal(store.get("unrelated"), "untouched");
});

test("A local game gets visibility and audio updates and can unsubscribe", async () => {
  const { api, document } = launch();
  assert.equal(api.IN_PLAYABLES_ENV, false);
  assert.equal(await api.system.getLanguage(), "es");
  const calls = [];
  const stop = api.system.onPause(() => calls.push("paused"));
  api.system.onResume(() => calls.push("resumed"));
  api.system.onAudioEnabledChange(on => calls.push(on));
  for (const hidden of [true, false, true]) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(api.system.isAudioEnabled(), !hidden);
    stop();
  }
  assert.deepEqual(calls, ["paused", false, "resumed", true, false]);
});

test("Game readiness is local, scores stay on the device and ads are unavailable", async () => {
  const { api, document, store } = launch();
  api.game.firstFrameReady();
  assert.equal(document.documentElement.dataset.playableState, "frame");
  api.game.gameReady();
  assert.equal(document.documentElement.dataset.playableState, "ready");
  for (const score of [4, 32, 22, NaN, Infinity]) await api.engagement.sendScore(score);
  assert.deepEqual([...store.values()], ["32"]);
  assert.equal(await api.ads.requestAd(), api.ads.AdResult.REJECTED);
});
