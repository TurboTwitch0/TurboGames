const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/');
site.searchParams.set('play', 'little-match');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/chromium', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true });
    await page.goto(site.href, { waitUntil: 'domcontentloaded' });
    await page.locator('#player-loading').waitFor({ state: 'hidden' });
    const game = page.frameLocator('#game-frame');
    const cards = game.locator('#grid .card');
    const symbols = new Map();
    const reveal = async index => {
      const card = cards.nth(index);
      await card.tap();
      await game.locator(`#grid .card:nth-child(${index + 1}).open`).waitFor({ timeout: 1500 });
      const symbol = await card.textContent();
      symbols.set(index, symbol);
      return symbol;
    };
    const selectKnown = (symbol, except) => [...symbols].find(([index, value]) => index !== except && value === symbol)?.[0];
    for (let index = 0; index < 16; index += 2) {
      const first = await reveal(index);
      const second = await reveal(index + 1);
      if (first !== second) await game.locator('#grid .card.open:not(.matched)').first().waitFor({ state: 'hidden' });
    }
    for (const [index, symbol] of symbols) {
      if (await cards.nth(index).evaluate(button => button.classList.contains('matched'))) continue;
      const partner = selectKnown(symbol, index);
      assert.notEqual(partner, undefined);
      await reveal(index);
      await reveal(partner);
    }
    assert.equal(await game.locator('#grid .card.matched').count(), 16);
    assert.equal(await game.locator('#message').textContent(), 'All pairs found! ✨');
    console.log('Little Match completed all eight pairs with real 568×320 landscape touch input.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
