/* A lightweight shared shell for the local canvas games. Gameplay, physics
   and graphics belong to each title. Saves use the player's per-game store. */
function createArcade(id, title) {
  "use strict";
  document.body.innerHTML = [
    '<header id="hud"><div id="stats"><span></span><span></span><span></span></div>',
    '<button type="button" class="icon" id="audio"></button>',
    '<button type="button" class="icon" id="pause" aria-label="Pause game" disabled>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke-width="4"/></svg>',
    '</button></header>',
    '<main id="field"><canvas id="game" tabindex="0"></canvas>',
    '<div id="tools" aria-label="Game controls" role="group" hidden></div>',
    '<div id="overlay"><section id="panel" aria-labelledby="headline">',
    '<p id="kicker"></p><h1 id="headline"></h1><p id="info"></p><div id="actions"></div>',
    '</section></div><div id="status" aria-live="polite"></div></main>'
  ].join("");
  const el = name => document.getElementById(name);
  const canvas = el("game");
  const context = canvas.getContext("2d", { alpha: false });
  const overlay = el("overlay");
  const tools = el("tools");
  const actions = el("actions");
  const keys = new Set();
  let audio;
  let limit, previous, frameId;
  let game = {};
  let view = "menu";
  let wake = false;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  canvas.setAttribute("aria-label", title);
  const memory = {};
  function read(name, fallback) {
    try { return JSON.parse(localStorage.getItem(id + ":" + name) ?? "null") ?? memory[name] ?? fallback; }
    catch { return memory[name] ?? fallback; }
  }
  function save(name, value) {
    memory[name] = value;
    try { localStorage.setItem(id + ":" + name, JSON.stringify(value)); }
    catch { /* Keep the in-memory result when storage is disabled. */ }
  }
  let sound = Boolean(read("sound", true));
  function soundLabel() {
    const button = el("audio");
    button.setAttribute("aria-label", sound ? "Mute sound" : "Turn on sound");
    button.setAttribute("aria-pressed", String(sound));
    const path = sound ? "M15 9q3 3 0 6M18 5q7 7 0 14" : "M16 9l5 6M16 15l5-6";
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z ' + path + '"/></svg>';
  }
  function unlock() {
    if (!sound) return;
    try {
      if (!audio && window.AudioContext) audio = new AudioContext();
      if (audio?.state === "suspended") audio.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  }
  function tone(hz, duration = .08, wave = "sine", level = .08, endHz = hz, delay = 0) {
    if (!sound || !audio || audio.state !== "running") return;
    const t = audio.currentTime + delay;
    const node = audio.createOscillator();
    const gain = audio.createGain();
    node.type = wave;
    node.frequency.setValueAtTime(hz, t);
    node.frequency.exponentialRampToValueAtTime(Math.max(1, endHz), t + duration);
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + .005);
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
    node.connect(gain).connect(audio.destination);
    node.start(t);
    node.stop(t + duration + .003);
  }
  function write(node, value) {
    if (node.textContent !== String(value)) node.textContent = String(value);
  }
  function stats(...parts) {
    [...el("stats").children].forEach((node, i) => write(node, parts[i] ?? ""));
  }
  function controls(choices) {
    tools.replaceChildren();
    const buttons = choices.map(([label, action]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => {
        if (view !== "playing") return;
        unlock();
        action();
        if (view === "playing") canvas.focus({ preventScroll: true });
      });
      tools.append(button);
      return button;
    });
    tools.hidden = view !== "playing" || buttons.length === 0;
    return buttons;
  }
  function clearInput() {
    keys.clear();
    game.clear?.();
  }
  function show(heading, kicker, text, choices, nextView = "menu") {
    clearInput();
    view = nextView;
    write(el("kicker"), kicker);
    write(el("headline"), heading);
    write(el("info"), text);
    el("info").hidden = !text;
    el("pause").disabled = true;
    actions.replaceChildren();
    choices.forEach(([label, act, style], index) => {
      const button = document.createElement("button");
      button.textContent = label;
      button.className = style || (index === 0 ? "primary" : "");
      button.type = "button";
      button.disabled = !act;
      button.addEventListener("click", () => { unlock(); act?.(); });
      actions.append(button);
    });
    tools.hidden = true;
    canvas.tabIndex = -1;
    overlay.hidden = false;
    overlay.scrollTop = 0;
    if (document.hasFocus()) actions.querySelector("button:enabled")?.focus({ preventScroll: true });
    announce(heading + ". " + kicker);
    wake = true;
  }
  function play() {
    clearInput();
    previous = undefined;
    view = "playing";
    overlay.hidden = true;
    tools.hidden = tools.children.length === 0;
    canvas.tabIndex = 0;
    el("pause").disabled = false;
    canvas.focus({ preventScroll: true });
    game.resume?.();
    wake = true;
  }
  function pause() {
    if (view !== "playing" || game.canPause?.() === false) return;
    game.pause?.();
    show("Paused", title, game.help || "", [
      ["Resume", play], ["Restart", game.start], ["Menu", game.menu]
    ], "paused");
  }
  function announce(text) { write(el("status"), text); }
  function resize() {
    const box = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3500000 / (width * height)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    api.w = width;
    api.h = height;
    clearInput();
    game.resize?.(width, height);
    wake = true;
  }
  function point(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * api.w / rect.width,
      y: (e.clientY - rect.top) * api.h / rect.height, id: e.pointerId, type: e.pointerType };
  }
  function cancel(e) { if (view === "playing") game.up?.(point(e), true); }
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  // These games use Pointer Events exclusively on the canvas. A native
  // fling after a quick drag can swallow the next tap on a toolbar button.
  canvas.addEventListener("touchstart", e => {
    if (view === "playing" && e.cancelable) e.preventDefault();
  }, { passive: false });
  canvas.addEventListener("pointerdown", e => {
    if (view !== "playing" || e.button !== 0) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    unlock();
    canvas.setPointerCapture(e.pointerId);
    game.down?.(point(e));
  });
  canvas.addEventListener("pointermove", e => {
    if (view === "playing") game.move?.(point(e));
  });
  canvas.addEventListener("pointerup", e => {
    if (view === "playing") game.up?.(point(e), false);
  });
  canvas.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.code === "KeyP" && (view === "playing" || view === "paused")) {
      e.preventDefault();
      if (!e.repeat) view === "playing" ? pause() : play();
      return;
    }
    if (e.target instanceof HTMLButtonElement && (e.code === "Enter" || e.code === "Space")) return;
    if (view !== "playing") {
      if (!e.repeat && (e.code === "Enter" || e.code === "Space")) {
        e.preventDefault();
        actions.querySelector("button:enabled")?.click();
      }
      return;
    }
    if (e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Enter") e.preventDefault();
    keys.add(e.code);
    if (!e.repeat) {
      unlock();
      game.key?.(e.code);
    }
  });
  window.addEventListener("keyup", e => { keys.delete(e.code); game.release?.(e.code); });
  window.addEventListener("blur", clearInput);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
    previous = undefined;
  });
  el("pause").addEventListener("click", pause);
  el("audio").addEventListener("click", () => {
    sound = !sound;
    save("sound", sound);
    soundLabel();
    if (sound) { unlock(); tone(600, .12); }
    if (view === "playing") canvas.focus({ preventScroll: true });
    game.soundChanged?.(sound);
  });
  soundLabel();

  function frame(now) {
    frameId = requestAnimationFrame(frame);
    if (!wake && view !== "playing" && (reduceMotion || view !== "menu" || !game.preview || now < limit)) return;
    wake = false;
    limit = now + 50;
    const dt = previous === undefined ? 0 : Math.min(.06, (now - previous) / 1000);
    previous = now;
    if (view === "playing") game.update(dt);
    if (view === "menu" && !reduceMotion) game.preview?.(dt);
    context.save();
    game.draw(now / 1000);
    context.restore();
  }
  function run(handlers) {
    game = handlers;
    resize();
    game.menu();
    new ResizeObserver(resize).observe(canvas);
    frameId = requestAnimationFrame(frame);
    window.addEventListener("pagehide", () => cancelAnimationFrame(frameId));
    window.addEventListener("pageshow", e => {
      if (e.persisted) { previous = undefined; frameId = requestAnimationFrame(frame); }
    });
  }
  const api = { canvas, ctx: context, keys, read, save, stats, controls, show, play, pause,
    announce, tone, run, reduceMotion, w: 1, h: 1,
    touch: document.documentElement.hasAttribute("data-turbo-touch") ||
      matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0,
    get playing() { return view === "playing"; },
    get sound() { return sound; },
    // Music is scheduled on the same clock unlocked by the player's gesture.
    get audioContext() { return sound ? audio : undefined; }
  };
  return api;
}
