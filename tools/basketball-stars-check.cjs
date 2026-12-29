// Run the full two-player clock at normal speed. Read Phaser state for
// assertions only. All play, scoring and navigation use browser inputs.
const assert = require('node:assert/strict');
const { existsSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright');

const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/');
const gameId = 'library-source/html5-games/clbasketballstars.html';
const artifactDirectory = process.env.TURBO_ARTIFACT_DIR || process.env.RUNNER_TEMP || tmpdir();
const controlledAdOutage = process.env.TURBO_CONTROLLED_AD_OUTAGE === '1';
const executablePath = process.env.CHROME_EXE || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

function readCourt() {
  const game = window.Phaser?.GAMES[0];
  const nodes = game ? [game.world] : [];
  let clock;
  let score;
  while (nodes.length) {
    const node = nodes.pop();
    if (node.score1 && node.score2) score = [Number(node.score1.text), Number(node.score2.text)];
    const label = node.label?.text;
    if (typeof label === 'string' && /^\d{1,2}[.:]\d+$/.test(label)) {
      const [minutes, seconds] = label.split(':').map(Number);
      clock = label.includes(':') ? minutes * 60 + seconds : Number(label);
    }
    if (node.children?.length) nodes.push(...node.children);
  }
  return { clock, score };
}

(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
  const browser = await chromium.launch({
    executablePath, headless: true, args: ['--disable-dev-shm-usage', '--no-sandbox', '--enable-unsafe-swiftshader'],
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {})
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
  const errors = [];
  const failedScripts = new Set();
  mkdirSync(artifactDirectory, { recursive: true });
  const capture = result => page.screenshot({ path: join(artifactDirectory, `basketball-${site.hostname}-${result}.png`) });
  let monitor;
  try {
    page.on('pageerror', error => errors.push(error.message));
    // Parser-started scripts can fail before the browser attaches network
    // listeners to this new frame. Capture these failures at the source too.
    await page.addInitScript(() => {
      window.addEventListener('error', event => {
        const script = event.target;
        if (script?.tagName === 'SCRIPT' && script.src) {
          const url = new URL(script.src);
          if (url.hostname.endsWith('.editmysite.com')) {
            console.warn('Game script failed', url.pathname.split('/').at(-1));
          }
        }
      }, true);
    });
    page.on('console', message => {
      if (message.text().startsWith('Game script failed ')) failedScripts.add(message.text());
    });
    function recordScriptFailure(request, reason) {
      const address = new URL(request.url());
      if (request.resourceType() === 'script' && address.hostname.endsWith('.editmysite.com')) {
        failedScripts.add(`${address.hostname}${address.pathname}: ${reason}`);
      }
    }
    page.on('requestfailed', request => recordScriptFailure(request, request.failure()?.errorText));
    page.on('response', response => {
      if (response.status() >= 400) recordScriptFailure(response.request(), `HTTP ${response.status()}`);
    });
    if (controlledAdOutage) {
      // Force a provider failure for the test while loading the same game and SDK.
      await page.route('**/gampad/ads?**', route => route.abort('failed'));
      await page.route('**/gpt.js*', route => route.abort('failed'));
    }
    console.log('Basketball Stars', site.href, { controlledAdOutage });
    const response = await page.goto(site.href, { waitUntil: 'domcontentloaded' });
    assert.ok(response.ok(), 'Site HTTP ' + response.status());
    await page.locator('#search').fill('Basketball Stars');
    await page.getByRole('button', { name: 'Open Basketball Stars', exact: true }).click();
    const iframe = page.locator('#game-frame');
    await iframe.waitFor({ state: 'attached' });
    const frame = await (await iframe.elementHandle()).contentFrame();
    const traceStart = Date.now();
    let lastPhase;
    monitor = setInterval(async () => {
      try {
        const phase = await frame.evaluate(() => window.Phaser?.GAMES[0]?.state.current);
        const c = await frame.evaluate(readCourt);
        const prev = lastPhase;
        lastPhase = phase;
        if (phase !== prev || c.clock === 0 || (c.clock !== undefined && Math.floor(c.clock) % 8 === 0)) {
          console.log(Math.round((Date.now() - traceStart) / 1000), phase, JSON.stringify(c));
        }
      } catch {}
    }, 700);
    monitor.unref();
    const state = () => frame.evaluate(() => window.Phaser?.GAMES[0]?.state.current);
    const waitForState = (wanted, timeout = 45000) =>
      frame.waitForFunction(name => window.Phaser?.GAMES[0]?.state.current === name, wanted, { timeout });
    const skip = frame.locator('#promo-button, #promo-button-new').filter({ hasText: /^SKIP$/ }).first();
    const pause = ms => page.waitForTimeout(ms);
    const hold = async (key, ms) => {
      await page.keyboard.down(key);
      await pause(ms);
      await page.keyboard.up(key);
    };
    async function clickAvailable(x, y) {
      if (await skip.isVisible()) await skip.click({ timeout: 1500 }).catch(() => {});
      const box = await iframe.boundingBox();
      const hitGameCanvas = await frame.evaluate(({ x, y }) =>
        document.elementFromPoint(x, y)?.tagName === 'CANVAS',
      { x: x - box.x, y: y - box.y });
      if (hitGameCanvas) await page.mouse.click(x, y);
      return hitGameCanvas;
    }
    async function clickUntilState(wanted, x, y) {
      const deadline = Date.now() + 42000;
      while (await state() !== wanted && Date.now() < deadline) {
        await clickAvailable(x, y);
        await pause(700);
      }
      await waitForState(wanted, 8000);
    }
    // NEXT and PLAY overlap. A second click during the results transition
    // can start a new match before the menu check can choose BACK.
    async function clickOnce(wanted, x, y) {
      const until = Date.now() + 15000;
      await pause(1300);
      while (Date.now() < until) {
        if (await clickAvailable(x, y)) {
          console.log('Clicked once toward', wanted);
          await waitForState(wanted, 20000);
          return;
        }
        await pause(300);
      }
      throw new Error('No visible game canvas for ' + wanted);
    }
    async function startMatch() {
      await pause(900);
      await clickUntilState('gameplay', 1100, 760);
      await waitForClock(59.6, true);
    }
    async function waitForClock(maxSeconds, dismissHelp = false) {
      const start = Date.now();
      let helpTried = false;
      while (Date.now() - start < 85000) {
        const status = await frame.evaluate(readCourt);
        if (Number.isFinite(status.clock) && status.clock <= maxSeconds) return status;
        if (await skip.isVisible()) await skip.click({ timeout: 1500 }).catch(() => {});
        if (dismissHelp && !helpTried && Date.now() - start >= 5500 && status.clock >= 59) {
          // A fresh profile's first two-player game can show How to Play.
          helpTried = await clickAvailable(640, 765);
        }
        await pause(400);
      }
      throw new Error(`The live match clock never reached ${maxSeconds} seconds`);
    }

    await waitForState('menu');
    assert.match(await frame.evaluate(() => document.URL), /clbasketballstars\.html$/);
    await pause(700);
    await clickUntilState('randomstate', 640, 465);
    await startMatch();
    // Anchor the opening drive to the visible clock. Software rendering
    // can run slower than real time, even in a visible, focused tab.
    const tipoff = await frame.evaluate(readCourt);
    await page.keyboard.down('ArrowLeft');
    try { await waitForClock(tipoff.clock - 1.1); }
    finally { await page.keyboard.up('ArrowLeft'); }
    await hold('l', 230);
    await waitForClock(56.5);
    await capture('first-match');
    await waitForClock(40);
    for (const move of [620, 360, 150]) {
      if ((await frame.evaluate(readCourt)).score?.some(Boolean)) break;
      await hold('ArrowLeft', move);
      await hold('k', 100);
      await pause(2300);
      const court = await frame.evaluate(readCourt);
      if (court.score?.some(Boolean)) break;
      await hold('d', 350);
      await hold('v', 100);
      await pause(1800);
      if ((await frame.evaluate(readCourt)).score?.some(Boolean)) break;
    }

    // A tied clock starts another overtime period. Keep playing in that
    // case instead of leaving both players idle through repeated ties.
    for (let turn = 0; turn < 15 && await state() === 'gameplay'; turn++) {
      const court = await frame.evaluate(readCourt);
      if (court.score && court.score[0] !== court.score[1]) break;
      if (!court.clock || court.clock < 1) { await pause(1200); continue; }
      const right = turn % 2 === 0;
      // Move the defender aside, then drive at the basket and try a shot.
      await hold(right ? 'ArrowRight' : 'a', 830);
      await hold(right ? 'd' : 'ArrowLeft', 1150);
      await hold(right ? 'v' : 'k', 140);
      await hold(right ? 'b' : 'l', 360);
      await pause(1400);
    }
    await waitForState('postmatchstate', 140000);
    const result = await (await frame.waitForFunction(() => {
      const state = window.Phaser.GAMES[0].state.getCurrentState();
      const score = state.manager?.matchData?.matchScore;
      if (state.panel?.score && state.scoreText && state.playBtn && state.backBtn && Array.isArray(score)) {
        return { mode: state.manager.gameMode, score: Array.from(score) };
      }
      return false;
    }, null, { timeout: 8000 })).jsonValue();
    assert.equal(result.mode, 4, 'The completed match used the local two-player mode');
    assert.equal(result.score.length, 2);
    assert.ok(result.score.every(Number.isFinite) && result.score[0] !== result.score[1], 'A non-tied score reached the results screen');
    await pause(1100);
    await capture('results');
    console.log('RESULTS', result);

    // In two-player mode NEXT returns to team selection, where BACK is available.
    await clickOnce('randomstate', 1045, 762);
    if (process.env.TURBO_RETURN_TO_MENU === '1') {
      await pause(900);
      await capture('teams');
      await clickOnce('menu', 235, 762);
      await pause(1000);
      await capture('menu');
      assert.deepEqual(errors, []);
      console.log('PASS full two-player match, results screen and menu', site.href);
      return;
    }
    await startMatch();
    await waitForClock(56.5);
    await capture('rematch');
    assert.deepEqual(errors, []);
    assert.equal(new URL(page.url()).searchParams.get('play'), gameId);
    console.log('PASS full two-player match, results screen, and running rematch', site.href);
  } catch (error) {
    console.error('Browser page errors', errors, 'Game-script failures', [...failedScripts]);
    await capture('failure').catch(() => {});
    throw error;
  } finally {
    clearInterval(monitor);
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
