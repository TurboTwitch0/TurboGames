/* Real-browser checks: unreadable personal collections must not be overwritten. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const address = new URL('?view=starters', site).href;
const savedKey = 'turbogames:favorites';
const recentKey = 'turbogames:recent';
const orbit = 'orbit-breaker';
const match = 'little-match';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const errors = [];
  const contexts = [];
  async function fixture(values) {
    const context = await browser.newContext();
    contexts.push(context);
    // These regressions use existing local titles and synthetic personal data only.
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(site).origin
      ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(address, { waitUntil: 'domcontentloaded' });
    await page.evaluate(values => {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    }, values);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.game-card').first().waitFor();
    return page;
  }
  const raw = (page, key) => page.evaluate(key => localStorage.getItem(key), key);
  async function save(page, id, count) {
    await page.locator(`.game-card [data-save-id="${id}"]`).click();
    await page.waitForFunction(count => document.querySelector('#saved-count').textContent === String(count), count);
  }
  async function open(page, id, count) {
    await page.locator(`.game-card[data-game-id="${id}"] .card-launch`).click();
    await page.waitForFunction(count => document.querySelector('#recent-count').textContent === String(count), count);
    await page.locator('#close-dialog').click();
    await page.waitForFunction(() => !document.querySelector('#game-dialog').open);
  }
  try {
    for (const original of ['{"original":"recoverable"}', '{"broken":', '', 'null']) {
      const page = await fixture({ [savedKey]: original });
      await save(page, orbit, 1);
      assert.equal(await raw(page, savedKey), original, 'Saved must retain the exact unreadable bytes');
      await page.locator('#header-saved').click();
      assert.equal(await page.locator('.game-card [data-save-id="orbit-breaker"]').getAttribute('aria-pressed'), 'true');
      assert.match(await page.locator('#library-note').textContent(), /kept for recovery/);
      await page.context().close();
    }
    console.log('PASS: malformed, empty, null and unexpected-object Saved data survives real Save and Saved-view navigation; tab-local changes remain usable');

    const recentOriginal = '{"history":"recoverable"}';
    const recent = await fixture({ [recentKey]: recentOriginal });
    await open(recent, orbit, 1);
    await open(recent, match, 2);
    assert.equal(await raw(recent, recentKey), recentOriginal);
    await save(recent, orbit, 1);
    assert.deepEqual(JSON.parse(await raw(recent, savedKey)), [orbit], 'a damaged Recent collection must not block Saved');
    await recent.locator('#header-recent').click();
    assert.equal(await recent.locator('.game-card').count(), 2);
    console.log('PASS: existing local titles update tab-local Recent without replacing unreadable history; healthy Saved still persists');

    const damaged = await fixture({ [savedKey]: JSON.stringify([match]) });
    const original = '{"later":"damage"}';
    await damaged.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: savedKey, value: original });
    await save(damaged, orbit, 2);
    assert.equal(await raw(damaged, savedKey), original);
    assert.equal(await damaged.locator('.game-card [data-save-id="little-match"]').getAttribute('aria-pressed'), 'true');
    const repaired = JSON.stringify([match]);
    await damaged.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: savedKey, value: repaired });
    await save(damaged, orbit, 1);
    assert.equal(await raw(damaged, savedKey), repaired, 'a later repair must survive stale tab-local edits');
    await damaged.reload({ waitUntil: 'domcontentloaded' });
    await save(damaged, orbit, 2);
    assert.deepEqual(JSON.parse(await raw(damaged, savedKey)).sort(), [match, orbit].sort());
    console.log('PASS: corruption after a valid read retains known entries; same-tab repair is protected until reload, then normal saving resumes');

    const empty = await fixture({ [savedKey]: '[]', [recentKey]: '[]' });
    await save(empty, orbit, 1);
    await open(empty, orbit, 1);
    assert.deepEqual(JSON.parse(await raw(empty, savedKey)), [orbit]);
    assert.deepEqual(JSON.parse(await raw(empty, recentKey)), [orbit]);
    assert.equal(await empty.locator('#library-note').textContent(), '');
    assert.deepEqual(errors, []);
    console.log('PASS: explicitly empty arrays remain writable and existing game launches complete without page errors');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
