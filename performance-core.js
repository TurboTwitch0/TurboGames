/* TurboGames Performance Center: pure rules for presets, settings, runtime
   configuration, overlay values and benchmark recommendations.
   No DOM and no browser storage here. Runs in pages and in Node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TurboPerformanceCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STORE_VERSION = 1;
  const DEFAULT_PRESET = "balanced";
  const PRESET_ORDER = Object.freeze(["ultra-low", "battery-saver", "balanced", "high-performance", "custom"]);

  /* Each setting has real effects in the page or in supported original games.
     Values are typed; the UI maps them to labels from SETTINGS_META. */
  const SETTINGS_META = Object.freeze({
    animations: {
      label: "Animations", group: "visual",
      hint: "Decorative page motion and transitions. Reduced calms repeated effects; Off stops them.",
      options: [["full", "Full"], ["reduced", "Reduced"], ["off", "Off"]]
    },
    backgroundEffects: {
      label: "Background effects", group: "visual",
      hint: "Glow layers, gradients and blur behind panels. Reduced turns off backdrop blur.",
      options: [["full", "Full"], ["reduced", "Reduced"], ["off", "Off"]]
    },
    particles: {
      label: "Particle effects", group: "visual",
      hint: "Particles in supported TurboGames original games. Gameplay and scores do not change.",
      options: [["full", "Full"], ["reduced", "Reduced"], ["off", "Off"]]
    },
    imageQuality: {
      label: "Image quality", group: "visual",
      hint: "Cover image resolution. Balanced uses the 360px covers; Low also avoids the larger source.",
      options: [["high", "High"], ["balanced", "Balanced"], ["low", "Low"]]
    },
    reducedMotion: {
      label: "Reduced motion", group: "visual",
      hint: "Auto follows your device setting. On removes page motion and calms supported original games.",
      options: [["auto", "Auto"], ["on", "On"], ["off", "Off"]]
    },
    gamePreloading: {
      label: "Game preloading", group: "loading",
      hint: "Downloads a game page before you open it. Hover warms cards you point at; Eager warms a few small originals after startup.",
      options: [["off", "Off"], ["hover", "On hover"], ["eager", "Eager"]]
    },
    dataSaver: {
      label: "Data saver", group: "loading",
      hint: "Uses smaller images, stops game preloading and skips optional engine preload hints.",
      options: [[false, "Off"], [true, "On"]]
    },
    memoryCaching: {
      label: "Memory-conscious caching", group: "loading",
      hint: "Limits downloaded game pages kept in memory. Off keeps only the game that is open.",
      options: [["off", "Off"], ["balanced", "Balanced"], ["high", "High"]]
    },
    frameLimit: {
      label: "Frame-rate limit", group: "games",
      hint: "Caps game updates and drawing in supported original canvas games. Display rate removes the cap.",
      options: [[30, "30 FPS"], [60, "60 FPS"], ["display", "Display rate"]]
    },
    gameGraphics: {
      label: "Graphics quality", group: "games",
      hint: "Canvas resolution in supported original canvas games. Low and Medium draw fewer pixels.",
      options: [["low", "Low"], ["medium", "Medium"], ["high", "High"]]
    },
    backgroundPause: {
      label: "Background-tab pausing", group: "games",
      hint: "Pauses supported original games and suspends their game audio when the tab is hidden.",
      options: [[true, "On"], [false, "Off"]]
    },
    audioPerformance: {
      label: "Audio performance", group: "games",
      hint: "Limits overlapping sound effects in supported original games. Minimal plays fewer notes at once.",
      options: [["minimal", "Minimal"], ["balanced", "Balanced"], ["full", "Full"]]
    }
  });

  const GROUPS = Object.freeze([
    { id: "visual", label: "Visuals", icon: "eye" },
    { id: "loading", label: "Loading, data and memory", icon: "download" },
    { id: "games", label: "Supported original games", icon: "gamepad" }
  ]);

  const BALANCED = Object.freeze({
    animations: "full",
    backgroundEffects: "full",
    particles: "full",
    imageQuality: "high",
    reducedMotion: "auto",
    gamePreloading: "hover",
    dataSaver: false,
    memoryCaching: "balanced",
    frameLimit: 60,
    gameGraphics: "high",
    backgroundPause: true,
    audioPerformance: "balanced"
  });

  const PRESETS = Object.freeze({
    "ultra-low": {
      id: "ultra-low", name: "Ultra Low", badge: "Slow devices",
      note: "Fewest effects, smallest images and a 30 FPS game cap.",
      settings: Object.freeze({
        animations: "off", backgroundEffects: "off", particles: "off", imageQuality: "low", reducedMotion: "on",
        gamePreloading: "off", dataSaver: true, memoryCaching: "off", frameLimit: 30, gameGraphics: "low",
        backgroundPause: true, audioPerformance: "minimal"
      })
    },
    "battery-saver": {
      id: "battery-saver", name: "Battery Saver", badge: "Longer sessions",
      note: "Calmer motion, light images and lower game resolution.",
      settings: Object.freeze({
        animations: "reduced", backgroundEffects: "reduced", particles: "reduced", imageQuality: "low", reducedMotion: "auto",
        gamePreloading: "off", dataSaver: true, memoryCaching: "balanced", frameLimit: 30, gameGraphics: "low",
        backgroundPause: true, audioPerformance: "minimal"
      })
    },
    "balanced": {
      id: "balanced", name: "Balanced", badge: "Recommended",
      note: "The standard look with a 60 FPS cap for supported original games.",
      settings: BALANCED
    },
    "high-performance": {
      id: "high-performance", name: "High Performance", badge: "Fast devices",
      note: "Eager preloading, display-rate games and full audio.",
      settings: Object.freeze({
        animations: "full", backgroundEffects: "full", particles: "full", imageQuality: "high", reducedMotion: "auto",
        gamePreloading: "eager", dataSaver: false, memoryCaching: "high", frameLimit: "display", gameGraphics: "high",
        backgroundPause: true, audioPerformance: "full"
      })
    },
    "custom": {
      id: "custom", name: "Custom", badge: "Your settings",
      note: "Your own mix of visuals, loading and game limits.", settings: null
    }
  });

  const PRESET_LIST = Object.freeze(PRESET_ORDER.map(id => PRESETS[id]));
  const SETTING_KEYS = Object.freeze(Object.keys(SETTINGS_META));
  const DEFAULTS = BALANCED;

  const clone = value => JSON.parse(JSON.stringify(value));
  const isObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const isSettingValue = (key, value) => Boolean(SETTINGS_META[key]) && SETTINGS_META[key].options.some(([candidate]) => candidate === value);

  function cloneSettings(settings) {
    const out = {};
    for (const key of SETTING_KEYS) out[key] = settings[key];
    return out;
  }

  function matchesPreset(settings, presetId) {
    const preset = PRESETS[presetId];
    if (!preset || !preset.settings) return false;
    return SETTING_KEYS.every(key => settings[key] === preset.settings[key]);
  }

  function normalize(raw) {
    if (!isObject(raw)) return { version: STORE_VERSION, preset: DEFAULT_PRESET, settings: cloneSettings(BALANCED), overlay: false };
    const preset = PRESET_ORDER.includes(raw.preset) ? raw.preset : DEFAULT_PRESET;
    const rawSettings = isObject(raw.settings) ? raw.settings : {};
    let settings = {};
    for (const key of SETTING_KEYS) {
      settings[key] = isSettingValue(key, rawSettings[key]) ? rawSettings[key] : BALANCED[key];
    }
    if (preset !== "custom") settings = cloneSettings(PRESETS[preset].settings);
    return { version: STORE_VERSION, preset, settings, overlay: raw.overlay === true };
  }

  function setPreset(state, presetId) {
    const current = normalize(state);
    if (!PRESET_ORDER.includes(presetId)) return current;
    if (presetId === "custom") return { version: STORE_VERSION, preset: "custom", settings: cloneSettings(current.settings), overlay: current.overlay };
    return { version: STORE_VERSION, preset: presetId, settings: cloneSettings(PRESETS[presetId].settings), overlay: current.overlay };
  }

  function updateSetting(state, key, value) {
    const current = normalize(state);
    if (!isSettingValue(key, value)) return current;
    const settings = cloneSettings(current.settings);
    settings[key] = value;
    let preset = "custom";
    for (const id of PRESET_ORDER) {
      if (id !== "custom" && matchesPreset(settings, id)) { preset = id; break; }
    }
    return { version: STORE_VERSION, preset, settings, overlay: current.overlay };
  }

  function setOverlay(state, enabled) {
    const current = normalize(state);
    return { version: STORE_VERSION, preset: current.preset, settings: cloneSettings(current.settings), overlay: enabled === true };
  }

  function effectiveReducedMotion(settings, prefersReducedMotion = false) {
    const choice = settings && settings.reducedMotion;
    if (choice === "on") return true;
    if (choice === "off") return false;
    return prefersReducedMotion === true;
  }

  const QUALITY_SCALE = Object.freeze({ low: 0.6, medium: 0.8, high: 1 });
  const PARTICLE_RATE = Object.freeze({ full: 1, reduced: 0.5, off: 0 });
  const AUDIO_VOICES = Object.freeze({ minimal: 2, balanced: 8, full: 0 });

  function runtime(state, context = {}) {
    const current = normalize(state);
    const s = current.settings;
    const reducedMotion = effectiveReducedMotion(s, context.prefersReducedMotion === true);
    return {
      preset: current.preset,
      frameLimit: s.frameLimit === "display" ? 0 : Number(s.frameLimit),
      graphics: s.gameGraphics,
      qualityScale: QUALITY_SCALE[s.gameGraphics] || 1,
      particles: s.particles,
      particleRate: PARTICLE_RATE[s.particles] === undefined ? 1 : PARTICLE_RATE[s.particles],
      reducedMotion,
      backgroundPause: s.backgroundPause === true,
      audio: s.audioPerformance,
      maxVoices: AUDIO_VOICES[s.audioPerformance] === undefined ? 8 : AUDIO_VOICES[s.audioPerformance],
      animations: s.animations,
      backgroundEffects: s.backgroundEffects,
      imageQuality: s.imageQuality,
      gamePreloading: s.gamePreloading,
      dataSaver: s.dataSaver === true,
      memoryCaching: s.memoryCaching
    };
  }

  function attributes(state, context = {}) {
    const current = normalize(state);
    const s = current.settings;
    const reduced = effectiveReducedMotion(s, context.prefersReducedMotion === true);
    return {
      perfPreset: current.preset,
      animations: s.animations,
      bgEffects: s.backgroundEffects,
      particles: s.particles,
      imageQuality: s.imageQuality,
      gamePreload: s.gamePreloading,
      dataSaver: s.dataSaver ? "on" : "off",
      memoryCache: s.memoryCaching,
      reducedMotion: reduced ? "on" : "off",
      frameLimit: String(s.frameLimit),
      gameGraphics: s.gameGraphics,
      bgPause: s.backgroundPause ? "on" : "off",
      audioPerf: s.audioPerformance,
      /* Legacy attributes used by existing styles and the Themes panel. */
      motion: reduced || s.animations === "off" ? "off" : "on",
      glow: s.backgroundEffects === "off" ? "off" : "on",
      lowpower: current.preset === "ultra-low" ? "on" : "off"
    };
  }

  /* Frame-rate limit and graphics quality apply only to first-party original
     canvas games that opt in. Third-party games are never wrapped or altered. */
  function supportsCanvasControls(item) {
    if (!item || typeof item !== "object") return false;
    if (item.playerAssets === "arcade") return true;
    if (item.id === "orbit-breaker") return true;
    return /^library-source\/html5-games\/tgo-[a-z0-9-]+\.html$/i.test(String(item.id || ""));
  }

  function optionLabel(key, value) {
    const meta = SETTINGS_META[key];
    if (!meta) return String(value);
    const found = meta.options.find(([candidate]) => candidate === value);
    return found ? found[1] : String(value);
  }

  function formatMs(value) {
    if (value === null || value === undefined || value === "") return "Not reported";
    const ms = Number(value);
    if (!Number.isFinite(ms) || ms < 0) return "Not reported";
    if (ms < 1000) return `${Math.round(ms)} ms`;
    return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
  }

  function analyzeFrames(intervals) {
    const clean = (Array.isArray(intervals) ? intervals : []).map(Number).filter(value => Number.isFinite(value) && value > 0 && value < 4000);
    if (!clean.length) return null;
    const sorted = [...clean].sort((a, b) => a - b);
    const total = clean.reduce((sum, value) => sum + value, 0);
    const meanFrameMs = total / clean.length;
    const p95FrameMs = sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1))];
    const slow = clean.filter(value => value > 25).length;
    const dropped = clean.filter(value => value > 34).length;
    const round = value => Math.round(value * 100) / 100;
    return {
      samples: clean.length,
      durationMs: round(total),
      fps: round(1000 * clean.length / total),
      meanFrameMs: round(meanFrameMs),
      p95FrameMs: round(p95FrameMs),
      maxFrameMs: round(Math.max(...clean)),
      slowFrames: slow,
      slowFrameRatio: round(slow / clean.length),
      droppedFrames: dropped
    };
  }

  /* Recommends a preset from real measurements and browser-reported limits.
     Missing browser information stays null and never changes the result. */
  function recommend(metrics = {}) {
    const positive = value => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
    const fps = positive(metrics.fps);
    const p95 = positive(metrics.p95FrameMs);
    const slow = typeof metrics.slowFrameRatio === "number" && Number.isFinite(metrics.slowFrameRatio)
      && metrics.slowFrameRatio >= 0 && metrics.slowFrameRatio <= 1 ? metrics.slowFrameRatio : null;
    const cores = positive(metrics.hardwareConcurrency);
    const memory = positive(metrics.deviceMemoryGB);
    const net = typeof metrics.effectiveType === "string" && metrics.effectiveType ? metrics.effectiveType : null;
    const saveData = metrics.saveData === true;
    const reasons = [];
    let preset = "balanced";

    const weakNetwork = net === "slow-2g" || net === "2g";
    const lowMemory = memory !== null && memory <= 2;
    const veryLowFps = fps !== null && fps < 24;
    const manySlowFrames = slow !== null && slow >= 0.35;
    if (weakNetwork) reasons.push("The browser reports a 2G connection.");
    if (lowMemory) reasons.push("The browser reports 2 GB of device memory or less.");
    if (veryLowFps) reasons.push(`The benchmark measured ${Math.round(fps)} FPS.`);
    if (manySlowFrames) reasons.push(`${Math.round(slow * 100)}% of benchmark frames were slow.`);
    if (weakNetwork || lowMemory || veryLowFps || manySlowFrames) preset = "ultra-low";

    if (preset === "balanced") {
      const mediumNetwork = net === "3g";
      const mediumMemory = memory !== null && memory > 2 && memory <= 4;
      const lowThreads = cores !== null && cores <= 2;
      const lowFps = fps !== null && fps < 45;
      const someSlow = slow !== null && slow >= 0.15;
      if (mediumNetwork) reasons.push("The browser reports a 3G connection.");
      if (saveData) reasons.push("Data Saver is on in this browser.");
      if (mediumMemory) reasons.push("The browser reports 4 GB of device memory.");
      if (lowThreads) reasons.push(`The browser reports ${Math.round(cores)} CPU threads.`);
      if (lowFps) reasons.push(`The benchmark measured ${Math.round(fps)} FPS.`);
      if (someSlow) reasons.push(`${Math.round(slow * 100)}% of benchmark frames were slow.`);
      if (mediumNetwork || saveData || mediumMemory || lowThreads || lowFps || someSlow) preset = "battery-saver";
    }

    if (preset === "balanced" && fps !== null && fps >= 58 && (slow === null || slow < 0.05)
        && (cores === null || cores >= 4) && (memory === null || memory >= 4)
        && !saveData && !["slow-2g", "2g", "3g"].includes(net)) {
      preset = "high-performance";
      reasons.push(`The benchmark measured ${Math.round(fps)} FPS with steady frame timing.`);
    }
    if (!reasons.length) reasons.push("The benchmark measured steady frame timing.");
    return { preset, label: PRESETS[preset].name, reasons };
  }

  return {
    STORE_VERSION,
    DEFAULT_PRESET,
    PRESET_ORDER,
    PRESETS,
    PRESET_LIST,
    SETTINGS_META,
    SETTING_KEYS,
    GROUPS,
    BALANCED,
    DEFAULTS,
    QUALITY_SCALE,
    PARTICLE_RATE,
    AUDIO_VOICES,
    clone,
    cloneSettings,
    normalize,
    setPreset,
    updateSetting,
    setOverlay,
    effectiveReducedMotion,
    runtime,
    attributes,
    supportsCanvasControls,
    optionLabel,
    formatMs,
    analyzeFrames,
    recommend
  };
});
