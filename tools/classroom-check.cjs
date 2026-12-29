// Verify the real nested menu, including changing sort while a request is in flight.
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const upstream = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const launcher = "library-source/html5-games/classroommaxxing.html";
const bundle = new URL("vendor/games/classroom-local.js", site).href;

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 790 } });
  const errors = [], downloads = [], rankings = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (request.url() === bundle) downloads.push(request.url());
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.hostname === "data.jsdelivr.com" && url.pathname.startsWith("/v1/stats/")) {
      rankings.push([url.searchParams.get("period"), url.searchParams.get("limit"), response.status()]);
    }
  });
  page.setDefaultTimeout(60000);
  await page.goto(new URL("?play=" + launcher, site).href, { waitUntil: "domcontentloaded" });
  const frame = await (await page.waitForSelector("#game-frame")).contentFrame();
  const card = frame.locator('#grid .card[title="Balatro"]');
  await card.waitFor();
  assert.deepEqual(downloads, []);
  assert.deepEqual(rankings, []);
  const sort = frame.locator("#sort");
  const status = frame.locator("#activeFilter");
  const ranked = async value => {
    await sort.selectOption(value);
    await frame.waitForFunction(() => !document.querySelector("#activeFilter").textContent.includes("loading rankings"));
    assert.doesNotMatch(await status.innerText(), /rankings unavailable/);
  };

  // Only the first stats response is a fixture. A temporary failure must
  // preserve the list, and selecting the period again should retry it.
  await page.route(url => url.hostname === "data.jsdelivr.com" && url.pathname.startsWith("/v1/stats/"),
    route => route.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }), { times: 1 });
  await sort.selectOption("day");
  await status.filter({ hasText: /rankings unavailable/ }).waitFor();
  assert.equal(await card.count(), 1);
  await sort.selectOption("name");
  await ranked("day");
  const first = await frame.locator("#grid .card").first().getAttribute("title");
  const yearly = page.waitForResponse(response => response.url().includes("files?period=year&limit="));
  await sort.selectOption("popular");
  await ranked("month");
  await ranked("week");
  await ranked("name");
  await ranked("day");
  assert.equal(await frame.locator("#grid .card").first().getAttribute("title"), first);
  await (await yearly).finished();
  assert.equal(rankings.filter(([, , code]) => code === 503).length, 1);
  assert.deepEqual(rankings.filter(([, limit, code]) => limit === "100" && code === 200)
    .map(([period]) => period).sort(), ["day", "month", "week", "year"]);
  assert.equal(rankings.length, 5);
  assert.deepEqual(downloads, []);
  console.log("PASS all periods, retry and reselect without extra downloads");

  await frame.locator("#search").fill("Balatro");
  await frame.waitForFunction(() => document.querySelector("#activeFilter").textContent.includes("Balatro"));
  const loaded = async () => {
    await frame.locator('#gameFrame[src^="blob:"]').waitFor();
    await frame.frameLocator("#gameFrame").locator("canvas").first().waitFor({ state: "attached" });
    assert.equal(downloads.length, 1);
    assert.doesNotMatch(await frame.locator("#gameMeta").innerText(), /failed/i);
  };
  await card.click();
  await loaded();
  await frame.locator("#closeGame").click();
  await frame.locator('#recent button[title="Balatro"]').click();
  await loaded();
  assert.deepEqual(errors, []);
  console.log("PASS", site.host, "loaded the deferred game and reopened from Recent");
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--mute-audio", "--enable-unsafe-swiftshader"],
    ...(upstream ? { proxy: { server: upstream, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
