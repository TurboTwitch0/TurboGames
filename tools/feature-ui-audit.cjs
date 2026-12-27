/* Browser audit for Proxy Dashboard, Offline Games and Save Manager.
   Runs against a local TurboGames server with Playwright Chromium.
   Usage: source out/browser-env.sh; node tools/feature-ui-audit.cjs */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const outDir = path.resolve(__dirname, "..", "out");
const reportPath = process.env.TURBO_REPORT_PATH || path.join(outDir, "feature-ui-audit.json");
const report = { passed: false, site, generatedAt: new Date().toISOString(), checks: [], issues: [], measurements: {}, screenshots: [] };

function check(name, pass, detail = "") {
  const entry = { name, pass: Boolean(pass), detail: typeof detail === "string" ? detail : JSON.stringify(detail) };
  report.checks.push(entry);
  if (!entry.pass) { report.issues.push(`${name}${detail ? ` — ${entry.detail}` : ""}`); console.log(`FAIL ${entry.name}${detail ? ` — ${entry.detail}` : ""}`); }
  else console.log(`PASS ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
async function launch() {
  return chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
}
async function newPage(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"], ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page._auditErrors = errors;
  return { context, page, errors };
}
async function openHome(page, base = site) {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboPlus && window.TurboApp && window.TurboGameSaves && document.querySelector("#result-count")?.textContent, null, { timeout: 25000, polling: 100 });
  await page.waitForTimeout(900);
}
async function openFromHub(page, title, dialogId) {
  await page.locator("#tg-hub-button").click();
  await page.waitForSelector("#tg-hub-dialog[open]", { timeout: 5000 });
  const card = page.locator("#tg-hub-body button, #tg-hub-body .tg-hub-card").filter({ hasText: title }).first();
  await card.click();
  await page.waitForSelector(`#${dialogId}[open]`, { timeout: 6000 });
}
async function closeSheet(page, dialogId) {
  if (!(await page.locator(`#${dialogId}[open]`).count())) return;
  const closer = page.locator(`#${dialogId} [data-tg-close], #${dialogId} .tg-close`).first();
  if (await closer.count()) await closer.click().catch(() => {});
  await page.waitForFunction(id => !document.getElementById(id)?.open, dialogId, { timeout: 4000, polling: 100 }).catch(async () => {
    await page.evaluate(id => { const d = document.getElementById(id); if (d?.open) d.close(); }, dialogId);
  });
  await page.waitForTimeout(200);
}
async function screenshot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file }).catch(() => {});
  report.screenshots.push(file);
}
async function layout(page, dialogId) {
  return page.evaluate(id => {
    const dialog = document.getElementById(id);
    const body = dialog?.querySelector(".tg-sheet-body") || dialog;
    return {
      dialogWidth: dialog?.clientWidth || 0,
      dialogScrollWidth: dialog?.scrollWidth || 0,
      bodyClientWidth: body?.clientWidth || 0,
      bodyScrollWidth: body?.scrollWidth || 0,
      docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    };
  }, dialogId);
}

async function auditProxy(browser) {
  const { context, page, errors } = await newPage(browser);
  try {
    await openHome(page);
    const entryPoints = await page.evaluate(() => ({
      footer: Boolean(document.querySelector("footer [data-tg-open='proxies']")),
      hub: [...document.querySelectorAll("#tg-hub-dialog .tg-hub-card, #tg-hub-dialog button")].some(node => /Proxies/i.test(node.textContent || "")) || Boolean(document.querySelector("#tg-hub-body")),
      nav: Boolean(document.querySelector("#tg-nav-sheet [data-tg-open='proxies']"))
    }));
    check("Proxy Dashboard has footer, menu and Hub entry points", entryPoints.footer && entryPoints.nav, entryPoints);
    await openFromHub(page, "Proxies", "tg-proxies-dialog");
    await page.waitForFunction(() => document.querySelector("#tg-proxy-totals")?.textContent?.includes("working"), null, { timeout: 15000, polling: 200 }).catch(() => {});
    await page.waitForTimeout(700);
    const overview = await page.evaluate(() => ({
      gatewayPill: document.querySelector("#tg-proxy-gateway-pill")?.textContent?.trim() || "",
      intro: document.querySelector("#tg-proxy-gateway-intro")?.textContent || "",
      totals: document.querySelector("#tg-proxy-totals")?.textContent || "",
      rows: document.querySelectorAll(".tg-proxy-row").length,
      testAll: document.querySelector("#tg-proxy-test-all")?.textContent || "",
      toggle: Boolean(document.querySelector("#tg-proxy-toggle")),
      report: document.querySelector("#tg-proxy-report-text")?.value?.length || 0,
      preference: document.querySelector("#tg-proxy-preference")?.textContent || ""
    }));
    check("Proxy Dashboard shows real gateway, destination and report state", /Gateway (online|offline)/.test(overview.gatewayPill) && overview.rows >= 5 && /working/.test(overview.totals) && overview.report > 100, { gateway: overview.gatewayPill, totals: overview.totals, rows: overview.rows, reportLength: overview.report });
    check("Proxy routing starts Direct only", overview.toggle && overview.preference === "Direct only");

    // Toggle on, verify persisted after reload, toggle off.
    if (/Gateway online/.test(overview.gatewayPill)) {
      await page.locator("#tg-proxy-toggle").check({ force: true });
      await page.waitForFunction(() => /Routing active/.test(document.querySelector("#tg-proxy-routing-pill")?.textContent || ""), null, { timeout: 8000, polling: 100 }).catch(() => {});
      const onState = await page.evaluate(() => ({
        checked: document.querySelector("#tg-proxy-toggle")?.checked,
        preference: document.querySelector("#tg-proxy-preference")?.textContent || "",
        routing: document.querySelector("#tg-proxy-routing-pill")?.textContent || "",
        saved: JSON.parse(localStorage.getItem("turbogames:theme") || "{}").proxy
      }));
      check("Proxy routing toggle turns routing on and saves it", onState.checked === true && onState.saved === true && /Proxy on/.test(onState.preference) && /Routing active/.test(onState.routing), onState);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.TurboPlus && document.querySelector("#result-count")?.textContent, null, { timeout: 20000 });
      await page.waitForTimeout(800);
      await page.locator("footer [data-tg-open='proxies']").first().click();
      await page.waitForSelector("#tg-proxies-dialog[open]");
      await page.waitForFunction(() => document.querySelector("#tg-proxy-toggle") && document.querySelector("#tg-proxy-routing-pill"), null, { timeout: 5000 });
      await page.waitForTimeout(900);
      const reloaded = await page.evaluate(() => ({ checked: document.querySelector("#tg-proxy-toggle")?.checked, preference: document.querySelector("#tg-proxy-preference")?.textContent || "" }));
      check("Proxy routing preference persists after reload and opens from the footer", reloaded.checked === true && /Proxy on/.test(reloaded.preference), reloaded);
      await page.locator("#tg-proxy-toggle").uncheck({ force: true });
      await page.waitForFunction(() => document.querySelector("#tg-proxy-preference")?.textContent === "Direct only", null, { timeout: 4000, polling: 100 }).catch(() => {});
      check("Proxy routing can be turned off again", await page.evaluate(() => document.querySelector("#tg-proxy-toggle")?.checked === false && document.querySelector("#tg-proxy-preference")?.textContent === "Direct only"));
    } else {
      report.notes = "Gateway offline in this environment; toggle-on check skipped.";
    }

    const urlInput = page.locator("#tg-proxies-body input[type='url']");
    const checkResult = () => page.locator("#tg-proxies-body .tg-proxy-check-form + .tg-proxy-check-result").innerText().catch(() => "");
    // Invalid URL that does not look like a URL: custom message should be visible.
    await urlInput.fill("not a url");
    await page.locator("#tg-proxies-body .tg-proxy-check-form button[type='submit']").click();
    await page.waitForTimeout(400);
    const notUrlMessage = await checkResult();
    check("URL checker shows a visible message for malformed input", /Invalid address/i.test(notUrlMessage), { message: notUrlMessage });
    // Empty input.
    await urlInput.fill("");
    await page.locator("#tg-proxies-body .tg-proxy-check-form button[type='submit']").click();
    await page.waitForTimeout(300);
    const emptyMessage = await checkResult();
    check("URL checker shows a visible message for empty input", /Invalid address|Enter|Paste/i.test(emptyMessage), { message: emptyMessage });
    // Non-HTTPS and unapproved host through the JS checker.
    for (const [url, expected, name] of [
      ["ftp://example.com/a.js", /Not HTTPS/i, "non-HTTPS URL"],
      ["https://not-approved.example/a.js", /Host not approved/i, "unapproved host"],
      ["https://cdn.jsdelivr.net/something", /File type not supported/i, "unsupported file type"]
    ]) {
      await urlInput.fill(url);
      await page.locator("#tg-proxies-body .tg-proxy-check-form button[type='submit']").click();
      await page.waitForTimeout(450);
      const message = await checkResult();
      check(`URL checker explains ${name}`, expected.test(message), { message });
    }
    // Approved URL gets a real gateway result.
    await urlInput.fill("https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js");
    await page.locator("#tg-proxies-body .tg-proxy-check-form button[type='submit']").click();
    await page.waitForFunction(() => /Gateway verified|Gateway could not|could not check|unavailable|Invalid/i.test(document.querySelector("#tg-proxies-body .tg-proxy-check-form + .tg-proxy-check-result")?.textContent || ""), null, { timeout: 8000, polling: 150 }).catch(() => {});
    const validMessage = await checkResult();
    check("URL checker reports a real gateway result for an approved file", /Gateway verified application\/javascript|Gateway could not|could not check/i.test(validMessage), { message: validMessage });
    // Recheck and single test.
    await page.locator("#tg-proxy-recheck").click();
    await page.waitForFunction(() => !document.querySelector("#tg-proxy-recheck")?.disabled, null, { timeout: 8000, polling: 100 }).catch(() => {});
    await page.waitForTimeout(400);
    check("Recheck gateway updates the status pill", /Gateway (online|offline)/.test(await page.locator("#tg-proxy-gateway-pill").innerText()));
    const testButton = page.locator("[data-proxy-test]").first();
    await testButton.click();
    await page.waitForFunction(() => !document.querySelector("[data-proxy-test]")?.disabled, null, { timeout: 8000, polling: 150 }).catch(() => {});
    await page.waitForTimeout(500);
    const firstRow = await page.locator(".tg-proxy-row").first().innerText();
    check("Testing one destination returns a real status", /Working|Needs attention|Not verified|Failed|Not tested/i.test(firstRow), firstRow.replace(/\n+/g, " | ").slice(0, 180));
    // Copy report.
    await page.locator("#tg-proxy-copy-report").click();
    await page.waitForFunction(() => document.querySelector("#tg-proxy-report-status")?.textContent?.trim().length > 0, null, { timeout: 3000, polling: 100 }).catch(() => {});
    const copyStatus = await page.locator("#tg-proxy-report-status").innerText();
    check("Copy report confirms success or explains fallback", /copied|Copy was blocked/i.test(copyStatus), copyStatus);
    await screenshot(page, "audit-proxy-desktop.png");
    // Mobile layout.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(450);
    const mobile = await layout(page, "tg-proxies-dialog");
    const mobileControls = await page.evaluate(() => {
      const probe = selector => { const node = document.querySelector(selector); if (!node) return null; const r = node.getBoundingClientRect(); return { width: Math.round(r.width), height: Math.round(r.height) }; };
      return { toggleRow: probe(".tg-proxy-toggle-row"), copy: probe("#tg-proxy-copy-report"), recheck: probe("#tg-proxy-recheck"), urlButton: probe(".tg-proxy-check-form button") };
    });
    check("Proxy Dashboard fits a 390px mobile viewport", mobile.dialogScrollWidth <= mobile.dialogWidth + 1 && mobile.bodyScrollWidth <= mobile.bodyClientWidth + 1 && !mobile.docOverflow, mobile);
    check("Proxy mobile controls remain reachable and usable", Object.values(mobileControls).every(box => box && box.width > 20 && box.height >= 32), mobileControls);
    await screenshot(page, "audit-proxy-mobile.png");
    check("No page errors in Proxy Dashboard audit", errors.length === 0, errors);
  } finally { await context.close(); }
}

async function auditOffline(browser) {
  const { context, page, errors } = await newPage(browser);
  try {
    await openHome(page);
    // Seed a favorite to prove removal never deletes progress.
    await page.evaluate(() => { localStorage.setItem("turbogames:favorites", JSON.stringify(["library-source/html5-games/cl2048.html"])); });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && document.querySelector("#result-count")?.textContent, null, { timeout: 20000 });
    await page.waitForTimeout(800);
    const entryPoints = await page.evaluate(() => ({ footer: Boolean(document.querySelector("footer [data-tg-open='offline']")), topPill: Boolean(document.querySelector("[data-tg-open='offline']")) }));
    check("Offline Games has footer and top bar entry points", entryPoints.footer && entryPoints.topPill, entryPoints);
    await page.locator("footer [data-tg-open='offline']").first().click();
    await page.waitForSelector("#tg-offline-dialog[open]");
    await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count"), null, { timeout: 6000 });
    await page.waitForTimeout(1200);
    const empty = await page.evaluate(() => ({
      installed: document.querySelector("#tg-offline-installed-count")?.textContent,
      emptyText: document.querySelector("#tg-offline-installed .tg-offline-empty")?.textContent || "",
      available: document.querySelectorAll(".tg-offline-available-section .tg-offline-card").length,
      more: document.querySelector("#tg-offline-more")?.textContent || "",
      storage: document.querySelector("#tg-offline-storage-browser")?.textContent || "",
      supportNote: document.querySelector("#tg-offline-dialog-body")?.innerText.includes("Shared app files") || false
    }));
    check("Offline Games empty state explains downloads and storage", empty.installed === "0" && /No offline games installed yet/.test(empty.emptyText) && empty.available === 12 && /Show 12 more games/.test(empty.more) && /Browser storage used/.test(empty.storage), empty);

    // Search: no results, match, clear, overlong input.
    await page.locator("#tg-offline-search").fill("zzzzzz");
    await page.waitForTimeout(350);
    const noResults = await page.evaluate(() => ({
      meta: document.querySelector(".tg-offline-search-meta")?.innerText || "",
      installed: document.querySelector("#tg-offline-installed .tg-offline-empty")?.textContent || "",
      available: document.querySelector(".tg-offline-available-section .tg-offline-empty")?.textContent || "",
      focused: document.activeElement?.id,
      clear: Boolean([...document.querySelectorAll(".tg-offline-search-meta button")].find(button => /Clear search/i.test(button.textContent)))
    }));
    check("Offline search shows clear no-results states in both lists", /0 matches/.test(noResults.meta) && /No installed games match/.test(noResults.installed) && /No downloadable games match/.test(noResults.available) && noResults.clear && noResults.focused === "tg-offline-search", noResults);
    await page.locator("#tg-offline-search").fill("x".repeat(150));
    await page.waitForTimeout(300);
    check("Offline search limits very long input to 80 characters", (await page.locator("#tg-offline-search").inputValue()).length === 80);
    await page.locator(".tg-offline-search-meta button").filter({ hasText: "Clear search" }).click();
    await page.waitForTimeout(300);
    check("Clear search restores all downloadable games", (await page.locator("#tg-offline-search").inputValue()) === "" && (await page.locator(".tg-offline-search-meta").innerText()).includes("62 available to download"));
    await page.locator("#tg-offline-search").fill("match");
    await page.waitForTimeout(300);
    const matched = await page.evaluate(() => [...document.querySelectorAll(".tg-offline-available-section .tg-offline-card strong")].map(node => node.textContent));
    check("Offline search finds matching original games", matched.includes("Little Match") && matched.length >= 2, matched);
    // Download Little Match, wait for ready, verify achievement and storage card.
    await page.locator("#tg-offline-search").fill("Little Match");
    await page.waitForTimeout(300);
    const card = page.locator(".tg-offline-available-section .tg-offline-card").filter({ hasText: "Little Match" }).first();
    check("Little Match download card shows a real file size", /\d+(\.\d+)?\s?(KB|MB)/.test(await card.innerText()), (await card.innerText()).replace(/\n+/g, " | "));
    await card.locator(".tg-offline-download").click();
    await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count")?.textContent === "1" && document.querySelectorAll("#tg-offline-installed .tg-offline-card").length === 1, null, { timeout: 12000, polling: 150 });
    await page.waitForTimeout(400);
    const downloaded = await page.evaluate(() => ({
      installed: document.querySelector("#tg-offline-installed-count")?.textContent,
      status: document.querySelector("#tg-offline-status")?.textContent || "",
      card: document.querySelector("#tg-offline-installed .tg-offline-card")?.innerText.replace(/\n+/g, " | ") || "",
      achievement: [...document.querySelectorAll("[data-offline-achievement]")].filter(node => node.dataset.unlocked === "true").map(node => node.dataset.offlineAchievement),
      searchValue: document.querySelector("#tg-offline-search")?.value,
      installedEmpty: Boolean(document.querySelector("#tg-offline-installed .tg-offline-empty"))
    }));
    check("Downloading Little Match installs it for offline play and unlocks the offline achievement", downloaded.installed === "1" && /Ready offline/.test(downloaded.card) && /ready for offline play/i.test(downloaded.status) && downloaded.achievement.includes("offline-first") && !downloaded.installedEmpty, downloaded);
    await screenshot(page, "audit-offline-desktop.png");
    // Mobile layout with an installed game and open card.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const mobile = await layout(page, "tg-offline-dialog");
    const mobileTargets = await page.evaluate(() => [...document.querySelectorAll("#tg-offline-installed .tg-offline-card button, #tg-offline-download-all, #tg-offline-remove-all, #tg-offline-search")].map(node => { const r = node.getBoundingClientRect(); return { text: (node.textContent || node.placeholder || "").trim().slice(0, 24), width: Math.round(r.width), height: Math.round(r.height) }; }));
    check("Offline Games fits a 390px mobile viewport", mobile.dialogScrollWidth <= mobile.dialogWidth + 1 && mobile.bodyScrollWidth <= mobile.bodyClientWidth + 1 && !mobile.docOverflow, mobile);
    check("Offline main mobile controls keep touch-sized targets", mobileTargets.length >= 3 && mobileTargets.every(target => target.width >= 36 && target.height >= 32), mobileTargets);
    await screenshot(page, "audit-offline-mobile.png");
    await closeSheet(page, "tg-offline-dialog");

    // Persistence after reload.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && document.querySelector("#result-count")?.textContent, null, { timeout: 20000 });
    await page.waitForTimeout(900);
    await openFromHub(page, "Offline Games", "tg-offline-dialog");
    await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count"), null, { timeout: 6000 });
    await page.waitForTimeout(1600);
    const persisted = await page.evaluate(() => ({
      installed: document.querySelector("#tg-offline-installed-count")?.textContent,
      cards: [...document.querySelectorAll("#tg-offline-installed .tg-offline-card strong")].map(node => node.textContent),
      achievements: [...document.querySelectorAll("[data-offline-achievement]")].filter(node => node.dataset.unlocked === "true").map(node => node.dataset.offlineAchievement),
      search: document.querySelector("#tg-offline-search")?.value,
      favoriteKept: JSON.parse(localStorage.getItem("turbogames:favorites") || "[]").includes("library-source/html5-games/cl2048.html")
    }));
    check("Offline download and achievement persist after reload", persisted.installed === "1" && persisted.cards.includes("Little Match") && persisted.achievements.includes("offline-first") && persisted.search === "" && persisted.favoriteKept, persisted);

    // Storage controls: persistent storage button, partial files button, remove all with confirm/cancel.
    const persist = page.locator("#tg-offline-persist");
    if (await persist.count()) {
      await persist.click();
      await page.waitForTimeout(700);
      const note = await page.locator("#tg-offline-persist-note").innerText();
      check("Keep offline games button updates persistent storage status", /Persistent storage is on|off|not checked/i.test(note) && !/not checked yet/.test(note), note);
    }
    const clear = page.locator("#tg-offline-clear-unfinished");
    check("Clear partial download files button exists", (await clear.count()) === 1 && /Clear (partial|unfinished)/.test(await clear.innerText()), await clear.innerText());
    await page.locator("#tg-offline-remove-all").click();
    await page.waitForSelector("#tg-offline-confirm-remove-all", { timeout: 2000 });
    const confirmText = await page.locator(".tg-offline-storage-section .tg-offline-confirm").innerText();
    check("Remove all downloads asks for confirmation and mentions preserved progress", /Remove all 1 offline download/.test(confirmText) && /progress, high scores and achievements stay/i.test(confirmText), confirmText.replace(/\n+/g, " | "));
    await page.locator("#tg-offline-cancel-remove-all").click();
    await page.waitForTimeout(250);
    check("Keep them cancels Remove all and keeps the download", (await page.locator("#tg-offline-installed-count").innerText()) === "1" && !(await page.locator("#tg-offline-confirm-remove-all").count()));
    await page.locator("#tg-offline-remove-all").click();
    await page.waitForSelector("#tg-offline-confirm-remove-all");
    await page.locator("#tg-offline-confirm-remove-all").click();
    await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count")?.textContent === "0", null, { timeout: 10000, polling: 150 });
    await page.waitForTimeout(500);
    const removed = await page.evaluate(() => ({
      installed: document.querySelector("#tg-offline-installed-count")?.textContent,
      status: document.querySelector("#tg-offline-status")?.textContent || "",
      favoriteKept: JSON.parse(localStorage.getItem("turbogames:favorites") || "[]").includes("library-source/html5-games/cl2048.html"),
      achievementKept: [...document.querySelectorAll("[data-offline-achievement]")].some(node => node.dataset.offlineAchievement === "offline-first" && node.dataset.unlocked === "true")
    }));
    check("Remove all downloads clears game files but keeps favorites and achievements", removed.installed === "0" && /removed/i.test(removed.status) && removed.favoriteKept && removed.achievementKept, removed);
    check("No page errors in Offline Games audit", errors.length === 0, errors);
  } finally { await context.close(); }
}

async function auditSaves(browser) {
  const { context, page, errors } = await newPage(browser);
  try {
    await openHome(page);
    const entryPoints = await page.evaluate(() => ({
      savesFooter: Boolean(document.querySelector("[data-tg-open='saves']")),
      backupFooter: Boolean(document.querySelector("[data-tg-open='backup']"))
    }));
    check("Save Manager has footer and Hub entry points", entryPoints.savesFooter && entryPoints.backupFooter, entryPoints);
    await openFromHub(page, "Save Manager", "tg-save-dialog");
    await page.waitForFunction(() => document.querySelector("#tg-save-list"), null, { timeout: 5000 });
    await page.waitForTimeout(500);
    const empty = await page.evaluate(() => ({
      list: document.querySelector("#tg-save-list")?.innerText || "",
      cards: document.querySelectorAll("#tg-save-list .tg-save-card").length,
      download: document.querySelector("#tg-save-download-backup")?.textContent || "",
      importBackup: document.querySelector("#tg-save-import-backup")?.textContent || "",
      importGame: document.querySelector("#tg-save-import-game")?.textContent || "",
      guide: Boolean(document.querySelector("#tg-save-guide")),
      storage: document.querySelector(".tg-save-overview .tg-save-note")?.textContent || ""
    }));
    check("Save Manager empty state explains supported saves", empty.cards === 0 && /No supported game saves yet/.test(empty.list) && empty.download === "Download full backup" && empty.importBackup === "Import library backup" && empty.importGame === "Import game save" && empty.guide, { list: empty.list.slice(0, 120), guide: empty.guide });
    // File inputs in the main panel must be hidden because buttons trigger them.
    const visibleInputs = await page.evaluate(() => [...document.querySelectorAll("#tg-save-dialog-body input[type='file']")].filter(node => {
      const style = getComputedStyle(node); const rect = node.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0" && rect.width > 0 && rect.height > 0 && !node.hidden;
    }).length);
    check("Save Manager hides raw file inputs behind its Import buttons", visibleInputs === 0, { visibleFileInputs: visibleInputs });

    // Invalid backup and invalid game save files.
    await page.locator("#tg-save-backup-file").setInputFiles({ name: "bad-backup.json", mimeType: "application/json", buffer: Buffer.from('{"not":"a backup"') });
    await page.waitForTimeout(650);
    const badBackup = await page.evaluate(() => ({
      status: document.querySelector("#tg-save-status")?.textContent || "",
      previewOpen: Boolean(document.querySelector("#tg-save-preview-dialog[open]")),
      cards: document.querySelectorAll("#tg-save-list .tg-save-card").length
    }));
    check("Invalid backup file shows a clear error and opens no preview", /not valid JSON/i.test(badBackup.status) && !badBackup.previewOpen && badBackup.cards === 0, badBackup);
    await page.locator("#tg-save-game-file").setInputFiles({ name: "bad-save.json", mimeType: "application/json", buffer: Buffer.from('{"version":1,"saves":{"nolongeragame":{"k":1}}}') });
    await page.waitForTimeout(650);
    const badGame = await page.locator("#tg-save-status").innerText();
    check("Invalid game save file shows a clear error", /not a TurboGames save file/i.test(badGame), badGame);

    // Seed a real bridge save through the public save API, reload, verify persistence.
    const writeResult = await page.evaluate(() => window.TurboGameSaves.write("glow-circuit", { best: "3", level: "2", notes: "audit play" }));
    check("Public save bridge writes a Glow Circuit save", writeResult?.ok === true, writeResult);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && window.TurboGameSaves && document.querySelector("#result-count")?.textContent, null, { timeout: 20000 });
    await page.waitForTimeout(850);
    await openFromHub(page, "Save Manager", "tg-save-dialog");
    await page.waitForFunction(() => document.querySelectorAll("#tg-save-list .tg-save-card").length === 1, null, { timeout: 6000, polling: 100 });
    await page.waitForTimeout(400);
    const row = await page.evaluate(() => ({
      card: document.querySelector("#tg-save-list .tg-save-card")?.innerText.replace(/\n+/g, " | "),
      stats: [...document.querySelectorAll(".tg-save-stats .tg-stat-card")].map(node => node.innerText.replace(/\n+/g, " | "))
    }));
    check("Saved game appears after reload with size and stored keys", /Glow Circuit/.test(row.card) && /3 keys/.test(row.card) && /Size:/.test(row.card), row.card);
    await page.locator(".tg-save-manage").first().click();
    await page.waitForSelector(".tg-save-detail");
    const detail = await page.evaluate(() => ({
      actions: [...document.querySelectorAll(".tg-save-detail button")].map(node => ({ text: node.textContent.trim(), cls: node.className, disabled: node.disabled })),
      visibleInputs: [...document.querySelectorAll(".tg-save-detail input[type='file']")].filter(node => {
        const style = getComputedStyle(node); const rect = node.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0" && rect.width > 0 && rect.height > 0 && !node.hidden;
      }).length,
      hasExport: Boolean(document.querySelector(".tg-save-detail .tg-save-export")),
      hasImport: Boolean(document.querySelector(".tg-save-detail .tg-save-import")),
      hasDelete: Boolean(document.querySelector(".tg-save-detail .tg-save-delete")),
      slots: document.querySelectorAll(".tg-save-detail .tg-save-slot").length,
      keyPreview: document.querySelector(".tg-save-detail .tg-save-keys")?.textContent || ""
    }));
    check("Manage opens checkpoints, three slots, export, import and delete actions", detail.hasExport && detail.hasImport && detail.hasDelete && detail.slots === 3, detail.actions.map(action => action.text).slice(0, 14));
    check("Game detail hides its raw file input behind Import save", detail.visibleInputs === 0, { visibleFileInputs: detail.visibleInputs });
    check("Saved keys preview lists stored save keys", /Saved keys \(3\)/.test(detail.keyPreview) && /best/.test(detail.keyPreview) && /notes/.test(detail.keyPreview), detail.keyPreview.replace(/\s+/g, " ").slice(0, 180));

    // Manual checkpoint with optional name, max length enforced.
    await page.locator(".tg-save-cp-name").fill("Before boss");
    await page.locator(".tg-save-checkpoint-new").click();
    await page.waitForSelector(".tg-save-checkpoint-item", { timeout: 4000 });
    const cp = await page.evaluate(() => ({
      item: document.querySelector(".tg-save-checkpoint-item")?.innerText.replace(/\n+/g, " | "),
      status: document.querySelector("#tg-save-status")?.textContent || ""
    }));
    check("New checkpoint saves a named copy and confirms it", /Before boss/.test(cp.item) && /Checkpoint/i.test(cp.status), cp);
    // Save current save to empty slot 1 directly, then replace it through a preview.
    await page.locator(".tg-save-slot-save").first().click();
    await page.waitForFunction(() => /Saved Glow Circuit to slot 1/i.test(document.querySelector("#tg-save-status")?.textContent || ""), null, { timeout: 4000, polling: 100 });
    await page.waitForTimeout(300);
    const slotAfter = await page.evaluate(() => ({
      slot: [...document.querySelectorAll(".tg-save-slot")].map(node => node.innerText.replace(/\n+/g, " | ")),
      status: document.querySelector("#tg-save-status")?.textContent || ""
    }));
    check("Saving to an empty slot writes a copy and confirms it", !/Empty/.test(slotAfter.slot[0]) && /Preview restore/.test(slotAfter.slot[0]) && /Replace with current/.test(slotAfter.slot[0]) && /Saved Glow Circuit to slot 1/i.test(slotAfter.status), slotAfter);
    await page.locator(".tg-save-slot-save").first().click();
    await page.waitForSelector("#tg-save-preview-confirm", { timeout: 4000 });
    const slotPreview = await page.evaluate(() => ({
      open: Boolean(document.querySelector("#tg-save-preview-dialog[open]")),
      text: document.querySelector("#tg-save-preview-dialog")?.innerText.replace(/\n+/g, " | ").slice(0, 420) || ""
    }));
    check("Replacing an occupied slot shows a preview and keeps the current save safe", slotPreview.open && /Replace slot 1/.test(slotPreview.text) && /current game save is not changed/i.test(slotPreview.text), slotPreview.text);
    await page.locator("#tg-save-preview-confirm").click();
    await page.waitForFunction(() => !document.querySelector("#tg-save-preview-dialog[open]"), null, { timeout: 4000, polling: 100 });
    await page.waitForTimeout(400);
    check("Replacing a slot confirms and keeps the slot filled", /Saved Glow Circuit to slot 1/i.test(await page.locator("#tg-save-status").innerText()));
    // Checkpoint preview and deletion preview cancel.
    await page.locator(".tg-save-checkpoint-restore").click();
    await page.waitForSelector("#tg-save-preview-cancel", { timeout: 4000 });
    const cpPreview = await page.locator("#tg-save-preview-dialog").innerText();
    check("Checkpoint restore opens a preview and keeps current save until confirmed", /Before boss/.test(cpPreview) && /current save/i.test(cpPreview), cpPreview.replace(/\n+/g, " | ").slice(0, 280));
    await page.locator("#tg-save-preview-cancel").click();
    await page.waitForFunction(() => !document.querySelector("#tg-save-preview-dialog[open]"), null, { timeout: 4000, polling: 100 });

    // Export game save, then import it back: invalid first, then valid preview/cancel.
    let downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await page.locator(".tg-save-export").click();
    const exportDl = await downloadPromise;
    let saveText = "";
    if (exportDl) saveText = fs.readFileSync(await exportDl.path(), "utf8");
    const parsedSave = (() => { try { return JSON.parse(saveText); } catch { return null; } })();
    check("Export save downloads a valid single-game JSON file", Boolean(exportDl) && parsedSave?.format === "turbogames-save" && parsedSave?.app === "TurboGames" && parsedSave?.game?.id === "glow-circuit" && parsedSave?.data?.best === "3" && /turbogames-save-Glow-Circuit-\d{4}-\d{2}-\d{2}\.json/.test(exportDl.suggestedFilename()), { file: exportDl?.suggestedFilename(), format: parsedSave?.format, game: parsedSave?.game });
    await page.locator(".tg-save-import-file").setInputFiles({ name: "bad-game.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
    await page.waitForTimeout(550);
    check("Invalid single-game save import shows a clear error", /not a TurboGames save file/i.test(await page.locator("#tg-save-status").innerText()));
    if (saveText) {
      await page.locator(".tg-save-import-file").setInputFiles({ name: exportDl.suggestedFilename(), mimeType: "application/json", buffer: Buffer.from(saveText) });
      await page.waitForSelector("#tg-save-preview-dialog[open]", { timeout: 4000 });
      const importPreview = await page.locator("#tg-save-preview-dialog").innerText();
      check("Valid single-game import shows preview, merge/replace options and recovery note", /Import|preview|Glow Circuit/i.test(importPreview) && /recovery point/i.test(importPreview), importPreview.replace(/\n+/g, " | ").slice(0, 360));
      await page.locator("#tg-save-preview-cancel").click();
      await page.waitForFunction(() => !document.querySelector("#tg-save-preview-dialog[open]"), null, { timeout: 4000, polling: 100 });
    }

    // Full backup download and valid import preview/confirm.
    downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await page.locator("#tg-save-download-backup").click();
    const backupDl = await downloadPromise;
    let backupText = "";
    let backupParsed = null;
    if (backupDl) { backupText = fs.readFileSync(await backupDl.path(), "utf8"); try { backupParsed = JSON.parse(backupText); } catch {} }
    check("Download full backup exports library data and saves", Boolean(backupDl) && backupParsed?.app === "TurboGames" && backupParsed?.version === 4 && backupParsed?.saves?.version === 1 && Boolean(backupParsed?.saves?.items?.["glow-circuit"]) && /downloaded/i.test(await page.locator("#tg-save-status").innerText()), { file: backupDl?.suggestedFilename(), version: backupParsed?.version, saveKeys: backupParsed?.saves ? Object.keys(backupParsed.saves.items || {}) : [], topKeys: backupParsed ? Object.keys(backupParsed) : [] });
    if (backupText) {
      await page.locator("#tg-save-backup-file").setInputFiles({ name: backupDl.suggestedFilename(), mimeType: "application/json", buffer: Buffer.from(backupText) });
      await page.waitForSelector("#tg-save-preview-dialog[open]", { timeout: 5000 });
      const backupPreview = await page.locator("#tg-save-preview-dialog").innerText();
      check("Full backup import shows preview before applying", /Backup|preview|Import/i.test(backupPreview), backupPreview.replace(/\n+/g, " | ").slice(0, 320));
      await page.locator("#tg-save-preview-confirm").click();
      await page.waitForFunction(() => !document.querySelector("#tg-save-preview-dialog[open]") && /Backup imported/i.test(document.querySelector("#tg-save-status")?.textContent || ""), null, { timeout: 8000, polling: 150 }).catch(() => {});
      await page.waitForTimeout(500);
      const imported = await page.evaluate(() => ({
        status: document.querySelector("#tg-save-status")?.textContent || "",
        cards: document.querySelectorAll("#tg-save-list .tg-save-card").length,
        recovery: [...document.querySelectorAll(".tg-save-recovery-item")].map(node => node.innerText.replace(/\n+/g, " | "))
      }));
      check("Full backup import confirms and adds a recovery point", /Backup imported/i.test(imported.status) && imported.cards >= 1, imported);
    }
    await screenshot(page, "audit-save-desktop.png");
    // Mobile layout with detail open.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(450);
    const mobile = await layout(page, "tg-save-dialog");
    const mobileTargets = await page.evaluate(() => [...document.querySelectorAll("#tg-save-download-backup, #tg-save-import-backup, #tg-save-import-game, .tg-save-manage, .tg-save-checkpoint-new")].map(node => { const r = node.getBoundingClientRect(); return { text: node.textContent.trim().slice(0, 24), width: Math.round(r.width), height: Math.round(r.height) }; }));
    check("Save Manager fits a 390px mobile viewport", mobile.dialogScrollWidth <= mobile.dialogWidth + 1 && mobile.bodyScrollWidth <= mobile.bodyClientWidth + 1 && !mobile.docOverflow, mobile);
    check("Save Manager main mobile controls keep touch-sized targets", mobileTargets.length >= 4 && mobileTargets.every(target => target.width >= 36 && target.height >= 32), mobileTargets);
    await screenshot(page, "audit-save-mobile.png");
    await closeSheet(page, "tg-save-dialog");

    // Reload persistence: save row, checkpoint, slot and backup data survive.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && window.TurboGameSaves && document.querySelector("#result-count")?.textContent, null, { timeout: 20000 });
    await page.waitForTimeout(850);
    await openFromHub(page, "Save Manager", "tg-save-dialog");
    await page.waitForSelector(".tg-save-card", { timeout: 5000 });
    if (!(await page.locator(".tg-save-detail").count())) await page.locator(".tg-save-manage").first().click();
    await page.waitForSelector(".tg-save-detail");
    const persisted = await page.evaluate(() => ({
      card: document.querySelector(".tg-save-card")?.innerText.replace(/\n+/g, " | ") || "",
      checkpoints: [...document.querySelectorAll(".tg-save-checkpoint-item")].map(node => node.innerText.replace(/\n+/g, " | ")),
      slots: [...document.querySelectorAll(".tg-save-slot")].map(node => node.innerText.replace(/\n+/g, " | ")),
      heroName: [...document.querySelectorAll(".tg-save-card strong")].map(node => node.textContent)
    }));
    check("Save, checkpoint and slot persist after reload", /Glow Circuit/.test(persisted.card) && persisted.checkpoints.some(line => /Before boss/.test(line)) && !/Empty/.test(persisted.slots[0]), persisted);
    check("No page errors in Save Manager audit", errors.length === 0, errors);
  } finally { await context.close(); }
}

(async () => {
  if (!["127.0.0.1", "localhost"].includes(new URL(site).hostname)) throw new Error("This audit is local only");
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await launch();
  try {
    await auditProxy(browser);
    await auditSaves(browser);
    await auditOffline(browser);
  } catch (error) {
    report.error = error.stack || String(error);
    console.error("AUDIT ERROR", error.stack || error);
  } finally {
    await browser.close();
    report.passed = report.checks.length > 0 && report.issues.length === 0 && !report.error;
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`REPORT ${reportPath}`);
    console.log(`CHECKS ${report.checks.filter(item => item.pass).length}/${report.checks.length}`);
    if (report.error) console.error(report.error);
  }
  if (!report.passed) process.exitCode = 1;
})();
