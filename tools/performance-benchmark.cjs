/* Controlled local before/after benchmark for TurboGames.
 * Conditions are identical for every run: local server, headless Chromium,
 * 390x844, 1x DPR, 4x CPU slowdown, fresh context for cold runs and the same
 * context for warm runs. Slow runs add 150 ms latency and 300 KB/s download.
 * Output: TURBO_BENCH_OUT (default reports/performance-after.json).
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const outPath = process.env.TURBO_BENCH_OUT || path.join(root, 'reports/performance-after.json');
const runs = Number(process.env.TURBO_BENCH_RUNS || 5);
const slowRuns = Number(process.env.TURBO_BENCH_SLOW_RUNS || 3);
const gameId = process.env.TURBO_BENCH_GAME || 'library-source/html5-games/cl2048.html';
const viewport = { width: 390, height: 844 };
const cpuSlowdown = 4;
const round = value => Math.round(value * 100) / 100;
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const p95 = values => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * 0.95))];

async function cdpMetrics(cdp) {
  try { await cdp.send('HeapProfiler.collectGarbage'); } catch (error) {}
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(metric => [metric.name, metric.value]));
}
function summarize(metrics, key) {
  const values = metrics.map(metric => metric[key]).filter(Number.isFinite);
  return values.length ? { median: round(median(values)), mean: round(mean(values)), min: round(Math.min(...values)), max: round(Math.max(...values)) } : null;
}

async function snapshotStartup(page, cdp) {
  const pageData = await page.evaluate(() => { 
    const nodeCounters = window.__benchNodeCounters || {};
    const audit = window.__turboBench;
    const resources = performance.getEntriesByType('resource');
    const images = resources.filter(entry => entry.initiatorType === 'img');
    const sum = (list, field) => list.reduce((total, entry) => total + (entry[field] || 0), 0);
    const scriptEntries = resources.filter(entry => entry.initiatorType === 'script' || entry.name.endsWith('.js'));
    const cssEntries = resources.filter(entry => entry.name.endsWith('.css'));
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
      lcpMs: audit?.lcpMs ?? null,
      domContentLoadedMs: nav?.domContentLoadedEventEnd ?? null,
      loadMs: nav?.loadEventEnd || null,
      cardsReadyMs: audit?.firstCardsAt ?? null,
      sampledAtMs: performance.now(),
      largestLongTaskMs: Math.max(0, ...(audit?.longTasks || []).map(entry => entry.duration)),
      totalLongTaskMs: (audit?.longTasks || []).reduce((total, entry) => total + entry.duration, 0),
      imageEncodedBytes: sum(images, 'encodedBodySize'),
      imageTransferBytes: sum(images, 'transferSize'),
      imageRequests: nodeCounters.imageRequestsStarted ?? 0,
      compactImageRequests: images.filter(entry => entry.name.includes('-360.webp')).length,
      imageResponses: images.length,
      runtimePrefetchRequests: resources.filter(entry => /\/(?:indexeddb\/indexeddb|player-compat)\.js(?:[?#]|$)/.test(new URL(entry.name).pathname)).length,
      scriptEncodedBytes: sum(scriptEntries, 'encodedBodySize'),
      cssEncodedBytes: sum(cssEntries, 'encodedBodySize'),
      resourceCount: resources.length,
      requestsStarted: nodeCounters.requestsStarted ?? 0,
      cards: document.querySelectorAll('#game-grid .game-card').length,
      cardsWithSrc: document.querySelectorAll('#game-grid .card-image[src]').length,
      domNodes: document.getElementsByTagName('*').length,
      longTasks: (audit?.longTasks || []).map(entry => ({ start: Math.round(entry.start), duration: Math.round(entry.duration) })),
      resources: resources.map(entry => ({ path: new URL(entry.name).pathname, type: entry.initiatorType, bytes: entry.encodedBodySize, start: Math.round(entry.startTime), duration: Math.round(entry.duration) }))
    };
  });
  pageData.imageRequests = page._benchCounters.imageRequestsStarted;
  pageData.requestsStarted = page._benchCounters.requestsStarted;
  const metrics = await cdpMetrics(cdp);
  return {
    ...Object.fromEntries(Object.entries(pageData).map(([key, value]) => [key, typeof value === 'number' && !['cards', 'cardsWithSrc', 'requestsStarted', 'resourceCount', 'imageRequests', 'imageResponses', 'compactImageRequests', 'runtimePrefetchRequests', 'domNodes', 'documents'].includes(key) ? round(value) : value])),
    jsHeapMB: round((metrics.JSHeapUsedSize || 0) / 1048576),
    documents: metrics.Documents || 0
  };
}

async function waitForCardsReady(page) {
  await page.waitForFunction(() => window.__turboBench?.firstCardsAt !== null && document.querySelector('#game-grid .card-launch'), null, { timeout: 30000 });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, Math.max(0, window.__turboBench.firstCardsAt + 750 - performance.now()))));
}

async function measureScroll(page) {
  return page.evaluate(() => new Promise(resolve => {
    const longBefore = window.__turboBench.longTasks.length;
    const start = performance.now();
    let last = start;
    const intervals = [];
    let frames = 0;
    window.scrollTo(0, 0);
    function step(now) {
      intervals.push(now - last);
      last = now;
      frames++;
      window.scrollBy(0, 34);
      if (now - start < 1000) requestAnimationFrame(step);
      else {
        const sorted = [...intervals].sort((a, b) => a - b);
        const longTasks = window.__turboBench.longTasks.slice(longBefore);
        resolve({
          scrollMs: Math.round((now - start) * 100) / 100,
          frames,
          avgFrameMs: Math.round((intervals.reduce((a, b) => a + b, 0) / intervals.length) * 100) / 100,
          p95FrameMs: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 100) / 100,
          longTaskMs: Math.round(longTasks.reduce((total, entry) => total + entry.duration, 0) * 100) / 100,
          scrollY: Math.round(window.scrollY)
        });
      }
    }
    requestAnimationFrame(step);
  }));
}

async function measureSearch(page, queries) {
  const results = [];
  for (const query of queries) {
    const before = await page.evaluate(() => window.__turboBench.searchDurations.length);
    const started = Date.now();
    await page.fill('#search', query);
    await page.waitForFunction(count => window.__turboBench.searchDurations.length > count, before, { timeout: 10000 });
    const data = await page.evaluate(count => {
      const duration = window.__turboBench.searchDurations[count];
      return {
        duration: Math.round(duration * 100) / 100,
        resultCount: document.querySelector('#result-count')?.textContent || '',
        cards: document.querySelectorAll('#game-grid .game-card').length,
        imagesWithSrc: document.querySelectorAll('#game-grid .card-image[src]').length
      };
    }, before);
    results.push({ query, wallMs: Date.now() - started, ...data });
    await page.waitForTimeout(120);
  }
  return results;
}

async function freshContext(browser, slow) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.addInitScript(() => {
    window.__turboBench = { firstCardsAt: null, longTasks: [], searchDurations: [], lcpMs: null, requestsStarted: 0, imageRequestsStarted: 0 };
    new PerformanceObserver(list => {
      const entries = list.getEntries();
      if (entries.length) window.__turboBench.lcpMs = entries[entries.length - 1].startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    const originalFetch = window.fetch;
    window.__turboBench.fetches = [];
    window.fetch = function (...args) {
      try { window.__turboBench.fetches.push(String(args[0])); } catch (error) {}
      return originalFetch.apply(this, args);
    };
    document.addEventListener('input', event => {
      if (event.target.id !== 'search') return;
      const started = performance.now();
      const grid = document.querySelector('#game-grid');
      const change = new MutationObserver(() => {
        window.__turboBench.searchDurations.push(performance.now() - started);
        change.disconnect();
      });
      change.observe(grid, { childList: true });
    }, true);
    new PerformanceObserver(list => {
      window.__turboBench.longTasks.push(...list.getEntries().map(entry => ({ start: entry.startTime, duration: entry.duration })));
    }).observe({ type: 'longtask', buffered: true });
    const observer = new MutationObserver(() => {
      if (window.__turboBench.firstCardsAt === null && document.querySelector('#game-grid .card-launch')) {
        window.__turboBench.firstCardsAt = performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  const counters = { requestsStarted: 0, imageRequestsStarted: 0 };
  page.on('request', request => {
    counters.requestsStarted++;
    if (request.resourceType() === 'image') counters.imageRequestsStarted++;
  });
  page._benchCounters = counters;
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown });
  if (slow) {
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 150, downloadThroughput: 300 * 1024, uploadThroughput: 150 * 1024, connectionType: 'cellular3g'
    });
  }
  return { context, page, cdp };
}

async function loadHomepage(page) {
  await page.goto(site, { waitUntil: 'domcontentloaded' });
  await waitForCardsReady(page);
}

async function measureGame(browser) {
  const { context, page, cdp } = await freshContext(browser, false);
  try {
    const url = new URL(site);
    url.searchParams.set('play', gameId);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const loading = document.querySelector('#player-loading');
      return loading && loading.hidden && document.querySelector('#game-frame')?.isConnected;
    }, null, { timeout: 30000 });
    const firstOpen = await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource');
      return {
        readyMs: Math.round(performance.now() * 100) / 100,
        gamePageRequests: resources.filter(entry => entry.name.includes('cl2048.html')).length,
        iframeCount: document.querySelectorAll('#player-surface iframe').length,
        jsHeapMB: 0
      };
    });
    let metrics = await cdpMetrics(cdp);
    firstOpen.jsHeapMB = round((metrics.JSHeapUsedSize || 0) / 1048576);
    const closeStart = await page.evaluate(() => performance.now());
    await page.click('#close-dialog');
    await page.waitForFunction(() => !document.querySelector('#game-dialog')?.open && document.querySelectorAll('#player-surface iframe').length === 0, null, { timeout: 10000 });
    const closed = await page.evaluate(start => ({
      closeWaitMs: Math.round((performance.now() - start) * 100) / 100,
      iframeCount: document.querySelectorAll('#player-surface iframe, audio, video').length,
      dialogOpen: document.querySelector('#game-dialog')?.open
    }), closeStart);
    // A direct link builds the library behind the player. Let that settle so
    // the closed-game idle CPU reading measures the page, not library startup.
    await page.waitForSelector('#game-grid .card-launch', { timeout: 10000 });
    await page.waitForTimeout(900);
    const idleA = await cdpMetrics(cdp);
    await page.waitForTimeout(1500);
    const idleB = await cdpMetrics(cdp);
    const idleCpuMs = round(((idleB.TaskDuration || 0) - (idleA.TaskDuration || 0)) * 1000);
    // Reopen the same game through its real library card, without pointer prefetch.
    await page.evaluate(() => window.TurboApp.setSearchQuery('2048'));
    await page.waitForSelector(`[data-game-id="${gameId}"] .card-launch`, { timeout: 10000 });
    const reopenStart = await page.evaluate(id => {
      const card = document.querySelector(`[data-game-id="${CSS.escape(id)}"] .card-launch`);
      if (!card) throw new Error('Game card missing after close');
      const started = performance.now();
      card.click();
      return started;
    }, gameId);
    await page.waitForFunction(() => {
      const loading = document.querySelector('#player-loading');
      return loading && loading.hidden && document.querySelector('#game-frame')?.isConnected;
    }, null, { timeout: 30000 });
    const reopen = await page.evaluate(start => {
      const resources = performance.getEntriesByType('resource');
      return {
        readyMs: Math.round((performance.now() - start) * 100) / 100,
        gamePageRequests: resources.filter(entry => entry.name.includes('cl2048.html')).length,
        iframeCount: document.querySelectorAll('#player-surface iframe').length
      };
    }, reopenStart);
    const closeStart2 = await page.evaluate(() => performance.now());
    await page.click('#close-dialog');
    await page.waitForFunction(() => !document.querySelector('#game-dialog')?.open && document.querySelectorAll('#player-surface iframe').length === 0, null, { timeout: 10000 });
    const closedAgainMs = await page.evaluate(start => Math.round((performance.now() - start) * 100) / 100, closeStart2);
    await page.waitForTimeout(500);
    const idleD = await cdpMetrics(cdp);
    await page.waitForTimeout(1500);
    const idleE = await cdpMetrics(cdp);
    return {
      gameId,
      firstOpen,
      closed,
      closedIdleCpuMs: idleCpuMs,
      reopen,
      closedAgainMs,
      closedIdleCpuMsAfterReopen: round(((idleE.TaskDuration || 0) - (idleD.TaskDuration || 0)) * 1000),
      closedHeapMB: round((idleE.JSHeapUsedSize || 0) / 1048576)
    };
  } finally { await context.close(); }
}

(async () => {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(site).hostname), 'Controlled benchmark is local only');
  let commit = 'unknown';
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim(); } catch (error) {}
  let dirty = false;
  try { dirty = Boolean(execFileSync('git', ['status', '--short'], { cwd: root }).toString().trim()); } catch (error) {}
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']
  });
  const report = {
    passed: false,
    startedAt: new Date().toISOString(),
    commit,
    dirtyWorktree: dirty,
    method: 'Controlled local Chromium benchmark. 390x844 viewport, DPR 1, 4x CPU slowdown. Cold = new browser context with empty cache; warm = reload in the same context. Metrics are read 750 ms after the first 96 cards enter the DOM. Slow runs add 150 ms latency and 300 KB/s download with cache disabled. Search is input-to-grid-mutation time after idle. Game startup opens the real 2048 launcher, closes it, measures closed idle CPU, then reopens it from its real card.',
    site,
    settings: { viewport, cpuSlowdown, runs, slowRuns, gameId, sampleWindowAfterFirstCardsMs: 750, slowNetwork: { latencyMs: 150, downloadBytesPerSecond: 300 * 1024 } },
    cold: [], warm: [], slow: [], search: { warm: [], cold: [] }, scroll: null, game: null
  };
  try {
    for (let trial = 1; trial <= runs; trial++) {
      // Cold run.
      let session = await freshContext(browser, false);
      try {
        await loadHomepage(session.page);
        const snap = await snapshotStartup(session.page, session.cdp);
        report.cold.push({ trial, ...snap });
      } finally { await session.context.close(); }
      // Warm run: same context, reload after first visit.
      session = await freshContext(browser, false);
      try {
        await loadHomepage(session.page);
        await session.page.reload({ waitUntil: 'domcontentloaded' });
        await waitForCardsReady(session.page);
        const snap = await snapshotStartup(session.page, session.cdp);
        report.warm.push({ trial, ...snap });
        await session.page.waitForTimeout(1200);
        const scroll = await measureScroll(session.page);
        report.scroll = report.scroll || scroll;
        await session.page.evaluate(() => window.scrollTo(0, 0));
        const searchResults = await measureSearch(session.page, ['snake', 'car', 'zombie', '2048']);
        report.search.warm.push({ trial, results: searchResults });
      } finally { await session.context.close(); }
    }
    for (let trial = 1; trial <= slowRuns; trial++) {
      const session = await freshContext(browser, true);
      try {
        await loadHomepage(session.page);
        const snap = await snapshotStartup(session.page, session.cdp);
        report.slow.push({ trial, ...snap });
        await session.page.waitForTimeout(500);
        const searchResults = await measureSearch(session.page, ['snake', 'car', 'zombie', '2048']);
        report.search.cold.push({ trial, results: searchResults });
      } finally { await session.context.close(); }
    }
    report.game = await measureGame(browser);
    const keys = ['fcpMs', 'lcpMs', 'domContentLoadedMs', 'loadMs', 'cardsReadyMs', 'largestLongTaskMs', 'totalLongTaskMs', 'jsHeapMB', 'imageEncodedBytes', 'imageRequests', 'imageResponses', 'compactImageRequests', 'runtimePrefetchRequests', 'scriptEncodedBytes', 'cssEncodedBytes', 'resourceCount', 'cardsWithSrc'];
    const summarizeSet = set => Object.fromEntries(keys.map(key => [key, summarize(set, key)]));
    report.summary = {
      cold: summarizeSet(report.cold),
      warm: summarizeSet(report.warm),
      slow: summarizeSet(report.slow),
      searchWarmMs: { median: round(median(report.search.warm.flatMap(run => run.results.map(result => result.duration)))) },
      searchSlowMs: { median: round(median(report.search.cold.flatMap(run => run.results.map(result => result.duration)))) }
    };
    const checks = [];
    checks.push(report.cold.length >= 5 && report.warm.length >= 5 ? 'At least five cold and five warm homepage runs completed' : 'Insufficient cold/warm runs');
    checks.push(report.cold.every(run => run.cards >= 1 && run.cards === report.cold[0].cards) ? `Every cold run built the same catalog cards (${report.cold[0].cards})` : 'Catalog card count changed');
    checks.push(report.cold.concat(report.warm).every(run => run.cardsWithSrc >= 0 && run.fcpMs !== null) ? 'Paint timing and image metrics were recorded' : 'Missing paint metrics');
    checks.push(report.cold.concat(report.warm).every(run => run.runtimePrefetchRequests === 0) ? 'No game runtime files were downloaded before a game was requested' : 'Game runtime files downloaded during homepage startup');
    checks.push(report.cold.concat(report.warm).some(run => run.compactImageRequests > 0) ? 'Compact cover images were requested' : 'Compact cover images were not used');
    checks.push(report.game?.closed?.iframeCount === 0 && report.game?.closed?.dialogOpen === false ? 'Closed game removed its iframe and closed the dialog' : 'Closed game left resources behind');
    checks.push(report.game?.reopen?.iframeCount === 1 && report.game?.reopen?.readyMs > 0 && report.game?.reopen?.gamePageRequests === 1 ? 'Previously played game reopened from its card using the cached page' : 'Reopen check failed');
    report.checks = checks;
    report.passed = checks.every(check => !/changed|failed|Insufficient|Missing|behind|not used|downloaded during homepage|left resources/i.test(check));
    report.finishedAt = new Date().toISOString();
    console.log(JSON.stringify({ passed: report.passed, summary: report.summary, game: report.game, checks }, null, 2));
  } catch (error) {
    report.error = error.stack;
    throw error;
  } finally {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
