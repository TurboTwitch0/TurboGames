const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/');
site.searchParams.set('play', 'little-match');

async function openGame(page) {
  page.on('pageerror', error => console.log('Game script error', error.message));
  page.on('console', message => { if (message.type() === 'error') console.log('Browser console', message.text()); });
  page.on('requestfailed', request => {
    if (request.url().includes('tap-buttons')) console.log('Tap library request failure', request.failure());
  });
  await page.route('**/vendor/games/tap-buttons.js*', r => {
    console.log('Tap library requested:', r.request().url());
    return r.fulfill({ path: 'tools/fixtures/tap-buttons.js', contentType: 'text/javascript; charset=utf-8',
      headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } });
  });
  await page.route(new URL('/games/little-match.html', site).href, route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    path: require('node:path').join(__dirname, 'fixtures/little-match-candidate.html'),
  }));
  await page.goto(site.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#player-loading').waitFor({ state: 'hidden' });
  console.log('The player status and game touch hook', await page.locator('#player-status').textContent(),
    await (await page.locator('#game-frame').elementHandle()).contentFrame().then(f => f.evaluate(() => ({
      helper: typeof window.bindGameTouchButtons, scripts: Array.from(document.scripts).map(s => s.src).filter(x => x.includes('tap-buttons')),
    }))));
  const game = page.frameLocator('#game-frame');
  await game.locator('#grid button').first().waitFor({ state: 'visible' });
  return game;
}

async function checkPhone(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  try {
    const game = await openGame(await context.newPage());
    const size = `${width}×${height}`;
    const layout = await game.locator('main').evaluate(main => {
      const buttons = Array.from(main.querySelectorAll('button'));
      return {
        count: buttons.length,
        scrolls: document.documentElement.scrollWidth > innerWidth + 1,
        targets: buttons.map(button => {
          const rect = button.getBoundingClientRect();
          return {
            width: rect.width,
            height: rect.height,
            fits: rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1,
          };
        }),
      };
    });
    assert.equal(layout.count, 17);
    assert.equal(layout.scrolls, false, `${size} should have no side scrolling`);
    assert.ok(layout.targets.every(target => target.fits), `${size} board and Shuffle should fit before scrolling`);
    assert.ok(layout.targets.every(target => target.width >= 44 && target.height >= 44), `${size} touch targets should measure at least 44px`);

    const cards = game.locator('#grid button');
    await cards.last().tap();
    assert.notEqual(await cards.last().textContent(), '?');
    await cards.first().tap();
    assert.equal(await game.locator('#moves').textContent(), '1');
    await game.getByRole('button', { name: 'Shuffle cards' }).tap();
    assert.equal(await game.locator('#moves').textContent(), '0');
    assert.equal(await game.locator('#message').textContent(), '0 / 8 pairs');
    assert.deepEqual(await cards.allTextContents(), Array(16).fill('?'));
    console.log(`${size}: all 16 cards and Shuffle fit and respond to touch`);
  } finally {
    await context.close();
  }
}

async function checkShuffleRace(browser) {
  const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true });
  try {
    const game = await openGame(page);
    const cards = game.locator('#grid button');
    const moves = game.locator('#moves');
    const shuffle = game.getByRole('button', { name: 'Shuffle cards' });
    const tap = async locator => {
      const { x, y, width, height } = await locator.boundingBox();
      await page.touchscreen.tap(x + width / 2, y + height / 2);
    };

    const timers = await game.locator('#grid').evaluateHandle(() => {
      Math.random = () => 0.5;
      const set = window.setTimeout;
      const clear = window.clearTimeout;
      const pending = new Map();
      let id = 0;
      window.setTimeout = (callback, delay, ...args) => {
        if (delay !== 750) return set(callback, delay, ...args);
        pending.set(--id, () => callback(...args));
        return id;
      };
      window.clearTimeout = handle => handle < 0 ? pending.delete(handle) : clear(handle);
      return {
        fire(handle) {
          const callback = pending.get(handle);
          pending.delete(handle);
          callback?.();
        },
        restore() {
          window.setTimeout = set;
          window.clearTimeout = clear;
        },
      };
    });
    await tap(shuffle);
    await tap(cards.nth(0));
    await tap(cards.nth(1));
    assert.equal(await moves.textContent(), '1');
    assert.equal(await game.locator('.card.open:not(.matched)').count(), 2);

    await tap(shuffle);
    assert.deepEqual(await cards.allTextContents(), Array(16).fill('?'));
    await tap(cards.nth(0));
    await tap(cards.nth(1));
    await timers.evaluate(clock => clock.fire(-1));
    await tap(cards.nth(2));
    assert.equal(await cards.nth(2).textContent(), '?', 'An old round must not unlock the new mismatch');

    await timers.evaluate(clock => clock.fire(-2));
    assert.deepEqual(await cards.allTextContents(), Array(16).fill('?'));
    await timers.evaluate(clock => clock.restore());
    await tap(cards.nth(2));
    assert.notEqual(await cards.nth(2).textContent(), '?');
    await tap(cards.nth(3));
    const previousFrame = await page.locator('#game-frame').elementHandle();
    await tap(page.locator('#reload-game'));
    await previousFrame.waitForElementState('hidden');
    await page.locator('#player-loading').waitFor({ state: 'hidden' });
    await cards.first().waitFor({ state: 'visible' });
    await page.waitForTimeout(800);
    assert.equal(await moves.textContent(), '0');
    assert.deepEqual(await cards.allTextContents(), Array(16).fill('?'));
    console.log('Rapid Shuffle and Restart leave the new round isolated from old mismatch timers');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true });
  try {
    for (const [width, height] of [[320, 480], [390, 844], [568, 320], [844, 390]]) {
      await checkPhone(browser, width, height);
    }
    await checkShuffleRace(browser);
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const game = await openGame(page);
    const board = await game.locator('#grid').boundingBox();
    const title = await game.locator('h1').boundingBox();
    assert.equal(Math.round(board.width), 540);
    assert.ok(title.y + title.height <= board.y);
    console.log('Desktop: original 540px board and stacked layout');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
