const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/');
const links = [
  ['library-source/html5-games/clmonkeymart.html', 'https://poki.com/en/g/monkey-mart', /Monkey Mart/i],
  ['library-source/html5-games/clslopeplus.html', 'https://coweggs.itch.io/slope-plus', /Slope Plus/i],
];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/chromium', headless: true });
  try {
    for (const [id, target, title] of links) {
      const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
      const url = new URL(site);
      url.searchParams.set('play', id);
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      const official = page.locator('#creator-site-link');
      await official.waitFor();
      assert.equal(await official.getAttribute('href'), target);
      assert.equal(await official.getAttribute('target'), '_blank');
      await page.locator('#save-active-game').click();
      await page.locator('#save-active-game[aria-pressed="true"]').waitFor({ timeout: 4000 });
      assert.equal(new URL(page.url()).searchParams.get('play'), id);
      console.log('The original-game link is visible and leaves the saved title in the library:', target);
      if (process.argv.includes('--open')) {
        const [destination] = await Promise.all([page.waitForEvent('popup'), official.click()]);
        await destination.waitForLoadState('domcontentloaded');
        assert.equal(new URL(destination.url()).hostname, new URL(target).hostname);
        assert.match(await destination.title(), title);
        console.log('The publisher page opened and reports the expected game title.', destination.url());
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
