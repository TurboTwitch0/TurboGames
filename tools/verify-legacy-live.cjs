const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/');
const emulatorOptional = process.argv.includes('--emulator');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/chromium', headless: true, args: ['--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1180, height: 840 } });
  const page = await context.newPage();
  const legacyRequests = [];
  const failedRequests = [];
  const root = page.locator('#game-frame');
  await context.route(/^https?:\/\/www\.google\.com\/jsapi(?:[?#]|$)/, route => {
    legacyRequests.push(route.request().url());
    return route.abort();
  });
  page.on('requestfailed', request => {
    if (request.resourceType() === 'script' || request.url().includes('jsdelivr.net')) {
      const url = new URL(request.url());
      failedRequests.push([url.hostname, url.pathname, request.failure()?.errorText]);
    }
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 400 && url.hostname.endsWith('jsdelivr.net')) failedRequests.push([url.hostname, url.pathname, response.status()]);
  });
  async function open(id) {
    const url = new URL(site);
    url.searchParams.set('play', id);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.locator('#player-loading').waitFor({ state: 'hidden', timeout: 15000 });
    return (await root.elementHandle()).contentFrame();
  }
  try {
    if (!emulatorOptional) {
      const dino = await open('library-source/html5-games/clgoogledino.html');
      assert.equal(await dino.locator('script[src*="www.google.com/jsapi"]').count(), 0);
      await root.focus();
      await page.keyboard.press('ArrowUp');
      await dino.waitForFunction(() => window.Runner.instance_.tRex.jumping, null, { timeout: 5000 });
      console.log('Google Dino: real ArrowUp makes the running character jump.');

      const core = await open('library-source/html5-games/clcoreball.html');
      assert.equal(await core.locator('script[src*="www.google.com/jsapi"]').count(), 0);
      await core.getByText('level 1', { exact: true }).waitFor({ timeout: 10000 });
      await core.locator('#txtAr').click();
      const stage = core.locator('#stage');
      await stage.waitFor();
      await stage.click();
      console.log('Core Ball: real play opens the game canvas and accepts a pin input.');
    } else {
      const nes = await open('library-source/emulated/nes/cltetris.html');
      assert.equal(await nes.locator('script[src*="www.google.com/jsapi"]').count(), 0);
      await nes.getByRole('button', { name: 'PLAY', exact: true }).click();
      await nes.locator('#game canvas').first().waitFor({ timeout: 45000 });
      const state = await nes.evaluate(() => {
        const canvas = document.querySelector('#game canvas');
        return { width: canvas.width, height: canvas.height, emulator: Boolean(window.EJS_emulator) };
      });
      assert.ok(state.width > 0 && state.height > 0 && state.emulator);
      console.log('NES Tetris: EmulatorJS created the real play surface.', state);
    }
    assert.deepEqual(legacyRequests, []);
  } catch (e) {
    console.error('Failed game dependencies', JSON.stringify(failedRequests));
    throw e;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
