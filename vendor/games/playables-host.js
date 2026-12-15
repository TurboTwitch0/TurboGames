// Local lifecycle and save adapter for the imported single-player launchers.
// No parent SDK, accounts, online scores, purchases, or advertising.
(() => {
  "use strict";
  if (window.ytgame) return;
  const dataKey = "turbogames:playable";
  const scoreKey = "turbogames:score";
  const events = new EventTarget();
  function emit(type, value) {
    events.dispatchEvent(new CustomEvent(type, { detail: value }));
  }
  function listen(type, callback) {
    const handle = e => callback(e.detail);
    events.addEventListener(type, handle);
    return () => events.removeEventListener(type, handle);
  }
  document.addEventListener("visibilitychange", () => {
    emit(document.hidden ? "pause" : "resume");
    emit("audio", !document.hidden);
  });
  const mark = key => { document.documentElement.dataset.playableState = key; };
  const adResults = { UNKNOWN: 0, SHOWED: 1, DISMISSED: 2, REJECTED: 3 };
  window.ytgame = {
    IN_PLAYABLES_ENV: false,
    SDK_VERSION: "TurboGames-local",
    game: {
      firstFrameReady: () => mark("frame"),
      gameReady: () => mark("ready"),
      async loadData() { return localStorage.getItem(dataKey) ?? ""; },
      async saveData(data) {
        if (typeof data !== "string") throw new TypeError("Expected serialized save data");
        localStorage.setItem(dataKey, data);
      },
      onGameDataAvailable: fn => listen("data", fn),
      hasInviteCode: () => false,
      getInviteCode: () => ""
    },
    system: {
      isAudioEnabled: () => !document.hidden,
      onAudioEnabledChange: fn => listen("audio", fn),
      onPause: fn => listen("pause", fn),
      onResume: fn => listen("resume", fn),
      getLanguage: async () => navigator.language || "en"
    },
    engagement: {
      async sendScore(value) {
        const best = localStorage.getItem(scoreKey);
        if (Number.isFinite(value) && (best === null || value > Number(best))) localStorage.setItem(scoreKey, String(value));
      }
    },
    ads: { AdResult: adResults, requestAd: async () => adResults.REJECTED }
  };
})();
