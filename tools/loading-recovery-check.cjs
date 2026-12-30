/* Controlled and real browser checks for loading stages, real sizes, Cancel,
   per-file Retry, offline recovery, rate limits, corrupt files, connection-aware
   downloading, Retry-After, a real Godot Cancel/Retry, the Leaf Blower part 3
   retry, and a custom fetch-based multipart launcher. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "Retry-After, Content-Length, Content-Range, Content-Type",
  "cache-control": "no-store"
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const FIXTURE = "?play=library-source/emulated/n64/clfzerox.html";

function launchOptions() {
  return {
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  };
}

const disableServiceWorker = () => {
  if (window !== window.top) return;
  try {
    if (navigator.serviceWorker) {
      Object.defineProperty(navigator.serviceWorker, "register", {
        configurable: true, value: () => Promise.reject(new Error("Service worker disabled in test"))
      });
    }
  } catch {}
};

// The tiny fixture cannot start an emulator. Stop before loader.js so the
// real hand-off and the assembled File can be checked without executing it.
const captureEmulatorHandoff = () => {
  const append = HTMLBodyElement.prototype.appendChild;
  HTMLBodyElement.prototype.appendChild = function (node) {
    if (node && node.tagName === "SCRIPT" && node.src === window.EJS_pathtodata + "loader.js") {
      window.handedOff = true;
      return node;
    }
    return append.call(this, node);
  };
};

const payloads = [Buffer.alloc(1024, 65), Buffer.alloc(2048, 66), Buffer.alloc(300, 67)];
async function fulfillPart(route, index) {
  const body = payloads[index];
  return route.fulfill({
    status: 200,
    headers: { ...CORS, "content-type": "application/octet-stream", "content-length": String(body.length) },
    body
  });
}
function partIndex(url) {
  const match = new URL(url).pathname.match(/\.part([123])$/);
  return match ? Number(match[1]) - 1 : -1;
}
async function assembledBytes(frame) {
  return frame.evaluate(async () => {
    const url = window.EJS_gameUrl;
    if (!url) return null;
    const buffer = await (await fetch(url)).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    return [buffer.byteLength, bytes[0], bytes[1023], bytes[1024], bytes[3071], bytes[3072]].join(":");
  });
}

async function openFixture(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.addInitScript(disableServiceWorker);
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(captureEmulatorHandoff);
  if (options.init) await page.addInitScript(options.init);
  await page.route(/\.part[123]$/, options.route);
  await page.goto(new URL(FIXTURE, site).href, { waitUntil: "domcontentloaded" });
  const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
  return { context, page, errors, frame };
}
const row = (frame, index) => frame.locator(`.emulator-download [data-file-index="${index}"]`);

async function offlineAndSizes(browser) {
  const calls = [0, 0, 0];
  const { context, page, errors, frame } = await openFixture(browser, {
    route: async route => {
      const index = partIndex(route.request().url());
      calls[index]++;
      if (index === 1 && calls[index] === 1) {
        // Keep the retry state visible long enough to take Chromium offline
        // even on slow software renderers. Only the fixture sets this delay.
        return route.fulfill({
          status: 503, headers: { ...CORS, "retry-after": "3", "content-type": "text/plain" }, body: "Please retry"
        });
      }
      return fulfillPart(route, index);
    }
  });
  try {
    await row(frame, 1).locator(".emulator-file-state").filter({ hasText: /Retrying in/ }).waitFor();
    await context.setOffline(true);
    await row(frame, 1).locator(".emulator-file-state").filter({ hasText: "Waiting for internet" }).waitFor();
    await row(frame, 0).filter({ hasText: "Done · 1.0 KB" }).waitFor();
    await row(frame, 2).filter({ hasText: "Done · 300 B" }).waitFor();
    await frame.locator(".emulator-download #loading-progress").filter({ hasText: "Loading 2 of 3 files" }).waitFor();
    assert.equal(await frame.locator(".emulator-download progress").getAttribute("aria-valuetext"), "2 of 3 files ready");
    const before = calls[1];
    await page.waitForTimeout(700);
    assert.equal(calls[1], before, "No requests must be sent while the browser is offline");
    assert.equal(await row(frame, 1).locator(".emulator-file-state").innerText(), "Waiting for internet");
    await context.setOffline(false);
    await frame.waitForFunction(() => window.handedOff === true && Boolean(window.EJS_gameUrl), null, { timeout: 15000 });
    assert.equal(await assembledBytes(frame), "3372:65:65:66:66:67");
    assert.deepEqual(calls, [1, 2, 1]);
    assert.equal(await frame.locator(".emulator-download").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS emulator panel shows real file sizes, waits offline without requests, and resumes on reconnect");
  } finally { await context.close(); }
}

async function cancelAndPerFileRetry(browser) {
  let phase = "cancel";
  const calls = [0, 0, 0];
  let releaseHeld;
  const held = new Promise(resolve => { releaseHeld = resolve; });
  const { context, page, errors, frame } = await openFixture(browser, {
    route: async route => {
      const index = partIndex(route.request().url());
      calls[index]++;
      if (index === 1 && phase === "cancel" && calls[index] === 1) {
        await held;
        return fulfillPart(route, 1).catch(() => {});
      }
      if (index === 1 && phase === "fail" && calls[index] <= 5) {
        return route.fulfill({
          status: 503, headers: { ...CORS, "content-type": "text/plain" }, body: "Please retry"
        });
      }
      return fulfillPart(route, index);
    }
  });
  try {
    await row(frame, 0).filter({ hasText: /Done · 1\.0 KB/ }).waitFor();
    await row(frame, 2).filter({ hasText: /Done · 300 B/ }).waitFor();
    await row(frame, 1).locator(".emulator-file-state").filter({ hasText: /Connecting|Downloading|Starting/ }).waitFor();
    const cancel = frame.locator(".emulator-download .emulator-cancel");
    await cancel.click();
    await frame.locator(".emulator-download #loading-progress").filter({ hasText: "Download cancelled" }).waitFor();
    assert.match(await frame.locator(".emulator-download").innerText(), /2 of 3 files ready/);
    assert.equal(await row(frame, 0).locator(".emulator-file-state").innerText(), "Done · 1.0 KB");
    assert.equal(await row(frame, 2).locator(".emulator-file-state").innerText(), "Done · 300 B");
    assert.equal(await row(frame, 1).locator(".emulator-file-retry").isVisible(), true);
    assert.equal(await frame.locator(".emulator-download").getByRole("button", { name: "Retry download" }).isVisible(), true);
    assert.deepEqual(calls, [1, 1, 1]);
    const heldBefore = calls[1];
    await page.waitForTimeout(500);
    assert.equal(calls[1], heldBefore, "Cancel must stop requests");
    releaseHeld();

    phase = "fail";
    await frame.locator(".emulator-download").getByRole("button", { name: "Retry download" }).click();
    await frame.locator(".emulator-download #loading-progress").filter({ hasText: "Download interrupted" }).waitFor();
    assert.deepEqual(calls, [1, 5, 1], "Retry must keep finished parts and make four bounded attempts");
    assert.match(await row(frame, 1).innerText(), /503|server|temporarily|busy/i);
    assert.equal(await row(frame, 1).locator(".emulator-file-retry").isVisible(), true);
    assert.equal(await row(frame, 0).locator(".emulator-file-state").innerText(), "Done · 1.0 KB");
    assert.equal(await row(frame, 2).locator(".emulator-file-state").innerText(), "Done · 300 B");

    phase = "valid";
    await row(frame, 1).locator(".emulator-file-retry").click();
    await frame.waitForFunction(() => window.handedOff === true && Boolean(window.EJS_gameUrl), null, { timeout: 15000 });
    assert.deepEqual(calls, [1, 6, 1], "The row Retry button must request only its failed file");
    assert.equal(await assembledBytes(frame), "3372:65:65:66:66:67");
    assert.equal(await frame.locator(".emulator-download").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS Cancel keeps completed parts; global Retry retries only missing parts; row Retry fetches one file");
  } finally {
    releaseHeld();
    await context.close();
  }
}

async function corruptHtmlIsBoundedAndVisible(browser) {
  let html = true;
  const calls = [0, 0, 0];
  const { context, page, errors, frame } = await openFixture(browser, {
    route: async route => {
      const index = partIndex(route.request().url());
      calls[index]++;
      if (index === 0 && html) {
        return route.fulfill({
          status: 200,
          headers: { ...CORS, "content-type": "text/html", "content-length": "55" },
          body: "<!doctype html><html><body>Service temporarily blocked</body></html>"
        });
      }
      return fulfillPart(route, index);
    }
  });
  try {
    await frame.locator(".emulator-download #loading-progress").filter({ hasText: "Download interrupted" }).waitFor();
    assert.deepEqual(calls, [4, 1, 1], "A corrupt response must stop after four bounded attempts");
    assert.match(await row(frame, 0).innerText(), /web page instead of a game file/i);
    assert.equal(await row(frame, 0).locator(".emulator-file-retry").isVisible(), true);
    assert.equal(await frame.evaluate(() => Boolean(window.handedOff || window.EJS_gameUrl)), false,
      "A corrupt file must not be handed to the emulator");
    html = false;
    await frame.locator(".emulator-download").getByRole("button", { name: "Retry download" }).click();
    await frame.waitForFunction(() => window.handedOff === true && Boolean(window.EJS_gameUrl), null, { timeout: 15000 });
    assert.deepEqual(calls, [5, 1, 1]);
    assert.equal(await assembledBytes(frame), "3372:65:65:66:66:67");
    assert.deepEqual(errors, []);
    console.log("PASS HTML error page detected as a corrupt download, reported, and replaced after Retry download");
  } finally { await context.close(); }
}

async function rateLimitRespected(browser) {
  const calls = [0, 0, 0];
  const times = [];
  let retryText = "";
  const { context, page, errors, frame } = await openFixture(browser, {
    route: async route => {
      const index = partIndex(route.request().url());
      calls[index]++;
      if (index === 1) {
        times.push(Date.now());
        if (calls[index] === 1) {
          return route.fulfill({
            status: 429,
            headers: { ...CORS, "retry-after": "1", "content-type": "text/plain" },
            body: "Too many requests"
          });
        }
      }
      return fulfillPart(route, index);
    }
  });
  try {
    const status = row(frame, 1).locator(".emulator-file-state");
    await status.filter({ hasText: /Retrying in/ }).waitFor();
    retryText = await status.innerText();
    assert.match(retryText, /Retrying in 1 s/);
    await frame.waitForFunction(() => window.handedOff === true && Boolean(window.EJS_gameUrl), null, { timeout: 15000 });
    assert.equal(calls[1], 2);
    assert.ok(times[1] - times[0] >= 950, "Retry-After 1 second must be respected, got " + (times[1] - times[0]) + " ms");
    assert.equal(await assembledBytes(frame), "3372:65:65:66:66:67");
    assert.deepEqual(calls, [1, 2, 1]);
    assert.deepEqual(errors, []);
    console.log("PASS HTTP 429 Retry-After shows 'Retrying in 1 s' and waits", times[1] - times[0], "ms before retrying");
  } finally { await context.close(); }
}

async function connectionAwareAndMissingFile(browser) {
  const calls = [0, 0, 0];
  let active = 0;
  let maxActive = 0;
  let missing = true;
  const { context, page, errors, frame } = await openFixture(browser, {
    init: () => {
      try {
        Object.defineProperty(navigator, "connection", {
          configurable: true, get: () => ({ saveData: true, effectiveType: "2g" })
        });
      } catch {}
    },
    route: async route => {
      const index = partIndex(route.request().url());
      calls[index]++;
      active++;
      maxActive = Math.max(maxActive, active);
      try {
        await sleep(120);
        if (index === 2 && missing) {
          return await route.fulfill({
            status: 404, headers: { ...CORS, "content-type": "text/plain" }, body: "Missing file"
          });
        }
        return await fulfillPart(route, index);
      } finally { active--; }
    }
  });
  try {
    await frame.locator(".emulator-download #loading-progress").filter({ hasText: "Download interrupted" }).waitFor();
    assert.deepEqual(calls, [1, 1, 1], "404 must not be retried automatically");
    assert.equal(maxActive, 1, "Data saver / 2G connection must download one file at a time");
    assert.match(await row(frame, 2).innerText(), /404/);
    assert.equal(await row(frame, 2).locator(".emulator-file-retry").isVisible(), true);
    assert.equal(await row(frame, 0).locator(".emulator-file-state").innerText(), "Done · 1.0 KB");
    assert.equal(await row(frame, 1).locator(".emulator-file-state").innerText(), "Done · 2.0 KB");
    assert.match(await frame.locator(".emulator-download").innerText(), /2 of 3 files ready/);
    assert.equal(await frame.evaluate(() => Boolean(window.handedOff || window.EJS_gameUrl)), false);
    missing = false;
    await row(frame, 2).locator(".emulator-file-retry").click();
    await frame.waitForFunction(() => window.handedOff === true && Boolean(window.EJS_gameUrl), null, { timeout: 15000 });
    assert.deepEqual(calls, [1, 1, 2]);
    assert.equal(maxActive, 1);
    assert.equal(await assembledBytes(frame), "3372:65:65:66:66:67");
    assert.deepEqual(errors, []);
    console.log("PASS 2G/data-saver uses one connection; 404 surfaces with per-file Retry and recovers on request");
  } finally { await context.close(); }
}

async function godotPanelCancelRetry(browser) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 810 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  const requests = new Map();
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/\.(pck|wasm)(\.br)?\.part\d+$/.test(path)) {
      requests.set(path, (requests.get(path) || 0) + 1);
    }
  });
  let part2Calls = 0;
  let releaseHeld;
  const held = new Promise(resolve => { releaseHeld = resolve; });
  await page.route(/\/index\.pck\.part2$/, async route => {
    part2Calls++;
    if (part2Calls === 1) await held;
    try { await route.continue(); } catch {}
  });
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/clcrazychicken3D.html");
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    assert.ok(response.ok(), "Site HTTP " + response.status());
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    const panel = frame.locator("#turbo-godot-download");
    await panel.waitFor({ state: "visible" });
    assert.match(await panel.innerText(), /Downloading game files/);
    assert.equal(await panel.locator("li").count(), 5);
    await panel.filter({ hasText: "4 of 5 files ready" }).waitFor();
    const stage = await panel.locator("p").first().innerText();
    assert.match(stage, /4 of 5 files ready · [\d.]+ (MB|KB)( of [\d.]+ (MB|KB))?/);
    assert.doesNotMatch(stage, / of 0 /, "Unknown total sizes must not be shown as zero");
    assert.match(await panel.innerText(), /Done · [\d.]+ (MB|KB)/);
    const cancel = panel.locator("[data-turbo-cancel]");
    assert.equal(await cancel.isVisible(), true);
    await cancel.click();
    await panel.filter({ hasText: "Download cancelled" }).waitFor();
    assert.match(await panel.locator("p").first().innerText(), /4 of 5 files ready/);
    const retry = panel.getByRole("button", { name: /Retry failed files/ });
    await retry.waitFor({ state: "visible" });
    assert.equal(part2Calls, 1);
    releaseHeld();
    await retry.click();
    await frame.waitForFunction(() => {
      const canvas = document.querySelector("#canvas");
      const notice = document.querySelector("#status-notice")?.innerText.trim();
      const busy = document.querySelectorAll("#status-progress, #status-indeterminate, #loading");
      return (canvas?.width > 300 && canvas.height > 150 && [...busy].every(el => !el.getClientRects().length))
        || Boolean(notice && notice !== "Reconnecting to the game…");
    }, null, { timeout: 90000 });
    assert.equal(await frame.evaluate(() => document.querySelector("#status-notice")?.innerText.trim() || ""), "");
    await frame.locator("#canvas").waitFor({ state: "visible" });
    assert.equal(await panel.count(), 0);
    assert.equal(part2Calls, 2);
    assert.deepEqual([...requests.values()].sort(), [1, 1, 1, 1, 2], "Only the cancelled part must be downloaded again");
    assert.deepEqual(errors, []);
    console.log("PASS real Godot game showed stages and real sizes, cancelled, retried only the cancelled part, and started");
  } finally {
    releaseHeld();
    await page.close();
  }
}

async function leafBlowerPart3(browser) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 810 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  const calls = [0, 0, 0];
  const times = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  await page.route(/\/game\.unx\.part([123])$/, async route => {
    const index = Number(route.request().url().match(/\.part([123])$/)[1]) - 1;
    calls[index]++;
    if (index === 2) {
      times.push(Date.now());
      if (calls[index] === 1) {
        return route.fulfill({
          status: 503,
          headers: { ...CORS, "retry-after": "2", "content-type": "text/plain" },
          body: "Service temporarily unavailable"
        });
      }
    }
    return route.continue();
  });
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/clleafblower.html");
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    assert.ok(response.ok(), "Site HTTP " + response.status());
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    const panel = frame.locator("#turbo-leafblower-download");
    await panel.waitFor({ state: "visible" });
    assert.match(await panel.innerText(), /Downloading Leaf Blower Revolution/);
    assert.equal(await panel.locator("li").count(), 3);
    const third = panel.locator('li[data-file-index="2"]');
    await third.filter({ hasText: /Retrying in 2 s/ }).waitFor();
    await panel.locator('li[data-file-index="0"]').filter({ hasText: /Done · [\d.]+ (MB|KB)/ }).waitFor();
    await panel.locator('li[data-file-index="1"]').filter({ hasText: /Done · [\d.]+ (MB|KB)/ }).waitFor();
    assert.equal(await panel.locator("[data-turbo-cancel]").isVisible(), true);
    assert.match(await panel.innerText(), /[\d.]+ (MB|KB) downloaded/);
    assert.match(await panel.locator("p").first().innerText(), /Retry|503|unavailable|busy/i);
    await panel.waitFor({ state: "detached", timeout: 30000 });
    await frame.waitForFunction(() => {
      const canvas = document.querySelector("#canvas");
      return window.Module?.calledRun && canvas && canvas.width >= 320 && canvas.clientHeight > 200;
    }, null, { timeout: 60000 });
    assert.deepEqual(calls, [1, 1, 2]);
    assert.ok(times[1] - times[0] >= 1800, "Leaf Blower part 3 must respect Retry-After 2 seconds");
    assert.equal(await panel.count(), 0);
    assert.equal(await frame.locator("#loading").evaluate(el => el.classList.contains("hidden")), true);
    assert.deepEqual(errors, []);
    console.log("PASS real Leaf Blower part 3 showed HTTP 503 + Retry-After 2 s, retried, and started with other parts downloaded once");
  } finally { await page.close(); }
}

async function customFetchLauncher(browser) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 810 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  const hits = new Map();
  page.on("pageerror", error => errors.push(error.message));
  await page.route(/\/(Monaco\.(?:data|wasm\.code)\.unityweb)\.(part[12])$/, async route => {
    const key = new URL(route.request().url()).pathname.split("/").pop();
    const count = (hits.get(key) || 0) + 1;
    hits.set(key, count);
    if (key === "Monaco.data.unityweb.part1" && count === 1) {
      return route.fulfill({ status: 503, headers: { ...CORS, "content-type": "text/plain" }, body: "Please retry" });
    }
    if (key === "Monaco.wasm.code.unityweb.part2" && count === 1) return route.abort("connectionreset");
    return route.continue();
  });
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/clsubwaysurfersmonaco.html");
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    assert.ok(response.ok(), "Site HTTP " + response.status());
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    await frame.waitForFunction(() => {
      const merged = window.mergedBlobUrls || {};
      const canvas = document.querySelector("canvas");
      const busy = document.querySelector("#progress-container:not(.done)");
      return Boolean(merged["Monaco.data.unityweb"]?.startsWith("blob:")
        && merged["Monaco.wasm.code.unityweb"]?.startsWith("blob:")
        && canvas && canvas.width > 0 && !busy);
    }, null, { timeout: 90000 });
    assert.equal(hits.get("Monaco.data.unityweb.part1"), 2, "A 503 on a custom fetch part must retry once");
    assert.equal(hits.get("Monaco.wasm.code.unityweb.part2"), 2, "A connection reset on a custom fetch part must retry once");
    assert.equal(hits.get("Monaco.data.unityweb.part2"), 1);
    assert.equal(hits.get("Monaco.wasm.code.unityweb.part1"), 1);
    assert.deepEqual(errors, []);
    console.log("PASS Monaco recovered a 503 and a connection reset, then started Unity");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch(launchOptions());
  try {
    await offlineAndSizes(browser);
    await cancelAndPerFileRetry(browser);
    await corruptHtmlIsBoundedAndVisible(browser);
    await rateLimitRespected(browser);
    await connectionAwareAndMissingFile(browser);
    await godotPanelCancelRetry(browser);
    await leafBlowerPart3(browser);
    await customFetchLauncher(browser);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
