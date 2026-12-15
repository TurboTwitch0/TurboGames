/* Verify the grid's actual local images, keyboard navigation and fallback in
 * a normal viewport and in a browser without IntersectionObserver. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";

async function verify(page, width, nativeOnly) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  if (nativeOnly) {
    await page.addInitScript(() => { window.IntersectionObserver = undefined; });
    // Simulate one failed cover only in this fallback case.
    await page.route("**/assets/covers/arcade/glow-circuit.svg", route => route.abort());
  }
  const cards = page.locator("#game-grid .game-card");
  await page.goto(new URL("?view=all", site).href, { waitUntil: "domcontentloaded" });
  await cards.nth(95).waitFor({ state: "attached" });
  const ready = index => page.waitForFunction(index => {
    const image = document.querySelectorAll("#game-grid .card-image")[index];
    return image?.complete && image.naturalWidth > 0;
  }, index);
  await ready(0);
  assert.equal(await cards.count(), 96);
  assert.equal(await cards.nth(95).locator("img").getAttribute("src") !== null, nativeOnly);
  const height = await cards.nth(0).evaluate(c => c.getBoundingClientRect().height);
  for (const index of [37, 95]) {
    await cards.nth(index).scrollIntoViewIfNeeded();
    await ready(index);
    assert.ok(Math.abs(await cards.nth(index).evaluate(c => c.getBoundingClientRect().height) - height) < 1);
  }
  await page.locator("#load-more").click();
  await ready(96);
  assert.equal(await cards.count(), 192);
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelectorAll("#game-grid .card-launch")[96]), true);
  await cards.nth(190).locator(".save-game").focus();
  await ready(190);
  await page.locator("#search").fill("tetris");
  await page.locator("#search").press("Enter");
  await ready(0);
  assert.ok(await cards.first().locator(".card-name").textContent().then(t => /tetris/i.test(t)));
  await page.locator("#search").fill("glow circuit");
  await page.waitForFunction(() => new URL(location).searchParams.get("q") === "glow circuit");
  await ready(0);
  assert.equal(await cards.first().getAttribute("data-game-id"), "glow-circuit");
  const cover = await cards.first().locator("img").getAttribute("src");
  if (nativeOnly) assert.ok(cover.startsWith("data:image/svg+xml"));
  else assert.match(cover, /glow-circuit\.svg$/);
  assert.deepEqual(errors, []);
  console.log(width, nativeOnly ? "native" : "observer", "scroll, show more, keyboard, filter and art passed");
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const [width, nativeOnly] of [[390, false], [1360, false], [390, true]]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width < 500,
        isMobile: width < 500, reducedMotion: "reduce" });
      try { await verify(page, width, nativeOnly); } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
