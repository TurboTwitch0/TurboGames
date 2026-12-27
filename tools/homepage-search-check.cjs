/* Homepage organization, library-first layout, shelves, search quality and responsive checks. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, "../reports/homepage-search-check.json");

// Read the real catalog in Node so filter counts are compared with the data,
// not with hand-written numbers.
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../catalog.js"), "utf8"), context);
const catalog = context.window.TURBO_CATALOG;

const hasTouchSupport = item => {
  const tags = item.tags || [];
  const source = item.source || item.id || "";
  return tags.includes("touch") || Boolean(item.touchPad)
    || item.category === "emulator" || Boolean(item.emulatorLauncher)
    || item.playerAssets === "nds" || item.playerAssets === "arcade"
    || source.startsWith("games/") || source.startsWith("library-source/html5-games/tgo-")
    || /^library-source\/(?:html5-games|flash)\/cl(?:2048|1\.|superliquidsoccer|doodlejumpgoober)/.test(source);
};
const supportsController = item => item.category === "emulator" || Boolean(item.emulatorLauncher) || /controller|gamepad/i.test(item.controls || "");
const engineOf = item => {
  const id = item.id || "";
  const source = item.source || id;
  const tags = item.tags || [];
  if (item.category === "emulator" || item.emulatorLauncher) return "emulator";
  if (item.playerAssets === "construct" || tags.includes("construct") || /construct/i.test(source)) return "construct";
  if (/scratch/i.test(source) || tags.includes("scratch")) return "scratch";
  if (/godot/i.test(source) || tags.includes("godot")) return "godot";
  if (item.category === "flash" || tags.includes("flash")) return "flash";
  if (tags.includes("original") || tags.includes("turbo original") || source.startsWith("games/") || id.startsWith("library-source/html5-games/tgo-")) return "arcade";
  if (tags.includes("html5") || tags.includes("html5-games") || item.category === "games") return "html5";
  return "other";
};
const isMultiplayer = item => (item.tags || []).includes("multiplayer");
const expectedCounts = {
  touch: catalog.filter(hasTouchSupport).length,
  controller: catalog.filter(supportsController).length,
  multiplayer: catalog.filter(isMultiplayer).length,
  arcade: catalog.filter(item => engineOf(item) === "arcade").length,
  html5: catalog.filter(item => engineOf(item) === "html5").length,
  construct: catalog.filter(item => engineOf(item) === "construct").length
};

const urlFor = (parameters = {}) => {
  const url = new URL(site);
  url.search = "";
  url.hash = "";
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  return url.href;
};
const resultTotal = async page => Number((await page.locator("#result-count").innerText()).replace(/[^\d]/g, "").slice(0, 9)) || 0;
const waitHome = async (page, url = urlFor()) => {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboApp && window.TurboPlus && document.querySelector("#result-count")?.textContent);
};
const waitShelves = async page => {
  await page.waitForFunction(() => document.querySelectorAll("#tg-shelves .tg-shelf").length > 3, null, { timeout: 15000 });
  await page.waitForTimeout(500);
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  const report = {
    passed: false,
    site: site.origin,
    method: "Real Chromium checks against the full 3,166-title catalog on desktop, phone and tablet viewports, plus CPU-throttled search timing.",
    expectedCounts,
    checks: [],
    timings: {},
    viewports: [],
    issues: []
  };
  let contextBrowser;
  try {
    contextBrowser = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
    await contextBrowser.addInitScript(() => {
      try {
        if (!localStorage.getItem("turbogames:__homeSeeded")) {
          if (!localStorage.getItem("turbogames:favorites")) localStorage.setItem("turbogames:favorites", JSON.stringify(["library-source/html5-games/cl2048.html", "library-source/flash/clrun.html"]));
          if (!localStorage.getItem("turbogames:recent")) localStorage.setItem("turbogames:recent", JSON.stringify(["library-source/flash/clrun.html", "orbit-breaker"]));
          if (!localStorage.getItem("turbogames:plus:playlists")) localStorage.setItem("turbogames:plus:playlists", JSON.stringify([{ id: "c-home-test", name: "Rainy Sunday", games: ["library-source/html5-games/cl2048.html", "orbit-breaker"], createdAt: 1, updatedAt: 1 }]));
          localStorage.setItem("turbogames:__homeSeeded", "1");
        }
      } catch { /* storage can be blocked */ }
    });
    const page = await contextBrowser.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    // ---------------------------------------------------------------- Homepage
    await waitHome(page);
    await waitShelves(page);
    const shelves = await page.evaluate(() => [...document.querySelectorAll("#tg-shelves .tg-shelf")].map(node => ({
      id: node.dataset.shelf || "",
      title: node.querySelector("h2")?.textContent?.trim() || "",
      text: (node.textContent || "").replace(/\s+/g, " ").trim().slice(0, 220)
    })));
    const shelf = id => shelves.find(entry => entry.id === id);
    assert.ok(shelf("continue")?.title === "Recently played", "Recently played shelf should render from seeded recent titles");
    assert.match(shelf("continue").text, /Run|Orbit Breaker/, "Recently played shelf should list the recent games");
    assert.ok(shelf("favorites")?.title === "Your favorites", "Favorites shelf should render for saved games");
    assert.match(shelf("favorites").text, /2048|Run/, "Favorites shelf should list saved games");
    assert.ok(shelf("recommended")?.title === "Recommended for you", "Recommendations shelf should render");
    assert.match(shelf("recommended").text, /on this device/i, "Recommendation text should say picks use local activity");
    assert.ok(shelf("categories")?.title === "Browse by category", "Category shelf should render");
    assert.ok(shelf("recent")?.title === "Recently added", "Recently added shelf should render");
    const repaired = shelf("updated");
    assert.ok(repaired?.title === "Recently repaired", "Repaired shelf title should be Recently repaired");
    assert.match(repaired.text, /recently updated/i, "Repaired shelf should keep its updated wording");
    assert.match(repaired.text, /Jelly Mario|Cold Front|Angry Birds Online/, "Repaired shelf should list real repaired titles");
    const friends = shelf("friends");
    assert.ok(friends?.title === "Play with friends", "Multiplayer shelf should render");
    assert.match(friends.text, /of [\d,]+ multiplayer titles/, "Multiplayer shelf should show real counts");
    const friendsInfo = await page.evaluate(() => {
      const shelfNode = document.querySelector('[data-shelf="friends"]');
      return {
        chips: [...shelfNode.querySelectorAll(".tg-chip")].map(chip => ({ label: chip.textContent.trim(), pressed: chip.getAttribute("aria-pressed") })),
        cards: shelfNode.querySelectorAll(".tg-mini-card").length
      };
    });
    assert.ok(friendsInfo.chips.some(chip => /^All\s*[\d,]+$/.test(chip.label) && chip.pressed === "true"), "Multiplayer All chip should show a real count: " + JSON.stringify(friendsInfo.chips));
    assert.ok(friendsInfo.cards > 3, "Multiplayer shelf should show several games");
    // Multiplayer chip filter really changes the list.
    const onlineChip = page.locator('[data-shelf="friends"] .tg-chip', { hasText: "Online" });
    await onlineChip.click();
    await page.waitForFunction(() => document.querySelector('[data-shelf="friends"] .tg-chip[aria-pressed="true"]')?.textContent.startsWith("Online"));
    const onlineCount = await page.evaluate(() => document.querySelectorAll('[data-shelf="friends"] .tg-mini-card').length);
    assert.ok(onlineCount > 0, "Online multiplayer chip should show online titles");
    report.checks.push("Homepage shelves show recent plays, favorites, recommendations, real category counts, recently added, recently repaired, and multiplayer discovery with real counts and working chips.");

    // Categories shelf jumps to the matching filter.
    await page.locator('[data-shelf="categories"] .tg-genre-tile').first().click();
    await page.waitForFunction(() => new URL(location.href).searchParams.get("genre"));
    const chosenGenre = new URL(page.url()).searchParams.get("genre");
    assert.ok(chosenGenre && chosenGenre !== "all", "Category tile should set a genre filter");
    await waitHome(page);

    // Better featured presentation: support chips follow the active card.
    const featuredBefore = await page.evaluate(() => ({
      title: document.querySelector("#featured-title").textContent,
      chips: [...document.querySelectorAll("#featured-support .featured-chip")].map(chip => chip.textContent)
    }));
    assert.ok(featuredBefore.chips.length > 0, "Featured game should show support or genre chips");
    await page.locator("#featured-next").click();
    await page.waitForFunction(title => document.querySelector("#featured-title").textContent !== title, featuredBefore.title);
    const featuredAfter = await page.evaluate(() => ({
      title: document.querySelector("#featured-title").textContent,
      chips: [...document.querySelectorAll("#featured-support .featured-chip")].map(chip => chip.textContent)
    }));
    assert.notEqual(featuredAfter.title, featuredBefore.title);
    assert.ok(featuredAfter.chips.length > 0, "Each featured game should show its own chips");
    report.checks.push("Featured game cards show real genre and mode chips that update with the carousel.");

    // ------------------------------------------------------- Search quality
    const searchState = async (query) => {
      return page.evaluate(async value => {
        window.TurboApp.setSearchQuery(value);
        await new Promise(resolve => setTimeout(resolve, 30));
        return {
          total: Number((document.querySelector("#result-count").textContent.match(/[\d,]+/) || ["0"])[0].replace(/,/g, "")),
          first: document.querySelector(".card-launch")?.getAttribute("aria-label") || "",
          titles: [...document.querySelectorAll(".card-launch")].slice(0, 6).map(button => button.getAttribute("aria-label")),
          assist: document.querySelector("#search-assist").hidden ? "" : document.querySelector("#search-assist-text").textContent,
          correction: document.querySelector("#search-assist-apply").hidden ? "" : document.querySelector("#search-assist-apply").textContent,
          empty: !document.querySelector("#empty-state").hidden,
          emptyTitle: document.querySelector("#empty-title").textContent
        };
      }, query);
    };
    const typoCorrection = await searchState("firday night funkin");
    assert.ok(typoCorrection.total > 0, "A misspelled multiword title should still find results");
    assert.ok(typoCorrection.titles.some(title => /Friday Night Funkin/i.test(title)), "Misspelled FNF query should return Friday Night Funkin: " + JSON.stringify(typoCorrection));
    assert.match(typoCorrection.assist, /Did you mean “friday night funkin”/i, "Misspelled query should offer a spelling correction: " + typoCorrection.assist);
    assert.match(typoCorrection.correction, /friday night funkin/i);
    const fuzzySingle = await searchState("minecrft");
    assert.ok(fuzzySingle.total > 5, "Misspelled single word should use fuzzy matching");
    assert.ok(fuzzySingle.titles.some(title => /Minecraft/i.test(title)), "minecrft should find Minecraft titles");
    assert.match(fuzzySingle.assist, /Did you mean “minecraft”/i);
    const aliasFnf = await searchState("fnf");
    assert.ok(aliasFnf.total > 20, "Alias fnf should find Friday Night Funkin titles");
    assert.ok(aliasFnf.titles.some(title => /FNF|Friday Night Funkin/i.test(title)), "fnf alias results should include FNF titles");
    const aliasGta = await searchState("gta");
    assert.ok(aliasGta.total > 5, "Alias gta should find Grand Theft Auto titles");
    const exactScope = await searchState("mario");
    assert.ok(exactScope.total > 50 && exactScope.titles.every(title => /mario/i.test(title)), "Normal search stays exact and does not add fuzzy noise");
    const noMatch = await searchState("zzzzqqq");
    assert.equal(noMatch.empty, true, "No-match search should show the empty state");
    assert.equal(noMatch.emptyTitle, "No matches");
    assert.match(noMatch.assist, /No exact matches/);
    // Apply the correction from the assist bar.
    await searchState("firday night funkin");
    await page.locator("#search-assist-apply").click();
    await page.waitForFunction(() => document.querySelector("#search").value === "friday night funkin");
    await page.waitForFunction(() => Number((document.querySelector("#result-count").textContent.match(/[\d,]+/) || ["0"])[0].replace(/,/g, "")) > 0);
    assert.equal(await page.locator("#search-assist").evaluate(node => node.hidden), true, "Assist bar should hide after applying the correction");
    report.checks.push("Search fixes typos and misspellings, uses alternate names (fnf, gta), keeps normal searches exact, shows a did-you-mean bar, and applies the correction.");

    // Search history and keyboard navigation in suggestions.
    await page.locator("#search").fill("fnf");
    await page.locator("#search").press("Enter");
    await page.waitForFunction(() => new URL(location.href).searchParams.get("q") === "fnf");
    await page.locator("#clear-query").click();
    await page.waitForFunction(() => !new URL(location.href).searchParams.get("q"));
    await page.locator("#search").click();
    await page.locator(".tg-suggestion-recent").first().waitFor({ state: "visible" });
    assert.equal((await page.locator(".tg-suggestion-recent").first().innerText()).includes("fnf"), true, "Search history should keep the last search");
    await page.locator("#search").fill("minecrft");
    await page.locator(".tg-suggestion-correct").waitFor({ state: "visible" });
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(() => document.querySelector(".tg-suggestion.is-active")?.dataset.correct === "1");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#search").value === "minecraft");
    await page.waitForFunction(() => Number((document.querySelector("#result-count").textContent.match(/[\d,]+/) || ["0"])[0].replace(/,/g, "")) > 0);
    report.checks.push("Keyboard arrows highlight suggestions, Enter applies the highlighted correction, and recent searches are saved.");

    // Saved and collection scopes inside suggestions and collections search.
    await page.locator("#search").fill("2048");
    await page.locator(".tg-suggestion-saved").waitFor({ state: "visible" });
    await page.locator(".tg-suggestion-collection").waitFor({ state: "visible" });
    await page.locator(".tg-suggestion-saved").click();
    await page.waitForFunction(() => new URL(location.href).searchParams.get("view") === "saved" && new URL(location.href).searchParams.get("q") === "2048");
    await page.waitForFunction(() => document.querySelector(".tabs .tab.is-active")?.textContent.includes("Saved"));
    assert.equal(await resultTotal(page), 1, "Search inside favorites should find the saved 2048 title only");
    // Open the collection search from the suggestions with a collection name.
    await page.locator("#clear-query").click();
    await page.locator("#search").fill("rainy");
    await page.locator(".tg-suggestion-collection").waitFor({ state: "visible" });
    const collectionRow = await page.locator(".tg-suggestion-collection").innerText();
    assert.match(collectionRow, /Rainy Sunday/);
    await page.locator(".tg-suggestion-collection").click();
    await page.waitForFunction(() => document.querySelector("#tg-collections-dialog")?.open);
    await page.waitForFunction(() => document.querySelector("#tg-col-search")?.value === "rainy");
    assert.equal(await page.locator(".tg-col-game").count(), 2, "Searching a collection by name shows its games");
    await page.locator("#tg-col-search").fill("2048");
    await page.waitForTimeout(200);
    assert.equal(await page.locator(".tg-col-game").count(), 1, "Collection search filters its games");
    assert.match(await page.locator(".tg-col-count").innerText(), /1 of 2/);
    await page.locator("#tg-collections-dialog [data-tg-close]").first().click();
    await page.waitForFunction(() => !document.querySelector("#tg-collections-dialog")?.open);
    report.checks.push("Suggestions search saved games and collections; the collections panel has its own live search.");

    // --------------------------------------------------------- Search filters
    const filterChecks = [
      ["touch=yes", expectedCounts.touch],
      ["controller=yes", expectedCounts.controller],
      ["players=multi", expectedCounts.multiplayer],
      ["engine=arcade", expectedCounts.arcade],
      ["engine=html5", expectedCounts.html5],
      ["engine=construct", expectedCounts.construct]
    ];
    for (const [query, expected] of filterChecks) {
      await waitHome(page, urlFor({ view: "all", ...Object.fromEntries([query.split("=")]) }));
      await page.waitForFunction(() => document.querySelector("#result-count")?.textContent);
      const total = await resultTotal(page);
      assert.equal(total, expected, `Filter ${query} should show every matching catalog title: ${total} vs ${expected}`);
      assert.ok(total > 0, `Filter ${query} should not be empty`);
    }
    // Pick the filters with real controls in the Advanced filters dialog.
    await waitHome(page, urlFor({ view: "all" }));
    await page.locator("#tg-open-advanced").click();
    await page.waitForFunction(() => document.querySelector("#tg-advanced-dialog")?.open);
    const optionLabels = await page.locator("#tg-advanced-dialog select").evaluateAll(nodes => nodes.map(node => [...node.options].map(option => option.textContent)));
    assert.ok(optionLabels.some(options => options.some(text => /Works with touch controls/.test(text))), "Touch filter should be in the dialog");
    assert.ok(optionLabels.some(options => options.some(text => /Works with a controller/.test(text))), "Controller filter should be in the dialog");
    assert.ok(optionLabels.some(options => options.some(text => /Turbo Arcade/.test(text))), "Engine filter should be in the dialog");
    await page.locator("#tg-adv-touch").selectOption("yes");
    await page.locator("#tg-adv-engine").selectOption("html5");
    await page.waitForFunction(() => new URL(location.href).searchParams.get("touch") === "yes" && new URL(location.href).searchParams.get("engine") === "html5");
    const combinedExpected = catalog.filter(item => hasTouchSupport(item) && engineOf(item) === "html5").length;
    await page.waitForFunction(expected => Number((document.querySelector("#result-count").textContent.match(/[\d,]+/) || ["0"])[0].replace(/,/g, "")) === expected, combinedExpected);
    assert.match(await page.locator("#active-filters").innerText(), /Touch controls/);
    assert.match(await page.locator("#active-filters").innerText(), /HTML5/);
    await page.locator("#tg-advanced-dialog .tg-close").click();
    report.checks.push("Multiplayer, touch, controller and engine filters match the real catalog counts and update the URL and active filter chips.");

    // -------------------------------------------------- Library first layout
    await waitHome(page);
    await waitShelves(page);
    await page.locator("#hero-theme").click();
    await page.waitForFunction(() => document.querySelector("#tg-theme-dialog")?.open);
    await page.locator(".tg-pref-row", { hasText: "Homepage layout" }).locator("button", { hasText: "Library first" }).click();
    await page.waitForFunction(() => document.documentElement.dataset.home === "library");
    const storedLayout = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:theme")).homeLayout);
    assert.equal(storedLayout, "library", "Library first choice should be saved");
    await page.locator("#tg-theme-dialog .tg-close").click();
    await page.waitForTimeout(200);
    const libraryLayout = await page.evaluate(() => {
      const welcome = document.querySelector(".welcome");
      const shelvesNode = document.querySelector("#tg-shelves");
      const catalogNode = document.querySelector("#catalog");
      return {
        welcome: getComputedStyle(welcome).display,
        shelves: getComputedStyle(shelvesNode).display,
        ribbon: getComputedStyle(document.querySelector("#feature-ribbon")).display,
        catalogTop: Math.round(catalogNode.getBoundingClientRect().top),
        cardTop: Math.round(document.querySelector(".game-card")?.getBoundingClientRect().top || 0),
        searchBottom: Math.round(document.querySelector(".searchbox").getBoundingClientRect().bottom)
      };
    });
    assert.equal(libraryLayout.welcome, "none", "Library first should hide the hero");
    assert.equal(libraryLayout.shelves, "none", "Library first should hide the shelves");
    assert.equal(libraryLayout.ribbon, "none", "Library first should hide the shortcut ribbon");
    assert.ok(libraryLayout.catalogTop < 180, "Library first should put the catalog near the top: " + libraryLayout.catalogTop);
    assert.ok(libraryLayout.cardTop > libraryLayout.searchBottom && libraryLayout.cardTop < 900, "Library first should show game cards right away");
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitHome(page);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.home), "library", "Library first should persist after reload");
    // Motion preference still turns the optional shelf animation off.
    await page.evaluate(() => {
      const look = JSON.parse(localStorage.getItem("turbogames:theme"));
      look.homeLayout = "discover";
      look.motion = "off";
      localStorage.setItem("turbogames:theme", JSON.stringify(look));
      // The Themes motion choice syncs to Performance Center animations.
      const perf = JSON.parse(localStorage.getItem("turbogames:performance") || "null");
      if (perf?.settings) {
        perf.preset = "custom";
        perf.settings.animations = "off";
        localStorage.setItem("turbogames:performance", JSON.stringify(perf));
      }
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitHome(page);
    await waitShelves(page);
    assert.equal(await page.locator("#tg-shelves .tg-shelf").first().evaluate(node => getComputedStyle(node).animationName), "none", "Calm motion should disable shelf animation");
    await page.evaluate(() => {
      const look = JSON.parse(localStorage.getItem("turbogames:theme"));
      look.motion = "on";
      localStorage.setItem("turbogames:theme", JSON.stringify(look));
      const perf = JSON.parse(localStorage.getItem("turbogames:performance") || "null");
      if (perf?.settings) {
        perf.preset = "custom";
        perf.settings.animations = "full";
        localStorage.setItem("turbogames:performance", JSON.stringify(perf));
      }
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitHome(page);
    await waitShelves(page);
    report.checks.push("Library first is an option in Themes & layout, persists after reload, hides the hero and shelves, and puts the game grid right below the header. Calm motion disables shelf animation.");

    // Section editor includes the new shelves.
    await page.locator("#hero-theme").click();
    await page.waitForFunction(() => document.querySelector("#tg-theme-dialog")?.open);
    const editLabels = await page.locator(".tg-section-edit-row").allInnerTexts();
    assert.ok(editLabels.some(text => /Recently played/.test(text)), "Section editor should list Recently played");
    assert.ok(editLabels.some(text => /Your favorites/.test(text)), "Section editor should list favorites");
    assert.ok(editLabels.some(text => /Browse by category/.test(text)), "Section editor should list categories");
    assert.ok(editLabels.some(text => /Recently repaired/.test(text)), "Section editor should list repaired games");
    await page.locator(".tg-section-edit-row", { hasText: "Browse by category" }).locator("button", { hasText: "Hide" }).click();
    await page.waitForFunction(() => !document.querySelector('[data-shelf="categories"]'));
    await page.locator(".tg-section-edit-row", { hasText: "Browse by category" }).locator("button", { hasText: "Show" }).click();
    await page.waitForFunction(() => Boolean(document.querySelector('[data-shelf="categories"]')));
    await page.locator("#tg-theme-dialog .tg-close").click();
    report.checks.push("Customizable homepage sections include recently played, favorites, categories and repaired games, and hide/show still works.");

    // ------------------------------------------------------------ Search speed
    const measure = async () => page.evaluate(async () => {
      const times = [];
      for (const query of ["mario", "racing", "firday night funkin", "minecrft", "puzzle 2048"]) {
        const started = performance.now();
        window.TurboApp.setSearchQuery(query);
        await new Promise(resolve => requestAnimationFrame(() => resolve()));
        times.push(performance.now() - started);
      }
      return times;
    });
    // Warm the index with one query, then measure.
    await page.evaluate(() => window.TurboApp.setSearchQuery("warm"));
    await page.waitForTimeout(120);
    const desktopTimes = await measure();
    const desktopMax = Math.max(...desktopTimes);
    report.timings.desktopMs = desktopTimes.map(value => Math.round(value));
    assert.ok(desktopMax < 400, "Search should stay fast on desktop: " + report.timings.desktopMs.join(", "));
    const cdp = await contextBrowser.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const slowTimes = await measure();
    const slowMax = Math.max(...slowTimes);
    report.timings.slowCpu6xMs = slowTimes.map(value => Math.round(value));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    assert.ok(slowMax < 1500, "Search should stay usable on a slow CPU (6x slower): " + report.timings.slowCpu6xMs.join(", "));
    report.checks.push(`Search stays responsive: desktop max ${Math.round(desktopMax)} ms, 6x slower CPU max ${Math.round(slowMax)} ms (index warm, includes one frame).`);

    // ------------------------------------------- Desktop keyboard + empty state
    await page.evaluate(() => window.TurboApp.setSearchQuery(""));
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("/");
    await page.waitForFunction(() => document.activeElement?.id === "search");
    await page.keyboard.type("zzzzqqq");
    await page.waitForFunction(() => document.querySelector("#empty-state") && !document.querySelector("#empty-state").hidden);
    await page.locator("#clear-search").click();
    await page.waitForFunction(() => !new URL(location.href).searchParams.get("q") && document.querySelectorAll(".card-launch").length > 3);
    report.checks.push("Slash key focuses search and the empty state reset button restores the catalog with keyboard support.");

    // ----------------------------------------------------- Responsive layouts
    for (const [width, height, touch] of [[1440, 1000, false], [1024, 768, false], [768, 1024, true], [390, 844, true], [320, 568, true]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem("turbogames:favorites", JSON.stringify(["library-source/html5-games/cl2048.html"]));
          localStorage.setItem("turbogames:recent", JSON.stringify(["library-source/flash/clrun.html"]));
        } catch { /* ignore */ }
      });
      const mobile = await ctx.newPage();
      const mobileErrors = [];
      mobile.on("pageerror", error => mobileErrors.push(error.message));
      await waitHome(mobile, urlFor({ home: "library" }));
      await mobile.waitForTimeout(500);
      const layout = await mobile.evaluate(() => {
        const card = document.querySelector(".game-card")?.getBoundingClientRect();
        const search = document.querySelector(".searchbox")?.getBoundingClientRect();
        const heading = document.querySelector(".section-heading h2")?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          cardTop: Math.round(card?.top || 0),
          cardWidth: Math.round(card?.width || 0),
          searchHeight: Math.round(search?.height || 0),
          headingHeight: Math.round(heading?.height || 0)
        };
      });
      assert.ok(layout.overflow <= 1, `${width}x${height} library-first layout overflows by ${layout.overflow}px`);
      assert.ok(layout.cardTop < height && layout.cardTop > layout.searchHeight, `${width}x${height} first card should be visible below search: ${JSON.stringify(layout)}`);
      assert.ok(layout.cardWidth >= 110, `${width}x${height} cards should stay usable`);
      // Library first must not add horizontal overflow to the default discover homepage either.
      await waitHome(mobile);
      await waitShelves(mobile);
      const desktopOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(desktopOverflow <= 1, `${width}x${height} discover homepage overflows by ${desktopOverflow}px`);
      assert.deepEqual(mobileErrors, [], `${width}x${height} page errors`);
      report.viewports.push({ width, height, libraryCardTop: layout.cardTop, overflow: layout.overflow, discoverOverflow: desktopOverflow });
      await ctx.close();
    }
    report.checks.push("Desktop, tablet and phone layouts (320 to 1440px) have no horizontal overflow; Library first shows the first game card above the fold.");

    assert.deepEqual(errors, [], "Page errors on desktop run");
    report.passed = true;
    console.log(`PASS homepage shelves, featured, search quality, filters, library-first, speed and responsive layouts (${report.checks.length} groups, ${report.viewports.length} viewports)`);
  } catch (error) {
    report.issues.push(String(error && error.stack || error).slice(0, 1600));
    console.error(error);
    process.exitCode = 1;
  } finally {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    await browser.close();
  }
})();
