const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/';
const latency = Number(process.env.TURBO_PART_LATENCY || 0);
const names = {
  color: 'clColorboxmustard',
  wave: 'clgdwaveover100mb',
  rabbit: 'clrabbithole106',
};
const game = process.argv[2] || 'color';
const expectedCount = { color: 7, wave: 5, rabbit: 19 }[game];
const outputLabel = process.env.TURBO_LABEL || 'production';
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const started = Date.now();
    const pending = new Set();
    const namesSeen = new Set();
    const finished = [];
    const errors = [];
    const rangeResponses = [];
    let maxConcurrent = 0;
    let partsStarted;
    page.on('request', request => {
      if (!/project\.part\d+\.bin/.test(request.url())) return;
      pending.add(request);
      maxConcurrent = Math.max(maxConcurrent, pending.size);
      namesSeen.add(new URL(request.url()).pathname.split('/').pop());
      if (!partsStarted) {
        partsStarted = Date.now();
        console.log('First part request', game, outputLabel, partsStarted - started);
      }
    });
    page.on('requestfinished', request => {
      if (pending.delete(request)) finished.push(Date.now());
    });
    page.on('requestfailed', request => {
      if (pending.delete(request)) errors.push([new URL(request.url()).pathname.split('/').pop(), request.failure()?.errorText]);
    });
    page.on('response', response => {
      if (/project\.part\d+\.bin/.test(response.url())) rangeResponses.push({
        part: new URL(response.url()).pathname.split('/').pop(), status: response.status(),
      });
    });
    page.on('pageerror', error => errors.push(error.message));
    if (latency) {
      await page.route('**/project.part*.bin', async route => {
        await wait(latency);
        await route.continue();
      });
    }
    const url = new URL(site);
    url.searchParams.set('play', 'library-source/html5-games/' + names[game] + '.html');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    const frame = page.frameLocator('#game-frame');
    try {
      if (game === 'rabbit') {
        await frame.locator('#loading').waitFor({ state: 'attached', timeout: 20000 });
        const ready = await (await page.locator('#game-frame').elementHandle()).contentFrame();
        await ready.waitForFunction(() => Boolean(document.querySelector('#error:not([hidden])')) ||
          (window.vm?.runtime.targets.length > 0 && document.querySelector('#loading')?.hidden), null, { timeout: 150000 });
      } else {
        await frame.locator('#launch').waitFor({ state: 'visible', timeout: 150000 });
      }
      if (await frame.locator('#error').isVisible()) throw new Error(await frame.locator('#error-message').textContent());
    } catch (error) {
      console.error('Archive resources and player error:', rangeResponses, errors,
        await frame.locator('#error-message').textContent({ timeout: 3000 }).catch(() => 'unavailable'));
      throw error;
    }
    const launchAt = Date.now();
    const state = await frame.locator('#app').evaluate(node => ({
      canvas: { width: node.querySelector('canvas')?.width, height: node.querySelector('canvas')?.height },
      projectTargets: window.vm?.runtime.targets.length,
      path: location.pathname,
    }));
    assert.equal(namesSeen.size, expectedCount);
    assert.equal(finished.length, expectedCount);
    assert.equal(pending.size, 0);
    assert.ok(state.canvas.width > 0);
    assert.ok(state.projectTargets > 0);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ game, site, label: outputLabel, latency, assemblyMs: Math.max(...finished) - partsStarted,
      launcherMs: launchAt - started, parts: finished.length, maxConcurrent, state }));
    if (process.env.TURBO_SKIP_INPUT !== '1') {
      if (game !== 'rabbit') await frame.locator('#launch').click();
      await page.waitForTimeout(3000);
      const vm = await frame.locator('#app').evaluate(node => ({ targets: window.vm.runtime.targets.length,
        visible: window.vm.runtime.targets.filter(t => t.visible).slice(0, 30).map(t => t.sprite.name),
        threads: window.vm.runtime.threads.length, audio: window.vm.runtime.audioEngine.audioContext.state }));
      console.log('GAME RUNNING', game, JSON.stringify(vm));
      if (game === 'wave') {
        const surface = frame.locator('#app');
        const wave = () => surface.evaluate(() => {
          const runtime = window.vm.runtime;
          const wave = runtime.targets.find(t => t.sprite.name === 'wave');
          return { x: wave?.x, y: wave?.y, visible: wave?.visible, threads: runtime.threads.length };
        });
        const button = await surface.evaluate(() => {
          const game = window.vm.runtime;
          const sprite = game.targets.find(target => target.sprite.name === '1button' && target.visible);
          const [width, height] = game.renderer.getNativeSize();
          return sprite && { x: .5 + sprite.x / width, y: .5 - sprite.y / height };
        });
        assert.ok(button, 'The actual Classic menu button is visible');
        const canvas = await surface.locator('canvas').first().boundingBox();
        for (let tries=0; tries<3 && !(await wave()).visible; tries++) {
          await page.mouse.click(canvas.x + canvas.width * button.x, canvas.y + canvas.height * button.y, {delay: 150});
          await page.waitForTimeout(500);
        }
        const before = await wave();
        assert.equal(before.visible, true, 'Classic starts the real level');
        await page.keyboard.down('Space');
        await page.waitForTimeout(130);
        const after = await wave();
        await page.keyboard.up('Space');
        assert.notEqual(after.y, before.y, 'The wave changes position during the hold');
        console.log('WAVE CONTROL', JSON.stringify({before,after}));
      }
      await page.screenshot({ path: '/tmp/turbo-archive-' + game + '-' + outputLabel + '.png' });
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
