const assert = require('node:assert/strict');
const { webkit, devices } = require('playwright');
const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/');

(async () => {
  const browser = await webkit.launch();
  const context = await browser.newContext({ ...devices['iPhone SE'] });
  const page = await context.newPage();
  const errors = [];
  const fixture = process.env.TURBO_DINO_FIXTURE;
  if (fixture) await page.route(new URL('/library-source/html5-games/clgoogledino.html', site).href, r => r.fulfill({
    path: fixture, contentType:'text/html; charset=utf-8',
  }));
  page.on('pageerror', error => errors.push(error.message));
  async function launch(id) {
    const direct = new URL(site);
    direct.searchParams.set('play', id);
    await page.goto(direct.href, { waitUntil: 'domcontentloaded' });
    await page.locator('#player-loading').waitFor({ state: 'hidden', timeout: 15000 });
    const host = page.locator('#game-frame');
    const frame = await (await host.elementHandle()).contentFrame();
    return { host, frame };
  }
  try {
    const little = await launch('little-match');
    const cards = little.frame.locator('#grid .card');
    await cards.last().waitFor();
    assert.equal(await cards.count(), 16);
    await cards.last().tap();
    await little.frame.locator('#grid .card:last-child.open').waitFor({ timeout: 3000 });
    assert.equal(await little.frame.locator('#grid .card.open').count(), 1);
    await cards.first().tap();
    await little.frame.waitForFunction(() => document.querySelector('#moves').textContent === '1');
    await little.frame.getByRole('button', { name:'Shuffle cards' }).tap();
    await little.frame.waitForFunction(() => document.querySelector('#moves').textContent === '0');
    console.log('WebKit phone passed exact Little Match card taps and Shuffle.');

    const orbit = await launch('orbit-breaker');
    await orbit.frame.getByRole('button', { name:'Start game' }).tap();
    await orbit.frame.waitForFunction(() => frameRequest !== undefined && balls.length === 1, null, { timeout: 3000 });
    const board = await orbit.frame.locator('#board').boundingBox();
    await page.touchscreen.tap(board.x + board.width * .77, board.y + board.height * .75);
    await orbit.frame.waitForFunction(() => paddle > 480, null, { timeout: 3000 });
    console.log('WebKit phone passed Orbit Breaker Start and touch steering.');

    await page.locator('#save-active-game').tap();
    await page.locator('#save-active-game[aria-pressed=true]').waitFor();
    await page.locator('#close-dialog').tap();
    await page.locator('#game-dialog').waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).searchParams.has('play'), false);
    console.log('WebKit phone saved and closed an actual direct game link.');

    const dino = await launch('library-source/html5-games/clgoogledino.html');
    assert.equal(await dino.frame.locator('script[src*="www.google.com/jsapi"]').count(), 0);
    const runner = dino.frame.locator('canvas.runner-canvas');
    await runner.waitFor();
    assert.equal(await runner.count(), 1);
    await runner.tap();
    await dino.frame.waitForFunction(() => window.Runner.instance_.tRex.jumping || window.Runner.instance_.distanceRan > 0, null, { timeout: 3500 });
    assert.deepEqual(errors, []);
    console.log('WebKit phone started Google Dino without the legacy loader.');
    console.log('WebKit on the emulated iPhone SE completed all browser checks.', site.href);
  } catch (error) {
    console.error('Game page errors', errors);
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
