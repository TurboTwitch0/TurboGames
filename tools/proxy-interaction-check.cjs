// Verify real pointer/keyboard events across a dashboard refresh. Only the
// disposable browser sees the delayed destination checks and file headers.
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const pw = require("playwright");
const engine = process.env.TURBO_BROWSER || "chromium";
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const upstream = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const gateway = url => url.origin === site.origin && url.pathname === "/api/proxy";
const probes = url => gateway(url) && url.searchParams.get("check") === "all";
const file = url => gateway(url) && url.searchParams.has("url");

async function run(browser) {
  const page = await browser.newPage({
    // Once WebKit is controlled by a service worker, Playwright cannot hold
    // the second probe. This isolated fixture needs both responses delayed.
    serviceWorkers: engine === "webkit" ? "block" : "allow",
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", reducedMotion: "reduce"
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(25000);
  // Start the request normally and let the test decide when to deliver it.
  async function holdNext(matcher, action) {
    let timer, receive;
    const pending = new Promise((resolve, reject) => {
      receive = resolve;
      timer = setTimeout(() => reject(new Error("Missing expected request for " + matcher.name)), 25000);
    });
    try {
      await page.route(matcher, receive, { times: 1 });
      const [request] = await Promise.all([pending, action()]);
      return request;
    } finally { clearTimeout(timer); }
  }
  const completeProbe = async route => {
    await route.fulfill({ json: { results: [
      { id: "jsdelivr", ok: true, verified: true, status: 206, bytes: 128, ms: 20, type: "application/json" }
    ] } });
    await page.waitForFunction(() => !document.querySelector("#tg-proxy-test-all").disabled);
  };
  const first = await holdNext(probes, () => page.goto(new URL("?panel=proxies", site).href, { waitUntil: "domcontentloaded" }));
  const toggle = page.locator("#tg-proxy-toggle");
  const label = page.locator("label[for=tg-proxy-toggle]");
  const track = label.locator(".tg-switch-track");
  await track.scrollIntoViewIfNeeded();
  const rect = await track.boundingBox();
  assert.ok(rect && rect.width && rect.height);
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  try { await completeProbe(first); }
  finally { await page.mouse.up(); }
  await page.waitForFunction(() => TurboProxy.routingStatus().active);
  assert.ok(await toggle.isChecked());
  assert.match(await page.locator("#tg-proxy-totals").textContent(), /1 working/);
  console.log("PASS", engine, site.host, "routing switch accepted a press spanning the first probe result");

  const second = await holdNext(probes, () => page.locator("#tg-proxy-test-all").tap());
  const input = page.locator(".tg-proxy-check-form input");
  const prefix = "https://cdn.jsdelivr.net/npm/jquery@3.7.1/package";
  await input.fill(prefix);
  await completeProbe(second);
  assert.ok(await input.evaluate(el => document.activeElement === el));
  await page.keyboard.type(".json");
  assert.equal(await input.inputValue(), prefix + ".json");

  const delayed = await holdNext(file, () => input.press("Enter"));
  const result = page.locator("#tg-proxy-url-result");
  await input.fill("https://example.com/test.js");
  await input.press("Enter");
  const current = await result.textContent();
  assert.ok(current && await result.evaluate(el => el.classList.contains("is-bad")));
  const settled = page.waitForResponse(r => file(new URL(r.url())));
  await delayed.fulfill({ status: 200, contentType: "application/json", body: "" });
  // The checker uses HEAD. It consumes the headers without reading a body.
  assert.ok((await settled).ok());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await result.textContent(), current, "An older success must not overwrite a different URL's error");
  assert.doesNotMatch(await page.locator("#tg-proxy-report-text").inputValue(), /example\.com|jquery@3\.7/);
  console.log("PASS kept focus while typing and ignored an outdated file check");

  const test = page.locator('[data-proxy-test="jsdelivr"]');
  const limited = await holdNext(url => gateway(url) && url.searchParams.get("check") === "jsdelivr", () => test.tap());
  await limited.fulfill({ status: 429, headers: { "Retry-After": "45" }, json: { error: "rate_limited" } });
  await page.waitForFunction(() => document.querySelector('[data-proxy-test="jsdelivr"]').textContent.startsWith("Retry in"));
  assert.ok(await test.isDisabled());
  assert.match(await test.textContent(), /Retry in 4[0-5] s/);
  assert.match(await page.locator("#tg-proxy-totals").textContent(), /1 need attention/);
  console.log("PASS the destination row and totals reflected the cooldown");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => TurboProxy.routingStatus().active);
  await label.tap();
  await page.waitForFunction(() => TurboProxy.routingStatus().state === "off");
  assert.ok(!await toggle.isChecked());
  assert.deepEqual(errors, []);
  console.log("PASS preference persisted and touch switched routing off");
}

(async () => {
  const browser = await pw[engine].launch({
    ...(engine === "chromium" ? {
      executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE ||
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
      args: ["--no-sandbox", "--disable-dev-shm-usage"]
    } : { executablePath: process.env.TURBO_BROWSER_PATH || undefined }),
    ...(upstream ? { proxy: { server: upstream, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
