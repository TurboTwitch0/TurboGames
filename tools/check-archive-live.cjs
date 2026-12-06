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
const outputLabel = process.env.TURBO_LABEL || 'baseline';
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
      if (pending.delete(request)) errors.push(request.failure()?.errorText);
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
    if (game === 'rabbit') {
      await frame.locator('#loading').waitFor({ state: 'hidden', timeout: 150000 });
    } else {
      await frame.locator('#launch').waitFor({ state: 'visible', timeout: 150000 });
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
        await page.mouse.click(290, 370, {delay: 100});
        const surface = frame.locator('#app');
        const wave = () => surface.evaluate(() => {
          const runtime = window.vm.runtime;
          const wave = runtime.targets.find(t => t.sprite.name === 'wave');
          return { x: wave?.x, y: wave?.y, visible: wave?.visible, threads: runtime.threads.length };
        });
        for (let i = 0; i < 20 && !(await wave()).visible; i++) await page.waitForTimeout(100);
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
