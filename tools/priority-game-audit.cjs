// Real-browser audit for selected catalog games. Records load state, errors,
// failed requests, and screenshots before/after real input. No network or game
// requests are mocked.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const outDir = process.env.TURBO_AUDIT_DIR || "/tmp/priority-audit";
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
fs.mkdirSync(outDir, { recursive: true });

const games = [
  ["clfnfaethos", "Friday Night Funkin': Aethos (FNF)"],
  ["clfridaynightfunkin", "Friday Night Funkin"],
  ["cldeadplate", "Dead Plate"],
  ["clcoldfront", "Cold Front"],
  ["clhumanexpenditureprogram", "Human Expenditure Program"],
  ["clsaihatestation", "Saihate Station"],
  ["cleaglercraftlite", "Eaglercraft Lite"],
  ["cleaglercraft262", "Eaglercraft 26.2"],
];

async function frameState(page) {
  const frameEl = await page.locator("#game-frame").elementHandle().catch(() => null);
  if (!frameEl) return { recovery: await page.locator("#player-recovery:visible").count() > 0, text: await page.locator("#game-dialog").innerText().catch(() => "") };
  const frame = await frameEl.contentFrame();
  if (!frame) return { frame: null };
  return frame.evaluate(() => {
    const canvases = [...document.querySelectorAll("canvas")];
    const rects = canvases.map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const data = [];
    for (const c of canvases.slice(0, 3)) {
      try {
        const ctx = c.getContext("2d");
        if (!ctx || !c.width || !c.height) { data.push(null); continue; }
        const p = ctx.getImageData(0, 0, Math.min(c.width, 96), Math.min(c.height, 64)).data;
        let nonBlack = 0, sum = 0;
        for (let i = 0; i < p.length; i += 4) { if (p[i] + p[i + 1] + p[i + 2] > 45) nonBlack++; sum += p[i] + p[i + 1] + p[i + 2]; }
        data.push({ nonBlack, pixels: p.length / 4, avg: Math.round(sum / (p.length / 4)) });
      } catch (e) { data.push({ error: String(e.message || e).slice(0, 80) }); }
    }
    return {
      title: document.title,
      text: (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 400),
      canvases: canvases.length,
      rects,
      canvasStats: data,
      scripts: document.scripts.length,
      iframes: document.querySelectorAll("iframe").length,
      scene: typeof SceneManager !== "undefined" && SceneManager._scene ? SceneManager._scene.constructor.name : undefined,
      playerCompat: typeof window.__turboCompat !== "undefined" ? true : undefined,
    };
  }).catch(e => ({ error: String(e.message || e).slice(0, 120) }));
}

async function audit(browser, [slug, name]) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 810 }, reducedMotion: "reduce" });
  const errors = [];
  const failed = [];
  const badResponses = [];
  page.on("pageerror", e => errors.push(e.message.slice(0, 220)));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 220)); });
  page.on("requestfailed", r => failed.push(r.url().slice(0, 180) + " :: " + (r.failure()?.errorText || "")));
  page.on("response", r => { if (r.status() >= 400) badResponses.push(r.status() + " " + r.url().slice(0, 180)); });
  const url = new URL(site);
  url.searchParams.set("play", `library-source/html5-games/${slug}.html`);
  const record = { slug, name, url: url.href, startedAt: new Date().toISOString() };
  try {
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await page.locator("#game-dialog[open]").waitFor({ timeout: 15000 });
    const loadStart = Date.now();
    await page.locator("#player-loading").waitFor({ state: "hidden", timeout: 60000 }).catch(() => {});
    record.loadMs = Date.now() - loadStart;
    await page.waitForTimeout(9000);
    record.recoveryVisible = await page.locator("#player-recovery").isVisible().catch(() => false);
    record.recoveryText = record.recoveryVisible ? (await page.locator("#game-dialog").innerText().catch(() => "")).slice(0, 300) : "";
    record.load = await frameState(page);
    await page.screenshot({ path: path.join(outDir, `${slug}-1-load.png`) });

    // Real input: focus the frame, press Enter, click the middle of the frame.
    const frameLoc = page.frameLocator("#game-frame");
    const canvas = frameLoc.locator("canvas").first();
    if (await canvas.count()) {
      const box = await canvas.boundingBox();
      if (box) { await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(600); }
    }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(3500);
    record.afterEnter = await frameState(page);
    await page.screenshot({ path: path.join(outDir, `${slug}-2-enter.png`) });

    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(1500);
    record.afterMove = await frameState(page);
    await page.screenshot({ path: path.join(outDir, `${slug}-3-move.png`) });
    record.loadingStillVisible = await page.locator("#player-loading").isVisible().catch(() => false);
  } catch (e) {
    record.auditError = String(e.message || e).slice(0, 400);
    await page.screenshot({ path: path.join(outDir, `${slug}-failure.png`) }).catch(() => {});
  }
  record.errors = [...new Set(errors)].slice(0, 20);
  record.failed = [...new Set(failed)].slice(0, 20);
  record.badResponses = [...new Set(badResponses)].slice(0, 20);
  record.finishedAt = new Date().toISOString();
  await page.close();
  return record;
}

(async () => {
  const requested = process.argv.slice(2);
  const selected = requested.length ? games.filter(([s]) => requested.includes(s)) : games;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || process.env.TURBO_CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  const results = [];
  try {
    for (const g of selected) {
      console.log("START", g[0]);
      const r = await audit(browser, g);
      results.push(r);
      console.log("DONE", g[0], JSON.stringify({ auditError: r.auditError, recovery: r.recoveryVisible, loadMs: r.loadMs, load: r.load?.scene || r.load?.title, errors: r.errors?.length, failed: r.failed?.length, bad: r.badResponses?.length }));
      fs.writeFileSync(path.join(outDir, "audit.json"), JSON.stringify(results, null, 2));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
