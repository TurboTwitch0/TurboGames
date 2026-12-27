/* Real-browser check for health.html and homepage isolation.
   Run with the local server on port 8002 or set TURBO_TEST_URL. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const catalogContext = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8"), catalogContext);
const catalogLabel = catalogContext.window.TURBO_CATALOG.length.toLocaleString("en-US").replace(/,/g, "\\,");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || process.env.TURBO_CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  const failures = [];
  const check = async (name, fn) => {
    try { await fn(); console.log("PASS", name); }
    catch (error) { failures.push(name + ": " + error.message); console.error("FAIL", name, "-", error.message); }
  };
  try {
    await check("homepage link and no health asset requests", async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
      const page = await context.newPage();
      const requests = [];
      page.on("request", request => requests.push(request.url()));
      await page.goto(site.href, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1200);
      assert.ok(await page.locator('footer a[href="health.html"]').count() > 0, "footer link missing");
      assert.equal(await page.locator('script[src*="game-health-data.js"], script[src*="health.js"], link[href*="health.css"]').count(), 0, "homepage loads health assets");
      assert.equal(requests.some(url => /game-health-data\.js|health\.js|health\.css/.test(url)), false, "homepage requested a health asset");
      const upgrade = fs.readFileSync(path.join(ROOT, "upgrade.js"), "utf8");
      assert.match(upgrade, /title: "Game Health"/);
      assert.match(upgrade, /location\.href = "health\.html"/);
      await context.close();
    });

    const context = await browser.newContext({ viewport: { width: 1280, height: 920 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error" && !/favicon/.test(message.text())) errors.push(message.text()); });
    await page.goto(new URL("health.html", site.href).href, { waitUntil: "networkidle" });
    await page.waitForSelector(".health-card");

    await check("summary, definitions and status counts come from generated data", async () => {
      const data = await page.evaluate(() => window.TURBO_GAME_HEALTH);
      assert.ok(data && data.entries.length >= 3100, "health data not loaded");
      assert.equal(data.entries.length, data.summary.entries);
      assert.equal(Object.values(data.summary.statuses).reduce((a, b) => a + b, 0), data.entries.length);
      const cards = await page.locator(".health-stat").evaluateAll(els => els.map(el => ({ status: el.dataset.status, count: el.querySelector("strong").textContent.trim() })));
      assert.equal(cards.length, 6);
      for (const card of cards) assert.equal(Number(card.count.replace(/,/g, "")), data.summary.statuses[card.status], "summary count mismatch for " + card.status);
      assert.match(await page.locator("#health-results-count").innerText(), new RegExp("Showing 24 of " + catalogLabel + " entries"));
      assert.equal(await page.locator(".health-card").count(), 24);
      assert.equal(await page.locator(".health-def").count(), 6);
      assert.ok(await page.locator(".health-guide").count() >= 8, "troubleshooting guides missing");
      assert.ok(await page.locator(".health-method-item").count() >= 6, "method items missing");
      assert.equal((await page.locator(".health-card-facts b").first().innerText()).toLowerCase(), "engine");
      const firstCard = await page.locator(".health-card").first().innerText();
      assert.match(firstCard, /Working/i);
      assert.match(firstCard, /Last verified/i);
      assert.match(firstCard, /Startup/i);
      assert.match(firstCard, /Download size/i);
      assert.match(firstCard, /Keyboard/i);
      assert.match(firstCard, /Mobile/i);
      assert.match(firstCard, /Controller/i);
      assert.match(firstCard, /Saves/i);
      assert.match(firstCard, /Fullscreen/i);
    });

    await check("status, engine, compatibility and known-issue filters", async () => {
      const data = await page.evaluate(() => window.TURBO_GAME_HEALTH);
      await page.locator('.health-stat[data-status="working"]').click();
      await page.waitForTimeout(150);
      assert.equal(await page.locator("#health-status").inputValue(), "working");
      const workingCount = data.summary.statuses.working;
      assert.ok(await page.locator(".health-card").count() <= Math.max(24, workingCount));
      const statuses = await page.locator(".health-card").evaluateAll(els => els.map(el => el.dataset.status));
      assert.ok(statuses.every(s => s === "working"));
      assert.ok(page.url().includes("status=working"));
      await page.locator('.health-stat[data-status="working"]').click();
      await page.waitForTimeout(100);
      assert.equal(await page.locator("#health-status").inputValue(), "");
      // Engine filter through the real select.
      const engine = data.entries.find(e => e.tested && e.engine && e.engine !== "untested")?.engine;
      if (engine) {
        await page.selectOption("#health-engine", engine);
        await page.waitForTimeout(150);
        const engines = await page.locator(".health-card").evaluateAll(els => els.map(el => el.querySelector(".health-card-facts span").textContent.replace(/^Engine/, "")));
        assert.ok(engines.length > 0 && engines.every(v => v === engine), "engine filter mismatch");
        await page.selectOption("#health-engine", "");
      }
      // Compatibility filter via URL state.
      await page.goto(new URL("health.html?keyboard=supported", site.href).href, { waitUntil: "networkidle" });
      await page.waitForSelector("#health-results-count");
      const supported = data.entries.filter(e => e.keyboard === "supported");
      const badges = await page.locator(".health-card").evaluateAll(els => els.map(el => el.querySelector('.health-compat-item b')?.parentElement?.dataset.value));
      assert.ok(badges.every(v => v === "supported"), "keyboard filter mismatch");
      assert.match(await page.locator("#health-results-count").innerText(), new RegExp("matching (entry|entries)"));
      assert.equal(supported.length > 0 ? await page.locator(".health-card").count() > 0 : await page.locator("#health-empty").isVisible(), true);
      // Known issues filter.
      await page.goto(new URL("health.html", site.href).href, { waitUntil: "networkidle" });
      await page.waitForSelector(".health-card");
      await page.locator(".health-check").click();
      await page.waitForTimeout(150);
      assert.equal(await page.locator("#health-issues").isChecked(), true);
      const withIssues = data.entries.filter(e => e.knownIssues.length > 0).length;
      const issueCards = await page.locator(".health-card-issues").count();
      assert.equal(issueCards, Math.min(24, withIssues));
      assert.ok(issueCards > 0, "expected measured known issues in the first page");
      await page.locator(".health-check").click();
      await page.waitForTimeout(100);
      assert.equal(await page.locator("#health-issues").isChecked(), false);
    });

    await check("search, load more, reset and URL state", async () => {
      await page.fill("#health-query", "orbit-breaker");
      await page.waitForTimeout(220);
      assert.equal(await page.locator(".health-card").count(), 1);
      assert.match(await page.locator(".health-card h3").innerText(), /Orbit Breaker/);
      assert.ok(page.url().includes("q=orbit-breaker"));
      await page.click("#health-reset");
      await page.waitForTimeout(150);
      assert.equal(await page.locator(".health-card").count(), 24);
      await page.click("#health-more");
      await page.waitForTimeout(150);
      assert.equal(await page.locator(".health-card").count(), 48);
      assert.match(await page.locator("#health-results-count").innerText(), new RegExp("Showing 48 of " + catalogLabel + " entries"));
      await page.goto(new URL("health.html?status=slow_loading&sort=startup", site.href).href, { waitUntil: "networkidle" });
      await page.waitForSelector("#health-results-count");
      assert.equal(await page.locator("#health-status").inputValue(), "slow_loading");
      assert.equal(await page.locator("#health-sort").inputValue(), "startup");
      const cards = await page.locator(".health-card").evaluateAll(els => els.map(el => el.dataset.status));
      assert.ok(cards.every(s => s === "slow_loading"));
    });

    await check("detail dialog shows every required field, known issues and troubleshooting", async () => {
      await page.goto(new URL("health.html?game=orbit-breaker", site.href).href, { waitUntil: "networkidle" });
      await page.waitForSelector("#health-dialog[open]");
      const text = (await page.locator("#health-dialog").innerText()).toLowerCase();
      for (const label of ["Engine", "Verified gameplay status", "Last verified", "Startup time", "Download size", "Correct game opened", "Gameplay started", "Keyboard", "Mobile", "Controller", "Save support", "Fullscreen", "Known issues", "Troubleshooting steps"]) {
        assert.ok(text.includes(label.toLowerCase()), "detail dialog missing " + label);
      }
      assert.match(text, /orbit-breaker/);
      assert.ok(await page.locator(".health-steps li").count() >= 3, "troubleshooting steps missing");
      assert.ok(await page.locator('.health-primary-link[href*="?play="]').count() === 1, "open game link missing");
      await page.click("#health-dialog-close");
      await page.waitForTimeout(150);
      assert.equal(await page.locator("#health-dialog").evaluate(el => el.open), false);
      assert.equal(page.url().includes("game="), false);
      // Open from a card.
      await page.goto(new URL("health.html", site.href).href, { waitUntil: "networkidle" });
      await page.waitForSelector(".health-card");
      await page.locator(".health-detail-button").first().click();
      await page.waitForSelector("#health-dialog[open]");
      assert.ok(page.url().includes("game="));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      assert.equal(await page.locator("#health-dialog").evaluate(el => el.open), false);
    });

    await check("no dashboard console errors", async () => {
      assert.deepEqual([...new Set(errors)], []);
    });

    await check("mobile layout has no horizontal overflow and detail is usable", async () => {
      const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const mp = await mobile.newPage();
      const mobErrors = [];
      mp.on("pageerror", e => mobErrors.push(e.message));
      await mp.goto(new URL("health.html", site.href).href, { waitUntil: "networkidle" });
      await mp.waitForSelector(".health-card");
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, "horizontal overflow " + overflow + "px");
      assert.ok(await mp.locator(".health-stat").count() === 6);
      const firstDetail = mp.locator(".health-detail-button").first();
      await firstDetail.scrollIntoViewIfNeeded();
      await firstDetail.tap();
      await mp.waitForSelector("#health-dialog[open]");
      const box = await mp.locator("#health-dialog").boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 390 + 1, "dialog wider than viewport");
      assert.equal(await mp.locator("#health-dialog-close").isVisible(), true);
      await mp.locator("#health-dialog-close").tap();
      await mp.waitForTimeout(150);
      assert.equal(await mp.locator("#health-dialog").evaluate(el => el.open), false);
      assert.deepEqual(mobErrors, []);
      if (process.env.TURBO_HEALTH_SCREENSHOT) await mp.screenshot({ path: process.env.TURBO_HEALTH_SCREENSHOT, fullPage: false });
      await mobile.close();
    });

    if (process.env.TURBO_HEALTH_SCREENSHOT_DESKTOP) await page.screenshot({ path: process.env.TURBO_HEALTH_SCREENSHOT_DESKTOP, fullPage: false });
    await context.close();
  } finally {
    await browser.close();
  }
  assert.deepEqual(failures, [], failures.join("\n"));
  console.log("Passed Game Health dashboard checks");
})().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; });
