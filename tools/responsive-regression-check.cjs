/* Focused regressions for the desktop header squeeze, phone layout shift,
   phone featured controls and scoped search suggestions. */
const assert = require("node:assert/strict");
const { chromium, devices } = require("playwright");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const ready = page => page.waitForFunction(() => window.TurboApp && window.TurboPlus && document.querySelector("#result-count")?.textContent);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    desktop.on("pageerror", error => errors.push(error.message));
    for (const width of [1101, 1200, 1280, 1366, 1440, 1600]) {
      await desktop.setViewportSize({ width, height: 900 });
      await desktop.goto(site, { waitUntil: "domcontentloaded" });
      await ready(desktop);
      const layout = await desktop.evaluate(() => {
        const box = selector => {
          const node = document.querySelector(selector);
          if (!node) return null;
          const rect = node.getBoundingClientRect();
          return { left: rect.left, right: rect.right, width: rect.width, height: rect.height, visible: rect.width > 0 && rect.height > 0 };
        };
        return {
          viewport: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          search: box("#search"),
          hub: box("#tg-hub-button"),
          saved: box("#header-saved"),
          recent: box("#header-recent")
        };
      });
      assert.ok(layout.scrollWidth <= layout.viewport + 1, `${width}px header must not overflow: ${JSON.stringify(layout)}`);
      assert.ok(layout.search && layout.search.width >= 120, `${width}px search input must stay usable: ${JSON.stringify(layout.search)}`);
      assert.ok(layout.hub && layout.hub.visible && layout.hub.right <= width + 1, `${width}px Hub button must stay in view: ${JSON.stringify(layout.hub)}`);
      for (const key of ["hub", "saved", "recent"]) {
        assert.ok(layout[key] && layout[key].width >= 44 && layout[key].height >= 44, `${width}px ${key} target must be at least 44px: ${JSON.stringify(layout[key])}`);
        assert.ok(layout[key].left >= -1 && layout[key].right <= width + 1, `${width}px ${key} must stay in view`);
      }
    }
    console.log("PASS desktop header fits 1101-1600px with a usable search field and Hub in view");

    await desktop.setViewportSize({ width: 1280, height: 900 });
    await desktop.goto(new URL("?view=apps", site).href, { waitUntil: "domcontentloaded" });
    await ready(desktop);
    await desktop.locator("#search").fill("mario");
    const suggestion = desktop.locator("#tg-search-suggestions .tg-suggestion[data-game-id]").first();
    await suggestion.waitFor({ state: "visible" });
    const chosen = { id: await suggestion.getAttribute("data-game-id"), title: await suggestion.locator(".tg-suggestion-title").innerText() };
    await suggestion.click();
    await desktop.waitForFunction(() => new URL(location.href).searchParams.get("view") === "all");
    await desktop.waitForTimeout(250);
    const result = await desktop.evaluate(() => ({
      view: new URL(location.href).searchParams.get("view"),
      query: new URL(location.href).searchParams.get("q"),
      cards: [...document.querySelectorAll(".game-card")].map(card => card.querySelector(".card-name")?.textContent?.trim() || ""),
      empty: !document.querySelector("#empty-state")?.hidden
    }));
    assert.equal(result.empty, false, "The suggestion must open a real result");
    assert.ok(result.cards.some(title => title === chosen.title || title.includes(chosen.title)), "The chosen suggestion must be in the results: " + JSON.stringify({ chosen, result }));
    assert.ok(result.query && result.query.length > 0);
    console.log("PASS scoped search suggestion leaves the empty scope and opens the chosen game");

    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      userAgent: devices["Pixel 7"].userAgent
    });
    const mobile = await mobileContext.newPage();
    await mobile.addInitScript(() => {
      window.__tgCls = 0;
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__tgCls += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
    });
    await mobile.goto(site, { waitUntil: "domcontentloaded" });
    await ready(mobile);
    await mobile.waitForTimeout(1800);
    const phone = await mobile.evaluate(() => {
      const box = selector => {
        const node = document.querySelector(selector);
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height, visible: rect.width > 0 && rect.height > 0 };
      };
      return {
        cls: window.__tgCls,
        stageVisible: box("#featured-stage")?.visible,
        next: box("#featured-next"),
        previous: box("#featured-prev"),
        dots: box("#featured-dots button"),
        search: box("#search"),
        overflow: document.documentElement.scrollWidth > innerWidth + 1
      };
    });
    assert.ok(phone.cls < 0.05, "Phone first load should not shift layout: " + JSON.stringify(phone));
    assert.equal(phone.stageVisible, false);
    assert.ok(phone.next?.visible && phone.previous?.visible && phone.dots?.visible, "Phone featured controls must stay visible: " + JSON.stringify(phone));
    assert.ok(phone.next.width >= 44 && phone.next.height >= 44 && phone.next.width === phone.next.height);
    assert.ok(phone.search.height >= 44, "Phone search needs a 44px touch target");
    assert.equal(phone.overflow, false);
    await mobileContext.close();
    console.log(`PASS phone first load CLS ${phone.cls.toFixed(3)} with visible 44px featured controls and search`);

    // Delay the upgrade script so the browser paints the bare page before the
    // shelves exist, like a slow phone or cold CDN. The browse section and
    // showcase controls must stay hidden until the shelves are ready.
    const slowContext = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
      userAgent: devices["Pixel 7"].userAgent
    });
    const slow = await slowContext.newPage();
    await slow.addInitScript(() => {
      window.__tgCls = 0;
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__tgCls += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
    });
    await slow.route(/\/upgrade\.js(?:[?#]|$)/, async route => {
      const response = await route.fetch();
      await new Promise(resolve => setTimeout(resolve, 700));
      await route.fulfill({ response });
    });
    await slow.goto(site, { waitUntil: "domcontentloaded" });
    await ready(slow);
    await slow.waitForTimeout(600);
    const slowLoad = await slow.evaluate(() => ({
      cls: window.__tgCls,
      pending: document.documentElement.dataset.homePending || null,
      shelves: document.querySelectorAll("#tg-shelves .tg-shelf").length,
      catalogVisible: getComputedStyle(document.querySelector("#catalog")).visibility === "visible",
      cards: document.querySelectorAll("#game-grid .game-card").length
    }));
    assert.ok(slowLoad.cls < 0.01, "Slow first load should not move the browse section or showcase controls: " + JSON.stringify(slowLoad));
    assert.equal(slowLoad.pending, null, "The first-paint guard must clear after shelves render");
    assert.ok(slowLoad.shelves > 0 && slowLoad.catalogVisible && slowLoad.cards > 0, "Slow first load must finish with shelves and the catalog visible: " + JSON.stringify(slowLoad));
    await slowContext.close();
    console.log(`PASS slow first load CLS ${slowLoad.cls.toFixed(3)} with the browse section held until shelves render`);

    // A large existing library can trigger a Passport reward on first visit.
    const rewards = await browser.newPage({ viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true });
    rewards.on("pageerror", error => errors.push(error.message));
    await rewards.goto(site, { waitUntil: "domcontentloaded" });
    await ready(rewards);
    await rewards.evaluate(() => localStorage.setItem("turbogames:favorites", JSON.stringify(TurboApp.items.slice(0, 220).map(item => item.id))));
    await rewards.reload({ waitUntil: "domcontentloaded" });
    const next = rewards.locator("#tg-levelup-close");
    await next.waitFor({ timeout: 7000 });
    await rewards.waitForFunction(() => document.querySelector(".tg-levelup-card").getAnimations()
      .every(animation => animation.playState === "finished"));
    for (const [width, height] of [[568, 320], [320, 568], [844, 390]]) {
      await rewards.setViewportSize({ width, height });
      const bounds = await next.boundingBox();
      assert.ok(bounds && bounds.height >= 44 && bounds.x >= 0 && bounds.y >= 0 &&
        bounds.x + bounds.width <= width && bounds.y + bounds.height <= height,
        `Passport Continue must fit ${width}x${height}: ${JSON.stringify(bounds)}`);
    }
    await rewards.evaluate(() => TurboApp.openItem(TurboApp.findItem("glow-circuit")));
    await rewards.locator("#game-dialog[open]").waitFor();
    assert.equal(await next.count(), 0, "A reward must not trap focus behind the game");
    await rewards.locator("#close-dialog").tap();
    await next.waitFor({ timeout: 5000 });
    await next.tap();
    await next.waitFor({ state: "detached" });
    await rewards.close();
    console.log("PASS Passport Continue is visible and tappable after rotation");

    assert.deepEqual(errors, [], "No page errors during responsive checks");
    console.log("PASS responsive regression checks");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
