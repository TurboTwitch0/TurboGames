/* Browser checks for the TurboGames Performance Center.
   Runs headless Chromium against a local server; CPU slowdown, small viewport
   and slow network conditions are browser-emulated, not physical devices. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const PF = require('../performance-core.js');

const root = path.resolve(__dirname, '..');
const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const reportPath = process.env.TURBO_REPORT_PATH || path.join(root, 'out/performance-center-check.json');
const VIEW = { width: 1280, height: 900 };
const report = { passed: false, site, generatedAt: new Date().toISOString(), notes: [], checks: [], measurements: {}, screenshots: [] };

function check(name, condition, detail = '') {
  report.checks.push({ name, pass: Boolean(condition), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
  if (!condition) throw new Error(`CHECK FAILED: ${name}${detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  console.log(`PASS ${name}${detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
}
const preloaded = state => state;

function newContext(browser, extra = {}) {
  return browser.newContext({ viewport: VIEW, ...extra });
}
function trackErrors(page, bucket) {
  page.on('pageerror', error => bucket.push(error.message));
  return bucket;
}
async function waitForApp(page) {
  await page.waitForFunction(() => window.TurboPerformance && window.TurboPerformanceCore && window.TURBO_CATALOG, null, { timeout: 20000, polling: 100 });
}
async function openHome(page) {
  await page.goto(site, { waitUntil: 'domcontentloaded' });
  await waitForApp(page);
}
async function openPerfPanel(page) {
  await page.locator('[data-tg-open="performance"]').first().click();
  await page.waitForSelector('#tg-performance-dialog[open]', { timeout: 5000 });
}
async function closeSheet(page, id) {
  await page.locator(`#${id} [data-tg-close]`).first().click();
  await page.waitForFunction(id => !document.getElementById(id)?.open, id, { timeout: 5000, polling: 100 });
}
async function stateOf(page) { return page.evaluate(() => window.TurboPerformance.getState()); }
async function datasetOf(page) { return page.evaluate(() => ({ ...document.documentElement.dataset })); }
async function clickPreset(page, id) {
  await page.locator(`#tg-performance-dialog button[data-perf-preset="${id}"]`).click();
  await page.waitForFunction(expected => window.TurboPerformance.getState().preset === expected, id, { timeout: 3000, polling: 50 });
}
async function clickSetting(page, key, value) {
  await page.locator(`#tg-performance-dialog button[data-perf-setting="${key}"][data-perf-value="${String(value)}"]`).click();
  await page.waitForFunction(({ key, value }) => window.TurboPerformance.getState().settings[key] === value, { key, value }, { timeout: 3000, polling: 50 });
}
async function openGame(page, id, title) {
  await Promise.all([
    page.evaluate(() => new Promise(resolve => window.addEventListener('turbo:render', () => resolve(true), { once: true }))),
    page.locator('#search').fill(title)
  ]);
  const card = page.locator(`#game-grid .game-card[data-game-id="${id}"]`).first();
  await card.scrollIntoViewIfNeeded({ timeout: 10000 });
  await card.locator('.card-launch').click();
  const handle = await page.waitForSelector('#game-dialog[open] #game-frame[srcdoc]', { timeout: 20000 });
  const frame = await handle.contentFrame();
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__, null, { timeout: 12000, polling: 100 });
  return frame;
}
async function closeGame(page) {
  await page.evaluate(() => document.getElementById('close-dialog')?.click());
  await page.waitForFunction(() => !document.getElementById('game-dialog')?.open, null, { timeout: 5000, polling: 100 });
  await page.waitForTimeout(200);
}
async function frameDelta(frame, ms = 1300) {
  const start = await frame.evaluate(() => window.__TURBO_PERF_STATE__?.drawnFrames ?? 0);
  await new Promise(resolve => setTimeout(resolve, ms));
  const end = await frame.evaluate(() => window.__TURBO_PERF_STATE__?.drawnFrames ?? 0);
  return end - start;
}
async function simVisibility(frame, hidden) {
  await frame.evaluate(hidden => {
    if (!window.__simHiddenDefined) {
      window.__simHidden = false;
      Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return Boolean(window.__simHidden); } });
      Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__simHidden ? 'hidden' : 'visible'; } });
      window.__simHiddenDefined = true;
    }
    window.__simHidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}
async function readBenchmark(page) {
  return page.evaluate(() => {
    const stats = [...document.querySelectorAll('#tg-perf-bench-results .tg-perf-result')].map(node => ({
      label: node.querySelector('span')?.textContent || '', value: node.querySelector('strong')?.textContent || ''
    }));
    const facts = [...document.querySelectorAll('#tg-perf-bench-results .tg-perf-fact')].map(node => ({
      label: node.children[0]?.textContent || '', value: node.children[1]?.textContent || ''
    }));
    return {
      stats,
      fps: Number.parseFloat(stats[0]?.value || 'NaN'),
      meanFrameMs: Number.parseFloat(stats[1]?.value || 'NaN'),
      p95FrameMs: Number.parseFloat(stats[2]?.value || 'NaN'),
      slowPercent: Number.parseInt(stats[3]?.value || 'NaN', 10),
      recommendation: document.querySelector('#tg-perf-bench-results .tg-perf-recommend-copy strong')?.textContent || '',
      reasons: document.querySelector('#tg-perf-bench-results .tg-perf-recommend-copy ul')?.innerText || '',
      facts,
      status: document.querySelector('#tg-perf-bench-status')?.textContent || '',
      applyLabel: document.querySelector('#tg-perf-apply-recommendation')?.textContent || '',
      applyDisabled: Boolean(document.querySelector('#tg-perf-apply-recommendation')?.disabled)
    };
  });
}
async function runBenchmark(page) {
  await page.locator('#tg-perf-run-benchmark').click();
  await page.waitForSelector('#tg-perf-apply-recommendation', { timeout: 10000 });
  const result = await readBenchmark(page);
  result.benchFlagCleared = await page.evaluate(() => document.documentElement.dataset.perfBenchmarking === undefined);
  return result;
}

async function testPresetsAndPersistence(browser) {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = trackErrors(page, []);
  await openHome(page);
  const canvasIds = require('../offline-manifest.json').games.filter(game => game.id !== 'little-match').map(game => game.id);
  const supported = await page.evaluate(() => ({
    count: TurboPerformance.supportedCount(),
    items: TurboApp.items.map(({ id, playerAssets }) => ({ id, playerAssets }))
  }));
  assert.deepEqual(supported.items.filter(PF.supportsCanvasControls).map(item => item.id).sort(), canvasIds.sort());
  check('All canvas games in the offline library are supported', supported.count === canvasIds.length);
  await openPerfPanel(page);
  const ui = await page.evaluate(() => ({
    presets: document.querySelectorAll('#tg-performance-dialog button[data-perf-preset]').length,
    rows: document.querySelectorAll('#tg-performance-dialog .tg-perf-setting').length,
    groups: document.querySelectorAll('#tg-performance-dialog .tg-perf-group').length,
    labels: [...document.querySelectorAll('#tg-performance-dialog .tg-perf-setting > .tg-perf-setting-copy > strong')].map(node => node.textContent),
    active: document.querySelector('#tg-perf-active-name')?.textContent
  }));
  check('Performance Center shows five presets, twelve settings and three groups', ui.presets === 5 && ui.rows === 12 && ui.groups === 3, ui);
  check('UI lists every setting from the core model', JSON.stringify(ui.labels) === JSON.stringify(PF.SETTING_KEYS.map(key => PF.SETTINGS_META[key].label)), ui.labels);
  check('Balanced preset is active by default', ui.active === 'Balanced preset');

  // Check every setting row renders all valid options for Balanced.
  const rowSummary = await page.evaluate(() => {
    const out = {};
    for (const row of document.querySelectorAll('#tg-performance-dialog .tg-perf-setting')) {
      const key = row.dataset.perfKey;
      out[key] = [...row.querySelectorAll('button[data-perf-setting]')].map(button => ({ value: button.dataset.perfValue, label: button.textContent, pressed: button.getAttribute('aria-pressed') }));
    }
    return out;
  });
  for (const key of PF.SETTING_KEYS) {
    assert.ok(rowSummary[key], `${key} row exists`);
    assert.equal(rowSummary[key].length, PF.SETTINGS_META[key].options.length);
    const selected = rowSummary[key].filter(option => option.pressed === 'true');
    assert.equal(selected.length, 1, `${key} has one selected option`);
    assert.equal(selected[0].value, String(PF.BALANCED[key]), `${key} reflects Balanced`);
  }
  check('Every setting row shows its options and the Balanced value', true);

  for (const id of ['ultra-low', 'battery-saver', 'balanced', 'high-performance']) {
    await clickPreset(page, id);
    const state = await stateOf(page);
    assert.equal(state.preset, id);
    assert.deepEqual(state.settings, PF.PRESETS[id].settings, `${id} settings match the preset table`);
    assert.equal(state.overlay, false);
    const attrs = await datasetOf(page);
    const expected = PF.attributes(state);
    assert.equal(attrs.perfPreset, expected.perfPreset);
    assert.equal(attrs.animations, expected.animations);
    assert.equal(attrs.bgEffects, expected.bgEffects);
    assert.equal(attrs.dataSaver, expected.dataSaver);
    assert.equal(attrs.frameLimit, expected.frameLimit);
    assert.equal(attrs.gameGraphics, expected.gameGraphics);
    assert.equal(attrs.motion, expected.motion);
    assert.equal(attrs.glow, expected.glow);
    assert.equal(attrs.lowpower, expected.lowpower);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:performance')));
    assert.deepEqual(stored, state, `${id} is saved locally`);
    // Check selected option in every row matches the named preset.
    const invalid = await page.evaluate(() => [...document.querySelectorAll('#tg-performance-dialog .tg-perf-setting')].filter(row => {
      const pressed = [...row.querySelectorAll('button[data-perf-setting]')].filter(button => button.getAttribute('aria-pressed') === 'true');
      return pressed.length !== 1;
    }).length);
    assert.equal(invalid, 0, `${id} has one pressed option per row`);
  }
  check('Each named preset applies its settings, dataset attributes and local storage', true);

  await clickPreset(page, 'custom');
  let custom = await stateOf(page);
  check('Custom keeps current settings and becomes the active preset', custom.preset === 'custom' && custom.settings.frameLimit === 'display' && custom.settings.gamePreloading === 'eager');
  await clickSetting(page, 'imageQuality', 'low');
  custom = await stateOf(page);
  check('Changing a setting marks the preset Custom', custom.preset === 'custom' && custom.settings.imageQuality === 'low');
  await clickSetting(page, 'animations', 'reduced');
  await clickSetting(page, 'backgroundEffects', 'off');
  await clickSetting(page, 'particles', 'reduced');
  await clickSetting(page, 'reducedMotion', 'on');
  await clickSetting(page, 'gamePreloading', 'off');
  await clickSetting(page, 'dataSaver', true);
  await clickSetting(page, 'memoryCaching', 'high');
  await clickSetting(page, 'frameLimit', 30);
  await clickSetting(page, 'gameGraphics', 'medium');
  await clickSetting(page, 'backgroundPause', false);
  await clickSetting(page, 'audioPerformance', 'full');
  custom = await stateOf(page);
  check('Every setting can be changed in the panel', custom.preset === 'custom' && custom.settings.imageQuality === 'low' && custom.settings.animations === 'reduced' && custom.settings.backgroundEffects === 'off' && custom.settings.particles === 'reduced' && custom.settings.reducedMotion === 'on' && custom.settings.gamePreloading === 'off' && custom.settings.dataSaver === true && custom.settings.memoryCaching === 'high' && custom.settings.frameLimit === 30 && custom.settings.gameGraphics === 'medium' && custom.settings.backgroundPause === false && custom.settings.audioPerformance === 'full', custom.settings);
  const customAttrs = await datasetOf(page);
  check('Custom settings update live UI attributes', customAttrs.perfPreset === 'custom' && customAttrs.animations === 'reduced' && customAttrs.bgEffects === 'off' && customAttrs.imageQuality === 'low' && customAttrs.frameLimit === '30' && customAttrs.gameGraphics === 'medium' && customAttrs.bgPause === 'off' && customAttrs.audioPerf === 'full');
  check('No page errors while applying presets and settings', errors.length === 0, errors);
  await closeSheet(page, 'tg-performance-dialog');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  const reloaded = await stateOf(page);
  check('Custom preferences survive a page reload', JSON.stringify(reloaded) === JSON.stringify(custom), reloaded);
  await context.close();

  // Pre-paint script with the app upgrade panel blocked.
  const preContext = await newContext(browser);
  await preContext.addInitScript(state => { try { localStorage.setItem('turbogames:performance', JSON.stringify(state)); } catch {} }, custom);
  await preContext.route('**/upgrade.js', route => route.abort());
  const prePage = await preContext.newPage();
  await prePage.goto(site, { waitUntil: 'domcontentloaded' });
  const preAttrs = await prePage.evaluate(() => ({
    attrs: { ...document.documentElement.dataset },
    upgradeLoaded: typeof window.TurboPerformance !== 'undefined'
  }));
  check('Pre-paint script applies stored performance settings before the panel script', preAttrs.upgradeLoaded === false && preAttrs.attrs.perfPreset === 'custom' && preAttrs.attrs.animations === 'reduced' && preAttrs.attrs.imageQuality === 'low' && preAttrs.attrs.gameGraphics === 'medium' && preAttrs.attrs.frameLimit === '30' && preAttrs.attrs.bgPause === 'off', preAttrs.attrs);
  await preContext.close();

  // Invalid stored data is sanitized.
  const dirtyContext = await newContext(browser);
  await dirtyContext.addInitScript(() => {
    try {
      localStorage.setItem('turbogames:performance', JSON.stringify({ version: 5, preset: 'hacked', overlay: 'on', settings: { animations: 'spin', frameLimit: 999, imageQuality: 'ultra', dataSaver: 'yes' } }));
    } catch {}
  });
  const dirtyPage = await dirtyContext.newPage();
  const dirtyErrors = trackErrors(dirtyPage, []);
  await openHome(dirtyPage);
  const dirtyState = await stateOf(dirtyPage);
  const dirtyStored = await dirtyPage.evaluate(() => JSON.parse(localStorage.getItem('turbogames:performance')));
  check('Invalid stored preferences fall back to safe Balanced settings', dirtyState.preset === 'balanced' && dirtyState.overlay === false && dirtyState.settings.frameLimit === 60 && dirtyStored.preset === 'balanced' && dirtyStored.overlay === false && dirtyErrors.length === 0, { dirtyState, dirtyStored, errors: dirtyErrors });
  await dirtyContext.close();

  // Legacy Themes fields migrate once.
  const legacyContext = await newContext(browser);
  await legacyContext.addInitScript(() => {
    try {
      localStorage.removeItem('turbogames:performance');
      localStorage.setItem('turbogames:theme', JSON.stringify({ theme: 'lime', density: 'comfortable', motion: 'off', glow: 'off', lowPower: true, sound: 'on', touch: 'auto' }));
    } catch {}
  });
  const legacyPage = await legacyContext.newPage();
  const legacyErrors = trackErrors(legacyPage, []);
  await openHome(legacyPage);
  const legacyState = await stateOf(legacyPage);
  const legacyAttrs = await datasetOf(legacyPage);
  check('Legacy Low-performance, Calm motion and Background glow migrate to performance settings', legacyState.preset === 'custom' && legacyState.settings.animations === 'off' && legacyState.settings.backgroundEffects === 'off' && legacyState.settings.dataSaver === true && legacyState.settings.frameLimit === 30 && legacyAttrs.motion === 'off' && legacyAttrs.glow === 'off' && legacyErrors.length === 0, { legacyState, legacyAttrs });
  await legacyContext.close();

  const lowOnlyContext = await newContext(browser);
  await lowOnlyContext.addInitScript(() => {
    try {
      localStorage.removeItem('turbogames:performance');
      localStorage.setItem('turbogames:theme', JSON.stringify({ lowPower: true }));
    } catch {}
  });
  const lowOnlyPage = await lowOnlyContext.newPage();
  await openHome(lowOnlyPage);
  const lowOnlyState = await stateOf(lowOnlyPage);
  check('Legacy Low-performance mode alone maps to Battery Saver', lowOnlyState.preset === 'battery-saver' && lowOnlyState.settings.dataSaver === true && lowOnlyState.settings.frameLimit === 30, lowOnlyState);
  await lowOnlyContext.close();
}

async function testThemesHubAndUrl(browser) {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = trackErrors(page, []);
  await openHome(page);
  await page.locator('[data-tg-open="themes"]').first().click();
  await page.waitForSelector('#tg-theme-dialog[open]');
  const clickTheme = async (label, text) => {
    await page.locator(`#tg-theme-body .tg-segment[aria-label="${label}"] button`).filter({ hasText: new RegExp(`^${text}$`) }).click();
    await page.waitForTimeout(120);
  };
  await clickTheme('Low-performance mode', 'On');
  let state = await stateOf(page);
  let attrs = await datasetOf(page);
  check('Themes Low-performance On switches to Ultra Low', state.preset === 'ultra-low' && state.settings.frameLimit === 30 && state.settings.dataSaver === true && attrs.perfPreset === 'ultra-low' && attrs.frameLimit === '30', { state, attrs });
  let themePrefs = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:theme')));
  check('Themes legacy Low-performance preference stays synced', themePrefs.lowPower === true);

  await clickTheme('Low-performance mode', 'Off');
  state = await stateOf(page);
  attrs = await datasetOf(page);
  check('Themes Low-performance Off returns to Balanced', state.preset === 'balanced' && attrs.perfPreset === 'balanced' && attrs.frameLimit === '60', state);

  await clickTheme('Motion', 'Calm');
  state = await stateOf(page);
  attrs = await datasetOf(page);
  check('Themes Calm motion updates Animations to Off', state.settings.animations === 'off' && state.preset === 'custom' && attrs.animations === 'off' && attrs.motion === 'off', { state: state.preset, animations: state.settings.animations, attrs });

  await clickTheme('Motion', 'Smooth');
  state = await stateOf(page);
  attrs = await datasetOf(page);
  check('Themes Smooth motion restores Animations and sets explicit motion On', state.settings.animations === 'full' && state.settings.reducedMotion === 'off' && state.preset === 'custom' && attrs.animations === 'full' && attrs.motion === 'on' && attrs.reducedMotion === 'off', { preset: state.preset, animations: state.settings.animations, reducedMotion: state.settings.reducedMotion });

  await clickTheme('Background glow', 'Off');
  state = await stateOf(page);
  const glowAttrs = await datasetOf(page);
  check('Themes Background glow Off updates Background effects', state.settings.backgroundEffects === 'off' && state.preset === 'custom' && glowAttrs.bgEffects === 'off' && glowAttrs.glow === 'off');
  await clickTheme('Background glow', 'On');
  state = await stateOf(page);
  check('Themes Background glow On restores Background effects', state.settings.backgroundEffects === 'full' && (await datasetOf(page)).bgEffects === 'full' && (await datasetOf(page)).glow === 'on');

  await page.locator('#tg-theme-body button').filter({ hasText: 'Reset to classic' }).click();
  await page.waitForTimeout(150);
  state = await stateOf(page);
  attrs = await datasetOf(page);
  check('Themes Reset to classic returns performance to Balanced', state.preset === 'balanced' && attrs.perfPreset === 'balanced' && attrs.frameLimit === '60');
  await closeSheet(page, 'tg-theme-dialog');

  // Hub card opens the panel.
  await page.locator('#tg-hub-button').click();
  await page.waitForSelector('#tg-hub-dialog[open]');
  const hubCard = page.locator('#tg-hub-dialog .tg-hub-card').filter({ hasText: 'Performance Center' });
  check('Turbo Hub has a Performance Center card', await hubCard.count() === 1);
  await hubCard.click();
  await page.waitForSelector('#tg-performance-dialog[open]');
  check('Hub Performance Center card opens the panel', true);
  check('Footer Performance button is present and wired', await page.locator('[data-tg-open="performance"]').count() >= 1);
  await closeSheet(page, 'tg-performance-dialog');
  check('No page errors during Themes and Hub checks', errors.length === 0, errors);
  await context.close();

  const urlContext = await newContext(browser);
  const urlPage = await urlContext.newPage();
  await urlPage.goto(`${site}?panel=performance`, { waitUntil: 'domcontentloaded' });
  await urlPage.waitForSelector('#tg-performance-dialog[open]', { timeout: 5000 });
  check('?panel=performance opens the Performance Center', true);
  await urlContext.close();
}

async function testOverlay(browser) {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = trackErrors(page, []);
  await openHome(page);
  const debug0 = await page.evaluate(() => window.TurboPerformance.debug());
  check('Performance overlay is off by default with no overlay node', debug0.overlay === false && debug0.overlayRunning === false && debug0.overlayInDom === false && debug0.overlayRaf === 0 && await page.locator('#tg-perf-overlay').count() === 0);
  // Watch requestAnimationFrame while the overlay is off.
  const idleCounts = await page.evaluate(async () => {
    let calls = 0;
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { calls += 1; return original(callback); };
    await new Promise(resolve => setTimeout(resolve, 350));
    return calls;
  });
  check('No overlay animation loop runs while the overlay is off', idleCounts === 0, idleCounts);

  await openPerfPanel(page);
  await page.locator('#tg-performance-dialog button[data-perf-overlay="on"]').click();
  await page.waitForSelector('#tg-perf-overlay');
  await page.waitForTimeout(700);
  const onInfo = await page.evaluate(() => {
    const overlay = document.getElementById('tg-perf-overlay');
    const debug = window.TurboPerformance.debug();
    return {
      debug,
      stored: JSON.parse(localStorage.getItem('turbogames:performance')).overlay,
      text: overlay?.innerText || '',
      fps: overlay?.querySelector('[data-perf-fps]')?.textContent || '',
      frame: overlay?.querySelector('[data-perf-frame]')?.textContent || '',
      pageLoad: overlay?.querySelector('[data-perf-page-load]')?.textContent || '',
      gameLoad: overlay?.querySelector('[data-perf-game-load]')?.textContent || '',
      memory: overlay?.querySelector('[data-perf-memory]')?.textContent || '',
      pointerEvents: overlay ? getComputedStyle(overlay).pointerEvents : '',
      popoverOpen: overlay?.matches(':popover-open') || false,
      rect: overlay ? { x: overlay.getBoundingClientRect().x, y: overlay.getBoundingClientRect().y, width: overlay.getBoundingClientRect().width, height: overlay.getBoundingClientRect().height } : null
    };
  });
  check('Overlay On creates a lightweight overlay and saves the choice', onInfo.debug.overlay === true && onInfo.debug.overlayRunning === true && onInfo.debug.overlayInDom === true && onInfo.stored === true && onInfo.pointerEvents === 'none', onInfo);
  check('Overlay shows measured FPS and frame timing', /^\d+$/.test(onInfo.fps.trim()) && Number(onInfo.fps) > 0 && /ms/.test(onInfo.frame) && /p95/.test(onInfo.frame), { fps: onInfo.fps, frame: onInfo.frame });
  check('Overlay shows a real page load time and game placeholder', /(ms|s)$/.test(onInfo.pageLoad.trim()) && onInfo.pageLoad !== '—' && onInfo.gameLoad === 'No game yet', { pageLoad: onInfo.pageLoad, gameLoad: onInfo.gameLoad });
  check('Overlay reports JS heap memory only when available', /MB/.test(onInfo.memory) || onInfo.memory === 'Not reported by browser', onInfo.memory);
  check('Overlay popover sits inside the viewport', onInfo.rect && onInfo.rect.x >= 0 && onInfo.rect.y >= 0 && onInfo.rect.x + onInfo.rect.width <= VIEW.width && onInfo.rect.y + onInfo.rect.height <= VIEW.height, onInfo.rect);

  // Reload with the overlay On: prefs load and the overlay restarts.
  await closeSheet(page, 'tg-performance-dialog');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  await page.waitForSelector('#tg-perf-overlay', { timeout: 3000 });
  const reloadOn = await page.evaluate(() => ({ debug: window.TurboPerformance.debug(), overlay: Boolean(document.getElementById('tg-perf-overlay')) }));
  check('Overlay preference survives reload and restarts sampling', reloadOn.debug.overlayRunning === true && reloadOn.overlay === true, reloadOn.debug);

  // Count popover re-opens and capture a clipped screenshot while a game runs.
  await page.evaluate(() => {
    const overlay = document.getElementById('tg-perf-overlay');
    window.__perfPopover = { shows: 0, hides: 0 };
    if (overlay?.showPopover && overlay?.hidePopover) {
      const show = overlay.showPopover.bind(overlay);
      const hide = overlay.hidePopover.bind(overlay);
      overlay.showPopover = () => { window.__perfPopover.shows += 1; return show(); };
      overlay.hidePopover = () => { window.__perfPopover.hides += 1; return hide(); };
    }
  });
  // Launch a supported original while the overlay runs.
  const frame = await openGame(page, 'orbit-breaker', 'Orbit Breaker');
  await frame.waitForFunction(() => document.getElementById('start')?.onclick, null, { timeout: 5000, polling: 100 });
  await page.waitForFunction(() => {
    const value = document.querySelector('#tg-perf-overlay [data-perf-game-load]')?.textContent || '';
    return /(ms|s)$/.test(value) && value !== 'No game yet';
  }, null, { timeout: 6000, polling: 100 });
  const inGameOverlay = await page.evaluate(() => {
    const overlay = document.getElementById('tg-perf-overlay');
    return {
      gameLoad: overlay.querySelector('[data-perf-game-load]')?.textContent || '',
      frameText: overlay.querySelector('[data-perf-frame]')?.textContent || '',
      frameTruncated: (() => { const node = overlay.querySelector('[data-perf-frame]'); return node.scrollWidth > node.clientWidth + 1; })(),
      popoverOpen: overlay.matches(':popover-open'),
      raised: window.__perfPopover || { shows: 0, hides: 0 },
      debug: window.TurboPerformance.debug()
    };
  });
  check('Overlay measures game loading time while a game runs', /(ms|s)$/.test(inGameOverlay.gameLoad) && inGameOverlay.debug.overlayRunning === true, inGameOverlay);
  check('Overlay frame timing fits and the popover is raised above the game dialog', inGameOverlay.frameTruncated === false && inGameOverlay.popoverOpen === true && inGameOverlay.raised.shows >= 1, { frameText: inGameOverlay.frameText, truncated: inGameOverlay.frameTruncated, popoverOpen: inGameOverlay.popoverOpen, raised: inGameOverlay.raised });
  const overlayRect = await page.evaluate(() => { const r = document.getElementById('tg-perf-overlay').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const overlayShot = '/tmp/turbogames-overlay-in-game.png';
  await page.screenshot({ path: overlayShot, clip: { x: Math.max(0, overlayRect.x - 14), y: Math.max(0, overlayRect.y - 14), width: overlayRect.width + 28, height: Math.min(VIEW.height - Math.max(0, overlayRect.y - 14), overlayRect.height + 28) } }).catch(() => {});
  report.screenshots.push(overlayShot);
  await closeGame(page);

  await openPerfPanel(page);
  await page.locator('#tg-performance-dialog button[data-perf-overlay="off"]').click();
  await page.waitForFunction(() => !document.getElementById('tg-perf-overlay'), null, { timeout: 3000, polling: 100 });
  const offInfo = await page.evaluate(() => ({ debug: window.TurboPerformance.debug(), stored: JSON.parse(localStorage.getItem('turbogames:performance')).overlay }));
  check('Overlay Off removes it and stops its animation loop', offInfo.debug.overlay === false && offInfo.debug.overlayRunning === false && offInfo.debug.overlayInDom === false && offInfo.debug.overlayRaf === 0 && offInfo.stored === false && await page.locator('#tg-perf-overlay').count() === 0, offInfo);
  const offRaf = await page.evaluate(async () => {
    let calls = 0;
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { calls += 1; return original(callback); };
    await new Promise(resolve => setTimeout(resolve, 400));
    return calls;
  });
  check('No overlay sampling or animation frames run after it is disabled', offRaf === 0, offRaf);
  await closeSheet(page, 'tg-performance-dialog');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  const afterReloadOff = await page.evaluate(() => ({ debug: window.TurboPerformance.debug(), exists: Boolean(document.getElementById('tg-perf-overlay')) }));
  check('Overlay stays completely disabled after reload', afterReloadOff.debug.overlay === false && afterReloadOff.debug.overlayRunning === false && afterReloadOff.exists === false, afterReloadOff);
  check('No page errors during overlay checks', errors.length === 0, errors);
  await context.close();

  // Browser without performance.memory and without device fields.
  const limitedContext = await newContext(browser);
  await limitedContext.addInitScript(() => {
    try { Object.defineProperty(Performance.prototype, 'memory', { configurable: true, get() { return undefined; } }); } catch {}
    try { Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { configurable: true, get() { return undefined; } }); } catch {}
    try { Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get() { return undefined; } }); } catch {}
    try { Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get() { return undefined; } }); } catch {}
  });
  const limitedPage = await limitedContext.newPage();
  const limitedErrors = trackErrors(limitedPage, []);
  await openHome(limitedPage);
  const limitedSupport = await limitedPage.evaluate(() => ({
    memory: typeof performance.memory,
    cores: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    connection: navigator.connection
  }));
  await openPerfPanel(limitedPage);
  await limitedPage.locator('#tg-performance-dialog button[data-perf-overlay="on"]').click();
  await limitedPage.waitForTimeout(500);
  const limitedMemory = await limitedPage.evaluate(() => document.querySelector('#tg-perf-overlay [data-perf-memory]')?.textContent || '');
  check('Overlay says memory is not reported when the browser does not provide it', limitedMemory === 'Not reported by browser', { limitedMemory, limitedSupport });
  const limitedBench = await runBenchmark(limitedPage);
  const factText = limitedBench.facts.map(fact => `${fact.label}=${fact.value}`).join(' | ');
  check('Benchmark does not fabricate missing CPU, memory or network facts', limitedBench.facts.some(fact => /CPU threads/.test(fact.label) && fact.value === 'Not reported by this browser') && limitedBench.facts.some(fact => /Device memory/.test(fact.label) && fact.value === 'Not reported by this browser') && limitedBench.facts.some(fact => /Network/.test(fact.label) && fact.value === 'Not reported by this browser') && limitedBench.facts.some(fact => /JS heap/.test(fact.label) && fact.value === 'Not reported by this browser'), factText);
  check('Benchmark still recommends from measured frame timing without device facts', Number.isFinite(limitedBench.fps) && limitedBench.fps > 0 && /^Recommended: /.test(limitedBench.recommendation), { fps: limitedBench.fps, recommendation: limitedBench.recommendation });
  check('No page errors when browser facts are missing', limitedErrors.length === 0, limitedErrors);
  await limitedContext.close();
}

async function testBenchmarkAndConditions(browser) {
  const normalContext = await newContext(browser);
  const normalPage = await normalContext.newPage();
  const normalErrors = trackErrors(normalPage, []);
  await openHome(normalPage);
  await openPerfPanel(normalPage);
  const beforeRun = await normalPage.evaluate(() => ({
    debug: window.TurboPerformance.debug(),
    results: Boolean(document.getElementById('tg-perf-bench-results')),
    canvasHidden: document.getElementById('tg-perf-bench-canvas')?.hidden,
    status: document.getElementById('tg-perf-bench-status')?.textContent
  }));
  check('Benchmark does not run automatically when the panel opens', beforeRun.debug.benchmarkRunning === false && beforeRun.results === false && beforeRun.canvasHidden === true && /Not run yet/.test(beforeRun.status), beforeRun);
  const normal = await runBenchmark(normalPage);
  report.measurements.benchmarkNormal = normal;
  check('Normal benchmark measures real frame timing', Number.isFinite(normal.fps) && normal.fps >= 50 && Number.isFinite(normal.meanFrameMs) && normal.meanFrameMs < 22 && normal.benchFlagCleared, { fps: normal.fps, meanFrameMs: normal.meanFrameMs, slowPercent: normal.slowPercent });
  check('Normal benchmark recommends High Performance and explains why', normal.recommendation === 'Recommended: High Performance' && /FPS/.test(normal.reasons), normal);
  check('Benchmark reports browser-provided facts and measured load times', normal.facts.length === 8 && normal.facts.every(fact => fact.label && fact.value) && normal.facts.some(fact => /Measured page load/.test(fact.label) && /(ms|s)$/.test(fact.value)), normal.facts);
  await normalPage.locator('#tg-perf-apply-recommendation').click();
  await normalPage.waitForFunction(() => window.TurboPerformance.getState().preset === 'high-performance', null, { timeout: 3000, polling: 100 });
  const applied = await normalPage.evaluate(() => ({
    state: window.TurboPerformance.getState(),
    attrs: { ...document.documentElement.dataset },
    stored: JSON.parse(localStorage.getItem('turbogames:performance')),
    applyLabel: document.getElementById('tg-perf-apply-recommendation')?.textContent,
    applyDisabled: document.getElementById('tg-perf-apply-recommendation')?.disabled
  }));
  check('Apply recommendation applies and saves the suggested preset', applied.state.preset === 'high-performance' && applied.stored.preset === 'high-performance' && applied.attrs.perfPreset === 'high-performance' && applied.attrs.frameLimit === 'display' && applied.applyLabel === 'Applied' && applied.applyDisabled === true, { state: applied.state.preset, label: applied.applyLabel });
  check('No page errors during normal benchmark', normalErrors.length === 0, normalErrors);
  await normalContext.close();

  // Older device emulation: 8x CPU slowdown.
  const slowCpuContext = await newContext(browser);
  const slowCpuPage = await slowCpuContext.newPage();
  const slowCpuErrors = trackErrors(slowCpuPage, []);
  await openHome(slowCpuPage);
  const cdp = await slowCpuContext.newCDPSession(slowCpuPage);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 8 });
  await openPerfPanel(slowCpuPage);
  const throttled = await runBenchmark(slowCpuPage);
  report.measurements.benchmarkCpu8x = throttled;
  check('8x CPU slowdown (older-device emulation) lowers measured FPS', Number.isFinite(throttled.fps) && throttled.fps < normal.fps && throttled.fps <= 45, { normalFps: normal.fps, throttledFps: throttled.fps, meanFrameMs: throttled.meanFrameMs, slowPercent: throttled.slowPercent });
  check('8x CPU slowdown recommends Ultra Low', throttled.recommendation === 'Recommended: Ultra Low' && /(FPS|slow)/i.test(throttled.reasons), throttled);
  check('No page errors during older-device benchmark', slowCpuErrors.length === 0, slowCpuErrors);
  await slowCpuContext.close();

  // Slow network reported by the browser drives the recommendation.
  const weakNetContext = await newContext(browser);
  const weakNetPage = await weakNetContext.newPage();
  const weakNetErrors = trackErrors(weakNetPage, []);
  await openHome(weakNetPage);
  await weakNetPage.evaluate(() => {
    try { Object.defineProperty(navigator, 'connection', { configurable: true, value: { effectiveType: '2g', downlink: 0.05, saveData: false } }); } catch {}
  });
  await openPerfPanel(weakNetPage);
  const weakNetwork = await runBenchmark(weakNetPage);
  report.measurements.benchmarkWeakNetwork = weakNetwork;
  check('A 2G connection report makes the benchmark recommend Ultra Low', weakNetwork.recommendation === 'Recommended: Ultra Low' && /2G connection/.test(weakNetwork.reasons) && weakNetwork.facts.some(fact => /Network/.test(fact.label) && /2g/.test(fact.value)), { recommendation: weakNetwork.recommendation, reasons: weakNetwork.reasons });
  check('No page errors during slow-network recommendation check', weakNetErrors.length === 0, weakNetErrors);
  await weakNetContext.close();

  // Real slow-network load using CDP throttling for two presets.
  async function loadUnderSlowNetwork(presetId) {
    const context = await newContext(browser);
    const state = PF.setPreset(PF.normalize(null), presetId);
    await context.addInitScript(payload => { try { localStorage.setItem('turbogames:performance', JSON.stringify(payload)); } catch {} }, preloaded(state));
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    const errors = trackErrors(page, []);
    const requests = [];
    page.on('request', request => {
      try { const url = new URL(request.url()); requests.push(url.pathname); } catch {}
    });
    const client = await context.newCDPSession(page);
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 512 * 1024, uploadThroughput: 256 * 1024, connectionType: 'cellular3g' });
    const started = Date.now();
    await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.TurboPerformance && document.querySelectorAll('#game-grid .card-launch').length > 0, null, { timeout: 60000, polling: 200 });
    const cardsReady = Date.now();
    await page.waitForTimeout(1400);
    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      return {
        domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd || 0),
        loadMs: Math.round(nav?.loadEventEnd || 0),
        transferBytes: Math.round(resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0) + (nav?.transferSize || 0)),
        cards: document.querySelectorAll('#game-grid .card-launch').length,
        preset: document.documentElement.dataset.perfPreset,
        firstImage: document.querySelector('#game-grid .card-image')?.getAttribute('src') || ''
      };
    });
    await openPerfPanel(page);
    const panelWorks = await page.locator('#tg-performance-dialog[open]').count() === 1;
    await page.screenshot({ path: '/tmp/turbogames-perf-slow-' + presetId + '.png', animations: 'disabled' }).catch(() => {});
    const eager = requests.filter(path => /^\/(?:games\/[a-z0-9-]+\.html|library-source\/html5-games\/tgo-[a-z0-9-]+\.html)$/.test(path));
    await context.close();
    return {
      preset: presetId, wallToCardsMs: cardsReady - started, ...metrics, panelWorks, eagerPages: eager.length, eagerSample: eager.slice(0, 3), errors
    };
  }
  const slowLow = await loadUnderSlowNetwork('ultra-low');
  const slowHigh = await loadUnderSlowNetwork('high-performance');
  report.measurements.slowNetworkLoads = { ultraLow: slowLow, highPerformance: slowHigh };
  check('Slow-network load succeeds with Ultra Low and the panel opens', slowLow.cards > 0 && slowLow.preset === 'ultra-low' && slowLow.panelWorks && slowLow.errors.length === 0, { wallToCardsMs: slowLow.wallToCardsMs, domContentLoadedMs: slowLow.domContentLoadedMs, cards: slowLow.cards });
  check('Slow-network load succeeds with High Performance and uses eager preload', slowHigh.cards > 0 && slowHigh.preset === 'high-performance' && slowHigh.panelWorks && slowHigh.errors.length === 0 && slowHigh.eagerPages > 0, { wallToCardsMs: slowHigh.wallToCardsMs, eagerPages: slowHigh.eagerPages, errors: slowHigh.errors });
  check('Data saver Ultra Low uses fewer bytes and skips eager game downloads under slow network', slowLow.transferBytes <= slowHigh.transferBytes && slowLow.eagerPages === 0, { ultraLowBytes: slowLow.transferBytes, highBytes: slowHigh.transferBytes, ultraLowEager: slowLow.eagerPages, highEager: slowHigh.eagerPages });
}

async function testGameRuntimes(browser) {
  const context = await newContext(browser);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = trackErrors(page, []);
  await openHome(page);

  // Orbit Breaker: frame cap, canvas quality, live update, background pause.
  await page.evaluate(() => window.TurboPerformance.applyPreset('ultra-low'));
  let frame = await openGame(page, 'orbit-breaker', 'Orbit Breaker');
  let state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Orbit Breaker accepts Ultra Low at boot', state.engine === 'orbit-breaker' && state.preset === 'ultra-low' && state.frameLimit === 30 && state.qualityScale === 0.6 && state.canvasWidth === 432 && state.canvasHeight === 288 && state.reducedMotion === true && state.backgroundPause === true, state);
  const orbitConfig = await frame.evaluate(() => window.__TURBO_PERFORMANCE_CONFIG__ || null);
  check('Orbit Breaker receives only its own performance config before config cleanup', Boolean(orbitConfig && orbitConfig.frameLimit === 30 && orbitConfig.preset === 'ultra-low'));
  await frame.waitForFunction(() => document.getElementById('start')?.onclick, null, { timeout: 5000, polling: 100 });
  await frame.locator('#start').click();
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.running, null, { timeout: 5000, polling: 100 });
  await page.waitForTimeout(150);
  const orbitLow = await frameDelta(frame, 1300);
  // Compare the 30 FPS cap with Display rate at the same low resolution so
  // software-rendered headless Chromium can show the uncapped frame rate.
  await frame.evaluate(() => window.postMessage({ type: 'turbogames:performance', performance: { preset: 'custom', frameLimit: 0, qualityScale: 0.6, graphics: 'low', reducedMotion: false, backgroundPause: true, particles: 'off', audio: 'minimal', maxVoices: 2 } }, '*'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.frameLimit === 0, null, { timeout: 3000, polling: 100 });
  await page.waitForTimeout(150);
  const orbitDisplay = await frameDelta(frame, 1300);
  check('Orbit Breaker 30 FPS cap is lower than uncapped Display rate at the same resolution', orbitLow >= 22 && orbitLow <= 44 && orbitDisplay > orbitLow + 5, { lowFramesIn1300ms: orbitLow, displayFramesIn1300ms: orbitDisplay });
  await page.evaluate(() => window.TurboPerformance.applyPreset('high-performance'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.preset === 'high-performance', null, { timeout: 3000, polling: 100 });
  state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Orbit Breaker updates live to High Performance without reload', state.frameLimit === 0 && state.qualityScale === 1 && state.canvasWidth === 720 && state.canvasHeight === 480 && state.reducedMotion === false, state);
  await page.waitForTimeout(150);
  const orbitFullQuality = await frameDelta(frame, 1300);
  report.measurements.orbitBreaker = { ultraLowFrames: orbitLow, displayLowResolutionFrames: orbitDisplay, highFullQualityFrames: orbitFullQuality, durationMs: 1300, lowCanvas: '432x288', highCanvas: '720x480' };
  await simVisibility(frame, true);
  await page.waitForTimeout(200);
  const orbitHidden1 = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  await page.waitForTimeout(450);
  const orbitHidden2 = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  await simVisibility(frame, false);
  await page.waitForTimeout(450);
  const orbitVisible = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Orbit Breaker pauses in a hidden tab and resumes when visible', orbitHidden1.pausedByTab === true && orbitHidden1.hiddenPaused === true && orbitHidden2.drawnFrames === orbitHidden1.drawnFrames && orbitVisible.pausedByTab === false && orbitVisible.hiddenPaused === false && orbitVisible.drawnFrames > orbitHidden2.drawnFrames, { hidden: orbitHidden1, later: orbitHidden2, visible: orbitVisible });
  await closeGame(page);

  // Arcade original: low/high runtime and background pause.
  await page.evaluate(() => window.TurboPerformance.applyPreset('ultra-low'));
  frame = await openGame(page, 'glow-circuit', 'Glow Circuit');
  state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  const lowArcadeWidth = state.canvasWidth;
  const lowArcadeHeight = state.canvasHeight;
  check('Arcade original accepts Ultra Low at boot', state.engine === 'arcade' && state.preset === 'ultra-low' && state.frameLimit === 30 && state.graphics === 'low' && state.qualityScale === 0.6 && state.particles === 'off' && state.maxVoices === 2 && state.reducedMotion === true, state);
  await frame.locator('#actions button').first().click();
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.playing, null, { timeout: 5000, polling: 100 });
  await page.waitForTimeout(150);
  const arcadeLow = await frameDelta(frame, 1300);
  await frame.evaluate(() => window.postMessage({ type: 'turbogames:performance', performance: { preset: 'custom', frameLimit: 0, qualityScale: 0.6, graphics: 'low', particles: 'off', reducedMotion: false, backgroundPause: true, audio: 'balanced', maxVoices: 8 } }, '*'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.frameLimit === 0, null, { timeout: 3000, polling: 100 });
  await page.waitForTimeout(150);
  const arcadeDisplay = await frameDelta(frame, 1300);
  check('Arcade original 30 FPS cap is lower than uncapped Display rate at the same resolution', arcadeLow >= 22 && arcadeLow <= 44 && arcadeDisplay > arcadeLow + 5, { lowFramesIn1300ms: arcadeLow, displayFramesIn1300ms: arcadeDisplay });
  await page.evaluate(() => window.TurboPerformance.applyPreset('balanced'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.preset === 'balanced', null, { timeout: 3000, polling: 100 });
  state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Arcade original updates live to Balanced with larger canvas', state.frameLimit === 60 && state.graphics === 'high' && state.qualityScale === 1 && state.particles === 'full' && state.maxVoices === 8 && state.canvasWidth > lowArcadeWidth && state.canvasHeight > lowArcadeHeight, { low: { width: lowArcadeWidth, height: lowArcadeHeight }, high: { width: state.canvasWidth, height: state.canvasHeight }, state });
  await page.waitForTimeout(150);
  const arcadeHigh = await frameDelta(frame, 1300);
  report.measurements.arcade = { lowFrames: arcadeLow, displayLowResolutionFrames: arcadeDisplay, highFullQualityFrames: arcadeHigh, lowCanvas: `${lowArcadeWidth}x${lowArcadeHeight}`, highCanvas: `${state.canvasWidth}x${state.canvasHeight}` };
  await simVisibility(frame, true);
  await page.waitForTimeout(250);
  const arcadeHidden1 = await frame.evaluate(() => ({ ...window.__TURBO_PERF_STATE__, overlayHidden: document.querySelector('#overlay')?.hidden, headline: document.querySelector('#headline')?.textContent }));
  await page.waitForTimeout(450);
  const arcadeHidden2 = await frame.evaluate(() => window.__TURBO_PERF_STATE__.drawnFrames);
  await simVisibility(frame, false);
  await page.waitForTimeout(300);
  const arcadeVisible = await frame.evaluate(() => ({ ...window.__TURBO_PERF_STATE__, overlayHidden: document.querySelector('#overlay')?.hidden, headline: document.querySelector('#headline')?.textContent }));
  check('Arcade original pauses on hidden tabs, stops drawing, and shows Paused on return', arcadeHidden1.playing === false && arcadeHidden1.hiddenPaused === true && arcadeHidden1.overlayHidden === false && arcadeHidden2 === arcadeHidden1.drawnFrames && arcadeVisible.hiddenPaused === false && arcadeVisible.overlayHidden === false && arcadeVisible.headline === 'Paused', { hidden: arcadeHidden1, framesLater: arcadeHidden2, visible: arcadeVisible });
  await frame.locator('#overlay:not([hidden]) button').filter({ hasText: /^Resume$/ }).click();
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.playing === true, null, { timeout: 3000, polling: 100 });
  check('Arcade Resume returns to play', true);
  await closeGame(page);

  // Shared original-arcade engine: frame cap, resolution, particles, pause and live message.
  await page.evaluate(() => window.TurboPerformance.applyPreset('ultra-low'));
  frame = await openGame(page, 'library-source/html5-games/tgo-snake-arena.html', 'Snake Arena');
  state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Shared original-arcade engine accepts Ultra Low at boot', state.engine === 'original-arcade' && state.preset === 'ultra-low' && state.frameLimit === 30 && state.graphics === 'low' && state.qualityScale === 0.6 && state.particles === 'off' && state.maxVoices === 2 && state.canvasWidth === 576 && state.canvasHeight === 360 && state.reducedMotion === true, state);
  await frame.locator('.tgo-menu-row button').first().click();
  await page.waitForTimeout(200);
  const tgoFxOff = await frame.evaluate(() => { const sample = {}; TGO.fx(sample, 10, 10, '#fff', 20); return (sample.fx || []).length; });
  check('Particle effects Off removes game effects without blocking gameplay', tgoFxOff === 0, tgoFxOff);
  const tgoLow = await frameDelta(frame, 1300);
  await frame.evaluate(() => window.postMessage({ type: 'turbogames:performance', performance: { preset: 'custom', frameLimit: 0, qualityScale: 0.6, graphics: 'low', particles: 'off', reducedMotion: false, backgroundPause: true, audio: 'minimal', maxVoices: 2 } }, '*'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.frameLimit === 0, null, { timeout: 3000, polling: 100 });
  await page.waitForTimeout(150);
  const tgoDisplay = await frameDelta(frame, 1300);
  check('Shared original-arcade 30 FPS cap is lower than uncapped Display rate at the same resolution', tgoLow >= 22 && tgoLow <= 44 && tgoDisplay > tgoLow + 5, { lowFramesIn1300ms: tgoLow, displayFramesIn1300ms: tgoDisplay });
  await page.evaluate(() => window.TurboPerformance.applyPreset('balanced'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.preset === 'balanced', null, { timeout: 3000, polling: 100 });
  state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Shared original-arcade engine updates live to Balanced', state.frameLimit === 60 && state.graphics === 'high' && state.qualityScale === 1 && state.particles === 'full' && state.maxVoices === 8 && state.canvasWidth === 960 && state.canvasHeight === 600 && state.reducedMotion === false, state);
  const tgoFxFull = await frame.evaluate(() => { const sample = {}; TGO.fx(sample, 10, 10, '#fff', 20); return (sample.fx || []).length; });
  check('Particle effects Full restores game effects', tgoFxFull === 20, tgoFxFull);
  await page.waitForTimeout(150);
  const tgoHigh = await frameDelta(frame, 1300);
  report.measurements.sharedOriginal = { lowFrames: tgoLow, displayLowResolutionFrames: tgoDisplay, highFullQualityFrames: tgoHigh, lowCanvas: '576x360', highCanvas: '960x600' };
  await frame.evaluate(() => window.postMessage({ type: 'turbogames:performance', performance: { preset: 'custom', frameLimit: 60, graphics: 'high', qualityScale: 1, particles: 'reduced', reducedMotion: false, backgroundPause: true, audio: 'balanced', maxVoices: 8 } }, '*'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.particles === 'reduced', null, { timeout: 3000, polling: 100 });
  const tgoFxReduced = await frame.evaluate(() => { const sample = {}; TGO.fx(sample, 10, 10, '#fff', 20); return (sample.fx || []).length; });
  check('Reduced particle effects halves new game particles', tgoFxReduced >= 8 && tgoFxReduced <= 12, tgoFxReduced);
  // Restore full particles and pause behavior.
  await frame.evaluate(() => window.postMessage({ type: 'turbogames:performance', performance: { preset: 'balanced', frameLimit: 60, graphics: 'high', qualityScale: 1, particles: 'full', reducedMotion: false, backgroundPause: true, audio: 'balanced', maxVoices: 8 } }, '*'));
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__.particles === 'full', null, { timeout: 3000, polling: 100 });
  // Start a fresh round so the snake is still alive when the tab is hidden.
  await frame.evaluate(() => {
    if (TGO.S.over || TGO.S.paused) {
      const again = [...document.querySelectorAll('#tgo-overlay button')].find(button => /Play again|Try again|Resume/i.test(button.textContent));
      again?.click();
    }
  });
  await frame.waitForFunction(() => !TGO.S.over && !TGO.S.paused, null, { timeout: 3000, polling: 50 });
  await simVisibility(frame, true);
  await page.waitForTimeout(250);
  const tgoHidden1 = await frame.evaluate(() => ({ ...window.__TURBO_PERF_STATE__, paused: TGO.S.paused, overlay: document.querySelector('#tgo-overlay')?.innerText.slice(0, 20) }));
  await page.waitForTimeout(450);
  const tgoHidden2 = await frame.evaluate(() => window.__TURBO_PERF_STATE__.drawnFrames);
  await simVisibility(frame, false);
  await page.waitForTimeout(250);
  const tgoVisible = await frame.evaluate(() => ({ paused: TGO.S.paused, hiddenPaused: window.__TURBO_PERF_STATE__.hiddenPaused, frames: window.__TURBO_PERF_STATE__.drawnFrames, overlay: document.querySelector('#tgo-overlay')?.innerText.slice(0, 20) }));
  check('Shared original-arcade pauses on hidden tabs and stays paused until resumed', tgoHidden1.paused === true && tgoHidden1.hiddenPaused === true && tgoHidden2 === tgoHidden1.drawnFrames && tgoVisible.paused === true && tgoVisible.hiddenPaused === false && /Paused/.test(tgoVisible.overlay), { hidden: tgoHidden1, framesLater: tgoHidden2, visible: tgoVisible });
  await frame.locator('#tgo-overlay button').filter({ hasText: /Resume/i }).first().click();
  await frame.waitForFunction(() => TGO.S.paused === false, null, { timeout: 3000, polling: 100 });
  check('Shared original-arcade Resume returns to play', true);
  await closeGame(page);
  check('No page errors during game runtime checks', errors.length === 0, errors);
  await context.close();

  // Background-tab pause Off is respected.
  const offContext = await newContext(browser);
  const pauseOffState = PF.updateSetting(PF.normalize(null), 'backgroundPause', false);
  await offContext.addInitScript(payload => { try { localStorage.setItem('turbogames:performance', JSON.stringify(payload)); } catch {} }, pauseOffState);
  const offPage = await offContext.newPage();
  await openHome(offPage);
  frame = await openGame(offPage, 'orbit-breaker', 'Orbit Breaker');
  state = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Background-tab pausing Off is applied to the game', state.backgroundPause === false && state.preset === 'custom', state);
  await frame.waitForFunction(() => document.getElementById('start')?.onclick, null, { timeout: 5000, polling: 100 });
  await frame.evaluate(() => document.getElementById('start').click());
  await offPage.waitForTimeout(120);
  const startedOff = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  check('Background-pause Off game is running after Start', startedOff.running === true && startedOff.drawnFrames > 0, startedOff);
  const beforeOff = startedOff.drawnFrames;
  await simVisibility(frame, true);
  await offPage.waitForTimeout(450);
  const hiddenOff = await frame.evaluate(() => window.__TURBO_PERF_STATE__);
  await simVisibility(frame, false);
  check('Background-tab pausing Off leaves the game running when the tab is hidden', hiddenOff.pausedByTab === false && hiddenOff.hiddenPaused === false && hiddenOff.running === true && hiddenOff.drawnFrames > beforeOff, { before: beforeOff, hidden: hiddenOff });
  await offContext.close();

  // Third-party game receives no performance config, hooks or globals.
  const webContext = await newContext(browser);
  const webPage = await webContext.newPage();
  const webErrors = trackErrors(webPage, []);
  await openHome(webPage);
  await webPage.evaluate(() => window.TurboPerformance.applyPreset('high-performance'));
  const thirdId = await webPage.evaluate(() => {
    const match = window.TURBO_CATALOG.find(item => item.id === 'library-source/html5-games/cl2048.html' && item.sourceStatus !== 'unavailable' && !window.TurboPerformanceCore.supportsCanvasControls(item));
    return match ? { id: match.id, title: match.title } : null;
  });
  check('A third-party HTML5 game is available for the isolation check', Boolean(thirdId), thirdId);
  await webPage.locator('#search').fill(thirdId.title);
  await webPage.waitForSelector(`#game-grid .game-card[data-game-id="${thirdId.id}"] .card-launch`, { timeout: 10000, polling: 100 });
  await webPage.locator(`#game-grid .game-card[data-game-id="${thirdId.id}"] .card-launch`).first().click();
  await webPage.waitForSelector('#game-dialog[open] #game-frame[srcdoc]', { timeout: 20000 });
  const webHandle = await webPage.waitForSelector('#game-frame[srcdoc]');
  const webFrame = await webHandle.contentFrame();
  await webFrame.waitForFunction(() => document.body && (document.querySelector('canvas') || document.querySelector('#tile-container, .grid-container, [class*="grid"]') || document.body.innerText.trim().length > 0), null, { timeout: 12000, polling: 100 });
  const webSrcdoc = await webPage.locator('#game-frame').getAttribute('srcdoc');
  const bootstrapEnd = webSrcdoc.indexOf('__TURBOGAMES_CONFIG__');
  const bootstrapSection = webSrcdoc.slice(Math.max(0, bootstrapEnd - 30), bootstrapEnd + 500);
  const webState = await webFrame.evaluate(() => ({
    perfState: typeof window.__TURBO_PERF_STATE__,
    perfConfig: typeof window.__TURBO_PERFORMANCE_CONFIG__,
    engineConfigDeleted: typeof window.__TURBOGAMES_CONFIG__ === 'undefined',
    hasContent: Boolean(document.querySelector('canvas') || document.body.innerText.trim().length > 0)
  }));
  check('Third-party game gets no performance config and no runtime hooks', !/"performance":\{/.test(bootstrapSection) && webState.perfState === 'undefined' && webState.perfConfig === 'undefined' && webState.hasContent && webErrors.length === 0, { bootstrapSection: bootstrapSection.slice(0, 220), webState, errors: webErrors });
  await webContext.close();
}

async function testMobileLayout(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = trackErrors(page, []);
  await openHome(page);
  await openPerfPanel(page);
  const layout = await page.evaluate(() => {
    const dialog = document.getElementById('tg-performance-dialog');
    const presetButtons = [...dialog.querySelectorAll('button[data-perf-preset]')];
    const optionButtons = [...dialog.querySelectorAll('.tg-perf-setting .tg-segment-button')];
    return {
      dialogScroll: dialog.scrollWidth,
      dialogClient: dialog.clientWidth,
      bodyScroll: dialog.querySelector('.tg-sheet-body')?.scrollWidth || 0,
      bodyClient: dialog.querySelector('.tg-sheet-body')?.clientWidth || 0,
      presets: presetButtons.length,
      presetHeights: presetButtons.map(button => Math.round(button.getBoundingClientRect().height)),
      minOptionHeight: Math.min(...optionButtons.map(button => Math.round(button.getBoundingClientRect().height))),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    };
  });
  check('Mobile Performance Center fits 390px width without horizontal scroll', layout.dialogScroll <= layout.dialogClient + 1 && layout.bodyScroll <= layout.bodyClient + 1 && !layout.overflowX, layout);
  check('Mobile preset and option controls keep comfortable touch heights', layout.presetHeights.every(height => height >= 80) && layout.minOptionHeight >= 38, { presetHeights: layout.presetHeights, minOptionHeight: layout.minOptionHeight });
  await page.locator('#tg-performance-dialog button[data-perf-overlay="on"]').click();
  await page.waitForSelector('#tg-perf-overlay');
  await page.waitForTimeout(400);
  const overlayRect = await page.evaluate(() => { const rect = document.getElementById('tg-perf-overlay').getBoundingClientRect(); return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width }; });
  check('Mobile overlay stays inside the viewport', overlayRect.left >= 0 && overlayRect.top >= 0 && overlayRect.right <= 390 && overlayRect.bottom <= 844 && overlayRect.width <= 390, overlayRect);
  const screenshot = '/tmp/turbogames-performance-center-mobile.png';
  await page.screenshot({ path: screenshot, animations: 'disabled' }).catch(() => {});
  report.screenshots.push(screenshot);
  check('No page errors during mobile layout check', errors.length === 0, errors);
  await context.close();
}

(async () => {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(site).hostname), 'This browser check is local only');
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    await testPresetsAndPersistence(browser);
    await testThemesHubAndUrl(browser);
    await testOverlay(browser);
    await testBenchmarkAndConditions(browser);
    await testGameRuntimes(browser);
    await testMobileLayout(browser);
    report.passed = true;
  } catch (error) {
    report.error = error.stack || String(error);
    console.error('FAILED:', error.stack || error);
  } finally {
    await browser.close();
    try { fs.mkdirSync(path.dirname(reportPath), { recursive: true }); fs.writeFileSync(reportPath, JSON.stringify(report, null, 2)); } catch {}
    console.log(`REPORT ${reportPath}`);
    console.log(`CHECKS ${report.checks.filter(item => item.pass).length}/${report.checks.length}`);
  }
  if (!report.passed) process.exit(1);
})();
