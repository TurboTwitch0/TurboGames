/* Mobile upgrade checks: new mobile UI, gestures, sheets, tools, loading, controller setup
   and layout sweeps across phone, landscape and tablet sizes.
   Runs in Chromium, Firefox or WebKit via TURBO_BROWSER. Touch input is browser-emulated. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const pw = require("playwright");

const browserName = (process.env.TURBO_BROWSER || "chromium").toLowerCase();
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const reportPath = process.env.TURBO_REPORT_PATH || path.join("reports", `mobile-upgrade-check-${browserName}.json`);
const report = {
  passed: false,
  browser: browserName,
  site: site.origin,
  method: `${browserName} headless browser with emulated mobile viewport/touch (Playwright tap${browserName === "chromium" ? " and CDP touch gestures" : ""}). No physical device was used.`,
  checks: [],
  viewports: [],
  sheets: [],
  pages: [],
  issues: []
};
const VIEWPORTS = [
  [320, 568], [360, 800], [390, 844], [430, 932],
  [560, 320], [667, 375], [844, 390], [768, 1024], [1024, 768]
];
const phone = (w, h) => w <= 700 || (w <= 960 && h <= 520);

function url(params = {}) {
  const u = new URL(site);
  u.search = "";
  u.hash = "";
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.href;
}
function contextOptions(width, height) {
  const options = { viewport: { width, height }, hasTouch: true, reducedMotion: "reduce" };
  if (browserName !== "firefox") options.isMobile = true;
  return options;
}
async function launch() {
  if (browserName === "chromium") {
    return pw.chromium.launch({
      executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE,
      headless: true,
      args: ["--no-sandbox"]
    });
  }
  return pw[browserName].launch({ headless: true, executablePath: process.env.TURBO_BROWSER_PATH || undefined });
}
async function press(locator) {
  await locator.scrollIntoViewIfNeeded();
  try {
    await locator.tap({ timeout: 5000 });
  } catch (error) {
    if (/not supported|not implemented|Unknown command|touchscreen/i.test(String(error.message))) await locator.click();
    else throw error;
  }
}
async function waitHome(page) {
  await page.waitForFunction(() => document.querySelectorAll(".game-card").length > 8, null, { timeout: 30000 });
  await page.waitForTimeout(450);
}
const dialogMetrics = ([selector, label]) => {
  const dialog = document.querySelector(selector);
  if (!dialog) return { label, missing: true };
  const r = dialog.getBoundingClientRect();
  const visible = node => {
    if (node.closest("[hidden]")) return false;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const b = node.getBoundingClientRect();
    return b.width > 0 && b.height > 0;
  };
  const rects = [...dialog.querySelectorAll("button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, [role=button], a")].filter(visible).map(node => {
    const b = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      tag: node.tagName.toLowerCase(),
      text: (node.getAttribute("aria-label") || node.textContent || node.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 34),
      w: Math.round(b.width * 10) / 10,
      h: Math.round(b.height * 10) / 10,
      font: parseFloat(style.fontSize || "0"),
      type: node.getAttribute("type") || ""
    };
  });
  const smallControls = rects.filter(x => x.tag !== "a" && (x.h < 43.5 || x.w < 43.5));
  const smallLinks = rects.filter(x => x.tag === "a" && x.h < 43.5);
  const smallInputs = rects.filter(x => (x.tag === "input" || x.tag === "select") && x.font > 0 && x.font < 15.5);
  const inScroller = node => {
    for (let parent = node.parentElement; parent && parent !== dialog; parent = parent.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(parent).overflowX)) return true;
    }
    return false;
  };
  const wide = [...dialog.querySelectorAll("*")].filter(visible).filter(node => {
    const b = node.getBoundingClientRect();
    return (b.right > innerWidth + 1.5 || b.left < -1.5) && !inScroller(node);
  }).length;
  return {
    label,
    open: dialog.open,
    vw: innerWidth, vh: innerHeight,
    left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom),
    height: Math.round(r.height),
    fits: r.left >= -1.5 && r.right <= innerWidth + 1.5 && r.top >= -1.5 && r.bottom <= innerHeight + 1.5,
    scrollWidth: dialog.scrollWidth, clientWidth: dialog.clientWidth,
    noHorizontalOverflow: dialog.scrollWidth <= dialog.clientWidth + 1,
    controls: rects.length, smallControls, smallLinks: smallLinks.length, smallInputFont: smallInputs, wide
  };
};
async function openTool(page, tool) {
  const menu = page.locator("#tg-mobile-menu");
  if (await menu.isVisible()) {
    await press(menu);
    await page.locator("#tg-nav-sheet[open]").waitFor({ state: "visible", timeout: 5000 });
  }
  const button = page.locator(`#tg-nav-sheet [data-tg-open="${tool}"]`);
  await button.scrollIntoViewIfNeeded();
  await press(button);
  await page.waitForTimeout(450);
}
const DIALOG_BY_TOOL = {
  hub: "#tg-hub-dialog", collections: "#tg-collections-dialog", offline: "#tg-offline-dialog",
  saves: "#tg-save-dialog", proxies: "#tg-proxies-dialog", stats: "#tg-stats-dialog", themes: "#tg-theme-dialog"
};
async function closeDialog(page, selector) {
  const dialog = page.locator(selector);
  if (!(await dialog.evaluate(node => node.open).catch(() => false))) return;
  const close = dialog.locator("[data-tg-close], .close-button").first();
  if (await close.count()) await press(close);
  else await page.keyboard.press("Escape");
  await page.waitForFunction(sel => !document.querySelector(sel)?.open, selector, { timeout: 4000 }).catch(() => {});
}

async function checkFeatures(browser) {
  const context = await browser.newContext(contextOptions(390, 844));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url(), { waitUntil: "domcontentloaded" });
  await waitHome(page);

  // Search and categories on the homepage.
  const home = await page.evaluate(() => {
    const search = document.querySelector("#search");
    const menu = document.querySelector("#tg-mobile-menu");
    const filters = document.querySelector("#open-mobile-filters");
    const r = node => { const b = node?.getBoundingClientRect(); return b ? { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top), left: Math.round(b.left), right: Math.round(b.right), bottom: Math.round(b.bottom) } : null; };
    return {
      search: r(search), searchFont: search ? parseFloat(getComputedStyle(search).fontSize) : 0,
      menu: r(menu), filters: r(filters),
      scrollWidth: document.documentElement.scrollWidth, vw: innerWidth,
      tabs: r(document.querySelector(".catalog-layout > .tabs, #tabs, .tabs"))
    };
  });
  assert.ok(home.search && home.search.h >= 40, "Home search is visible and touch sized");
  assert.ok(home.searchFont >= 15.5, "Home search input uses 16px text to prevent iOS zoom: " + home.searchFont);
  assert.ok(home.menu && home.menu.w >= 43.5 && home.menu.h >= 43.5, "Menu button is at least 44px: " + JSON.stringify(home.menu));
  await press(page.locator("#search"));
  await page.locator("#search").fill("snake");
  await page.waitForTimeout(500);
  const searchResult = await page.evaluate(() => {
    const cards = [...document.querySelectorAll("#catalog .game-card")].filter(card => card.offsetParent !== null);
    return { count: cards.length, titles: cards.slice(0, 6).map(card => card.textContent.trim().replace(/\s+/g, " ").slice(0, 70)) };
  });
  assert.ok(searchResult.count > 0, "Search for 'snake' shows results");
  assert.ok(searchResult.titles.some(t => /snake/i.test(t)), "Search results match the query");
  await page.locator("#search").fill("");
  await page.waitForTimeout(450);
  assert.ok((await page.locator("#catalog .game-card").count()) > 20, "Clearing search restores the catalog");
  if (await page.locator("#open-mobile-filters").isVisible().catch(() => false)) {
    const filterBox = await page.locator("#open-mobile-filters").boundingBox();
    assert.ok(filterBox && filterBox.width >= 43.5 && filterBox.height >= 43.5, "Mobile filter button is at least 44px");
    await press(page.locator("#open-mobile-filters"));
    await page.locator("#tg-mobile-filters[open], #mobile-filters[open], .mobile-filter-panel[open]").first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    const filterMetrics = await page.evaluate(() => {
      const open = [...document.querySelectorAll("dialog[open], [role=dialog]")].filter(node => node.getBoundingClientRect().height > 0);
      const panel = document.querySelector("#mobile-filter-panel, #tg-mobile-filters, .mobile-filter-panel, #mobile-filter-sheet") || open[open.length - 1];
      if (!panel) return null;
      const r = panel.getBoundingClientRect();
      const small = [...panel.querySelectorAll("button, input:not([type=hidden]):not([type=checkbox]):not([type=radio])")].filter(node => {
        const b = node.getBoundingClientRect(); return b.width > 0 && (b.height < 43.5 || b.width < 43.5);
      }).length;
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, fits: r.top >= -1.5 && r.bottom <= innerHeight + 1.5, small };
    });
    if (filterMetrics) {
      assert.ok(filterMetrics.fits, "Mobile filter sheet fits the viewport: " + JSON.stringify(filterMetrics));
      assert.equal(filterMetrics.small, 0, "Mobile filters have 44px targets");
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
  }
  report.checks.push("Home: search, categories/filters, 44px menu and 16px search input work on a 390x844 phone viewport.");

  // Menu sheet: fits, all buttons 44px, closes by swipe and close button.
  await press(page.locator("#tg-mobile-menu"));
  await page.locator("#tg-nav-sheet[open]").waitFor({ state: "visible" });
  await page.waitForTimeout(350);
  const navMetrics = await page.evaluate(() => {
    const nav = document.querySelector("#tg-nav-sheet");
    const r = nav.getBoundingClientRect();
    const items = [...nav.querySelectorAll(".tg-nav-grid a, .tg-nav-grid button, .tg-nav-tools button, .tg-nav-controller, #tg-nav-close")].map(node => {
      const b = node.getBoundingClientRect();
      return { text: node.textContent.trim().replace(/\s+/g, " ").slice(0, 26), w: Math.round(b.width), h: Math.round(b.height) };
    });
    return { fits: r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1, scrollWidth: nav.scrollWidth, clientWidth: nav.clientWidth, items, small: items.filter(x => x.h < 43.5 || x.w < 43.5) };
  });
  report.sheets.push({ viewport: "390x844", ...navMetrics, label: "navigation menu" });
  assert.ok(navMetrics.fits, "Navigation menu fits the viewport");
  assert.ok(navMetrics.scrollWidth <= navMetrics.clientWidth + 1, "Navigation menu has no horizontal overflow");
  assert.equal(navMetrics.small.length, 0, "Every navigation menu item is at least 44px: " + JSON.stringify(navMetrics.small));
  report.checks.push(`Menu sheet: ${navMetrics.items.length} items, all 44px+, fits 390x844.`);

  if (browserName === "chromium") {
    // Real touch swipe down on the header (CDP touch points, browser-emulated).
    const head = await page.locator("#tg-nav-sheet .tg-nav-head h2").boundingBox();
    const client = await context.newCDPSession(page);
    const x = head.x + Math.min(40, head.width / 2), y = head.y + head.height / 2;
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    for (let i = 1; i <= 6; i++) {
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + i * 22, id: 1 }] });
      await page.waitForTimeout(18);
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction(() => !document.querySelector("#tg-nav-sheet")?.open, null, { timeout: 4000 });
    await page.waitForTimeout(250);
    report.checks.push("Swipe down on the menu header closes the sheet (CDP emulated touch).");
  } else {
    await press(page.locator("#tg-nav-sheet #tg-nav-close"));
    await page.waitForFunction(() => !document.querySelector("#tg-nav-sheet")?.open, null, { timeout: 4000 });
    report.checks.push("Menu closes with its 44px close button (touch swipe is verified in Chromium only).");
  }
  // Close button also works after reopening.
  await press(page.locator("#tg-mobile-menu"));
  await page.locator("#tg-nav-sheet[open]").waitFor({ state: "visible" });
  await page.waitForTimeout(250);
  await press(page.locator("#tg-nav-sheet #tg-nav-close"));
  await page.waitForFunction(() => !document.querySelector("#tg-nav-sheet")?.open, null, { timeout: 4000 });

  // Every dashboard/tool sheet from the menu: fit, no overflow, 44px controls, 16px inputs.
  for (const tool of ["hub", "collections", "offline", "saves", "proxies", "stats", "themes"]) {
    await openTool(page, tool);
    const selector = DIALOG_BY_TOOL[tool];
    await page.locator(selector).waitFor({ state: "visible", timeout: 8000 });
    await page.waitForTimeout(350);
    const m = await page.evaluate(dialogMetrics, [selector, tool]);
    report.sheets.push({ viewport: "390x844", ...m });
    assert.ok(m.fits, `${tool} sheet fits 390x844: ${JSON.stringify(m)}`);
    assert.ok(m.noHorizontalOverflow, `${tool} sheet has no horizontal overflow`);
    assert.equal(m.wide, 0, `${tool} sheet has no elements outside the screen horizontally`);
    assert.deepEqual(m.smallControls, [], `${tool} sheet controls are all at least 44px`);
    assert.deepEqual(m.smallInputFont, [], `${tool} sheet inputs use 16px text`);
    if (tool === "collections") {
      const input = page.locator('#tg-collections-dialog input[placeholder="New collection name"]').first();
      await press(input);
      await input.fill("Mobile Test");
      await press(page.locator("#tg-collections-dialog .tg-new-collection button[type=submit]").first());
      await page.waitForTimeout(400);
      const created = await page.evaluate(() => JSON.stringify(localStorage).includes("Mobile Test"));
      assert.ok(created, "Creating a collection saves it to local storage");
      report.checks.push("Collections: created 'Mobile Test' from a 390x844 sheet and it persisted.");
    } else if (tool === "stats") {
      const nameInput = page.locator('#tg-stats-dialog input[aria-label="Profile name"]').first();
      await nameInput.scrollIntoViewIfNeeded();
      await press(nameInput);
      await nameInput.fill("Mobile Ace");
      await press(page.locator("#tg-profile-save"));
      await page.waitForTimeout(450);
      const savedText = await page.locator("#tg-stats-dialog .tg-profile-status").first().textContent();
      assert.ok(/Saved as Mobile Ace/.test(savedText || ""), "Profile save confirms with a status message: " + savedText);
      const persisted = await page.evaluate(() => JSON.stringify(localStorage).includes("Mobile Ace"));
      assert.ok(persisted, "Profile name persists in local storage");
      const profileBox = await page.locator("#tg-stats-dialog input[aria-label=\"Profile name\"]").first().boundingBox();
      assert.ok(profileBox && profileBox.height >= 43.5, "Profile name input is at least 44px tall");
      report.checks.push("Profile editing: changed name to 'Mobile Ace', got confirmation and the name persisted.");
    } else if (tool === "offline") {
      const search = page.locator("#tg-offline-search");
      await search.scrollIntoViewIfNeeded();
      const font = await search.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
      assert.ok(font >= 15.5, "Offline search input is 16px: " + font);
      await search.fill("snake");
      await page.waitForTimeout(450);
      const filtered = await page.locator("#tg-offline-dialog").textContent();
      assert.ok(/match/i.test(filtered || ""), "Offline game search shows match feedback");
      await page.locator("#tg-offline-dialog .tg-small-ghost").filter({ hasText: /Clear search/i }).first().click();
      await page.waitForTimeout(300);
      const more = page.locator("#tg-offline-more");
      if (await more.count()) {
        const before = await page.locator("#tg-offline-dialog .tg-offline-game, #tg-offline-dialog .tg-offline-card, #tg-offline-dialog [data-offline-game]").count();
        const labelBefore = (await more.textContent()).trim();
        await more.scrollIntoViewIfNeeded();
        await press(more);
        await page.waitForTimeout(400);
        const after = await page.locator("#tg-offline-dialog .tg-offline-game, #tg-offline-dialog .tg-offline-card, #tg-offline-dialog [data-offline-game]").count();
        const labelAfter = await page.locator("#tg-offline-more").count() ? (await page.locator("#tg-offline-more").textContent()).trim() : "none";
        report.checks.push(`Offline Games: search filters ('${filtered.match(/\d+ match(?:es)?/)?.[0] || "match text shown"}'), Show more changed "${labelBefore}" to "${labelAfter}" (cards ${before} → ${after}).`);
      } else {
        report.checks.push("Offline Games: search filters the offline list; no extra paging needed on this catalog.");
      }
    }
    await closeDialog(page, selector);
    await page.waitForTimeout(200);
  }

  // Controller configuration entry from the menu.
  await press(page.locator("#tg-mobile-menu"));
  await page.locator("#tg-nav-sheet[open]").waitFor({ state: "visible" });
  await page.waitForTimeout(250);
  await press(page.locator("#tg-nav-sheet [data-tg-controller]"));
  await page.locator("#tg-bs-settings-dialog[open]").waitFor({ state: "visible", timeout: 8000 });
  await page.waitForTimeout(500);
  const ctrl = await page.evaluate(dialogMetrics, ["#tg-bs-settings-dialog", "controller setup"]);
  const ctrlScroll = await page.evaluate(() => {
    const body = document.querySelector("#tg-bs-settings-body");
    const all = body ? [...body.querySelectorAll("button")] : [];
    const last = all[all.length - 1];
    if (!body) return null;
    body.scrollTop = body.scrollHeight;
    const br = body.getBoundingClientRect();
    const lr = last?.getBoundingClientRect();
    return { scrollHeight: body.scrollHeight, clientHeight: body.clientHeight, scrollTop: body.scrollTop, lastVisible: Boolean(lr && lr.bottom <= br.bottom + 2 && lr.top >= br.top - 2) };
  });
  report.sheets.push({ viewport: "390x844", ...ctrl });
  assert.ok(ctrl.fits, "Controller setup opens from the menu and fits 390x844");
  assert.deepEqual(ctrl.smallControls, [], "Controller setup buttons are at least 44px");
  assert.ok(ctrlScroll.lastVisible, "Controller setup body scrolls to its last button: " + JSON.stringify(ctrlScroll));
  await press(page.locator("#tg-bs-settings-close"));
  await page.waitForFunction(() => !document.querySelector("#tg-bs-settings-dialog")?.open, null, { timeout: 4000 });
  const exit = page.locator('.tg-bs-tool-exit:visible').first();
  if (await exit.count()) await press(exit);
  else await page.evaluate(() => window.TurboBigScreen?.close?.());
  await page.waitForFunction(() => !document.querySelector("#tg-bigscreen") || document.querySelector("#tg-bigscreen").hidden, null, { timeout: 4000 });
  report.checks.push(`Controller setup: opens from the menu, ${ctrl.controls} controls all 44px+, scrolls through all button mappings; close returns to the site.`);

  assert.deepEqual(errors, [], "No page errors in feature checks");
  await context.close();
}

async function checkLoadingAndFullscreen(browser) {
  const context = await browser.newContext(contextOptions(390, 844));
  await context.addInitScript(() => {
    try { ServiceWorkerContainer.prototype.register = () => new Promise(() => {}); } catch {}
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const game = "library-source/flash/clrun.html";
  await page.route("**/*", async route => {
    if (/library-source\/flash\/clrun\.html/i.test(route.request().url())) {
      await new Promise(resolve => setTimeout(resolve, 2200));
    }
    await route.continue().catch(() => {});
  });
  await page.goto(url({ play: game }), { waitUntil: "domcontentloaded" });
  await page.locator("#player-loading").waitFor({ state: "visible", timeout: 8000 });
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(150);
    const elapsed = await page.locator("#loading-elapsed").textContent().catch(() => "");
    if (/\d+s elapsed/.test(elapsed || "")) break;
  }
  const loading = await page.evaluate(() => {
    const box = document.querySelector("#player-loading");
    const r = box.getBoundingClientRect();
    return { hidden: box.hidden, elapsed: document.querySelector("#loading-elapsed")?.textContent?.trim() || "", tip: document.querySelector("#loading-tip")?.textContent?.trim() || "", fits: r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 };
  });
  assert.equal(loading.hidden, false, "Loading indicator stays visible while the game file is delayed");
  assert.ok(/\d/.test(loading.elapsed), "Loading clock shows elapsed time: " + loading.elapsed);
  assert.ok(loading.tip.length > 8, "Loading indicator shows a tip: " + loading.tip);
  assert.ok(loading.fits, "Loading indicator fits the phone viewport");
  await page.locator("#player-loading").waitFor({ state: "hidden", timeout: 45000 });
  const frameHandle = await page.waitForSelector("#game-frame[srcdoc]", { timeout: 20000 });
  const frame = await frameHandle.contentFrame();
  assert.ok(frame, "Game frame exists after loading completes");
  // Reading the capability alone can raise a policy error in WebKit if
  // the iframe's allow attribute overrides allowfullscreen for srcdoc.
  const nativeFullscreen = await page.evaluate(() => document.fullscreenEnabled === true);
  const childFullscreen = await frame.evaluate(() => document.fullscreenEnabled === true);
  if (nativeFullscreen) assert.ok(childFullscreen, "The player must delegate available fullscreen to the game");
  assert.equal(await frame.evaluate(() => self.origin), "null", "Flash stays sandboxed");
  report.checks.push(`Fullscreen support in the browser is ${nativeFullscreen} and in the sandbox is ${childFullscreen}.`);
  const gamepadAccess = await frame.evaluate(() => {
    if (typeof navigator.getGamepads !== "function") return "unsupported";
    return Array.isArray(navigator.getGamepads()) ? "available" : "invalid";
  });
  assert.notEqual(gamepadAccess, "invalid");
  report.checks.push(`Flash gamepad API in the sandboxed player is ${gamepadAccess}. No hardware controller required.`);
  report.checks.push(`Loading indicator: shown during a delayed load (browser-throttled network), clock "${loading.elapsed}", tip shown, then hides when the game is ready.`);

  // Pseudo-fullscreen fallback in portrait and landscape.
  for (const [width, height, label] of [[390, 844, "portrait"], [844, 390, "landscape"]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(450);
    await page.evaluate(() => {
      Element.prototype.requestFullscreen = () => Promise.reject(new Error("blocked in test"));
      Element.prototype.webkitRequestFullscreen = () => Promise.reject(new Error("blocked in test"));
    });
    const before = await page.locator("#game-frame").boundingBox();
    const button = page.locator("#fullscreen-button");
    assert.ok(await button.isVisible(), "Fullscreen button visible in " + label);
    const buttonBox = await button.boundingBox();
    assert.ok(buttonBox && buttonBox.width >= 43.5 && buttonBox.height >= 43.5, "Fullscreen button is at least 44px in " + label);
    await press(button);
    await page.waitForFunction(() => document.body.classList.contains("tg-pseudo-fullscreen"), null, { timeout: 4000 });
    await page.waitForTimeout(350);
    const expanded = await page.evaluate(() => {
      const frame = document.querySelector("#game-frame").getBoundingClientRect();
      const dialog = document.querySelector("#game-dialog").getBoundingClientRect();
      const bar = document.querySelector(".dialog-bar").getBoundingClientRect();
      const actions = [...document.querySelectorAll(".dialog-actions > *")].filter(node => getComputedStyle(node).display !== "none").map(node => node.getBoundingClientRect());
      return { frameH: Math.round(frame.height), dialogH: Math.round(dialog.height), vh: innerHeight, barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), barH: Math.round(bar.height), actions: actions.length, smallActions: actions.filter(b => b.width < 43.5 || b.height < 43.5).length };
    });
    assert.ok(expanded.frameH > before.height + 20, `Pseudo-fullscreen gives the game more height in ${label}: ${Math.round(before.height)} → ${expanded.frameH}`);
    assert.ok(expanded.barTop >= -1 && expanded.barBottom <= height + 1, `Fullscreen exit controls stay on screen in ${label}`);
    assert.equal(expanded.smallActions, 0, `Fullscreen controls stay 44px in ${label}`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.body.classList.contains("tg-pseudo-fullscreen"), null, { timeout: 4000 });
    await page.waitForTimeout(300);
    assert.equal(await page.locator("#game-dialog").evaluate(node => node.open), true, "Escape leaves pseudo-fullscreen without closing the game");
    assert.equal(await page.locator("#fullscreen-button").getAttribute("aria-pressed"), "false");
    report.checks.push(`Fullscreen fallback (${label} ${width}x${height}): game height ${Math.round(before.height)} → ${expanded.frameH}px, all exit controls 44px and on screen; Escape returns to the normal player.`);
  }
  await press(page.locator("#close-dialog"));
  await page.waitForFunction(() => !document.querySelector("#game-dialog")?.open, null, { timeout: 5000 });
  assert.deepEqual(errors.filter(msg => !/serviceWorker|SecurityError/i.test(msg)), [], "No page errors in loading/fullscreen checks");
  await context.close();
}

async function checkHomeViewports(browser) {
  const context = await browser.newContext(contextOptions(390, 844));
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    await page.goto(url({ view: "starters" }), { waitUntil: "domcontentloaded" });
    await waitHome(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => {
      const keepY = window.scrollY;
      window.scrollTo(120, keepY);
      const horizontalScrollAttempt = window.scrollX;
      window.scrollTo(0, keepY);
      const vis = node => {
        if (!node) return false;
        const cs = getComputedStyle(node);
        if (cs.display === "none" || cs.visibility === "hidden") return false;
        const b = node.getBoundingClientRect();
        return b.width > 0 && b.height > 0;
      };
      const r = node => { const b = node.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
      const nav = document.querySelector("#tg-bottom-nav");
      const navVisible = vis(nav);
      const navItems = navVisible ? [...nav.querySelectorAll("a, button")].filter(vis).map(node => ({ ...r(node), label: (node.getAttribute("aria-label") || node.textContent || "").trim().slice(0, 18) })) : [];
      const overlaps = [];
      for (let i = 0; i < navItems.length; i++) for (let j = i + 1; j < navItems.length; j++) {
        const a = navItems[i], b = navItems[j];
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2) overlaps.push([a.label, b.label]);
      }
      const wide = [...document.querySelectorAll("body *")].filter(vis).filter(node => {
        const b = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        if (style.position === "fixed" && /tg-toast|tg-nav|tg-sheet|tg-touch|tg-player|player-/.test(node.id + node.className)) return false;
        return b.right > innerWidth + 2 && b.width > 8 && !node.closest(".tabs, .tg-collection-track, .tg-nav-body, .searchbox, .tg-suggestions");
      }).slice(0, 6).map(node => ({ tag: node.tagName.toLowerCase(), cls: String(node.className).slice(0, 30), right: Math.round(node.getBoundingClientRect().right) }));
      const search = document.querySelector("#search");
      const menu = document.querySelector("#tg-mobile-menu");
      const firstCard = document.querySelector("#catalog .game-card");
      const topbar = document.querySelector(".topbar");
      return {
        vw: innerWidth, vh: innerHeight, horizontalScrollAttempt,
        sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth,
        navVisible, navRows: navVisible ? new Set(navItems.map(x => x.t)).size : 0, navItems: navItems.map(x => ({ label: x.label, w: x.w, h: x.h, b: x.b })),
        navOverlaps: overlaps,
        navBottom: navVisible ? r(nav).b : null, navTop: navVisible ? r(nav).t : null,
        wide,
        search: vis(search) ? r(search) : null, searchFont: search ? parseFloat(getComputedStyle(search).fontSize) : 0,
        menu: vis(menu) ? r(menu) : null,
        firstCardTop: firstCard ? Math.round(firstCard.getBoundingClientRect().top + scrollY) : null,
        topbar: topbar ? r(topbar) : null,
        tabsScrolls: (() => { const tabs = document.querySelector(".catalog-layout > .tabs, .tabs"); return tabs ? tabs.scrollWidth > tabs.clientWidth + 2 : false; })()
      };
    });
    const expectNav = width <= 860 && height >= 521;
    const entry = { width, height, ...m, expectNav };
    report.viewports.push(entry);
    assert.ok(m.sw <= width + 1, `No horizontal page overflow at ${width}x${height}: ${m.sw}/${m.bsw}`);
    assert.equal(m.horizontalScrollAttempt, 0, `Page does not scroll sideways at ${width}x${height}`);
    assert.deepEqual(m.wide, [], `No elements spill past the viewport at ${width}x${height}: ${JSON.stringify(m.wide)}`);
    assert.equal(m.navVisible, expectNav, `Bottom navigation visibility matches the layout at ${width}x${height} (expected ${expectNav})`);
    if (expectNav) {
      assert.equal(m.navItems.length, 5, `Bottom navigation has 5 actions at ${width}x${height}`);
      assert.equal(m.navRows, 1, `Bottom navigation stays on one row at ${width}x${height}`);
      for (const item of m.navItems) assert.ok(item.w >= 43.5 && item.h >= 43.5, `Bottom nav target ${item.label} is 44px+ at ${width}x${height}: ${JSON.stringify(item)}`);
      assert.deepEqual(m.navOverlaps, [], `Bottom nav items do not overlap at ${width}x${height}`);
      assert.ok(m.navTop >= height * 0.82 && m.navBottom <= height + 1, `Bottom nav sits at the bottom of the viewport at ${width}x${height}`);
    }
    if (width <= 860) assert.ok(m.menu && m.menu.w >= 43.5 && m.menu.h >= 43.5, `Menu button is 44px at ${width}x${height}`);
    else assert.equal(m.menu, null, `Wide layout uses the desktop header without the mobile menu at ${width}x${height}`);
    if (m.search) {
      assert.ok(m.search.h >= 39.5 && m.search.r <= width + 1 && m.search.l >= -1, `Search stays in view at ${width}x${height}: ${JSON.stringify(m.search)}`);
      if (width <= 620) assert.ok(m.searchFont >= 15.5, `Search input is 16px at ${width}x${height}: ${m.searchFont}`);
    }
    assert.ok(m.firstCardTop !== null && m.firstCardTop < height * 1.75 + 260, `Games start near the top at ${width}x${height}: first card at ${m.firstCardTop}px`);
  }
  await context.close();
  report.checks.push(`Home layout verified at ${VIEWPORTS.map(v => v.join("x")).join(", ")}: no horizontal overflow, no wide elements, 44px menu, bottom nav one row with five 44px items on tall screens and hidden in short landscape/wide tablets, compact game start.`);
}

async function checkDedicatedPages(browser) {
  const pages = [["party.html", "Party Cup"], ["challenge.html", "Challenge"], ["workshop.html", "Workshop"], ["workshop-play.html", "Workshop play"], ["health.html", "Game Health"]];
  const sizes = [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768]];
  const context = await browser.newContext(contextOptions(390, 844));
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  for (const [file, label] of pages) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto(new URL(file, site).href, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
      const m = await page.evaluate(() => {
        const vis = node => Boolean(node && node.offsetParent !== null && getComputedStyle(node).display !== "none" && node.getBoundingClientRect().width > 0);
        const controls = [...document.querySelectorAll("button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea")].filter(vis).map(node => {
          const b = node.getBoundingClientRect();
          return { tag: node.tagName.toLowerCase(), text: (node.getAttribute("aria-label") || node.textContent || node.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 28), w: Math.round(b.width), h: Math.round(b.height), font: parseFloat(getComputedStyle(node).fontSize) };
        });
        const clipped = node => {
          for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
            if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(parent).overflowX)) return true;
          }
          return false;
        };
        const wide = [...document.querySelectorAll("body *")].filter(vis).filter(node => {
          const b = node.getBoundingClientRect();
          return b.right > innerWidth + 2 && b.width > 8 && !clipped(node);
        }).slice(0, 5).map(node => ({ tag: node.tagName.toLowerCase(), cls: String(node.className).slice(0, 30), w: Math.round(node.getBoundingClientRect().width) }));
        const main = document.querySelector("main") || document.body;
        const firstControls = [...main.querySelectorAll("button, a[href], input")].filter(vis).map(node => ({ text: (node.getAttribute("aria-label") || node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 30), ...(() => { const b = node.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), w: Math.round(b.width) }; })() }));
        window.scrollTo(120, window.scrollY);
        const horizontalScrollAttempt = window.scrollX;
        window.scrollTo(0, 0);
        return {
          vw: innerWidth, vh: innerHeight, horizontalScrollAttempt, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth,
          wide, smallControls: controls.filter(c => c.h < 43.5 || c.w < 43.5).slice(0, 8),
          smallFontInputs: controls.filter(c => (c.tag === "input" || c.tag === "select" || c.tag === "textarea") && c.font > 0 && c.font < 15.5),
          controls: controls.length, firstControl: firstControls[0] || null
        };
      });
      report.pages.push({ page: file, label, width, height, ...m });
      assert.ok(m.sw <= width + 1, `${label} has no horizontal overflow at ${width}x${height}: ${m.sw}/${m.bsw}`);
      assert.equal(m.horizontalScrollAttempt, 0, `${label} does not scroll sideways at ${width}x${height}`);
      assert.deepEqual(m.wide, [], `${label} has no elements spilling past the viewport at ${width}x${height}: ${JSON.stringify(m.wide)}`);
      assert.deepEqual(m.smallControls, [], `${label} buttons and fields are at least 44px at ${width}x${height}: ${JSON.stringify(m.smallControls)}`);
      assert.deepEqual(m.smallFontInputs, [], `${label} inputs use 16px text at ${width}x${height}`);
    }
  }
  await context.close();
  report.checks.push("Dedicated pages (Party Cup, Challenge, Workshop, Workshop play, Game Health) at 320x568, 390x844, 844x390, 768x1024 and 1024x768: no horizontal overflow, no viewport spill, all buttons/inputs 44px+, inputs 16px.");
}

(async () => {
  const browser = await launch();
  try {
    report.version = browser.version();
    await checkFeatures(browser);
    await checkLoadingAndFullscreen(browser);
    await checkHomeViewports(browser);
    await checkDedicatedPages(browser);
    report.passed = true;
  } catch (error) {
    report.issues.push(String(error && error.stack || error));
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`${browserName}: ${report.checks.length} checks, ${report.viewports.length} home viewports, ${report.pages.length} page records, ${report.sheets.length} sheets — ${report.passed ? "PASS" : "FAIL"}`);
    if (!report.passed) console.log(report.issues.join("\n").slice(0, 2000));
  }
})();
