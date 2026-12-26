/* Focused checks for real player Save, Share, fullscreen state, and small layouts. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, request } = require('playwright');

const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, '../reports/player-tools-check.json');
function siteURL(parameters = {}) {
  const url = new URL(site);
  url.search = '';
  url.hash = '';
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  return url.href;
}

async function run() {
  const browser = await chromium.launch({ executablePath:(process.env.TURBO_CHROMIUM||'/usr/bin/chromium'), headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const report = { passed: false, site, checks: [], screenshots: [] };
  let api;
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true,
      permissions: ['clipboard-read', 'clipboard-write'] });
    if (!['127.0.0.1', 'localhost'].includes(new URL(site).hostname)) {
      // Match the existing hosted checks: inherited proxy, trusted TLS, no bypass.
      const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
      api = await request.newContext({ ...(proxy ? { proxy: { server: proxy } } : {}), timeout: 25000 });
      await context.route(/^https?:\/\//, async route => {
        const incoming = route.request();
        try {
          const response = await api.fetch(incoming.url(), { method: incoming.method(), headers: incoming.headers(),
            ...(incoming.postDataBuffer() ? { data: incoming.postDataBuffer() } : {}), failOnStatusCode: false });
          await route.fulfill({ response });
          await response.dispose();
        } catch { await route.abort().catch(() => {}); }
      });
    }
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const board = () => page.frameLocator('#game-frame').locator('#board');
    const gameOpen = async () => {
      await page.waitForFunction(() => document.querySelector('#game-dialog').open);
      await board().waitFor({ state: 'visible' });
    };
    const shareClosed = async () => {
      await page.locator('#player-share').waitFor({ state: 'hidden' });
      // A native dialog close hides descendants before its queued close event.
      await page.waitForFunction(() => document.querySelector('#share-game').getAttribute('aria-expanded') === 'false');
      assert.equal(await page.locator('#share-game').getAttribute('aria-expanded'), 'false');
    };
    const noOverflow = async label => {
      const size = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth }));
      assert.ok(size.document <= size.width && size.body <= size.width, label + ': ' + JSON.stringify(size));
    };
    await page.goto(siteURL({ view: 'games', q: 'orbit', sort: 'title-asc', available: '1', embed: '1' }), { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Open Orbit Breaker', exact: true }).click();
    await gameOpen();
    const initial = await page.evaluate(() => ({ url: location.href, history: history.length }));
    await page.locator('#save-active-game').click();
    await page.waitForFunction(() => document.querySelector('#save-active-game').getAttribute('aria-pressed') === 'true'
      && document.querySelector('#player-save-feedback').textContent.includes('saved'));
    assert.equal(await page.locator('#save-active-game').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:favorites')).includes('orbit-breaker')), true);
    assert.match(await page.locator('#player-save-feedback').textContent(), /saved/);
    assert.deepEqual(await page.evaluate(() => ({ url: location.href, history: history.length })), initial);
    report.checks.push('Player Save updates the real browser-local library and accessible feedback without navigating or adding history');

    await page.locator('#share-game').click();
    assert.equal(await page.locator('#share-game').getAttribute('aria-expanded'), 'true');
    const link = await page.locator('#game-share-link').inputValue();
    assert.equal(link, siteURL({ play: 'orbit-breaker' }));
    assert.equal(await page.locator('#game-share-link').getAttribute('readonly'), '');
    const selectedLink = () => page.locator('#game-share-link').evaluate(node => node === document.activeElement
      && node.selectionStart === 0 && node.selectionEnd === node.value.length);
    assert.equal(await selectedLink(), true);
    await page.locator('#copy-game-link').click();
    await page.waitForFunction(() => document.querySelector('#share-feedback').textContent.startsWith('Link copied'));
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link, 'Native clipboard should actually contain the shared link');
    assert.deepEqual(await page.evaluate(() => ({ url: location.href, history: history.length })), initial);
    report.checks.push('Share generates only the actual play route; a trusted user click writes that exact link to the real native clipboard');

    await page.evaluate(() => {
      window.__turboClipboardWrite = navigator.clipboard.writeText;
      window.__turboCopyAttempts = 0;
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true,
        value: () => {
          window.__turboCopyAttempts++;
          return new Promise((resolve, reject) => Object.assign(window, { finishTestCopy: resolve, denyTestCopy: reject }));
        }
      });
    });
    const copy = page.locator('#copy-game-link');
    await copy.focus();
    await page.keyboard.press('Enter');
    assert.equal(await copy.getAttribute('aria-disabled'), 'true');
    assert.equal(await copy.evaluate(node => node === document.activeElement), true, 'Pending keyboard copy retains focus');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.__turboCopyAttempts), 1, 'Pending copy ignores repeat activation');
    await page.evaluate(() => window.finishTestCopy());
    await page.waitForFunction(() => document.querySelector('#copy-game-link').textContent === 'Copied');
    assert.equal(await copy.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__turboCopyAttempts === 2);
    const closeShare = page.locator('#close-share');
    await closeShare.focus();
    await page.evaluate(() => window.denyTestCopy(new Error('test denial after moving focus')));
    await page.getByText(/Select the link and use your browser’s Copy command/).waitFor();
    assert.equal(await closeShare.evaluate(node => node === document.activeElement), true, 'Late copy denial preserves newer focus');
    report.checks.push('Keyboard copy keeps focus while pending and after success, ignores repeat activation, and leaves newer focus alone after denial');

    // Controlled denial fixture exercises manual recovery without declaring success.
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async () => { throw new Error('test denial'); } });
    });
    await page.locator('#copy-game-link').click();
    await page.waitForFunction(() => document.querySelector('#share-feedback').textContent.includes('Automatic copying is unavailable'));
    assert.equal(await selectedLink(), true);
    assert.notEqual((await page.locator('#copy-game-link').textContent()).trim(), 'Copied', 'Denied copy must not claim success');
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: window.__turboClipboardWrite }));
    await page.keyboard.press('Escape');
    await shareClosed();
    assert.equal(await page.locator('#game-dialog').evaluate(node => node.open), true);
    assert.equal(await page.locator('#share-game').evaluate(node => node === document.activeElement), true);
    await page.locator('#share-game').click();
    await page.locator('#close-share').click();
    await shareClosed();
    assert.equal(await page.locator('#share-game').evaluate(node => node === document.activeElement), true);
    report.checks.push('A denied clipboard request selects the link with honest recovery; Escape or Close dismisses Share first and restores keyboard focus');

    const sibling = await context.newPage();
    await sibling.goto(siteURL({ view: 'all', q: 'Orbit Breaker' }), { waitUntil: 'domcontentloaded' });
    const siblingSave = sibling.locator('.game-card').filter({ has: sibling.getByRole('button', { name: 'Open Orbit Breaker', exact: true }) }).locator('.save-game');
    await siblingSave.click();
    await page.waitForFunction(() => document.querySelector('#save-active-game').getAttribute('aria-pressed') === 'false');
    await siblingSave.click();
    await page.waitForFunction(() => document.querySelector('#save-active-game').getAttribute('aria-pressed') === 'true');
    await sibling.close();
    report.checks.push('The active game Save button stays synchronized with real favorite changes made in another tab');

    await page.locator('#share-game').click();
    await page.locator('#reload-game').click();
    await shareClosed();
    await board().waitFor({ state: 'visible' });
    assert.equal(await page.locator('#save-active-game').getAttribute('aria-pressed'), 'true');
    await page.locator('#share-game').click();
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector('#game-dialog').open);
    await shareClosed();
    await page.goForward();
    await gameOpen();
    await shareClosed();
    assert.equal(await page.locator('#game-share-link').inputValue(), link);
    const orbitSource = await page.evaluate(() => window.TURBO_CATALOG.find(item => item.id === 'orbit-breaker').source);
    const sourceURL = new URL(orbitSource.split('/').map(encodeURIComponent).join('/'), siteURL()).href;
    // Restart of a loaded game reuses its downloaded page, so it still works when the source is offline.
    let failSource = true;
    let cachedReloadRequests = 0;
    const orbitRoute = async route => {
      cachedReloadRequests++;
      return failSource
        ? route.fulfill({ status: 503, contentType: 'text/plain', body: 'controlled test failure' }) : route.fallback();
    };
    await page.route(sourceURL, orbitRoute);
    // A cached restart can finish within one frame, so watch for the loading state instead of polling for it.
    await page.evaluate(() => {
      const node = document.querySelector('#player-loading');
      window.__sawReloadLoading = !node.hidden;
      new MutationObserver(() => { if (!node.hidden) window.__sawReloadLoading = true; })
        .observe(node, { attributes: true, attributeFilter: ['hidden'] });
    });
    await page.locator('#reload-game').click();
    await gameOpen();
    await page.locator('#player-loading').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => Boolean(window.__sawReloadLoading)), true, 'Cached restart shows the loading state');
    assert.equal(await page.locator('#player-recovery').isVisible(), false, 'Cached page restart must not fail while the source is offline');
    assert.equal(cachedReloadRequests, 0, 'Cached page restart must reuse the downloaded page without contacting the offline source');
    await page.unroute(sourceURL, orbitRoute);
    // A cold page has no cached game page. A failed download must show the real recovery panel and Retry must download it.
    // Keep the service worker out of this fresh tab so the controlled 503 stays in the page network layer.
    const coldContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
    await coldContext.addInitScript(() => {
      try { if (window.ServiceWorkerContainer) ServiceWorkerContainer.prototype.register = () => new Promise(() => {}); } catch {}
    });
    const cold = await coldContext.newPage();
    cold.setDefaultTimeout(15000);
    const coldErrors = [];
    cold.on('pageerror', error => coldErrors.push(error.message));
    const coldRoute = async route => failSource
      ? route.fulfill({ status: 503, contentType: 'text/plain', body: 'controlled test failure' }) : route.fallback();
    await cold.route(sourceURL, coldRoute);
    await cold.goto(siteURL({ play: 'orbit-breaker' }), { waitUntil: 'domcontentloaded' });
    await cold.locator('#player-recovery').waitFor({ state: 'visible' });
    assert.equal(await cold.locator('#retry-game').isVisible(), true, 'A failed uncached download must offer Retry');
    failSource = false;
    await cold.locator('#retry-game').click();
    await cold.frameLocator('#game-frame').locator('#board').waitFor({ state: 'visible' });
    await cold.locator('#player-loading').waitFor({ state: 'hidden' });
    await cold.locator('#player-recovery').waitFor({ state: 'hidden' });
    await cold.close();
    await coldContext.close();
    assert.deepEqual(coldErrors, []);
    report.checks.push('Restart and Back/Forward reset stale sharing without losing favorites; a cached page restarts offline while an uncached game recovers through the actual Retry flow');

    for (const [width, height, name] of [[1440, 1000, 'desktop'], [390, 844, 'mobile'], [320, 844, 'narrow'], [560, 320, 'landscape560'], [667, 375, 'landscape']]) {
      await page.setViewportSize({ width, height });
      await noOverflow(name + ' document');
      const controls = await page.locator('.dialog-actions .icon-button').evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { id: node.id, label: node.getAttribute('aria-label'), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
      }));
      assert.equal(controls.length, 9, 'All nine player actions must stay visible, including Add to collection, guide, and focus mode');
      for (const id of ['tg-player-info', 'tg-focus-button']) assert.ok(controls.some(c => c.id === id || c.label === id), 'New player tool must stay visible: ' + id);
      assert.ok(await page.locator('#collect-active-game').isVisible(), name + ' collection button must not disappear');
      for (const control of controls) assert.ok(control.width >= 44 && control.height >= 44
        && control.left >= 0 && control.right <= width && control.top >= 0 && control.bottom <= height, name + ': ' + JSON.stringify(control));
      const layout = await page.evaluate(() => {
        const bar = document.querySelector('.dialog-bar').getBoundingClientRect();
        const frame = document.querySelector('#game-frame').getBoundingClientRect();
        const loading = document.querySelector('#player-loading');
        const recovery = document.querySelector('#player-recovery');
        return { barBottom: bar.bottom, frameTop: frame.top, frameHeight: frame.height,
          toolbar: parseFloat(getComputedStyle(document.querySelector('#player-surface')).getPropertyValue('--player-toolbar-height')),
          barHeight: bar.height, loadingTop: parseFloat(getComputedStyle(loading).top), recoveryTop: parseFloat(getComputedStyle(recovery).top) };
      });
      assert.ok(Math.abs(layout.frameTop - layout.barBottom) < 1, name + ' frame must start after toolbar');
      assert.equal(layout.barHeight, layout.toolbar);
      assert.equal(layout.loadingTop, layout.toolbar);
      assert.equal(layout.recoveryTop, layout.toolbar);
      assert.ok(layout.frameHeight > height * .55, name + ' should leave useful room for the actual game');
      await page.locator('#share-game').click();
      const panel = await page.locator('#player-share').boundingBox();
      assert.ok(panel.x >= 0 && panel.x + panel.width <= width && panel.y >= 0 && panel.y + panel.height <= height,
        name + ' share panel must fit');
      await page.locator('#close-share').click();
      const screenshot = '/tmp/turbogames-player-tools-' + name + '.png';
      await page.screenshot({ path: screenshot });
      report.screenshots.push(screenshot);
    }
    report.checks.push('Nine 44px controls (including Add to collection, game guide, and focus mode), consistent toolbar/frame/recovery offsets, usable game space, and sharing fit desktop,390px,320px,560x320 and landscape screens');

    await page.setViewportSize({ width: 560, height: 320 });
    await page.locator('#tg-focus-button').click();
    await page.waitForFunction(() => document.body.classList.contains('tg-focus-mode'));
    const compactFocus = await page.evaluate(() => {
      const box = selector => {
        const node = document.querySelector(selector);
        const r = node.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, display: getComputedStyle(node).display };
      };
      return { viewport: innerWidth, height: innerHeight, bar: box('.dialog-bar'), title: box('.dialog-title-wrap'), frame: box('#game-frame'),
        buttons: [...document.querySelectorAll('.dialog-actions button')].map(node => {
          const r = node.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        }) };
    });
    assert.ok(compactFocus.bar.height <= 54.5, 'Focus toolbar must stay compact at 560x320: ' + JSON.stringify(compactFocus.bar));
    assert.equal(compactFocus.title.display, 'none', 'Compact focus mode hides the clipped title');
    for (const button of compactFocus.buttons) {
      assert.ok(button.width >= 44 && button.height >= 44 && button.left >= 0 && button.right <= compactFocus.viewport + 0.5
        && button.top >= -0.5 && button.bottom <= compactFocus.height + 0.5, 'Focus toolbar button must fit at 560x320: ' + JSON.stringify(button));
    }
    assert.ok(Math.abs(compactFocus.frame.top - compactFocus.bar.bottom) < 1, 'Game frame must start after the compact focus toolbar');
    await page.locator('#tg-focus-button').click();
    await page.waitForFunction(() => !document.body.classList.contains('tg-focus-mode'));
    report.checks.push('Focus mode keeps all nine controls usable and the game frame aligned at 560x320');

    // A transient row above the game used to move the Jet Rush restart
    // button during a tap. The real isolated IndexedDB triggers this notice.
    const sizes = [[390, 844], [320, 568], [480, 320], [568, 320], [844, 390], [1440, 1000]];
    const bounds = new Map();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      bounds.set(width, await page.locator('#game-frame').boundingBox());
    }
    await board().evaluate(node => {
      const database = node.ownerDocument.defaultView.indexedDB.open('player-status-layout-check');
      database.onsuccess = () => database.result.close();
    });
    await page.getByText(/Some saves are temporary/).waitFor();
    const assertStatusRow = async label => {
      const layout = await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
        return { bar: box('.dialog-bar'), actions: box('.dialog-actions'), tip: box('#player-tip'),
          title: box('#dialog-title'), frame: box('#game-frame'), surface: box('#player-surface') };
      });
      const { bar, actions, tip, title, frame, surface } = layout;
      assert.ok(tip.height > 0 && frame.height > 0, label + ' shows the notice and the game');
      assert.ok(title.top >= bar.top && tip.top >= title.bottom && tip.bottom <= bar.bottom, label + ' notice fits below title');
      assert.ok(tip.right <= actions.left || tip.bottom <= actions.top, label + ' notice clears the toolbar buttons');
      assert.ok(Math.abs(bar.bottom - frame.top) < 1, label + ' notice never pushes the game down');
      assert.ok(Math.abs(frame.bottom - surface.bottom) < 1, label + ' game fills the remaining height');
    };
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await assertStatusRow(width + '×' + height);
      assert.deepEqual(await page.locator('#game-frame').boundingBox(), bounds.get(width));
    }
    report.checks.push('Manual save tips stay inside the toolbar without covering or resizing the game');

    await page.locator('#fullscreen-button').click();
    await page.waitForFunction(() => document.fullscreenElement
      || document.querySelector('#player-status').textContent.includes('Fullscreen is blocked'));
    if (await page.evaluate(() => Boolean(document.fullscreenElement))) {
      await page.waitForFunction(() => document.querySelector('#fullscreen-button').getAttribute('aria-pressed') === 'true');
      assert.equal(await page.locator('#fullscreen-button').getAttribute('aria-label'), 'Exit fullscreen');
      assert.equal(await page.locator('#fullscreen-button').getAttribute('title'), 'Exit fullscreen');
      await assertStatusRow('fullscreen');
      await page.locator('#fullscreen-button').click();
      await page.waitForFunction(() => !document.fullscreenElement
        && document.querySelector('#fullscreen-button').getAttribute('aria-pressed') === 'false');
      assert.equal(await page.locator('#fullscreen-button').getAttribute('aria-label'), 'Go fullscreen');
    } else {
      assert.match(await page.locator('#player-status').textContent(), /Fullscreen is blocked/);
      assert.equal(await page.locator('#open-game-tab').evaluate(node => node === document.activeElement), true);
    }
    report.checks.push('Fullscreen label, icon state, and pressed state track the actual API and revert on exit; blocked fullscreen retains the new-tab recovery');

    await page.locator('#player-tip').waitFor({ state: 'hidden', timeout: 15500 });
    if (await page.locator('#player-status').isHidden()) {
      assert.deepEqual(await page.locator('#game-frame').boundingBox(), bounds.get(1440), 'No movement on tip expiry');
    }
    const puzzle = 'library-source/html5-games/cl2048.html';
    await page.goto(siteURL({ play: puzzle }), { waitUntil: 'domcontentloaded' });
    const puzzleFrame = page.frameLocator('#game-frame');
    const tiles = puzzleFrame.locator('.tile');
    const focusInGame = () => page.waitForFunction(() => document.activeElement.id === 'game-frame');
    const tilePositions = () => tiles.evaluateAll(nodes => nodes.map(node => [
      Array.from(node.classList).find(name => name.startsWith('tile-position-')),
      node.textContent.trim(),
    ]).sort());
    const arrowsMoveTiles = async () => {
      const initial = JSON.stringify(await tilePositions());
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        await page.keyboard.press(key);
        await puzzleFrame.locator('.game-container').evaluate(
          () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        );
        if (JSON.stringify(await tilePositions()) !== initial) return;
      }
      assert.fail('2048 should respond to the arrow keys');
    };
    const activeControl = () => page.evaluate(() => document.activeElement.id);
    await tiles.first().waitFor({ state: 'visible' });
    await focusInGame();
    await page.keyboard.press('Escape');
    await arrowsMoveTiles();
    assert.equal(await activeControl(), 'game-frame');
    report.checks.push('2048 keeps in-game Escape and responds to arrow keys without a click on the board');
    const fullscreen = page.locator('#fullscreen-button');
    await fullscreen.press('Enter');
    await page.waitForFunction(() => document.fullscreenElement
      || document.querySelector('#player-status').textContent.includes('Fullscreen is blocked'));
    if (await page.evaluate(() => Boolean(document.fullscreenElement))) {
      await focusInGame();
      await arrowsMoveTiles();
      let landedToolbar = null;
      for (let steps = 0; steps < 30 && !landedToolbar; steps++) {
        await page.keyboard.press('Shift+Tab');
        const current = await page.evaluate(() => ({
          id: document.activeElement.id,
          inToolbar: Boolean(document.activeElement.closest && document.activeElement.closest('.dialog-actions'))
        }));
        if (current.inToolbar) landedToolbar = current.id;
      }
      assert.ok(landedToolbar, 'Keyboard focus can return to the toolbar from the game');
      assert.ok(['close-dialog', 'tg-focus-button', 'tg-player-info', 'fullscreen-button'].includes(landedToolbar),
        'Keyboard focus lands on a real toolbar control, not an unrelated element: ' + landedToolbar);
      await page.locator('#game-frame').focus();
      await page.evaluate(() => document.exitFullscreen());
      await page.waitForFunction(() => document.activeElement.id === 'fullscreen-button');
      await fullscreen.click();
      await focusInGame();
      await page.locator('#save-active-game').focus();
      await page.evaluate(() => document.exitFullscreen());
      await page.waitForFunction(() => document.querySelector('#fullscreen-button').getAttribute('aria-pressed') === 'false');
      assert.equal(await activeControl(), 'save-active-game', 'Exiting fullscreen preserves newer toolbar focus');
      report.checks.push('2048 responds to arrows after entering fullscreen, keyboard focus returns to a toolbar control, and exiting fullscreen restores the fullscreen control from the game');
    }

    const restart = page.locator('#reload-game');
    await restart.press('Enter');
    await focusInGame();
    await tiles.first().waitFor({ state: 'visible' });
    await arrowsMoveTiles();
    const puzzleSource = new URL(puzzle, siteURL()).href;
    let allowRestart;
    const restartReady = new Promise(resolve => { allowRestart = resolve; });
    await page.route(puzzleSource, async route => { await restartReady; await route.fallback(); });
    await restart.click();
    await page.locator('#player-loading').waitFor({ state: 'visible' });
    await page.locator('#save-active-game').focus();
    await restart.focus();
    allowRestart();
    await tiles.first().waitFor({ state: 'visible' });
    await page.locator('#player-loading').waitFor({ state: 'hidden' });
    await page.unroute(puzzleSource);
    assert.equal(await activeControl(), 'reload-game', 'A late restart load must not take focus after the user has moved it');
    report.checks.push('2048 responds to arrows as soon as the restarted frame is ready, and Restart respects focus changes while loading');

    let allowInitial;
    const initialReady = new Promise(resolve => { allowInitial = resolve; });
    await page.route(puzzleSource, async route => { await initialReady; await route.fallback(); });
    await page.goto(siteURL({ play: puzzle }), { waitUntil: 'domcontentloaded' });
    await page.locator('#player-loading').waitFor({ state: 'visible' });
    assert.equal(await activeControl(), 'dialog-title');
    const saveControl = page.locator('#save-active-game');
    const savedBefore = await saveControl.getAttribute('aria-pressed');
    await page.keyboard.press('Enter');
    assert.equal(await saveControl.getAttribute('aria-pressed'), savedBefore);
    await saveControl.focus();
    allowInitial();
    await tiles.first().waitFor({ state: 'visible' });
    await page.locator('#player-loading').waitFor({ state: 'hidden' });
    await page.unroute(puzzleSource);
    assert.equal(await activeControl(), 'save-active-game');
    report.checks.push('Enter while loading leaves Saved alone, and the game respects a deliberate choice of toolbar focus');

    const missing = await page.evaluate(() => window.TURBO_CATALOG.find(item => item.sourceStatus === 'unavailable').id);
    await page.goto(siteURL({ play: missing }), { waitUntil: 'domcontentloaded' });
    await page.locator('#player-recovery').waitFor({ state: 'visible' });
    await page.locator('#save-active-game').click();
    await page.waitForFunction(() => document.querySelector('#save-active-game').getAttribute('aria-pressed') === 'true');
    assert.equal(await page.locator('#save-active-game').getAttribute('aria-pressed'), 'true');
    await page.locator('#share-game').click();
    assert.equal(new URL(await page.locator('#game-share-link').inputValue()).searchParams.get('play'), missing);
    await page.keyboard.press('Escape');
    await shareClosed();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#game-dialog').open && !new URL(location.href).searchParams.has('play'));
    assert.deepEqual(errors, []);
    report.checks.push('Known missing-source recovery still offers real Save and Share without pretending the game works; the next Escape closes the player and clears the direct play route');
    report.passed = true;
  } catch (error) {
    report.error = error.stack || String(error);
    throw error;
  } finally {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
    await api?.dispose();
    await browser.close();
  }
  console.log(JSON.stringify(report));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
