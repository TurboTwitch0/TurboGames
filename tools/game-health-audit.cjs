#!/usr/bin/env node
/* Real-browser health auditor for TurboGames.
   Runs one game at a time in a fresh context, records measured evidence and
   appends each result to reports/game-health-raw.json. No game requests are mocked. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { chromium } = require("playwright");
const core = require("./health-core.cjs");

const ROOT = path.resolve(__dirname, "..");
const OPTIONAL_URL = /(google-analytics\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|cloudflareinsights\.com|hotjar\.com|facebook\.net\/.*fbevents|sentry\.io|gameanalytics\.com|poki-sdk|sdk\.poki\.com|html5\.gamedistribution\.com\/sdk|\.ads\.|\/favicon\.ico)/i;
const ENV_NOISE = [
  /Permissions policy violation/i,
  /deviceorientation/i,
  /devicemotion/i,
  /GL Driver Message/i,
  /GPU stall/i,
  /Automatic fallback to software WebGL/i,
  /WebGL: INVALID/i,
  /AudioContext was not allowed to start/i,
  /The AudioContext was not allowed/i,
  /Failed to load because no supported source was found/i,
  /play\(\) request was interrupted by a call to pause\(\)/i,
  /Script error\./i,
  /ResizeObserver loop/i,
  /warning: FS\.syncfs operations in flight/i,
  /Blocked autofocusing on a <button> element in a cross-origin subframe/i
];
const OPTIONAL_ERROR_TEXT = /(poki|google-analytics|googletagmanager|googlesyndication|doubleclick|cloudflareinsights|CrazyGames|gameanalytics|adsbygoogle|favicon)/i;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
function has(name) { return process.argv.includes(name); }
function delay(ms, value) { return new Promise(resolve => setTimeout(() => resolve(value), ms)); }
function withTimeout(promise, ms, value = null) { return Promise.race([Promise.resolve(promise).catch(() => value), delay(ms, value)]); }
function shortUrl(value) {
  try { const u = new URL(value); return (u.pathname + u.search).slice(0, 180); } catch { return String(value).slice(0, 180); }
}
function normalizeTitle(value) {
  return String(value || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
}
function isEnvNoise(text) { return ENV_NOISE.some(rx => rx.test(String(text || ""))); }
function isStackContinuation(text) { return /^(?:console:\s*)?\s*at:\s/i.test(String(text || "")); }
function isOptional(url) { return OPTIONAL_URL.test(String(url || "")); }
function isShellAsset(url, site) {
  try {
    const u = new URL(url);
    if (u.origin !== site.origin) return false;
    const p = u.pathname;
    return /^\/(?:$|index\.html|styles\.css|library\.css|upgrade\.css|brand\.css|app\.js|catalog\.js|library\.js|bigscreen\.js|upgrade\.js|party\.js|challenge\.js|workshop\.js|health\.js|health\.css|sw\.js|manifest[^/]*|robots\.txt|assets\/(?:covers|brand|fonts)\/)/.test(p);
  } catch { return false; }
}
function resolveItem(items, token) {
  const t = String(token || "").trim();
  if (!t) return null;
  const exact = items.find(i => i.id === t);
  if (exact) return exact;
  const lower = t.toLowerCase();
  const tail = (i, suffix) => i.id.toLowerCase().endsWith("/" + lower + suffix);
  return items.find(i => tail(i, "")) || items.find(i => tail(i, ".html"))
    || items.find(i => i.id.split("/").pop().replace(/\.html$/i, "").toLowerCase() === lower)
    || items.find(i => i.title.toLowerCase() === lower) || null;
}

async function visible(page, selector) {
  return page.locator(selector).first().isVisible().catch(() => false);
}
async function getFrame(page) {
  try {
    const handle = await page.locator("#game-frame").elementHandle({ timeout: 500 });
    if (!handle) return null;
    return await handle.contentFrame();
  } catch { return null; }
}
const SURFACE_FN = () => {
  const vis = el => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 2 && r.height > 2 && s.visibility !== "hidden" && s.display !== "none";
  };
  const canvases = [...document.querySelectorAll("canvas")].map((c, i) => {
    const r = c.getBoundingClientRect();
    return { i, area: r.width * r.height, w: c.width, h: c.height, shown: r.width >= 80 && r.height >= 60, vis: vis(c) };
  });
  const big = canvases.filter(c => c.shown && c.vis && c.w > 0 && c.h > 0).sort((a, b) => b.area - a.area)[0] || null;
  const startButton = [...document.querySelectorAll("#startButton, button, [role=button]")].find(vis) || null;
  const startIsPlay = startButton ? (startButton.id === "startButton" || /^(play|start|tap to start|click to start)$/i.test((startButton.innerText || "").trim())) : false;
  const buttons = [...document.querySelectorAll("button, [role=button], a[href], input[type=button]")].filter(vis).map(b => ((b.innerText || b.getAttribute("aria-label") || b.value || "") + "").trim().slice(0, 28)).filter(Boolean).slice(0, 8);
  const rawText = (document.body?.innerText || "").replace(/\s+/g, " ").trim();
  const text = rawText.slice(0, 500);
  const loadingWord = /^(loading|downloading|please wait|initializing|preparing|starting|fetching|connecting)\b/i.test(text) || (/loading|downloading|initializing|preparing/i.test(text) && text.length < 120);
  const emulator = Boolean(window.EJS_emulator);
  const ruffle = document.querySelector("ruffle-player");
  const ruffleReady = Boolean(ruffle && ruffle.readyState === 2 && vis(ruffle));
  const loadingOverlay = [...document.querySelectorAll("#status-progress, #status-indeterminate, #loading, .loading, .loader, #unity-loading-bar, #unity-logo, #loading-text, #loading-overlay, .loading-overlay")].some(vis)
    || Boolean(document.querySelector("#status-notice") && /loading|downloading|reconnecting|fetching/i.test(document.querySelector("#status-notice").innerText || ""));
  const canvasReady = big && big.w > 200 && big.h > 100;
  const launchScreen = /(?:will launch in|skip countdown|launching game|game is launching|starting game)/i.test(text);
  const ready = !launchScreen && Boolean((big && canvasReady && !loadingOverlay) || ruffleReady || startIsPlay || emulator || (!loadingWord && !loadingOverlay && (buttons.length > 0 || text.length > 20 || document.querySelector("iframe, video, svg"))));
  return {
    ready,
    title: document.title || "",
    bodyText: text,
    buttons,
    startButton: startButton ? { id: startButton.id || "", text: (startButton.innerText || "").trim().slice(0, 30), disabled: Boolean(startButton.disabled) } : null,
    startIsPlay,
    canvasCount: canvases.length,
    canvases,
    bestCanvas: big ? big.i : -1,
    emulator,
    ruffle: Boolean(ruffle)
  };
};

async function probeSurface(frame) {
  try { return await withTimeout(frame.evaluate(SURFACE_FN), 1800, null); } catch { return null; }
}

async function canvasInfo(frame, bestIndex) {
  if (!frame || bestIndex == null || bestIndex < 0) return { best: -1, nonBlack: null };
  try {
    return (await withTimeout(frame.evaluate(index => {
      const c = document.querySelectorAll("canvas")[index];
      if (!c) return { best: -1, nonBlack: null };
      let nonBlack = null;
      try {
        const ctx = c.getContext("2d");
        if (ctx && c.width && c.height) {
          const w = Math.min(c.width, 96), h = Math.min(c.height, 64);
          const d = ctx.getImageData(0, 0, w, h).data;
          let lit = 0;
          for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] > 45) lit++;
          nonBlack = lit / (d.length / 4);
        }
      } catch {}
      return { best: index, nonBlack };
    }, bestIndex), 900, { best: bestIndex, nonBlack: null }));
  } catch { return { best: bestIndex, nonBlack: null }; }
}

async function captureSignature(frame, index) {
  if (!frame) return "";
  try {
    const target = await withTimeout(frame.evaluate(canvasIndex => {
      if (canvasIndex >= 0 && document.querySelectorAll("canvas")[canvasIndex]) return "canvas";
      if (document.querySelector("ruffle-player")) return "ruffle";
      if (document.querySelector("canvas")) return "canvas0";
      return "body";
    }, index == null ? -1 : index), 900, "body");
    let loc = null;
    if (target === "canvas") loc = frame.locator("canvas").nth(index);
    else if (target === "ruffle") loc = frame.locator("ruffle-player").first();
    else if (target === "canvas0") loc = frame.locator("canvas").first();
    else loc = frame.locator("body").first();
    if (!loc) return "";
    const buf = await withTimeout(loc.screenshot({ timeout: 2000 }), 2400, null);
    if (buf && buf.length) return crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16) + ":" + buf.length;
  } catch {}
  return "";
}

const FRAME_STATE_FN = () => {
  const out = {
    bodyText: "", scene: "", emulator: null, storageKeys: [], buttons: "", title: "", domNodes: 0
  };
  try { out.bodyText = (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 500); } catch {}
  try { out.title = document.title || ""; out.domNodes = document.querySelectorAll("*").length; } catch {}
  try {
    out.scene = typeof SceneManager !== "undefined" && SceneManager._scene
      ? (SceneManager._scene.constructor?.name || "") + ":" + String(SceneManager._scene._currentScene || "") : "";
  } catch {}
  try {
    const e = window.EJS_emulator;
    if (e) out.emulator = {
      started: Boolean(e.started),
      frames: Number(typeof e.gameManager?.getFrameNum === "function" ? e.gameManager.getFrameNum() : -1),
      hasSaveState: Boolean(e.gameManager) || typeof e.saveState === "function" || typeof e.exportSaveState === "function",
      hasGameManager: Boolean(e.gameManager)
    };
  } catch {}
  try { out.storageKeys = Object.keys(localStorage).slice(0, 40); } catch {}
  try { out.buttons = [...document.querySelectorAll("button, [role=button]")].filter(b => b.getClientRects().length).map(b => (b.innerText || b.getAttribute("aria-label") || "").trim().slice(0, 24)).join("|"); } catch {}
  return out;
};

async function snapshot(page, frame, bestIndex) {
  const empty = { frameState: {}, parent: { storageKeys: [], writes: [], dbNames: [] }, sig: "", nonBlack: null, timedOut: true };
  const work = (async () => {
    let frameState = null;
    if (frame) {
      try { frameState = await withTimeout(frame.evaluate(FRAME_STATE_FN), 1500, null); } catch {}
    }
    let parent = { storageKeys: [], writes: [], dbNames: [] };
    try {
      parent = await withTimeout(page.evaluate(() => ({
        storageKeys: Object.keys(localStorage),
        writes: (window.__tgAuditWrites || []).map(w => w && w.key ? String(w.key) : String(w)).slice(-60),
        dbNames: (window.__tgAuditDb || []).map(String).slice(0, 20)
      })), 1200, parent);
    } catch {}
    const sig = await captureSignature(frame, bestIndex);
    const info = await canvasInfo(frame, bestIndex);
    return { frameState: frameState || {}, parent: parent || { storageKeys: [], writes: [] }, sig, nonBlack: info.nonBlack };
  })();
  return withTimeout(work, 3200, empty);
}

function delta(a, b) {
  const fa = a.frameState || {}, fb = b.frameState || {};
  const canvasChanged = Boolean(a.sig && b.sig && a.sig !== b.sig);
  const textChanged = (fa.bodyText || "") !== (fb.bodyText || "");
  const sceneChanged = (fa.scene || "") !== (fb.scene || "");
  const buttonsChanged = (fa.buttons || "") !== (fb.buttons || "");
  const titleChanged = (fa.title || "") !== (fb.title || "");
  const emuStarted = Boolean(!fa.emulator?.started && fb.emulator?.started);
  const emuFramesAdvanced = Number(fb.emulator?.frames ?? -1) > Number(fa.emulator?.frames ?? -1) + 1;
  const frameStorage = new Set((fb.storageKeys || []).filter(k => !(fa.storageKeys || []).includes(k)));
  const parentKeys = new Set((b.parent?.storageKeys || []).filter(k => !(a.parent?.storageKeys || []).includes(k)));
  const nonCanvasChanged = textChanged || sceneChanged || buttonsChanged || titleChanged || emuStarted || frameStorage.size > 0 || parentKeys.size > 0;
  return {
    changed: canvasChanged || nonCanvasChanged, canvasChanged, nonCanvasChanged, canvasAndUiChanged: canvasChanged && nonCanvasChanged,
    textChanged, sceneChanged, buttonsChanged, titleChanged, emuStarted, emuFramesAdvanced, frameStorage: [...frameStorage], parentKeys: [...parentKeys]
  };
}

function saveKeyMatches(key) {
  const text = String(key || "");
  return /^turbogames:save:/i.test(text) || /(^|[:_\-/ ])save([:_\-/ ]|$)/i.test(text) && !/^turbogames:(?:savemgr|stats|saveprefs|prefs)/i.test(text);
}

async function tapOrClick(page, locator, mobile) {
  if (mobile) {
    try { await locator.tap({ timeout: 2500, force: true }); return true; } catch {}
  }
  try { await locator.click({ timeout: 2500, force: true }); return true; } catch { return false; }
}

async function targetBox(page, frame, bestIndex) {
  if (frame && bestIndex != null && bestIndex >= 0) {
    try { const box = await withTimeout(frame.locator("canvas").nth(bestIndex).boundingBox({ timeout: 900 }), 1200, null); if (box && box.width > 2 && box.height > 2) return box; } catch {}
  }
  if (frame) {
    try { const box = await withTimeout(frame.locator("ruffle-player").first().boundingBox({ timeout: 900 }), 1200, null); if (box && box.width > 2 && box.height > 2) return box; } catch {}
  }
  return withTimeout(page.locator("#game-frame").boundingBox(), 1200, null);
}

async function pointerMove(page, frame, bestIndex, area, nx, ny) {
  const box = (await targetBox(page, frame, bestIndex)) || area;
  if (!box) return false;
  try { await page.mouse.move(box.x + box.width * nx, box.y + box.height * ny); return true; } catch { return false; }
}

async function pointerAction(page, frame, bestIndex, mobile, area, nx, ny) {
  const box = (await targetBox(page, frame, bestIndex)) || area;
  if (!box) return false;
  const x = box.x + box.width * nx, y = box.y + box.height * ny;
  try {
    if (mobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y, { delay: 25 });
    return true;
  } catch { return false; }
}

async function tapOrClick(page, locator, mobile, allowScriptClick = false) {
  try {
    if (mobile) { await locator.tap({ timeout: 2500 }); return true; }
    await locator.click({ timeout: 2500 });
    return true;
  } catch {
    if (allowScriptClick) {
      try { await locator.evaluate(el => el.click()); return true; } catch {}
    }
    return false;
  }
}

async function findStartControl(frame) {
  const names = [/^start game$/i, /^start$/i, /^play$/i, /^play now$/i, /^new game$/i, /^tap to start$/i, /^click to start$/i, /^begin$/i, /^start playing$/i];
  for (const name of names) {
    try {
      const loc = frame.getByRole("button", { name }).first();
      if (await loc.count() && await loc.isVisible().catch(() => false)) return loc;
    } catch {}
  }
  return null;
}

function classifyRecovery(text) {
  const value = String(text || "");
  const incompatible = /(JSPI|WebAssembly JSPI|WebGPU|requires? (?:a )?(?:browser|device|desktop|keyboard|mouse)|not supported (?:on|in) (?:this|your)|browser (?:does not|doesn't) support|hardware acceleration|desktop only|keyboard and mouse required)/i.test(value);
  const unavailable = /(source unavailable|files are unavailable|needs a new source|discontinued|no longer has a required game file|no longer available|wasn't found|could not be found|not found|HTTP 404|HTTP 410|removed from the library)/i.test(value);
  return { incompatible, unavailable };
}

async function auditGame(browser, item, options) {
  const site = options.site;
  const device = options.device;
  const mobile = device === "mobile";
  const engine = options.engines[item.id] || core.detectEngine(item, "");
  const startedAt = new Date();
  const record = {
    id: item.id, title: item.title, engine, device, checkedAt: startedAt.toISOString(),
    site: site.origin, timeoutMs: options.timeout,
    opened: false, correctGame: false, titleShown: "", gameplayStarted: false,
    startupMs: null, startupTimedOut: false, recoveryVisible: false, recoveryText: "",
    unavailable: false, incompatible: false,
    keyboard: "untested", saves: "untested", fullscreen: "untested",
    downloadBytes: null, downloadBytesComplete: false, downloadResponses: 0, downloadMissingLength: 0,
    knownIssues: [], environmentNotices: [], notes: [], pageErrors: [], failedRequests: [], badResponses: [],
    inputEvidence: "", durationMs: 0
  };
  const context = await browser.newContext(mobile ? {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36"
  } : { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    try {
      window.__tgAuditWrites = [];
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        try { if (window === window.top) window.__tgAuditWrites.push({ key: String(key), t: Date.now() }); } catch {}
        return origSet.apply(this, arguments);
      };
    } catch {}
  });
  const page = await context.newPage();
  page.setDefaultTimeout(Math.max(4000, Math.min(12000, options.timeout)));
  const watchdogMs = options.gameLimitMs || (options.timeout + 38000);
  let watchdogFired = false;
  const watchdog = setTimeout(() => {
    watchdogFired = true;
    record.notes.push("The check hit its per-game time limit and was stopped.");
    context.close().catch(() => {});
  }, watchdogMs);
  const pageErrors = [], failedRequests = [], badResponses = [], envNotices = [];
  let downloadBytes = 0, downloadResponses = 0, downloadMissingLength = 0;
  let mainDocStatus = null;
  const downloadStart = Date.now();
  page.on("dialog", async d => { try { await d.dismiss(); } catch {} });
  page.on("pageerror", error => {
    const text = String(error?.message || error).replace(/\s+/g, " ").slice(0, 220);
    if (isEnvNoise(text) || isStackContinuation(text)) { if (!isStackContinuation(text) && envNotices.length < 5) envNotices.push("Page environment notice: " + text.slice(0, 140)); }
    else if (!OPTIONAL_ERROR_TEXT.test(text)) pageErrors.push(text);
  });
  page.on("console", msg => {
    if (msg.type() !== "error") return;
    const text = msg.text().replace(/\s+/g, " ").slice(0, 220);
    if (isEnvNoise(text) || isStackContinuation(text)) { if (!isStackContinuation(text) && envNotices.length < 5) envNotices.push("Console environment notice: " + text.slice(0, 140)); }
    else if (!OPTIONAL_ERROR_TEXT.test(text) && !/Failed to load resource.*(?:404|403)/.test(text)) pageErrors.push("console: " + text);
  });
  page.on("requestfailed", request => {
    const url = request.url();
    if (isOptional(url) || /^(data|blob|about|chrome-extension):/i.test(url)) return;
    const failure = request.failure()?.errorText || "";
    if (failure === "net::ERR_ABORTED") return;
    if (failedRequests.length < 12) failedRequests.push({ url: shortUrl(url), error: failure.slice(0, 80), type: request.resourceType() });
  });
  page.on("response", response => {
    const url = response.url();
    const status = response.status();
    try {
      const req = response.request();
      if (req.resourceType() === "document" && response.frame() === page.mainFrame()) mainDocStatus = status;
    } catch {}
    if (status >= 400 && !isOptional(url)) {
      if (badResponses.length < 12) badResponses.push({ status, url: shortUrl(url) });
    }
    if (status >= 200 && status < 300 && status !== 204 && !isOptional(url) && !isShellAsset(url, site)) {
      let method = "GET";
      try { method = response.request().method(); } catch {}
      if (method !== "GET") return;
      downloadResponses++;
      const len = Number(response.headers()["content-length"]);
      if (Number.isFinite(len) && len >= 0) downloadBytes += len;
      else downloadMissingLength++;
    }
  });

  let frame = null, startupStart = null, bestIndex = -1, canvasNonBlank = null, launcherDismissed = false;
  try {
    const url = new URL(site.href);
    url.searchParams.set("play", item.id);
    url.hash = "";
    startupStart = Date.now();
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: options.timeout });
    if (response && !response.ok() && mainDocStatus == null) mainDocStatus = response.status();
    const dialogOpened = await page.locator("#game-dialog[open]").waitFor({ timeout: Math.min(10000, options.timeout) }).then(() => true).catch(() => false);
    if (!dialogOpened) {
      record.startupMs = Date.now() - startupStart;
      record.notes.push("The game player dialog did not open.");
    } else {
      let recovery = false, opened = false, surface = null;
      const deadline = Date.now() + options.timeout;
      while (Date.now() < deadline) {
        if (await visible(page, "#player-recovery")) { recovery = true; break; }
        const loading = await visible(page, "#player-loading");
        if (!loading) {
          frame = await getFrame(page);
          if (frame) {
            surface = await probeSurface(frame);
            if (surface && !surface.ready && !launcherDismissed && (surface.buttons || []).some(b => /skip countdown/i.test(b))) {
              const skip = frame.getByRole("button", { name: /skip countdown/i }).first();
              if (await skip.isVisible().catch(() => false)) {
                const clicked = await tapOrClick(page, skip, mobile);
                if (clicked) { launcherDismissed = true; record.notes.push("Dismissed a launcher countdown screen before probing."); await page.waitForTimeout(350); continue; }
              }
            }
            if (surface?.ready) { opened = true; break; }
          }
        }
        await page.waitForTimeout(180);
      }
      if (recovery) {
        record.recoveryVisible = true;
        const parts = [];
        for (const sel of ["#recovery-title", "#recovery-description"]) {
          const text = await page.locator(sel).innerText().catch(() => "");
          if (text.trim()) parts.push(text.trim());
        }
        record.recoveryText = parts.join(" — ").replace(/\s+/g, " ").slice(0, 320);
      } else if (opened) {
        record.opened = true;
        record.startupMs = Date.now() - startupStart;
        bestIndex = surface.bestCanvas ?? -1;
        if (!frame) frame = await getFrame(page);
        await page.waitForTimeout(750);
      } else {
        record.startupMs = null;
        record.startupTimedOut = true;
      }
      const titleShown = (await page.locator("#dialog-title").innerText().catch(() => "")).trim();
      record.titleShown = titleShown;
      if (record.opened) {
        const expected = normalizeTitle(item.title), actual = normalizeTitle(titleShown);
        record.correctGame = Boolean(actual && expected && (actual === expected || actual.includes(expected) || expected.includes(actual)));
      }
    }
    record.unavailable = Boolean(
      (mainDocStatus === 404 || mainDocStatus === 410)
      || (record.recoveryVisible && classifyRecovery(record.recoveryText).unavailable)
      || (item.sourceStatus === "unavailable" && !record.opened)
    );
    record.incompatible = Boolean(
      (record.recoveryVisible && classifyRecovery(record.recoveryText).incompatible)
      || pageErrors.some(t => classifyRecovery(t).incompatible)
    );

    if (record.opened && frame) {
      const refreshSurface = await probeSurface(frame);
      if (refreshSurface) bestIndex = refreshSurface.bestCanvas ?? bestIndex;
      // EmulatorJS intro: click the visible PLAY control with normal actionability, then wait for the engine.
      if (refreshSurface?.startButton) {
        const start = refreshSurface.startButton;
        if (start.id === "startButton") {
          await frame.waitForFunction(() => {
            const b = document.getElementById("startButton");
            return !b || b.disabled === false || !b.offsetParent;
          }, { timeout: 8000 }).catch(() => {});
          let playButton = frame.locator("#startButton").first();
          if (await playButton.isVisible().catch(() => false)) {
            const clicked = await tapOrClick(page, playButton, mobile);
            if (clicked) record.notes.push("Pressed the emulator Play button.");
          }
          let started = await frame.waitForFunction(() => window.EJS_emulator?.started === true, null, { timeout: 14000 }).then(() => true).catch(() => false);
          if (!started) {
            playButton = frame.locator("#startButton").first();
            if (await playButton.isVisible().catch(() => false)) {
              await tapOrClick(page, playButton, mobile, true);
              record.notes.push("Pressed the emulator Play button again after it did not start.");
            }
            started = await frame.waitForFunction(() => window.EJS_emulator?.started === true, null, { timeout: 16000 }).then(() => true).catch(() => false);
          }
          if (started) {
            await frame.waitForFunction(() => {
              try { return Number(window.EJS_emulator?.gameManager?.getFrameNum?.() ?? -1) > 2; } catch { return false; }
            }, null, { timeout: 10000 }).catch(() => {});
          }
        }
      }
      await page.waitForTimeout(550);
      const area = await withTimeout(page.locator("#game-frame").boundingBox(), 1200, null);
      const areaBox = area && area.width > 20 && area.height > 20 ? area : null;
      const before = await snapshot(page, frame, bestIndex);
      await page.waitForTimeout(500);
      const idle = await snapshot(page, frame, bestIndex);
      const idleDelta = delta(before, idle);
      const observations = [];
      const recordSnap = snap => { if (snap) observations.push(snap); };

      // A visible Start / Play / New Game control is a real user action. Click it before pointer exploration.
      let startControlClicked = false, startControlDelta = null, startControlSnap = idle;
      const startControl = await findStartControl(frame);
      if (startControl) {
        const clicked = await tapOrClick(page, startControl, mobile, true);
        if (clicked) {
          startControlClicked = true;
          await page.waitForTimeout(500);
          startControlSnap = await snapshot(page, frame, bestIndex);
          recordSnap(startControlSnap);
          startControlDelta = delta(idle, startControlSnap);
          if (startControlDelta?.nonCanvasChanged || startControlDelta?.canvasChanged) record.notes.push("Clicked a visible Start/Play control.");
        }
      }
      const bestIdx2 = (await probeSurface(frame))?.bestCanvas ?? bestIndex;
      bestIndex = bestIdx2;

      const GRID = mobile
        ? [[0.5, 0.5], [0.42, 0.62], [0.3, 0.16], [0.5, 0.72]]
        : [[0.5, 0.5], [0.42, 0.62], [0.3, 0.16], [0.5, 0.72]];
      let pointerInteractive = false, pointerEvidence = "", pointerDelta = null, pointerSnap = startControlSnap;
      let clickOrder = GRID.slice();
      // A hover highlight shows a real menu item without risking a blind click on the wrong control.
      if (!mobile && !idleDelta.canvasChanged) {
        for (const point of GRID) {
          if (!(await pointerMove(page, frame, bestIndex, areaBox, point[0], point[1]))) continue;
          await page.waitForTimeout(170);
          const hoverSig = await captureSignature(frame, bestIndex);
          if (hoverSig && idle.sig && hoverSig !== idle.sig) {
            clickOrder = [point, ...GRID.filter(p => p !== point)];
            record.notes.push("Pointer hover changed the menu; clicked that position first.");
            break;
          }
        }
      }
      let idleStage = idle;
      for (const point of clickOrder.slice(0, 4)) {
        if (!(await pointerAction(page, frame, bestIndex, mobile, areaBox, point[0], point[1]))) continue;
        await page.waitForTimeout(520);
        const post = await snapshot(page, frame, bestIndex);
        recordSnap(post);
        const d = delta(idleStage, post);
        if (d.changed) {
          pointerDelta = d;
          pointerSnap = post;
          const canvasAttributable = d.canvasChanged && !idleStage.canvasChanged;
          pointerInteractive = Boolean(d.nonCanvasChanged || canvasAttributable);
          if (pointerInteractive) {
            pointerEvidence = d.nonCanvasChanged
              ? (mobile ? "Touch changed the game UI or state." : "Pointer input changed the game UI or state.")
              : "Pointer input changed a stable game canvas.";
            break;
          }
        }
        idleStage = post;
      }

      let postPointer = pointerSnap;
      let afterKeyboard = null, keyboardDelta = null, keyboardInteractive = false, keyboardStage = postPointer, idleKeysDelta = null;
      if (!mobile) {
        await withTimeout(page.evaluate(() => { try { document.querySelector("#game-frame")?.focus?.(); } catch {} }), 1000, null);
        await page.waitForTimeout(180);
        const preKeys = await snapshot(page, frame, bestIndex);
        recordSnap(preKeys);
        await page.waitForTimeout(420);
        const idleKeys = await snapshot(page, frame, bestIndex);
        recordSnap(idleKeys);
        idleKeysDelta = delta(preKeys, idleKeys);
        for (const key of ["Enter", "Space", "ArrowRight", "ArrowLeft"]) {
          try { await page.keyboard.press(key); } catch {}
          await page.waitForTimeout(240);
        }
        afterKeyboard = await snapshot(page, frame, bestIndex);
        recordSnap(afterKeyboard);
        keyboardDelta = delta(idleKeys, afterKeyboard);
        const keySnapshot = afterKeyboard;
        const cameraInfo = await canvasInfo(frame, bestIndex);
        const hasCanvas = cameraInfo.best >= 0;
        const stableKeyboardUi = keyboardDelta.buttonsChanged || keyboardDelta.sceneChanged || keyboardDelta.titleChanged
          || keyboardDelta.emuStarted || keyboardDelta.emuFramesAdvanced
          || (keyboardDelta.parentKeys || []).length > 0 || (keyboardDelta.frameStorage || []).length > 0;
        keyboardInteractive = Boolean(stableKeyboardUi
          || (keyboardDelta.canvasChanged && !idleKeysDelta.canvasChanged)
          || (!hasCanvas && keyboardDelta.textChanged && !idleKeysDelta.textChanged && !keyboardDelta.canvasChanged));
        if (keyboardInteractive) keyboardStage = keySnapshot;
      }
      if (process.env.TURBO_HEALTH_DEBUG === "1") {
        const slim = d => d ? { changed: d.changed, canvas: d.canvasChanged, nonCanvas: d.nonCanvasChanged, text: d.textChanged, scene: d.sceneChanged, buttons: d.buttonsChanged, emu: d.emuStarted, frames: d.emuFramesAdvanced, parentKeys: d.parentKeys, frameStorage: d.frameStorage } : null;
        console.error("DEBUG " + item.id, JSON.stringify({ idle: slim(idleDelta), idleKeys: slim(keyboardDelta ? idleKeysDelta : null), start: slim(startControlDelta), pointer: slim(pointerDelta), keyboard: slim(keyboardDelta) }));
      }
      const finalState = afterKeyboard || postPointer || observations[observations.length - 1] || idle;
      const emu = finalState.frameState?.emulator;
      const emuStarted = Boolean(emu?.started);
      const emuBeforeFrames = Number(before.frameState?.emulator?.frames ?? -1);
      const emuFramesAdvanced = Boolean(emu && Number(emu.frames) > Math.max(2, emuBeforeFrames + 2));
      const emulatorEvidence = emuStarted && (emuFramesAdvanced || pointerInteractive || keyboardInteractive)
        ? "EmulatorJS started" + (emu ? " and its frame count reached " + emu.frames : "") + " after Play."
        : "";
      const keyboardEvidence = keyboardInteractive
        ? (keyboardDelta.buttonsChanged || keyboardDelta.sceneChanged || keyboardDelta.titleChanged
          ? "Keyboard input changed the game UI or state."
          : "Keyboard input changed a stable game canvas.")
        : "";
      const startEvidence = startControlClicked && startControlDelta && (startControlDelta.nonCanvasChanged || startControlDelta.canvasChanged)
        ? "Clicked the visible Start/Play control; the start screen changed." : "";
      const evidence = [];
      if (emulatorEvidence) evidence.push(emulatorEvidence);
      if (startEvidence) evidence.push(startEvidence);
      if (pointerEvidence) evidence.push(pointerEvidence);
      if (keyboardEvidence) evidence.push(keyboardEvidence);
      const signalCount = [emulatorEvidence, startEvidence, pointerEvidence, keyboardEvidence].filter(Boolean).length;
      const gameplayStarted = launcherDismissed
        ? signalCount >= 2
        : Boolean(emulatorEvidence || startEvidence || pointerInteractive || keyboardInteractive);
      record.gameplayStarted = gameplayStarted;
      if (launcherDismissed && signalCount > 0 && signalCount < 2) record.inputEvidence = "A launcher countdown was skipped and one later screen change was seen, but gameplay was not confirmed.";
      else if (evidence.length) record.inputEvidence = evidence.join(" ");
      else if (idleDelta.changed) record.inputEvidence = "The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change.";
      else record.inputEvidence = "No input-driven change was detected after pointer/touch and keyboard probes.";
      if (mobile) record.keyboard = "untested";
      else if (keyboardInteractive) record.keyboard = "supported";
      else if (record.opened) record.keyboard = "not_detected";

      // Saves: measured writes, declared managed saves, or verified emulator save-state capability.
      const saveKeys = new Set();
      for (const snap of observations) {
        for (const key of snap.parent?.writes || []) if (saveKeyMatches(key) && !(before.parent.writes || []).includes(key)) saveKeys.add(key);
        for (const key of snap.parent?.storageKeys || []) if (saveKeyMatches(key) && !(before.parent.storageKeys || []).includes(key)) saveKeys.add(key);
        for (const key of snap.frameState?.storageKeys || []) if (!(before.frameState.storageKeys || []).includes(key)) saveKeys.add("frame:" + key);
        for (const key of [...(snap.frameStorage || []), ...(snap.parentKeys || [])]) if (saveKeyMatches(key)) saveKeys.add(key);
      }
      const emuSave = Boolean(emu?.hasSaveState && emuStarted);
      if (saveKeys.size || item.userFiles || emuSave) record.saves = "supported";
      else record.saves = "not_detected";
      if (item.userFiles) record.notes.push("Catalog declares managed save files for this game.");
      if (saveKeys.size) record.notes.push("Observed save storage write during the check.");
      if (emuSave) record.notes.push("EmulatorJS exposes save states after start.");
      if (record.saves !== "supported") record.notes.push("No save write was observed during this short check.");
      if (device === "desktop") {
        const fsButton = page.locator("#fullscreen-button").first();
        if (await fsButton.isVisible().catch(() => false)) {
          try {
            await fsButton.click({ timeout: 2500 });
            await page.waitForFunction(() => Boolean(document.fullscreenElement), null, { timeout: 2200 });
            record.fullscreen = "supported";
            await page.evaluate(() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }).catch(() => {});
            await page.waitForTimeout(200);
          } catch {
            record.fullscreen = "not_detected";
          }
        } else record.fullscreen = "not_detected";
      }
    }
  } catch (error) {
    record.notes.push("Audit error: " + String(error?.message || error).replace(/\s+/g, " ").slice(0, 220));
    if (record.startupMs == null && startupStart && record.opened) record.startupMs = Date.now() - startupStart;
  } finally {
    clearTimeout(watchdog);
    if (watchdogFired) record.notes.push("Game surface stopped responding; the check stopped after " + Math.round(watchdogMs / 1000) + " seconds.");
    try { await withTimeout(context.close(), 5000, null); } catch {}
  }
  record.durationMs = Date.now() - startedAt.getTime();
  record.pageErrors = [...new Set(pageErrors)].slice(0, 8);
  record.failedRequests = failedRequests.slice(0, 8);
  record.badResponses = badResponses.slice(0, 8);
  record.environmentNotices = [...new Set(envNotices)].slice(0, 6);
  record.downloadBytes = downloadResponses > 0 ? downloadBytes : null;
  record.downloadBytesComplete = downloadResponses > 0 && downloadMissingLength === 0;
  record.downloadResponses = downloadResponses;
  record.downloadMissingLength = downloadMissingLength;
  if (downloadResponses > 0 && downloadMissingLength > 0) record.notes.push("Some responses did not declare Content-Length, so the download size is a lower bound.");

  // Known issues are built only from measured evidence.
  const hitLimit = record.notes.some(note => /time limit|stopped responding/i.test(note));
  if (hitLimit && record.opened && !record.inputEvidence) record.inputEvidence = "The check hit its time limit before gameplay input probes finished.";
  const issues = [];
  if (record.unavailable) {
    issues.push(record.recoveryText ? "Game source unavailable: " + record.recoveryText : "The original game files are unavailable.");
  } else if (record.incompatible) {
    issues.push("Requires a browser or device feature not available in this test browser" + (record.recoveryText ? ": " + record.recoveryText.slice(0, 160) : "."));
  } else if (record.startupTimedOut) {
    issues.push("The game was still loading after " + Math.round(options.timeout / 1000) + " seconds.");
  } else if (!record.opened) {
    issues.push(record.recoveryText ? "Player showed a recovery message: " + record.recoveryText.slice(0, 180) : "The game did not open in the player during this check.");
  }
  if (record.opened && !record.correctGame) issues.push("The player title did not match the catalog title \"" + item.title + "\".");
  if (record.opened && !record.gameplayStarted) issues.push("Gameplay not confirmed: " + (record.inputEvidence || "input did not confirm gameplay."));
  if (hitLimit) issues.push("The browser check hit its time limit during later probes; some compatibility fields may be incomplete.");
  for (const error of record.pageErrors) issues.push("Page error: " + error.slice(0, 140));
  for (const bad of record.badResponses.slice(0, 3)) issues.push("HTTP " + bad.status + ": " + String(bad.url).slice(0, 90));
  for (const failed of record.failedRequests.slice(0, 3)) issues.push("Request failed: " + failed.url.split("/").pop().slice(0, 60) + " (" + failed.error + ")");
  if (!record.keyboard || record.keyboard === "untested") {
    if (device === "desktop" && record.opened && record.keyboard === "not_detected") {
      // A compatibility result, not necessarily a bug. Keep it in the field and evidence.
    }
  }
  record.knownIssues = [...new Set(issues)].slice(0, 10);
  return record;
}

async function main() {
  if (has("--help") || has("-h")) {
    console.log([
      "Usage: node tools/game-health-audit.cjs [options]",
      "  --site URL        TurboGames site (defaults to http://127.0.0.1:8002/)",
      "  --device TYPE     desktop or mobile (default desktop)",
      "  --ids LIST        Comma-separated catalog IDs, filename stems or titles",
      "  --category NAME   Filter the default selection by category",
      "  --engine NAME     Filter the default selection by engine",
      "  --retest          Include entries already checked on this device",
      "  --all             Include unavailable and externally launched entries",
      "  --skip N          Skip the first N entries after filtering",
      "  --limit N         Check N entries (default 8). Explicit IDs override the limit.",
      "  --timeout MS      Per-game timeout (default 30000, minimum 8000)",
      "  --cooldown MS     Delay between entries (default 1500)",
      "  --raw PATH        Output file (default reports/game-health-raw.json)",
      "  --build           Rebuild the dashboard after the batch",
      "  --dry-run, --list Show the selection without launching games or saving results"
    ].join("\n"));
    return;
  }
  const site = new URL(arg("--site", process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/"));
  const device = arg("--device", "desktop");
  if (!["desktop", "mobile"].includes(device)) throw new Error("--device must be desktop or mobile");
  const timeout = Math.max(8000, Number(arg("--timeout", 30000)));
  const cooldown = Math.max(0, Number(arg("--cooldown", 1500)));
  const limit = Math.max(1, Number(arg("--limit", 8)));
  const skip = Math.max(0, Number(arg("--skip", 0)));
  const rawPath = path.resolve(arg("--raw", path.join(ROOT, "reports/game-health-raw.json")));
  const items = core.loadCatalog(ROOT);
  const engines = core.buildEngineMap(ROOT, items);
  let raw = { schema: 1, runs: {}, batches: [] };
  try { raw = JSON.parse(fs.readFileSync(rawPath, "utf8")); raw.runs = raw.runs || {}; raw.batches = raw.batches || []; } catch {}
  const idsArg = arg("--ids", "");
  let selected = [];
  if (idsArg) {
    for (const token of idsArg.split(",").map(t => t.trim()).filter(Boolean)) {
      const item = resolveItem(items, token);
      if (!item) { console.error("Unknown catalog id: " + token); process.exitCode = 2; continue; }
      if (!selected.some(s => s.id === item.id)) selected.push(item);
    }
  } else {
    let pool = items.filter(item => {
      if (!has("--retest") && raw.runs[item.id]?.[device]) return false;
      if (!has("--all") && (item.launchMode === "official" || item.externalUrl || item.sourceStatus === "unavailable")) return false;
      return true;
    });
    const engine = arg("--engine", "");
    if (engine) pool = pool.filter(item => (engines[item.id] || "").toLowerCase().includes(engine.toLowerCase()));
    const category = arg("--category", "");
    if (category) pool = pool.filter(item => item.category === category);
    pool.sort((a, b) => {
      const ea = engines[a.id] || "", eb = engines[b.id] || "";
      const ia = core.ENGINE_ORDER.indexOf(ea), ib = core.ENGINE_ORDER.indexOf(eb);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.title.localeCompare(b.title);
    });
    selected = pool.slice(skip, skip + limit);
  }
  if (has("--dry-run") || has("--list")) {
    for (const item of selected) console.log(item.id + "\t" + item.title + "\t" + (engines[item.id] || "") + "\t" + (raw.runs[item.id]?.[device] ? "already tested" : "untested"));
    console.log("Selected " + selected.length + " entries for " + device + " checks.");
    return;
  }
  if (!selected.length) { console.log("No entries selected."); return; }
  const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || process.env.TURBO_CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  const batch = { startedAt: new Date().toISOString(), device, site: site.origin, timeout, ids: selected.map(s => s.id), results: [] };
  let failedCount = 0;
  try {
    for (let index = 0; index < selected.length; index++) {
      const item = selected[index];
      const label = `[${index + 1}/${selected.length}] ${item.title} (${engines[item.id] || ""})`;
      const record = await auditGame(browser, item, { site, device, timeout, engines });
      raw.runs[item.id] = { ...(raw.runs[item.id] || {}), [device]: record };
      raw.updatedAt = new Date().toISOString();
      batch.results.push({ id: record.id, opened: record.opened, gameplayStarted: record.gameplayStarted, issues: record.knownIssues.length, durationMs: record.durationMs });
      if (record.unavailable || record.incompatible) failedCount++;
      else if (!record.gameplayStarted) failedCount++;
      fs.mkdirSync(path.dirname(rawPath), { recursive: true });
      const tmp = rawPath + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(raw, null, 2) + "\n");
      fs.renameSync(tmp, rawPath);
      console.log(label + " => opened=" + record.opened + " gameplay=" + record.gameplayStarted + " startup=" + record.startupMs + "ms issues=" + record.knownIssues.length + " duration=" + record.durationMs + "ms" + (record.knownIssues[0] ? " | " + record.knownIssues[0].slice(0, 100) : ""));
      if (index < selected.length - 1 && cooldown) await new Promise(r => setTimeout(r, cooldown));
    }
  } finally {
    await browser.close();
  }
  batch.finishedAt = new Date().toISOString();
  raw.batches.push(batch);
  if (raw.batches.length > 100) raw.batches = raw.batches.slice(-100);
  raw.updatedAt = new Date().toISOString();
  fs.writeFileSync(rawPath, JSON.stringify(raw, null, 2) + "\n");
  if (has("--build")) {
    const { build } = require("./build-health.cjs");
    const result = build({ root: ROOT, raw: rawPath });
    const s = result.report.summary;
    console.log("Built report: " + s.tested + " tested of " + s.entries + " entries; statuses " + JSON.stringify(s.statuses));
  }
  console.log("Batch complete. " + failedCount + " need attention out of " + selected.length + ". Raw: " + path.relative(ROOT, rawPath));
}

if (require.main === module) {
  main().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; });
}
module.exports = { auditGame, resolveItem, classifyRecovery, delta };
