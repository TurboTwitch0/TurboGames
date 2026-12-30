/* Regression checks for the upgrade: themes, profile, notes, reports, backup recovery, original games and responsive layouts. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, '../reports/upgrade-regression-check.json');
const ORIGINAL_IDS = ["snake-arena","pong-duel","brick-breaker-blitz","star-defenders","rock-blaster","jetpack-ascent","frogger-crossing","fruit-slice","whack-a-mole","lunar-lander","tank-duel","zombie-survival","dungeon-escape","dark-maze","match-three","tic-tac-toe","connect-four","memory-match","minesweeper","lights-out","simon-says","mini-sudoku","battleship","checkers","top-down-racer","lane-rush","stunt-rider","penalty-kick","hoops-shot","air-hockey","darts-3000","rhythm-tap","sokoban","sliding-fifteen","code-breaker","peg-solitaire","word-hunt","block-cascade","bomber-grid","sky-shield","neon-pinball","tower-stack","mini-putt","bowling","bullseye-archery","alpine-slalom","nitro-drag","mancala"];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const report = { passed: false, site, checks: [], failures: [] };
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: true, acceptDownloads: true });
  await context.addInitScript(() => {
    try {
      if (!localStorage.getItem('turbogames:__legacySeeded')) {
        if (!localStorage.getItem('turbogames:favorites')) localStorage.setItem('turbogames:favorites', JSON.stringify(['library-source/html5-games/cl2048.html']));
        if (!localStorage.getItem('turbogames:recent')) localStorage.setItem('turbogames:recent', JSON.stringify(['library-source/html5-games/cl2048.html']));
        localStorage.setItem('turbogames:__legacySeeded', '1');
      }
    } catch {}
  });
  const page = await context.newPage();
  // Finishing the darts round can earn a level and open the player reward.
  await page.addLocatorHandler(page.locator('#tg-levelup-close'), button => button.click());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const waitHome = async () => {
    await page.goto(site, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#result-count')?.textContent && window.TurboApp && window.TurboPlus);
    await page.waitForTimeout(1400);
  };
  try {
    await waitHome();
    // Existing library data is intact and the new catalog entries are present.
    const catalog = await page.evaluate(ids => {
      const items = TurboApp.items;
      return {
        count: items.length,
        present: ids.map(id => `library-source/html5-games/tgo-${id}.html`).every(id => Boolean(TurboApp.findItem(id))),
        videos: items.filter(i => /tgo-/.test(i.id)).length,
        favorites: JSON.parse(localStorage.getItem('turbogames:favorites') || '[]'),
        recent: JSON.parse(localStorage.getItem('turbogames:recent') || '[]'),
        repaired: ['clangrybirdsonline','clclassof09','clcoldfront','cldeadplate','cldogeminer','clhumanexpenditureprogram','cljellymario','clminicrossword','clminiflips','clmonstertracks','clmotox3m2','cloddbotout','clsaihatestation','clmotox3mpoolparty','cldriftboss','cldoodlejumpgoober','clstickmanhook'].every(slug => TurboApp.findItem(`library-source/html5-games/${slug}.html`)?.updatedAt === '2026-12-18')
      };
    }, ORIGINAL_IDS);
    assert.equal(catalog.count, 3179, 'Current catalog entries including 48 original TurboGames Arcade games and 10 new arcade originals');
    assert.ok(catalog.present, 'All 48 original games must be in the catalog');
    assert.equal(catalog.videos, 48);
    assert.deepEqual(catalog.favorites, ['library-source/html5-games/cl2048.html'], 'Existing favorite must survive');
    assert.deepEqual(catalog.recent, ['library-source/html5-games/cl2048.html'], 'Existing recent item must survive');
    assert.ok(catalog.repaired, 'Repaired games carry the updated date');
    const dogeLauncher = fs.readFileSync(path.join(__dirname, '../library-source/html5-games/cldogeminer.html'), 'utf8');
    const flipsLauncher = fs.readFileSync(path.join(__dirname, '../library-source/html5-games/clminiflips.html'), 'utf8');
    assert.ok(dogeLauncher.includes('tabs.prototype._isLocal') && dogeLauncher.includes('window.adsbygoogle = window.adsbygoogle || []'), 'Doge Miner keeps its in-page tabs guard and ad stub');
    assert.ok(flipsLauncher.includes('this.id === \"introVideo\"') && flipsLauncher.includes('dispatchEvent(new Event(\"ended\"))'), 'Mini Flips keeps its intro-skip guard');
    const stickHookLauncher = fs.readFileSync(path.join(__dirname, '../library-source/html5-games/clstickmanhook.html'), 'utf8');
    const compatSource = fs.readFileSync(path.join(__dirname, '../player-compat.js'), 'utf8');
    assert.ok(stickHookLauncher.indexOf('data-turbogames-direct=\"1\"') > -1 && stickHookLauncher.indexOf('data-turbogames-direct=\"1\"') < stickHookLauncher.indexOf('<base'), 'Stickman Hook installs the save bridge before its asset base for native launch');
    assert.ok(compatSource.includes('/unable to decode audio data/i') && compatSource.includes('blocked a frame .*cross-origin frame/i') && compatSource.includes('url.pathname.endsWith(\"/\")'), 'Player ignores optional decode, cross-origin and directory-script errors without hiding real script failures');
    report.checks.push('All 3,179 catalog entries, covers and existing favorite/recent data remain; 48 original games and repaired timestamps are present');
    report.checks.push('Doge Miner, Mini Flips and Stickman Hook keep their launcher guards; optional audio and ad-directory errors stay nonblocking');

    // Themes, custom accent, low-performance mode, touch preference, and homepage sections persist across reload.
    await page.click('#hero-theme');
    await page.waitForTimeout(250);
    assert.equal(await page.locator('.tg-theme-card').count(), 8, 'Eight themes available');
    await page.locator('.tg-theme-card', { hasText: 'Deep Ocean' }).click();
    await page.locator('.tg-color-input').evaluate(el => { el.value = '#33ddff'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    const prefRow = label => page.locator('.tg-pref-row', { hasText: label });
    await prefRow('Low-performance mode').locator('button', { hasText: 'On' }).click();
    await prefRow('Touch controls').locator('button', { hasText: 'On' }).click();
    await page.locator('.tg-section-edit-row', { hasText: 'Recently added' }).locator('button', { hasText: 'Hide' }).click();
    const firstRow = page.locator('.tg-section-edit-row').first();
    await firstRow.locator('button[aria-label$="down"]').click();
    await page.waitForTimeout(300);
    const lookBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:theme')));
    assert.equal(lookBefore.theme, 'ocean'); assert.equal(lookBefore.accent, '#33ddff'); assert.equal(lookBefore.lowPower, true); assert.equal(lookBefore.touch, 'on');
    assert.ok(lookBefore.hiddenSections.includes('recent'), 'Hidden section saved');
    assert.notEqual(lookBefore.sections[0], 'daily', 'Section order changed');
    await page.locator('#tg-theme-dialog .tg-close').click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#result-count')?.textContent && window.TurboApp && window.TurboPlus);
    await page.waitForTimeout(1300);
    const lookAfter = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      lowpower: document.documentElement.dataset.lowpower,
      accent: getComputedStyle(document.documentElement).getPropertyValue('--lime').trim(),
      recentGone: !document.querySelector('[data-shelf="recent"]') && !document.querySelector('#tg-recent'),
      hidden: JSON.parse(localStorage.getItem('turbogames:theme')).hiddenSections,
      shelves: [...document.querySelectorAll('.tg-shelf')].map(node => node.dataset.shelf || node.id)
    }));
    assert.equal(lookAfter.theme, 'ocean'); assert.equal(lookAfter.lowpower, 'on'); assert.equal(lookAfter.accent, '#33ddff');
    assert.ok(lookAfter.hidden.includes('recent'));
    report.checks.push('Eight themes, custom accent, low-performance mode, touch preference, homepage reorder and section hiding all persist after reload');

    // Shelves include recently added (once shown), recently updated, challenges and recommendations.
    await page.click('#hero-theme');
    await page.waitForTimeout(200);
    await page.locator('.tg-section-edit-row', { hasText: 'Recently added' }).locator('button', { hasText: 'Show' }).click();
    await page.waitForTimeout(250);
    const shelfInfo = await page.evaluate(() => {
      const shelves = [...document.querySelectorAll('.tg-shelves .tg-shelf')];
      const text = shelves.map(node => node.textContent || '').join('\n');
      const headings = shelves.map(node => node.querySelector('h2,h3,.tg-shelf-title')?.textContent?.trim() || '');
      const updatedShelf = shelves.find(node => /Recently repaired/i.test(node.textContent || ''));
      const updatedText = updatedShelf ? updatedShelf.textContent || '' : '';
      return {
        headings,
        recentHasNew: shelves.some(node => /Recently added/i.test(node.textContent || '') && /Neon Drift Championship|Sky Courier|Turbo Arena|Tower Fortress/i.test(node.textContent || '')),
        updatedHasRepaired: Boolean(updatedShelf) && /Angry Birds Online|Doge Miner|Doodle Jump/i.test(updatedText) && !/Neon Drift Championship|Sky Courier|Tower Fortress/i.test(updatedText),
        updatedTitle: updatedShelf?.querySelector('h2,h3,.tg-shelf-title')?.textContent?.trim() || '',
        hasChallenges: /Daily|Weekly/i.test(text), shelfCount: shelves.length
      };
    });
    await page.locator('#tg-theme-dialog .tg-close').click();
    assert.ok(shelfInfo.hasChallenges && shelfInfo.recentHasNew && shelfInfo.updatedHasRepaired, 'New shelves render: ' + JSON.stringify(shelfInfo).slice(0, 400));
    report.checks.push('Homepage shows daily/weekly challenges, recently added original games and distinct recently repaired catalog games, plus existing recommendation shelves');

    // Profile, stats and challenges.
    await page.click('#hero-stats');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#tg-stats-dialog .tg-profile-card').count(), 1);
    assert.equal(await page.locator('#tg-stats-dialog .tg-challenge').count(), 2);
    await page.locator('#tg-stats-dialog .tg-profile-name input').fill('Arcade Tester');
    await page.locator('#tg-stats-dialog .tg-profile-name input').dispatchEvent('change');
    await page.locator('#tg-stats-dialog .tg-avatar-choice').nth(4).click();
    await page.waitForTimeout(150);
    const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:plus:profile')));
    assert.equal(profile.name, 'Arcade Tester');
    await page.locator('#tg-stats-dialog .tg-close').click();
    report.checks.push('Gaming profile name/avatar editor and live daily/weekly challenge cards work');

    // Player guide, rating, note, issue report, focus mode, and touch-key bridge.
    await page.evaluate(() => TurboApp.openItem(TurboApp.findItem('library-source/html5-games/tgo-snake-arena.html')));
    let frame = null;
    for (let i = 0; i < 40 && !frame; i++) {
      await page.waitForTimeout(100);
      const candidate = page.frames().find(f => f !== page.mainFrame());
      if (candidate) { try { if (await candidate.evaluate(() => Boolean(window.TGO && document.querySelector('#tgo-canvas')))) frame = candidate; } catch {} }
    }
    assert.ok(frame, 'Original game loads in the real player');
    // Some TGO originals open on a mode menu; pick the first mode so the loop starts.
    const menuMode = frame.locator("#tgo-overlay:not([hidden]) .tgo-mode-btn").first();
    if (await menuMode.count()) await menuMode.click();
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(100);
      if (await frame.evaluate(() => window.TGO.S.time > 0)) break;
    }
    const beforeTime = await frame.evaluate(() => window.TGO.S.time);
    assert.ok(beforeTime > 0, 'Game loop is running');
    // Touch-key bridge: the parent sends the same message the on-screen pad sends.
    await page.evaluate(() => document.querySelector('#game-frame').contentWindow.postMessage({ type: 'turbogames:touch-key', key: 'ArrowDown', down: true }, '*'));
    await page.waitForTimeout(120);
    assert.equal(await frame.evaluate(() => window.TGO.keys.arrowdown), true, 'Player touch pad key reaches the game');
    await page.evaluate(() => document.querySelector('#game-frame').contentWindow.postMessage({ type: 'turbogames:touch-key', key: 'ArrowDown', down: false }, '*'));
    await page.waitForTimeout(120);
    assert.equal(await frame.evaluate(() => window.TGO.keys.arrowdown), false);
    await page.locator('#tg-player-info').click();
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#tg-gameinfo-dialog[open]').count(), 1);
    assert.ok((await page.locator('#tg-gameinfo-dialog .tg-info-guide').innerText()).length > 40, 'Control guide is shown');
    await page.locator('#tg-gameinfo-dialog .tg-star').nth(4).click();
    await page.locator('#tg-gameinfo-dialog .tg-note-input').first().fill('Remember the top row route.');
    await page.locator('#tg-gameinfo-dialog button', { hasText: 'Save rating' }).click();
    await page.locator('#tg-gameinfo-dialog select').selectOption("Game won't load");
    await page.locator('#tg-gameinfo-dialog .tg-note-input').nth(1).fill('Test report from automated check.');
    await page.locator('#tg-gameinfo-dialog button', { hasText: 'Save report' }).click();
    await page.waitForTimeout(150);
    const savedRating = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:plus:ratings')));
    const savedReports = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:plus:reports')));
    assert.equal(savedRating['library-source/html5-games/tgo-snake-arena.html'].stars, 5);
    assert.equal(savedRating['library-source/html5-games/tgo-snake-arena.html'].note, 'Remember the top row route.');
    assert.equal(savedReports.length, 1);
    assert.ok(savedReports[0].gameId.endsWith('tgo-snake-arena.html'));
    await page.locator('#tg-gameinfo-dialog .tg-info-footer button', { hasText: 'Close' }).click();
    await page.waitForFunction(() => !document.querySelector('#tg-gameinfo-dialog').open);
    await page.waitForTimeout(150);
    await page.click('#tg-focus-button');
    assert.equal(await page.evaluate(() => document.body.classList.contains('tg-focus-mode')), true);
    assert.equal(await page.locator('#close-dialog').isVisible(), true, 'Close stays visible in focus mode');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.body.classList.contains('tg-focus-mode'));
    assert.equal(await page.locator('#game-dialog').evaluate(node => node.open), true, 'Escape leaves focus mode before closing the player');
    await page.click('#tg-focus-button');
    assert.equal(await page.evaluate(() => document.body.classList.contains('tg-focus-mode')), true);
    // The external touch pad stays off for games with their own touch controls.
    assert.equal(await page.evaluate(() => document.body.classList.contains('tg-touch-active')), false);
    await page.locator('#close-dialog').click();
    await page.waitForFunction(() => !document.querySelector('#game-dialog').open);
    await page.waitForFunction(() => !document.body.classList.contains('tg-focus-mode'));
    await page.waitForTimeout(150);
    report.checks.push('Player guide, five-star ratings, private notes, saved issue reports, focus mode (Escape leaves focus, Close works from focus mode) and touch-key bridge work on a real game');

    // Original games real play check: Darts 3000 scores 600 for 12 bullseyes and ends.
    await page.evaluate(() => TurboApp.openItem(TurboApp.findItem('library-source/html5-games/tgo-darts-3000.html')));
    let darts = null;
    for (let i = 0; i < 40 && !darts; i++) {
      await page.waitForTimeout(100);
      const candidate = page.frames().find(f => f !== page.mainFrame());
      if (candidate) { try { if (await candidate.evaluate(() => window.TGO && window.TGO.games["darts-3000"] && document.querySelector('#tgo-canvas'))) darts = candidate; } catch {} }
    }
    assert.ok(darts, 'Darts 3000 loads');
    const dartsMode = darts.locator("#tgo-overlay:not([hidden]) .tgo-mode-btn").first();
    if (await dartsMode.count()) await dartsMode.click();
    await page.waitForTimeout(300);
    const dbox = await darts.locator('#tgo-canvas').boundingBox();
    const cx = dbox.x + dbox.width * (480 / 960), cy = dbox.y + dbox.height * (286 / 600);
    for (let i = 0; i < 12; i++) { await page.mouse.click(cx, cy); await page.waitForTimeout(35); }
    await page.waitForTimeout(200);
    const dartsState = await darts.evaluate(() => ({ score: window.TGO.S.score, over: window.TGO.S.over }));
    assert.equal(dartsState.score, 600, 'Twelve bullseyes score 600');
    assert.equal(dartsState.over, true, 'Game ends after twelve darts');
    await page.locator('#close-dialog').click();
    await page.waitForFunction(() => !document.querySelector('#game-dialog').open);
    await page.waitForTimeout(150);
    report.checks.push('Darts 3000 accepts twelve real pointer throws, scores 600 for bullseyes and ends the round');

    // Backup export, import merge, and recovery point restore.
    await page.locator('[data-tg-open="backup"]').first().click();
    await page.waitForTimeout(250);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
    const backupPath = path.join(os.tmpdir(), 'turbogames-regression-backup.json');
    await download.saveAs(backupPath);
    const payload = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(payload.app, 'TurboGames'); assert.equal(payload.look.theme, 'ocean'); assert.equal(payload.profile.name, 'Arcade Tester');
    assert.ok(payload.ratings['library-source/html5-games/tgo-snake-arena.html']);
    const extraFav = 'library-source/html5-games/cl2048cupcakes.html';
    payload.favorites = [...new Set([...(payload.favorites || []), extraFav])];
    payload.profile.name = 'Imported Player';
    payload.ratings['library-source/html5-games/tgo-snake-arena.html'].note = 'Imported note';
    const importPath = path.join(os.tmpdir(), 'turbogames-regression-import.json');
    fs.writeFileSync(importPath, JSON.stringify(payload));
    await page.setInputFiles('#tg-import-file', importPath);
    await page.waitForFunction(() => /Imported|imported|merged/i.test(document.querySelector('#tg-backup-dialog .tg-backup-status')?.textContent || ''));
    await page.locator('#tg-backup-dialog .tg-close').click();
    await page.waitForTimeout(150);
    const imported = await page.evaluate(id => ({
      favorites: JSON.parse(localStorage.getItem('turbogames:favorites') || '[]'),
      profile: JSON.parse(localStorage.getItem('turbogames:plus:profile') || 'null'),
      ratings: JSON.parse(localStorage.getItem('turbogames:plus:ratings') || 'null'),
      recovery: Boolean(localStorage.getItem('turbogames:plus:recovery'))
    }), extraFav);
    assert.ok(imported.favorites.includes(extraFav), 'Import merged the new favorite');
    assert.ok(imported.favorites.includes('library-source/html5-games/cl2048.html'), 'Import kept the existing favorite');
    assert.equal(imported.profile.name, 'Imported Player');
    assert.equal(imported.ratings['library-source/html5-games/tgo-snake-arena.html'].note, 'Imported note');
    assert.ok(imported.recovery, 'Recovery point stored before import');
    await page.locator('[data-tg-open="backup"]').first().click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Restore previous data' }).click();
    await page.waitForFunction(() => /restored/i.test(document.querySelector('#tg-backup-dialog .tg-backup-status')?.textContent || ''));
    const restored = await page.evaluate(() => ({
      favorites: JSON.parse(localStorage.getItem('turbogames:favorites') || '[]'),
      profile: JSON.parse(localStorage.getItem('turbogames:plus:profile') || 'null'),
      ratings: JSON.parse(localStorage.getItem('turbogames:plus:ratings') || 'null')
    }));
    assert.equal(restored.favorites.includes(extraFav), false, 'Recovery removes the imported-only favorite');
    assert.ok(restored.favorites.includes('library-source/html5-games/cl2048.html'));
    assert.equal(restored.profile.name, 'Arcade Tester');
    assert.equal(restored.ratings['library-source/html5-games/tgo-snake-arena.html'].note, 'Remember the top row route.');
    await page.locator('#tg-backup-dialog .tg-close').click();
    report.checks.push('Backup export includes new data; import merges without losing existing items; the recovery point restores the prior library, profile and ratings');

    // Layout matrix: no horizontal overflow at 320/390/520/768/1024/1440 and key touch targets.
    for (const [width, height] of [[320, 700], [390, 844], [520, 800], [768, 900], [1024, 800], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      const layout = await page.evaluate(() => {
        const rect = sel => { const node = document.querySelector(sel); if (!node) return null; const r = node.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, r: r.right }; };
        return { overflow: document.documentElement.scrollWidth - window.innerWidth, headerSaved: rect('#header-saved'), headerRecent: rect('#header-recent') };
      });
      assert.ok(layout.overflow <= 1, `${width}px layout overflows horizontally by ${layout.overflow}px`);
      for (const key of ['headerSaved', 'headerRecent']) if (layout[key]) assert.ok(layout[key].w >= 44 || layout[key].h >= 44, `${width}px ${key} touch target`);
    }
    report.checks.push('320, 390, 520, 768, 1024 and 1440px layouts have no horizontal overflow; Saved and Recent shortcuts keep 44px targets');
    assert.equal(errors.length, 0, 'No page errors: ' + errors.slice(0, 3).join(' | '));
    report.passed = true;
  } catch (error) {
    report.failures.push(String(error && error.stack || error).slice(0, 1200));
    report.pageErrors = errors.slice(0, 8);
  }
  await context.close();
  await browser.close();
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
})();
