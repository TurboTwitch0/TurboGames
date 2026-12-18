const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/');
site.searchParams.set('play', 'library-source/html5-games/cl2048.html');

async function readTiles(frame) {
  return frame.locator('.tile').evaluateAll(tiles => tiles.map(tile => {
    const position = Array.from(tile.classList).find(name => name.startsWith('tile-position-'));
    return [position, tile.textContent.trim()];
  }).sort());
}

async function swipe(session, x, y, dx, dy) {
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const fraction of [.4, .7, 1]) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx * fraction, y: y + dy * fraction }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function nextTileDraw(board) {
  // The game redraws on its next animation frame.
  await board.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function checkPhone(browser, width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    const game = page.frameLocator('#game-frame');
    const board = game.locator('.game-container');
    const size = `${width}×${height}`;
    await page.goto(site.href, { waitUntil: 'domcontentloaded' });
    await page.locator('#player-loading').waitFor({ state: 'hidden' });
    await game.locator('.tile').first().waitFor({ state: 'visible' });

    const viewport = await page.locator('#game-frame').boundingBox();
    const bounds = await board.boundingBox();
    assert.ok(bounds && viewport, `${size} should render a game board`);
    assert.ok(bounds.x >= viewport.x && bounds.x + bounds.width <= viewport.x + viewport.width + 1,
      `${size} board should fit the game frame width`);
    assert.ok(bounds.y >= viewport.y && bounds.y + bounds.height <= viewport.y + viewport.height + 1,
      `${size} board should fit before scrolling`);
    const overflows = await game.locator('html').evaluate(node => node.scrollWidth > node.clientWidth + 1);
    assert.equal(overflows, false, `${size} should not scroll sideways`);

    const originalTiles = await readTiles(game);
    const session = await context.newCDPSession(page);
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const distance = Math.min(90, bounds.width / 3);
    for (const [dx, dy] of [[-distance, 0], [distance, 0], [0, -distance], [0, distance]]) {
      await swipe(session, x, y, dx, dy);
      await nextTileDraw(board);
      const tiles = await readTiles(game);
      if (JSON.stringify(tiles) !== JSON.stringify(originalTiles)) {
        console.log(`${size}: ${Math.round(bounds.width)}px board fits at launch and responds to touch`);
        return;
      }
    }
    assert.fail(`${size} tiles should move in response to a swipe`);
  } finally {
    await context.close();
  }
}

async function checkDesktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1080 } });
  try {
    await page.goto(site.href, { waitUntil: 'domcontentloaded' });
    const game = page.frameLocator('#game-frame');
    const board = game.locator('.game-container');
    await game.locator('.tile').first().waitFor({ state: 'visible' });
    assert.equal(Math.round((await board.boundingBox()).width), 500);
    await board.click();
    const originalTiles = await readTiles(game);
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      await page.keyboard.press(key);
      await nextTileDraw(board);
      if (JSON.stringify(await readTiles(game)) !== JSON.stringify(originalTiles)) {
        console.log('Desktop: original 500px board responds to arrow keys');
        return;
      }
    }
    assert.fail('Desktop tiles should move in response to the arrow keys');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath:(process.env.TURBO_CHROMIUM||'/usr/bin/chromium'), headless: true });
  try {
    for (const [width, height] of [[320, 480], [320, 568], [390, 844], [568, 320], [844, 390]]) {
      await checkPhone(browser, width, height);
    }
    await checkDesktop(browser);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
