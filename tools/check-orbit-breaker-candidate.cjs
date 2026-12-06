const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/');
const fixture = process.env.TURBO_ORBIT_FIXTURE;
const reproduce = process.argv.includes('--before');
site.searchParams.set('play', 'orbit-breaker');

async function open(browser, viewport, phone = false) {
  const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
  const page = await context.newPage();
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
  if (fixture) await page.route(new URL('/games/orbit-breaker.html', site).href,
    route => route.fulfill({ path: fixture, contentType: 'text/html; charset=utf-8' }));
  await page.goto(site.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#player-loading').waitFor({ state: 'hidden' });
  console.log('The player status and game touch hook', await page.locator('#player-status').textContent(),
    await (await page.locator('#game-frame').elementHandle()).contentFrame().then(f => f.evaluate(() => ({
      helper: typeof window.bindGameTouchButtons, scripts: Array.from(document.scripts).map(s => s.src).filter(x => x.includes('tap-buttons')),
    }))));
  const frame = await (await page.locator('#game-frame').elementHandle()).contentFrame();
  const start = frame.getByRole('button', { name: 'Start game' });
  await start.waitFor();
  await frame.waitForFunction(() => typeof document.querySelector('#start').onclick === 'function');
  return { context, page, frame, start };
}

async function checkDesktop(browser) {
  const { context, page, frame, start } = await open(browser, { width: 1280, height: 900 });
  try {
    await frame.evaluate(() => {
      const queued = new Set();
      const requestFrame = window.requestAnimationFrame.bind(window);
      const cancelFrame = window.cancelAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => {
        const id = requestFrame(time => {
          queued.delete(id);
          callback(time);
        });
        queued.add(id);
        return id;
      };
      window.cancelAnimationFrame = id => {
        queued.delete(id);
        return cancelFrame(id);
      };
      window.turboTestPendingFrames = () => queued.size;
    });
    await start.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const pending = await frame.evaluate(() => window.turboTestPendingFrames());
    assert.equal(pending, reproduce ? 2 : 1);
    console.log('Orbit Breaker queued animation loops after starting twice:', pending);
    if (!reproduce) {
      await start.focus();
      await page.keyboard.press('Enter');
      assert.equal(await frame.evaluate(() => window.turboTestPendingFrames()), 1);
    }
  } finally {
    await context.close();
  }
}

async function checkPhone(browser, width, height) {
  const { context, page, frame, start } = await open(browser, { width, height }, true);
  try {
    const layout = await frame.evaluate(() => {
      const controls = [...document.querySelectorAll('h1, main p, #board, #start')];
      return {
        clientWidth: innerWidth,
        clientHeight: innerHeight,
        boxes: controls.map(el => {
          const r = el.getBoundingClientRect();
          return { tag: el.id || el.tagName, x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
        }),
      };
    });
    const onScreen = layout.boxes.every(box => box.x >= -1 && box.y >= -1 && box.right <= layout.clientWidth + 1 && box.bottom <= layout.clientHeight + 1);
    if (reproduce) {
      assert.equal(onScreen, false);
      console.log('Orbit Breaker phone controls before fix', { size: [width,height], layout });
      return;
    }
    assert.ok(onScreen, JSON.stringify({size:[width,height],layout}));
    const board = frame.locator('#board');
    const box = await board.boundingBox();
    assert.ok(box.width >= 170 && box.height >= 110);
    await start.tap();
    await frame.waitForFunction(() => frameRequest !== undefined && balls.length > 0, null, { timeout: 3000 });
    await page.touchscreen.tap(box.x + 0.22 * box.width, box.y + 0.72 * box.height);
    await frame.waitForFunction(() => paddle >= 130 && paddle <= 190, null, { timeout: 2000 });
    await page.touchscreen.tap(box.x + 0.79 * box.width, box.y + 0.72 * box.height);
    await frame.waitForFunction(() => paddle >= 520 && paddle <= 610, null, { timeout: 2000 });
    console.log('Orbit Breaker: Start and both paddle directions work by touch.', { size: [width, height], board: [box.width, box.height] });
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true });
  try {
    await checkDesktop(browser);
    await checkPhone(browser, 320, 480);
    await checkPhone(browser, 568, 320);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
