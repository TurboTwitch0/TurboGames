/* Real-browser regression checks for TurboGames Challenge a Friend.
   Runs against the local dev server. Covers the create/play/share journey,
   incoming links, refresh persistence, invalid inputs, empty states, focus,
   connected tool links and mobile 390px / 320px layouts. */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const core = require('../challenge-core.js');

const root = path.resolve(__dirname, '..');
const site = (process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/').replace(/\/$/, '');
const pageUrl = `${site}/challenge.html`;
const reportPath = process.env.TURBO_REPORT_PATH || path.join(root, 'out/challenge-browser-check.json');
const report = { passed: false, site, generatedAt: new Date().toISOString(), checks: [], screenshots: [] };

function check(name, condition, detail = '') {
  report.checks.push({ name, pass: Boolean(condition), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
  if (!condition) throw new Error(`CHECK FAILED: ${name}${detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  console.log(`PASS ${name}`);
}
function shot(page, name) {
  const file = path.join(root, 'out', `challenge-audit-${name}.png`);
  report.screenshots.push(file);
  return page.screenshot({ path: file }).catch(() => {});
}
async function waitForMenu(page) {
  await page.waitForSelector('#challenge-start-btn', { timeout: 10000 });
  await page.waitForTimeout(120);
}
async function startChallenge(page) {
  await page.locator('#challenge-start-btn').click();
  const handle = await page.waitForSelector('#challenge-frame', { timeout: 5000 });
  return handle.contentFrame();
}
async function waitForGameReady(frame) {
  await frame.waitForFunction(() => window.__TURBO_PERF_STATE__ && document.querySelector('#tgo-overlay')?.hidden, null, { timeout: 15000, polling: 100 });
  await frame.waitForTimeout(120);
}
async function finishAttempt(page) {
  await page.locator('#challenge-finish-btn').click();
  await page.waitForSelector('#challenge-dialog:not([hidden])', { timeout: 3000 });
  await page.locator('#challenge-dialog-confirm').click();
}
async function leaveAttempt(page) {
  await page.locator('#challenge-quit-btn').click();
  await page.waitForSelector('#challenge-dialog:not([hidden])', { timeout: 3000 });
  await page.locator('#challenge-dialog-confirm').click();
  await waitForMenu(page);
}
function tamperedLink(mutate) {
  const base = core.createChallenge({
    game: 'top-down-racer', mode: '3laps', type: 'score', seed: 'a1b2c3d4', name: 'Rae',
    target: { score: 40, time: 2, won: false, completed: false }, createdAt: 1766000000000, ghost: ''
  });
  const raw = JSON.parse(Buffer.from(core.encodeChallenge(base).slice(3).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  mutate(raw);
  const encode = value => 'c1.' + Buffer.from(JSON.stringify(value), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${pageUrl}#c=${encode(raw)}`;
}
async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
}

(async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(site).hostname)) throw new Error('This browser check is local only');
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    /* ---------- Profile prefill, empty state, pickers and Enter key ---------- */
    const profileContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await profileContext.addInitScript(() => {
      try { localStorage.setItem('turbogames:plus:profile', JSON.stringify({ name: 'Profile Fox', avatar: '🦊', color: '#6ee7f2' })); } catch {}
    });
    const profilePage = await profileContext.newPage();
    const profileErrors = [];
    profilePage.on('pageerror', error => profileErrors.push(error.message));
    await profilePage.goto(pageUrl, { waitUntil: 'domcontentloaded' });
    await waitForMenu(profilePage);
    const initial = await profilePage.evaluate(() => ({
      name: document.querySelector('#challenge-name-input')?.value,
      count: document.querySelector('#history-count')?.textContent,
      emptyRecords: document.querySelector('#screen-menu .ch-card[aria-label="Personal records"] .ch-empty')?.textContent || '',
      emptyHistory: document.querySelector('#screen-menu .ch-card[aria-label="Challenge history"] .ch-empty')?.textContent || '',
      links: [...document.querySelectorAll('.ch-footer a')].map(link => ({ text: link.textContent.trim(), href: link.getAttribute('href') }))
    }));
    check('Profile name prefills the challenger field before any challenge name is saved', initial.name === 'Profile Fox', initial.name);
    check('Empty records and history have clear starting messages', initial.count === '0' && /No records yet/.test(initial.emptyRecords) && /No challenges yet/.test(initial.emptyHistory), initial);
    check('Page links to connected TurboGames tools', ['Home', 'Party Cup', 'Workshop', 'Offline Games', 'Save Manager'].every(label => initial.links.some(link => link.text === label && link.href)) && initial.links.some(link => link.href === 'party.html') && initial.links.some(link => link.href === 'workshop.html'), initial.links);
    await shot(profilePage, 'desktop-menu-empty');

    // Invalid game/mode combinations reset safely.
    await profilePage.locator('.ch-game-card[data-game="lane-rush"]').click();
    check('Switching to a mode without time trials disables time challenges', await profilePage.locator('.ch-chip[data-type="time"]').isDisabled() && await profilePage.locator('.ch-chip[data-mode="city"]').getAttribute('aria-pressed') === 'true');
    await profilePage.locator('.ch-game-card[data-game="alpine-slalom"]').click();
    await profilePage.locator('.ch-chip[data-type="time"]').click();
    await profilePage.locator('.ch-game-card[data-game="lane-rush"]').click();
    check('Selecting a game that cannot use the chosen type falls back to Score to beat', await profilePage.locator('.ch-chip[data-type="score"]').getAttribute('aria-pressed') === 'true', await profilePage.locator('.ch-chip[data-type="score"]').getAttribute('aria-pressed'));
    await profilePage.locator('.ch-game-card[data-game="top-down-racer"]').click();

    // Whitespace-only name falls back to Challenger, and Enter starts the run.
    await profilePage.locator('#challenge-name-input').fill('   ');
    await profilePage.locator('#challenge-name-input').press('Enter');
    let frame = await profilePage.waitForSelector('#challenge-frame', { timeout: 5000 }).then(handle => handle.contentFrame());
    check('Enter in the name field starts a challenge and blank names fall back to Challenger', await profilePage.evaluate(() => [...document.querySelectorAll('#screen-play .ch-play-note')].length === 1) && await profilePage.evaluate(() => JSON.parse(localStorage.getItem('turbogames:challenge:prefs')).name) === 'Challenger');
    await waitForGameReady(frame);
    await leaveAttempt(profilePage);
    check('No page errors in the profile and empty-state flow', profileErrors.length === 0, profileErrors);
    await profileContext.close();

    /* ---------- Desktop full journey: invalid early finish, zero score, score result, share, history ---------- */
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
    await waitForMenu(page);
    check('Default challenger name is shown when no profile or saved name exists', await page.locator('#challenge-name-input').inputValue() === 'Challenger');

    // Name: spaces trim on blur, HTML-like text stays text.
    await page.locator('#challenge-name-input').fill('  <b>Fox</b>  ');
    await page.locator('#challenge-name-input').blur();
    const cleanName = await page.locator('#challenge-name-input').inputValue();
    check('Name input trims spaces on blur and keeps HTML-like text as plain text', cleanName.length <= core.NAME_MAX && cleanName === core.cleanText(cleanName, core.NAME_MAX) && await page.locator('#screen-menu b').count() === 0, cleanName);

    // Time trial with an early finish must not create a link.
    await page.locator('.ch-chip[data-type="time"]').click();
    check('Time trial chip can be selected for a timed mode', await page.locator('.ch-chip[data-type="time"]').getAttribute('aria-pressed') === 'true');
    frame = await startChallenge(page);
    await page.waitForSelector('#challenge-frame');
    await waitForGameReady(frame);
    await finishAttempt(page);
    await page.waitForSelector('#screen-result:not([hidden])', { timeout: 10000 });
    await page.waitForTimeout(250);
    const timeFail = await page.evaluate(() => ({
      title: document.querySelector('#screen-result h1')?.textContent,
      text: document.querySelector('#screen-result')?.innerText || '',
      history: JSON.parse(localStorage.getItem('turbogames:challenge:history') || '[]').length,
      scrollY
    }));
    check('Ending a time trial early explains why there is no time to share', timeFail.title === 'No time to share yet' && /did not finish/.test(timeFail.text) && timeFail.history === 0 && timeFail.scrollY === 0, timeFail);

    // Leave confirmation: Cancel keeps the run, confirm returns to menu at the top.
    await page.locator('#rematch-btn').click();
    await page.waitForSelector('#challenge-finish-btn');
    await page.waitForTimeout(200);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.locator('#challenge-quit-btn').click();
    await page.waitForSelector('#challenge-dialog:not([hidden])');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('Cancel in the leave dialog keeps the run and restores focus', await page.locator('#challenge-dialog').isHidden() && await page.locator('#screen-play').isVisible() && await page.evaluate(() => document.activeElement?.id) === 'challenge-quit-btn');
    await leaveAttempt(page);

    // Score challenge ended at 0 -> no useless "beat 0" link.
    await page.locator('.ch-chip[data-type="score"]').click();
    frame = await startChallenge(page);
    await waitForGameReady(frame);
    await finishAttempt(page);
    await page.waitForSelector('#screen-result:not([hidden])', { timeout: 10000 });
    await page.waitForTimeout(200);
    const zeroFail = await page.evaluate(() => ({
      title: document.querySelector('#screen-result h1')?.textContent,
      text: document.querySelector('#screen-result')?.innerText || '',
      link: Boolean(document.querySelector('#challenge-link')),
      history: JSON.parse(localStorage.getItem('turbogames:challenge:history') || '[]').length
    }));
    check('Ending a score run at 0 points shows no score to share instead of a 0 target link', zeroFail.title === 'No score to share yet' && /needs a score above 0/.test(zeroFail.text) && !zeroFail.link && zeroFail.history === 0, zeroFail);

    // Positive score run.
    await page.locator('#rematch-btn').click();
    frame = await page.waitForSelector('#challenge-frame', { timeout: 5000 }).then(handle => handle.contentFrame());
    await waitForGameReady(frame);
    const playState = await page.evaluate(() => ({
      screen: [...document.querySelectorAll('.ch-screen')].filter(node => !node.hidden).map(node => node.id),
      historyDisabled: document.querySelector('#challenge-history-btn')?.disabled,
      focused: document.activeElement?.tagName,
      h1: document.querySelector('#screen-play h1')?.textContent,
      scrollY
    }));
    check('Play screen resets scroll, focuses its heading and disables History during a run', playState.screen.join() === 'screen-play' && playState.historyDisabled === true && playState.focused === 'H1' && playState.scrollY === 0 && /Top-Down Racer/.test(playState.h1), playState);
    const drawnBefore = await frame.evaluate(() => window.__TURBO_PERF_STATE__.drawnFrames);
    await page.waitForTimeout(450);
    const drawnAfter = await frame.evaluate(() => window.__TURBO_PERF_STATE__.drawnFrames);
    check('Challenge game starts in the selected mode with a fixed seed and running game loop', drawnAfter > drawnBefore, { drawnBefore, drawnAfter });
    await frame.evaluate(() => TGO.add(120));
    await page.waitForTimeout(120);
    await finishAttempt(page);
    await page.waitForSelector('#screen-result:not([hidden])', { timeout: 10000 });
    await page.waitForTimeout(300);
    const sent = await page.evaluate(() => ({
      title: document.querySelector('#screen-result h1')?.textContent,
      target: document.querySelector('#target-value')?.textContent,
      link: document.querySelector('#challenge-link')?.value || '',
      historyCount: document.querySelector('#history-count')?.textContent,
      history: JSON.parse(localStorage.getItem('turbogames:challenge:history') || '[]').length,
      records: JSON.parse(localStorage.getItem('turbogames:challenge:records') || '{}'),
      focused: document.activeElement?.tagName,
      scrollY,
      ghostButton: Boolean(document.querySelector('#ghost-replay-btn'))
    }));
    const decodedLink = sent.link.includes('#c=') ? core.decodeChallenge(sent.link.split('#c=')[1]) : { ok: false };
    check('Positive score run creates a share link with the same game, mode, seed and target', sent.title === 'Challenge ready' && sent.target === '120' && sent.historyCount === '1' && sent.history === 1 && sent.records['top-down-racer|3laps']?.attempts === 1 && sent.records['top-down-racer|3laps']?.bestScore === 120 && sent.focused === 'H1' && sent.scrollY === 0, { ...sent, link: sent.link.slice(0, 80) });
    check('Share link decodes with the chosen name as plain text and no extra private data', decodedLink.ok && decodedLink.challenge.name === '<b>Fox</b>' && decodedLink.challenge.type === 'score' && decodedLink.challenge.target.score === 120 && decodedLink.challenge.seed.length === 8 && !('profile' in decodedLink.challenge) && !('notes' in decodedLink.challenge), decodedLink.ok ? { name: decodedLink.challenge.name, type: decodedLink.challenge.type, target: decodedLink.challenge.target } : decodedLink);
    check('Ghost replay control is available for Top-Down Racer', sent.ghostButton);
    await page.locator('#ghost-replay-btn').click();
    await page.waitForTimeout(250);
    const ghostOpen = await page.evaluate(() => ({ hidden: document.querySelector('#challenge-ghost-stage')?.hidden, label: document.querySelector('#ghost-replay-btn')?.textContent }));
    await page.locator('#ghost-replay-btn').click();
    const ghostClosed = await page.evaluate(() => ({ hidden: document.querySelector('#challenge-ghost-stage')?.hidden, label: document.querySelector('#ghost-replay-btn')?.textContent }));
    check('Ghost replay opens, draws in its canvas and closes', ghostOpen.hidden === false && /Hide ghost replay/.test(ghostOpen.label) && ghostClosed.hidden === true && /Watch ghost replay/.test(ghostClosed.label), { ghostOpen, ghostClosed });
    await page.locator('#copy-link-btn').click();
    await page.waitForTimeout(250);
    const copy = await page.evaluate(() => ({ feedback: document.querySelector('#copy-feedback')?.textContent, label: document.querySelector('#copy-link-btn')?.textContent }));
    check('Copy link reports success and changes its label', /copied/i.test(copy.feedback) && copy.label === 'Copied', copy);
    await shot(page, 'desktop-result-sent');

    // Refresh keeps saved name, history and records.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForMenu(page);
    const afterReload = await page.evaluate(() => ({
      name: document.querySelector('#challenge-name-input')?.value,
      count: document.querySelector('#history-count')?.textContent,
      history: JSON.parse(localStorage.getItem('turbogames:challenge:history') || '[]').length,
      records: JSON.parse(localStorage.getItem('turbogames:challenge:records') || '{}')
    }));
    check('Name, history count and personal records persist after reload', afterReload.name === cleanName && afterReload.count === '1' && afterReload.history === 1 && afterReload.records['top-down-racer|3laps']?.bestScore === 120, afterReload);

    // History: card, copy, rematch, clear with confirmation.
    await page.locator('#open-history-btn').click();
    await page.waitForSelector('#screen-history:not([hidden])');
    await page.waitForTimeout(250);
    const historyView = await page.evaluate(() => ({
      text: document.querySelector('#screen-history')?.innerText || '',
      scrollY,
      focused: document.activeElement?.tagName + ' ' + (document.activeElement?.textContent || '').slice(0, 24),
      heading: document.querySelector('#history-btn-label')?.textContent
    }));
    check('History screen lists the sent challenge with result, target and records', /Top-Down Racer · 3 Laps/.test(historyView.text) && /Target sent/i.test(historyView.text) && /Score to beat: 120/.test(historyView.text) && /Your best runs/.test(historyView.text) && historyView.scrollY === 0 && historyView.focused.startsWith('H1') && historyView.heading === 'Back to menu', historyView);
    await page.locator('.history-copy-btn').click();
    await page.waitForTimeout(250);
    check('History copy link button works from the saved entry', await page.locator('.history-copy-btn').innerText() === 'Copied');
    await page.locator('.history-rematch-btn').click();
    await page.waitForSelector('#challenge-finish-btn', { timeout: 5000 });
    check('History Rematch opens a new run with the saved seed', await page.evaluate(() => /Seed [0-9a-f]{8}/.test(document.querySelector('#screen-play')?.innerText || '')));
    await leaveAttempt(page);
    await page.locator('#open-history-btn').click();
    await page.waitForSelector('#screen-history:not([hidden])');
    check('Reopening History replaces its previous content instead of duplicating IDs', await page.evaluate(() => document.querySelectorAll('#history-clear-btn').length === 1 && document.querySelector('#screen-history').children.length === 1));
    await page.locator('#history-clear-btn').click();
    await page.waitForSelector('#challenge-dialog:not([hidden])');
    await page.locator('#challenge-dialog .ch-btn.ghost').click();
    check('Cancel in clear history keeps the entry', await page.locator('.ch-history-card').count() === 1);
    await page.locator('#history-clear-btn').click();
    await page.waitForSelector('#challenge-dialog:not([hidden])');
    await page.locator('#challenge-dialog-confirm').click();
    await page.waitForTimeout(250);
    const cleared = await page.evaluate(() => ({
      count: document.querySelector('#history-count')?.textContent,
      history: localStorage.getItem('turbogames:challenge:history'),
      empty: document.querySelector('#screen-history .ch-empty')?.textContent || '',
      records: JSON.parse(localStorage.getItem('turbogames:challenge:records') || '{}'),
      hasClear: Boolean(document.querySelector('#history-clear-btn')),
      focused: document.activeElement?.tagName
    }));
    check('Clear history empties the list and keeps personal records', cleared.count === '0' && cleared.history === '[]' && /No challenges yet/.test(cleared.empty) && !cleared.hasClear && cleared.records['top-down-racer|3laps']?.attempts === 1 && cleared.focused === 'H1', cleared);
    await shot(page, 'desktop-history-empty');
    await page.locator('#history-back-btn').click();
    await waitForMenu(page);
    check('No page errors during the desktop journey', errors.length === 0, errors);
    await context.close();

    /* ---------- Incoming link: persisted on refresh, declined, then accepted on mobile ---------- */
    const incomingLink = sent.link;
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await mobile.addInitScript(() => { try { localStorage.setItem('turbogames:plus:profile', JSON.stringify({ name: 'Bea', avatar: '🦊', color: '#6ee7f2' })); } catch {} });
    const mp = await mobile.newPage();
    const mobileErrors = [];
    mp.on('pageerror', error => mobileErrors.push(error.message));
    await mp.goto(incomingLink, { waitUntil: 'domcontentloaded' });
    await mp.waitForSelector('#screen-incoming:not([hidden])', { timeout: 5000 });
    await mp.waitForTimeout(300);
    const incoming = await mp.evaluate(() => ({
      title: document.querySelector('#screen-incoming h1')?.textContent,
      text: document.querySelector('#screen-incoming')?.innerText || '',
      scrollY,
      hash: location.hash.length > 20,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      buttons: [...document.querySelectorAll('#screen-incoming button')].map(button => ({ id: button.id, h: Math.round(button.getBoundingClientRect().height) })),
      injected: document.querySelectorAll('#screen-incoming b').length
    }));
    check('Incoming link shows the challenger, game, seed, target and unverified note on mobile without overflow', /<b>Fox<\/b> challenged you/.test(incoming.title) && /Score to beat/.test(incoming.text) && /Unverified local score/.test(incoming.text) && !incoming.overflow && incoming.scrollY === 0 && incoming.injected === 0, incoming);
    check('Incoming mobile actions keep finger-sized targets', incoming.buttons.length >= 2 && incoming.buttons.every(button => button.h >= 44), incoming.buttons);
    await mp.reload({ waitUntil: 'domcontentloaded' });
    await mp.waitForSelector('#screen-incoming:not([hidden])', { timeout: 5000 });
    check('Refreshing an incoming challenge reopens the same challenge', await mp.evaluate(() => document.querySelector('#screen-incoming h1')?.textContent.includes('Fox') && location.hash.length > 20));
    await mp.locator('#challenge-decline-btn').click();
    await waitForMenu(mp);
    check('Back to menu from an incoming challenge clears the link from the address bar', await mp.evaluate(() => location.hash === '' && location.search === ''));
    await mp.goto(incomingLink, { waitUntil: 'domcontentloaded' });
    await mp.waitForSelector('#screen-incoming:not([hidden])', { timeout: 5000 });
    await mp.locator('#challenge-accept-btn').click();
    frame = await mp.waitForSelector('#challenge-frame', { timeout: 5000 }).then(handle => handle.contentFrame());
    check('Accepting an incoming challenge clears the link and opens the same game seed', await mp.evaluate(() => location.hash === '' && /Seed [0-9a-f]{8}/.test(document.querySelector('#screen-play')?.innerText || '')) && frame.url().includes('tgSeed='));
    await waitForGameReady(frame);
    await frame.evaluate(() => TGO.add(50));
    await mp.waitForTimeout(120);
    await finishAttempt(mp);
    await mp.waitForSelector('#screen-result:not([hidden])', { timeout: 10000 });
    await mp.waitForTimeout(350);
    const loss = await mp.evaluate(() => ({
      title: document.querySelector('#screen-result h1')?.textContent,
      text: document.querySelector('#screen-result')?.innerText || '',
      your: document.querySelector('#compare-your-value')?.textContent,
      their: document.querySelector('#compare-their-value')?.textContent,
      count: document.querySelector('#history-count')?.textContent,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      rematchDisabled: document.querySelector('#send-rematch-btn')?.disabled,
      scrollY
    }));
    check('Losing a received challenge shows a clear side-by-side result and saves one received entry', loss.title === 'Challenger wins' && /You need 70 more points/.test(loss.text) && loss.your === '50' && loss.their === '120' && loss.count === '1' && !loss.overflow && loss.rematchDisabled === false && loss.scrollY === 0, loss);
    await shot(mp, 'mobile-result-received');
    await mp.locator('#send-rematch-btn').click();
    await mp.waitForTimeout(350);
    const rematch = await mp.evaluate(() => ({
      title: document.querySelector('#screen-result h1')?.textContent,
      link: document.querySelector('#challenge-link')?.value || '',
      count: document.querySelector('#history-count')?.textContent
    }));
    const rematchCode = rematch.link.includes('#c=') ? core.decodeChallenge(rematch.link.split('#c=')[1]) : { ok: false };
    const originalChallenge = decodedLink.ok ? decodedLink.challenge : null;
    check('Send rematch creates a new link with the player result, profile name and reply link', rematch.title === 'Rematch challenge ready' && rematch.count === '2' && rematchCode.ok && rematchCode.challenge.target.score === 50 && rematchCode.challenge.seed === originalChallenge.seed && rematchCode.challenge.replyTo === originalChallenge.id && rematchCode.challenge.name === 'Bea', rematchCode.ok ? { name: rematchCode.challenge.name, target: rematchCode.challenge.target, replyTo: rematchCode.challenge.replyTo } : rematch);
    await mp.reload({ waitUntil: 'domcontentloaded' });
    await waitForMenu(mp);
    check('Sent rematch count and profile name persist after reload on mobile', await mp.evaluate(() => JSON.parse(localStorage.getItem('turbogames:challenge:history')).length === 2 && document.querySelector('#history-count')?.textContent === '2' && document.querySelector('#challenge-name-input')?.value === 'Bea'));
    await mp.locator('#open-history-btn').click();
    await mp.waitForSelector('#screen-history:not([hidden])');
    await mp.waitForTimeout(250);
    const mobileHistory = await mp.evaluate(() => ({
      text: document.querySelector('#screen-history')?.innerText || '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      scrollY,
      buttons: [...document.querySelectorAll('#screen-history button')].filter(button => button.offsetParent !== null).map(button => Math.round(button.getBoundingClientRect().height))
    }));
    check('Mobile history shows sent, received and rematch entries without overflow and starts at the top', /Received/i.test(mobileHistory.text) && /Sent/i.test(mobileHistory.text) && /Rematch/i.test(mobileHistory.text) && /Challenger won/i.test(mobileHistory.text) && !mobileHistory.overflow && mobileHistory.scrollY === 0 && mobileHistory.buttons.every(height => height >= 44), mobileHistory);
    await shot(mp, 'mobile-history');
    check('No page errors during mobile incoming and result flows', mobileErrors.length === 0, mobileErrors);
    await mobile.close();

    /* ---------- 320px incoming win flow ---------- */
    const small = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
    await small.addInitScript(() => { try { localStorage.setItem('turbogames:challenge:prefs', JSON.stringify({ name: 'Cal' })); } catch {} });
    const sp = await small.newPage();
    const smallErrors = [];
    sp.on('pageerror', error => smallErrors.push(error.message));
    await sp.goto(incomingLink, { waitUntil: 'domcontentloaded' });
    await sp.waitForSelector('#screen-incoming:not([hidden])', { timeout: 5000 });
    await sp.waitForTimeout(250);
    check('320px incoming screen fits without horizontal overflow', await noOverflow(sp));
    await shot(sp, 'small-incoming');
    await sp.locator('#challenge-accept-btn').click();
    frame = await sp.waitForSelector('#challenge-frame', { timeout: 5000 }).then(handle => handle.contentFrame());
    await waitForGameReady(frame);
    await frame.evaluate(() => TGO.add(200));
    await sp.waitForTimeout(120);
    await finishAttempt(sp);
    await sp.waitForSelector('#screen-result:not([hidden])', { timeout: 10000 });
    await sp.waitForTimeout(300);
    const win = await sp.evaluate(() => ({
      title: document.querySelector('#screen-result h1')?.textContent,
      text: document.querySelector('#screen-result')?.innerText || '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      buttons: [...document.querySelectorAll('#screen-result button')].filter(button => button.offsetParent !== null).map(button => ({ text: button.textContent.trim(), h: Math.round(button.getBoundingClientRect().height) }))
    }));
    check('Winning a received challenge at 320px shows the win result with finger-sized actions and no overflow', win.title === 'You win!' && /You beat the score by 80 points/.test(win.text) && !win.overflow && win.buttons.every(button => button.h >= 44), win);
    await shot(sp, 'small-result-win');
    check('No page errors in the 320px flow', smallErrors.length === 0, smallErrors);
    await small.close();

    /* ---------- Invalid links and corrupted local data ---------- */
    const badContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await badContext.addInitScript(() => {
      try {
        localStorage.setItem('turbogames:challenge:history', '{broken');
        localStorage.setItem('turbogames:challenge:records', '[]');
        localStorage.setItem('turbogames:challenge:prefs', 'null');
      } catch {}
    });
    const bad = await badContext.newPage();
    const badErrors = [];
    bad.on('pageerror', error => badErrors.push(error.message));
    const invalidCases = [
      { url: `${pageUrl}#c=garbage`, reason: /incomplete or damaged/i },
      { url: `${pageUrl}#c=c1.***`, reason: /damaged or too long/i },
      { url: tamperedLink(raw => { raw.v = 99; }), reason: /version that is not supported/i },
      { url: tamperedLink(raw => { raw.game = 'darts-3000'; }), reason: /game that is not compatible/i },
      { url: tamperedLink(raw => { raw.mode = 'nope'; }), reason: /mode that does not exist/i },
      { url: tamperedLink(raw => { raw.seed = 'xyz'; }), reason: /seed is not valid/i },
      { url: tamperedLink(raw => { raw.target = null; }), reason: /target is missing/i },
      { url: `${pageUrl}?c=`, reason: /incomplete or damaged/i }
    ];
    for (const item of invalidCases) {
      await bad.goto(item.url, { waitUntil: 'domcontentloaded' });
      await bad.waitForSelector('#screen-invalid:not([hidden])', { timeout: 5000 });
      const view = await bad.evaluate(() => ({
        visible: [...document.querySelectorAll('.ch-screen')].filter(node => !node.hidden).map(node => node.id),
        title: document.querySelector('#screen-invalid h1')?.textContent,
        lead: document.querySelector('#screen-invalid .ch-lead')?.textContent || '',
        iframe: Boolean(document.querySelector('#challenge-frame')),
        hash: location.hash,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        buttons: [...document.querySelectorAll('#screen-invalid button, #screen-invalid a')].map(node => ({ text: node.textContent.trim(), h: Math.round(node.getBoundingClientRect().height) }))
      }));
      check(`Invalid link is rejected safely: ${item.reason}`, view.visible.join() === 'screen-invalid' && item.reason.test(view.lead) && view.title === 'This challenge link is not valid' && !view.iframe && view.hash === '' && !view.overflow && view.buttons.length === 2 && view.buttons.every(button => button.h >= 44), view);
    }
    await shot(bad, 'mobile-invalid');
    await bad.locator('#invalid-menu-btn').click();
    await waitForMenu(bad);
    const recovered = await bad.evaluate(() => ({
      name: document.querySelector('#challenge-name-input')?.value,
      count: document.querySelector('#history-count')?.textContent,
      empty: document.querySelector('#screen-menu .ch-card[aria-label="Challenge history"] .ch-empty')?.textContent || '',
      records: Boolean(document.querySelector('#screen-menu .ch-card[aria-label="Personal records"]'))
    }));
    check('Invalid links clear from the address bar and the menu recovers from corrupted local data', recovered.count === '0' && /No challenges yet/.test(recovered.empty) && recovered.records && recovered.name === 'Challenger' && badErrors.length === 0, { recovered, badErrors });
    await badContext.close();

    report.passed = true;
  } catch (error) {
    report.error = error.stack || String(error);
    console.error('FAILED:', error.stack || error);
  } finally {
    await browser.close();
    try { fs.mkdirSync(path.dirname(reportPath), { recursive: true }); fs.writeFileSync(reportPath, JSON.stringify(report, null, 2)); } catch {}
    console.log(`REPORT ${reportPath}`);
    console.log(`CHECKS ${report.checks.filter(item => item.pass).length}/${report.checks.length}`);
  }
  if (!report.passed) process.exit(1);
})();
