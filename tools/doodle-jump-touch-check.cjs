const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const gamePath = category => `library-source/${category}/cldoodlejumpgoober.html`;
const matchesTouch = (frame, direction) => frame.waitForFunction(
  expected => (document.getElementById('canvas').dataset.steering || '') === expected,
  direction,
  { timeout: 4000 }
);

async function openGame(page, category) {
  const url = new URL(site);
  url.searchParams.set('play', gamePath(category));
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#game-frame')?.hasAttribute('srcdoc'));
  await page.locator('#player-loading').waitFor({ state: 'hidden' });
  const element = await page.locator('#game-frame').elementHandle();
  return element.contentFrame();
}

async function startGame(page, frame, touch) {
  const play = frame.locator('#mainMenu .button').filter({ hasText: 'Play' }).first();
  await page.bringToFront();
  if (touch) await play.tap();
  else await play.click();
  await frame.waitForFunction(() => window.firstRun === false);
}

(async () => {
  const browser = await chromium.launch({
    executablePath:(process.env.TURBO_CHROMIUM||'/usr/bin/chromium'),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    for (const [category, viewport] of [
      ['html5-games', { width: 320, height: 650 }],
      ['flash', { width: 667, height: 375 }]
    ]) {
      const page = await browser.newPage({ viewport, hasTouch: true, isMobile: true });
      const frame = await openGame(page, category);
      const layout = await frame.evaluate(() => {
        const board = document.getElementById('canvas').getBoundingClientRect();
        const play = document.querySelector('#mainMenu .button').getBoundingClientRect();
        return { width: innerWidth, height: innerHeight, right: board.right, bottom: board.bottom, playBottom: play.bottom };
      });
      assert.ok(layout.right <= layout.width && layout.bottom <= layout.height);
      assert.ok(layout.playBottom <= layout.height);
      await frame.getByText('Hold either side to steer.', { exact: true }).waitFor();
      await startGame(page, frame, true);

      const board = await frame.locator('#canvas').boundingBox();
      const client = await page.context().newCDPSession(page);
      const touch = (type, fraction) => client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: fraction === undefined ? [] : [{
          x: Math.round(board.x + board.width * fraction),
          y: Math.round(board.y + board.height * 0.55),
          id: 1
        }]
      });

      const startX = await frame.evaluate(() => window.player.x);
      await touch('touchStart', 0.25);
      await matchesTouch(frame, 'left');
      await frame.waitForFunction(x => window.player.x < x - 3 && window.player.vx < 0, startX, { timeout: 4000 });
      await touch('touchMove', 0.75);
      await matchesTouch(frame, 'right');
      await frame.waitForFunction(() => window.player.vx > 0, null, { timeout: 4000 });
      await touch('touchEnd');
      await matchesTouch(frame, '');
      await touch('touchStart', 0.25);
      await matchesTouch(frame, 'left');
      await touch('touchCancel');
      await matchesTouch(frame, '');
      await page.close();
      console.log(`Passed Doodle Jump touch steering, direction changes, release, and cancel at ${viewport.width}×${viewport.height} (${category})`);
    }

    const page = await browser.newPage({ viewport: { width: 1180, height: 840 } });
    const frame = await openGame(page, 'html5-games');
    await startGame(page, frame, false);
    await page.keyboard.down('ArrowRight');
    await frame.waitForFunction(() => window.player.isMovingRight && window.player.vx > 0, null, { timeout: 4000 });
    await page.keyboard.up('ArrowRight');
    await frame.waitForFunction(() => !window.player.isMovingRight, null, { timeout: 4000 });
    await page.keyboard.press('Space');
    await frame.waitForFunction(() => window.player.x === 183.5 && window.player.vx === 0, null, { timeout: 4000 });
    await page.close();
    console.log('Passed Doodle Jump desktop arrow steering and Space restart');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
