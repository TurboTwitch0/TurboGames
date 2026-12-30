// These archived Unity 2019 exports all use the same loader. The original
// portal slideshow asked for missing pictures, fonts and a separate ad SDK.
// Start the game's own build directly with its original filenames and data.
(() => {
  "use strict";
  const local = document.currentScript.src;
  const status = document.getElementById("progress-container");
  function script(src) {
    return new Promise((resolve, reject) => {
      const node = document.createElement("script");
      node.src = src;
      node.onload = resolve;
      node.onerror = () => reject(new Error("Could not load the Unity player."));
      document.head.appendChild(node);
    });
  }

  // Use the game's no-ad path. An unavailable rewarded video never grants
  // a reward, and a normal break always lets the game continue.
  window.initPokiBridge = object => {
    const send = (...args) => window.unityGame.SendMessage(object, ...args);
    window.commercialBreak = async () => send("commercialBreakCompleted");
    window.rewardedBreak = async () => send("rewardedBreakCompleted", "false");
    send("adblock");
  };

  async function run() {
    if (!window.TurboSourceRecovery) {
      await script(new URL("../../vendor/games/source-recovery.js", local).href);
    }
    const manifest = window.config.unityWebglBuildUrl;
    const base = manifest.replace(/\.json$/, "");
    const files = [
      { path: base + ".data.unityweb", count: 2 },
      { path: base + ".wasm.code.unityweb", count: 2 }
    ];
    const [parts] = await Promise.all([
      loadGameFiles(files, { status, title: window.config.title }),
      script("UnityLoader.2019.2.js")
    ]);
    // The archived loader sends even its optional phone warning to a
    // cross-origin parent callback. Validate the required capabilities here.
    // Unity still checks the graphics APIs listed in the build manifest.
    const { hasWebGL, hasWasm } = window.UnityLoader.SystemInfo;
    if (!hasWebGL || !hasWasm) throw new Error("This edition requires WebGL and WebAssembly.");
    const urls = new Map(files.map(({ path }, i) => [path, URL.createObjectURL(parts[i])]));
    window.mergedBlobUrls = Object.fromEntries(urls);
    const release = () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
    try {
      const game = window.unityGame = window.UnityLoader.instantiate("game", manifest, {
        compatibilityCheck(instance, start) { start(); },
        onerror(message) {
          release();
          status.hidden = false;
          status.textContent = String(message);
          throw new Error(String(message));
        },
        onProgress(_, value) {
          status.textContent = "Starting game… " + Math.round(100 * value) + "%";
        },
        Module: {
          onRuntimeInitialized() {
            status.hidden = true;
            status.classList.add("done");
            release();
          }
        }
      });
      // Unity tests the .unityweb suffix before resolving a download URL.
      // Restrict the override to this instance and the two assembled files.
      const resolve = game.Module.resolveBuildUrl.bind(game.Module);
      game.Module.resolveBuildUrl = name => urls.get(name) || resolve(name);
    } catch (error) {
      release();
      throw error;
    }
  }

  run().catch(error => {
    status.textContent = error.message || "Game could not start.";
    console.error(error);
    throw error;
  });
})();
