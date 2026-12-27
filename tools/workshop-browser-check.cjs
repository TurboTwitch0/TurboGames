/* Browser regression check for TurboGames Workshop: tutorial, editor, drafts,
   playtest, solved state, collection, share links, import/export, invalid data,
   focus handling, persistence and mobile layouts. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const site = process.env.TURBO_TEST_URL || 'http://127.0.0.1:8002/';
const reportPath = process.env.TURBO_REPORT_PATH || path.join(root, 'reports/workshop-browser-check.json');
const outDir = path.join(root, 'out/workshop-check');
const report = { passed: false, site, generatedAt: new Date().toISOString(), checks: [], screenshots: [], errors: [] };
const desktop = { width: 1280, height: 900 };
const mobile = { width: 390, height: 844 };
const small = { width: 320, height: 568 };

function check(name, condition, detail = '') {
  report.checks.push({ name, pass: Boolean(condition), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
  if (!condition) throw new Error(`CHECK FAILED: ${name}${detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  console.log(`PASS ${name}`);
}
const pageUrl = (hash = '') => `${site}workshop.html${hash}`;
async function newPage(browser, viewport = desktop, init) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 900, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}
async function home(page) {
  await page.goto(pageUrl(), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#workshop-new-btn');
}
async function solveWithRight(page, count) {
  await page.waitForSelector('#workshop-frame');
  const frame = await (await page.waitForSelector('#workshop-frame')).contentFrame();
  await page.waitForTimeout(450);
  await page.waitForFunction(() => document.activeElement?.id === 'workshop-frame', null, { timeout: 3000, polling: 50 });
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(140);
  }
  await page.waitForSelector('#ws-screen-solved:not([hidden])', { timeout: 5000 });
  return frame;
}
async function overflow(page) {
  return page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-workshop-'));
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    // ---------- Empty home and connections ----------
    {
      const { context, page, errors } = await newPage(browser);
      await home(page);
      const empty = await page.evaluate(() => ({
        examples: document.querySelectorAll('.ws-example-card').length,
        collectionEmpty: document.querySelector('#workshop-collection-empty')?.textContent || '',
        draftsEmpty: document.querySelector('#workshop-drafts-empty')?.textContent || '',
        headerButtons: [...document.querySelectorAll('.ws-top-actions .ws-btn')].filter(button => button.getClientRects().length > 0).map(button => button.textContent.trim()),
        brandHref: document.querySelector('.ws-brand')?.getAttribute('href'),
        links: [...document.querySelectorAll('.ws-card a.ws-btn')].map(link => ({ text: link.textContent.trim(), href: link.getAttribute('href') })),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      }));
      check('Empty Workshop home shows five examples, empty collection, empty drafts and no overflow', empty.examples === 5 && /No levels yet/.test(empty.collectionEmpty) && /No saved drafts/.test(empty.draftsEmpty) && !empty.overflow, empty);
      check('Workshop header and footer connect back to TurboGames and the built-in game', empty.headerButtons.join(',') === 'Import,Tutorial' && empty.brandHref === 'index.html' && empty.links.some(link => link.href === 'index.html?play=library-source/html5-games/tgo-sokoban.html') && empty.links.some(link => link.href === 'index.html'), empty.links);
      check('No page errors on empty Workshop home', errors.length === 0, errors);
      await context.close();
    }

    // ---------- Tutorial ----------
    {
      const { context, page, errors } = await newPage(browser);
      await home(page);
      await page.locator('#workshop-tutorial-btn').click();
      await page.waitForSelector('#workshop-tut-right');
      const next = page.locator('#workshop-tutorial-next');
      check('Tutorial starts on step 1 with Next disabled', await next.isDisabled() && (await page.locator('.ws-step-count').textContent()) === 'Step 1 of 5');
      await page.locator('#workshop-tut-right').click();
      check('Tutorial move step completes with the on-screen pad', /You moved/.test(await page.locator('#workshop-tut-feedback').innerText()) && !(await next.isDisabled()));
      await next.click();
      await page.locator('#workshop-tut-right').click();
      check('Tutorial push step completes', /You pushed a crate/.test(await page.locator('#workshop-tut-feedback').innerText()));
      await next.click();
      check('Tutorial goal step gives the corrected hint', /Walk below the crate and push it up/.test(await page.locator('.ws-tip-box').innerText()));
      for (const direction of ['down', 'right', 'up', 'right', 'up', 'left']) await page.locator('#workshop-tut-' + direction).click();
      check('Tutorial goal step completes', /Goal filled/.test(await page.locator('#workshop-tut-feedback').innerText()));
      await next.click();
      await page.locator('#workshop-tut-up').click();
      check('Tutorial undo step needs Undo after a push', await next.isDisabled() && /press Undo/.test(await page.locator('#workshop-tut-feedback').innerText()));
      await page.locator('#workshop-tut-undo').click();
      check('Tutorial undo step completes', !(await next.isDisabled()) && /Undo stepped back/.test(await page.locator('#workshop-tut-feedback').innerText()));
      await next.click();
      await page.locator('#ws-screen-tutorial .ws-tut-tool[data-tool="wall"]').click();
      await page.locator('#ws-screen-tutorial .ws-cell.is-target').click();
      check('Tutorial editor step completes with the Wall tool', /Wall placed/.test(await page.locator('#workshop-tut-feedback').innerText()) && (await next.innerText()) === 'Finish tutorial');
      await next.click();
      await page.waitForSelector('#workshop-new-btn');
      check('Finishing the tutorial returns home and saves completion', (await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:workshop:prefs') || '{}').tutorialDone)) === true && (await page.locator('#workshop-tutorial-btn').innerText()) === 'Replay tutorial');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#workshop-tutorial-btn');
      check('Tutorial completion persists after reload', (await page.locator('#workshop-tutorial-btn').innerText()) === 'Replay tutorial' && (await page.locator('#workshop-tutorial-top-btn').isVisible()));
      check('No page errors during the tutorial', errors.length === 0, errors);
      await context.close();
    }

    // ---------- Editor, drafts, playtest, share, collection ----------
    let shareLink = '';
    let exportedFile = '';
    {
      const { context, page, errors } = await newPage(browser, desktop, () => {
        try {
          localStorage.setItem('turbogames:workshop:favorites:probe', JSON.stringify(['unrelated']));
          localStorage.setItem('turbogames:theme', JSON.stringify({ theme: 'ocean' }));
          localStorage.setItem('turbo-original-data:sokoban:classic', JSON.stringify({ best: 7 }));
        } catch {}
      });
      await home(page);
      await page.locator('#workshop-new-btn').click();
      await page.waitForSelector('#workshop-grid');
      let issues = (await page.locator('#workshop-issues').innerText()).replace(/\n/g, ' | ');
      check('New level starts with helpful validation issues and disabled Playtest', /Add at least one crate/.test(issues) && /Add at least one goal/.test(issues) && (await page.locator('#workshop-playtest-btn').isDisabled()) && (await page.locator('#workshop-share-btn').isDisabled()), issues);
      await page.locator('#workshop-name-input').fill('');
      await page.locator('#workshop-name-input').blur();
      check('An empty level name is rejected in the editor', /Add a level name/.test(await page.locator('#workshop-issues').innerText()));
      await page.locator('#workshop-name-input').fill('Draft Flow');
      await page.waitForTimeout(420);
      await page.locator('#workshop-name-input').fill('Draft Flow Reload');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.ws-draft-row');
      check('A quick reload during the draft debounce keeps the latest edit', (await page.locator('.ws-draft-row strong').first().innerText()) === 'Draft Flow Reload');
      await page.locator('.ws-draft-continue').click();
      await page.waitForSelector('#workshop-grid');
      await page.locator('#workshop-name-input').fill('Five by Five');
      await page.locator('#workshop-tutorial-top-btn').click();
      await page.waitForSelector('#workshop-tut-right');
      check('Opening the tutorial from the editor saves the pending draft first', await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:workshop:drafts') || '[]').some(draft => draft.name === 'Five by Five')));
      await page.locator('#workshop-tutorial-back').click();
      await page.waitForSelector('.ws-draft-row');
      await page.locator('.ws-draft-continue').click();
      await page.waitForSelector('#workshop-grid');
      await page.locator('#workshop-cols-input').fill('5');
      await page.locator('#workshop-cols-input').dispatchEvent('change');
      await page.locator('#workshop-rows-input').fill('5');
      await page.locator('#workshop-rows-input').dispatchEvent('change');
      check('Resizing the grid changes the number of cells', await page.locator('#workshop-grid .ws-cell').count() === 25);
      await page.locator('#workshop-cols-input').fill('99');
      await page.locator('#workshop-cols-input').dispatchEvent('change');
      check('Out-of-range column count is clamped to 14', (await page.locator('#workshop-cols-input').inputValue()) === '14' && (await page.locator('#workshop-grid .ws-cell').count()) === 70);
      await page.locator('#workshop-cols-input').fill('5');
      await page.locator('#workshop-cols-input').dispatchEvent('change');
      await page.locator('#workshop-rows-input').fill('5');
      await page.locator('#workshop-rows-input').dispatchEvent('change');
      await page.locator('#workshop-clear-btn').click();
      await page.waitForSelector('#workshop-dialog-confirm');
      check('Destructive confirmation focuses Cancel first', await page.evaluate(() => document.activeElement?.id) === 'workshop-dialog-cancel');
      await page.locator('#workshop-dialog-cancel').click();
      check('Cancelling Clear grid keeps the player tile', (await page.locator('#workshop-grid .ws-cell.has-player').count()) === 1);
      await page.locator('#workshop-clear-btn').click();
      await page.waitForSelector('#workshop-dialog-confirm');
      await page.locator('#workshop-dialog-confirm').click();
      check('Clearing the grid removes every tile and reports missing parts', (await page.locator('#workshop-grid .ws-cell.has-player, #workshop-grid .ws-cell.has-crate, #workshop-grid .ws-cell.has-goal').count()) === 0 && /Place one player/.test(await page.locator('#workshop-issues').innerText()) && /Add at least one crate/.test(await page.locator('#workshop-issues').innerText()));
      await page.locator('#workshop-undo-btn').click();
      check('Undo after Clear grid restores the player', (await page.locator('#workshop-grid .ws-cell.has-player').count()) === 1);
      await page.locator('#workshop-clear-btn').click();
      await page.waitForSelector('#workshop-dialog-confirm');
      await page.locator('#workshop-dialog-confirm').click();
      const cell = (x, y) => page.locator(`#workshop-grid .ws-cell[data-x="${x}"][data-y="${y}"]`);
      await page.locator('#ws-screen-editor .ws-tool[data-tool="crate"]').click();
      await cell(2, 2).click();
      await page.locator('#ws-screen-editor .ws-tool[data-tool="goal"]').click();
      await cell(3, 2).click();
      await page.locator('#ws-screen-editor .ws-tool[data-tool="player"]').click();
      await cell(1, 2).click();
      const built = await page.evaluate(() => ({
        crate: document.querySelector('#workshop-grid .ws-cell[data-x="2"][data-y="2"]')?.className || '',
        goal: document.querySelector('#workshop-grid .ws-cell[data-x="3"][data-y="2"]')?.className || '',
        players: document.querySelectorAll('#workshop-grid .ws-cell.has-player').length,
        ok: Boolean(document.querySelector('#workshop-issues .ws-validation-ok')),
        status: document.querySelector('#workshop-issues')?.innerText || '',
        playDisabled: document.querySelector('#workshop-playtest-btn')?.disabled,
        shareDisabled: document.querySelector('#workshop-share-btn')?.disabled
      }));
      check('Tile tools build a valid level with one player, crate and goal', /has-crate/.test(built.crate) && /has-goal/.test(built.goal) && built.players === 1 && built.ok && /Playtest and solve/.test(built.status) && !built.playDisabled && built.shareDisabled, built);
      // Undo and redo a change.
      await page.locator('#workshop-undo-btn').click();
      check('Undo removes the last placed player tile', (await page.locator('#workshop-grid .ws-cell.has-player').count()) === 0);
      await page.locator('#workshop-redo-btn').click();
      check('Redo restores the last placed player tile', (await page.locator('#workshop-grid .ws-cell.has-player').count()) === 1);

      // Keyboard playtest without clicking inside the frame.
      await page.locator('#workshop-playtest-btn').click();
      await solveWithRight(page, 1);
      const solved = await page.evaluate(() => ({
        text: document.querySelector('#ws-screen-solved')?.innerText || '',
        moves: document.querySelector('#workshop-solved-moves')?.textContent,
        pushes: document.querySelector('#workshop-solved-pushes')?.textContent,
        actions: [...document.querySelectorAll('#ws-screen-solved .ws-btn')].map(button => button.textContent)
      }));
      check('Playtest unlocks automatically, takes keyboard focus, and solving it unlocks sharing', /Playtest passed/.test(solved.text) && solved.moves === '1' && solved.pushes === '1' && /Sharing is now unlocked/.test(solved.text) && solved.actions.includes('Return to editor') && solved.actions.includes('Play again'), solved);
      await rsShot(page, 'workshop-check-solved-desktop.png');
      await page.locator('#workshop-return-editor-btn').click();
      await page.waitForSelector('#workshop-grid');
      const tested = await page.evaluate(() => ({ status: document.querySelector('#workshop-issues')?.innerText || '', testStatus: document.querySelector('#workshop-playtest-status')?.innerText || '', playDisabled: document.querySelector('#workshop-playtest-btn')?.disabled, shareDisabled: document.querySelector('#workshop-share-btn')?.disabled }));
      check('Return to editor keeps the solved floor and unlocks Share and Play again', /Playtest passed/.test(tested.status) && /Playtested/.test(tested.testStatus) && !tested.playDisabled && !tested.shareDisabled, tested);

      // Share dialog, copy, Escape focus return, Tab trap.
      await page.locator('#workshop-share-btn').click();
      await page.waitForSelector('#workshop-share-link');
      shareLink = await page.locator('#workshop-share-link').inputValue();
      check('Share link uses the Workshop URL format', shareLink.startsWith(new URL('workshop.html', site).href + '#l=w1.'), shareLink.slice(0, 70));
      await page.locator('#workshop-copy-link').click();
      await page.waitForFunction(() => /Link copied/.test(document.querySelector('#workshop-copy-feedback')?.textContent || ''));
      check('Copy link shows confirmation', (await page.locator('#workshop-copy-feedback').innerText()) === 'Link copied.' && (await page.locator('#workshop-copy-link').innerText()) === 'Copied');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('workshop-dialog').hidden);
      check('Closing the share dialog with Escape restores focus to Share', await page.evaluate(() => document.activeElement?.id) === 'workshop-share-btn');
      await page.locator('#workshop-share-btn').click();
      await page.waitForSelector('#workshop-share-link');
      const tabSequence = [];
      for (let i = 0; i < 5; i += 1) {
        await page.keyboard.press('Tab');
        tabSequence.push(await page.evaluate(() => document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName));
      }
      check('Dialog keeps keyboard focus inside its controls', tabSequence.every(id => /workshop-|ws-dialog/.test(id)), tabSequence);
      await page.keyboard.press('Escape');

      // Export dialog, copy and download.
      await page.locator('#workshop-export-btn').click();
      await page.waitForSelector('#workshop-export-text');
      check('Export dialog focuses the JSON text', await page.evaluate(() => document.activeElement?.id) === 'workshop-export-text');
      const exportedText = await page.locator('#workshop-export-text').inputValue();
      const exported = JSON.parse(exportedText);
      check('Export JSON contains level data and no profile data', exported.format === 'turbogames-workshop' && exported.name === 'Five by Five' && exported.playtested === true && exported.bestMoves === 1 && !/favorite|profile|draft/i.test(exportedText));
      await page.locator('#workshop-export-copy').click();
      await page.waitForFunction(() => /Level JSON copied/.test(document.querySelector('#workshop-export-feedback')?.textContent || ''));
      check('Copy JSON shows confirmation', (await page.locator('#workshop-export-feedback').innerText()) === 'Level JSON copied.');
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#workshop-export-download').click()]);
      exportedFile = path.join(tempDir, download.suggestedFilename());
      await download.saveAs(exportedFile);
      check('Download file starts and contains the exported level', /\.turbogames-workshop\.json$/.test(download.suggestedFilename()) && JSON.parse(fs.readFileSync(exportedFile, 'utf8')).name === 'Five by Five' && /Download started/.test(await page.locator('#workshop-export-feedback').innerText()));
      await page.locator('#workshop-export-close').click();

      // Save to collection, go home, persist.
      await page.locator('#workshop-save-btn').click();
      await page.waitForFunction(() => /Saved to your collection/.test(document.getElementById('workshop-toast')?.textContent || ''));
      await page.locator('#workshop-editor-back-btn').click();
      await page.waitForSelector('#workshop-level-grid');
      let homeInfo = await page.evaluate(() => ({
        cards: document.querySelectorAll('.ws-level-card').length,
        cardText: document.querySelector('.ws-level-card')?.innerText || '',
        drafts: document.querySelectorAll('.ws-draft-row').length,
        shareDisabled: document.querySelector('.ws-level-share')?.disabled,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      }));
      check('Saving puts the playtested level in the collection and clears its draft', homeInfo.cards === 1 && /Five by Five/.test(homeInfo.cardText) && /Playtested · 1 move/.test(homeInfo.cardText) && homeInfo.drafts === 0 && homeInfo.shareDisabled === false && !homeInfo.overflow, homeInfo);

      // Duplicate, share lock, delete cancel/confirm.
      await page.locator('.ws-level-duplicate').first().click();
      await page.waitForFunction(() => document.querySelectorAll('.ws-level-card').length === 2);
      const copyInfo = await page.evaluate(() => ({
        first: document.querySelector('.ws-level-card')?.innerText || '',
        shareDisabled: document.querySelector('.ws-level-card .ws-level-share')?.disabled,
        note: document.querySelector('.ws-level-card .ws-card-note')?.textContent || ''
      }));
      check('Duplicate creates an unplaytested copy with Share locked and explains why', /copy/.test(copyInfo.first) && /Needs playtest/.test(copyInfo.first) && copyInfo.shareDisabled === true && /Playtest and solve/.test(copyInfo.note), copyInfo);
      await page.locator('.ws-level-delete').first().click();
      await page.waitForSelector('#workshop-dialog-confirm');
      check('Delete confirmation focuses Cancel first', await page.evaluate(() => document.activeElement?.id) === 'workshop-dialog-cancel');
      await page.locator('#workshop-dialog-cancel').click();
      await page.waitForTimeout(100);
      check('Cancel keeps the duplicated level', await page.locator('.ws-level-card').count() === 2 && await page.evaluate(() => document.activeElement?.classList.contains('ws-level-delete')));
      await page.locator('.ws-level-delete').first().click();
      await page.waitForSelector('#workshop-dialog-confirm');
      await page.locator('#workshop-dialog-confirm').click();
      await page.waitForFunction(() => document.querySelectorAll('.ws-level-card').length === 1);
      check('Confirming delete removes only the copy', /Five by Five/.test(await page.locator('.ws-level-card').innerText()) && !/copy/.test(await page.locator('.ws-level-card h3').innerText()));

      // Draft delete cancel/confirm.
      await page.locator('#workshop-new-btn-2').click();
      await page.waitForSelector('#workshop-grid');
      await page.locator('#workshop-name-input').fill('Throwaway Draft');
      await page.waitForTimeout(420);
      await page.locator('#workshop-editor-back-btn').click();
      await page.waitForSelector('.ws-draft-row');
      await page.locator('.ws-draft-delete').click();
      await page.waitForSelector('#workshop-dialog-confirm');
      await page.locator('#workshop-dialog-cancel').click();
      await page.waitForTimeout(100);
      check('Cancelling draft deletion keeps the draft', await page.locator('.ws-draft-row').count() === 1);
      await page.locator('.ws-draft-delete').click();
      await page.waitForSelector('#workshop-dialog-confirm');
      await page.locator('#workshop-dialog-confirm').click();
      await page.waitForFunction(() => !document.querySelector('.ws-draft-row'));
      check('Deleting a draft shows the empty state', /No saved drafts/.test(await page.locator('#workshop-drafts-empty').innerText()));

      // Reload persistence and unrelated data.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#workshop-level-grid');
      const afterReload = await page.evaluate(() => ({
        names: [...document.querySelectorAll('.ws-level-card h3')].map(node => node.textContent),
        theme: localStorage.getItem('turbogames:theme'),
        progress: localStorage.getItem('turbo-original-data:sokoban:classic'),
        drafts: JSON.parse(localStorage.getItem('turbogames:workshop:drafts') || '[]').length
      }));
      check('Collection and tutorial data survive reload and unrelated site data stays intact', afterReload.names.length === 1 && afterReload.names[0] === 'Five by Five' && afterReload.drafts === 0 && afterReload.theme === JSON.stringify({ theme: 'ocean' }) && afterReload.progress === JSON.stringify({ best: 7 }), afterReload);
      check('No page errors during editor, playtest and collection journey', errors.length === 0, errors);
      await context.close();
    }

    // ---------- Import, export, invalid input, malformed links ----------
    {
      const { context, page, errors } = await newPage(browser, desktop);
      await home(page);
      await page.locator('#workshop-import-btn').click();
      await page.waitForSelector('#workshop-import-text');
      check('Import dialog focuses its text field', await page.evaluate(() => document.activeElement?.id) === 'workshop-import-text');
      const feedback = async () => page.locator('#workshop-import-feedback').innerText();
      await page.locator('#workshop-import-confirm').click();
      check('Empty import is rejected with a clear error', /Paste level data or choose a level file/.test(await feedback()) && /is-bad/.test(await page.locator('#workshop-import-feedback').getAttribute('class')));
      await page.locator('#workshop-import-text').fill('not json at all');
      await page.locator('#workshop-import-confirm').click();
      check('Malformed JSON is rejected and the dialog stays open', /not valid JSON/.test(await feedback()) && await page.locator('#workshop-dialog').isVisible());
      await page.locator('#workshop-import-text').fill('{"format":"other","version":1}');
      await page.locator('#workshop-import-confirm').click();
      check('A non-Workshop file is rejected', /not a TurboGames Workshop level file/.test(await feedback()));
      await page.locator('#workshop-import-text').fill(JSON.stringify({ format: 'turbogames-workshop', version: 1, game: 'sokoban', name: 'Bad Rows', difficulty: 'easy', rows: ['####', '#@$#', '####'] }));
      await page.locator('#workshop-import-confirm').click();
      check('Invalid grid dimensions in a file are rejected', /grid must be 4–14/.test(await feedback()));
      await page.locator('#workshop-import-text').fill('x'.repeat(20001));
      await page.locator('#workshop-import-confirm').click();
      check('Oversized pasted data is rejected', /too large/.test(await feedback()));
      const bigFile = path.join(tempDir, 'too-big.json');
      fs.writeFileSync(bigFile, 'x'.repeat(61000));
      await page.locator('#workshop-import-file').setInputFiles(bigFile);
      await page.waitForFunction(() => /too large/.test(document.getElementById('workshop-import-feedback')?.textContent || ''));
      check('Oversized files are rejected before reading', /too large/.test(await feedback()) && /is-bad/.test(await page.locator('#workshop-import-feedback').getAttribute('class')));
      await page.locator('#workshop-import-file').setInputFiles(exportedFile);
      await page.waitForFunction(() => /File loaded/.test(document.getElementById('workshop-import-feedback')?.textContent || ''));
      check('A valid exported file loads into the import text box', /File loaded/.test(await feedback()) && JSON.parse(await page.locator('#workshop-import-text').inputValue()).name === 'Five by Five');
      await page.locator('#workshop-import-confirm').click();
      await page.waitForSelector('#workshop-grid');
      const imported = await page.evaluate(() => ({ name: document.querySelector('#workshop-name-input')?.value, test: document.querySelector('#workshop-playtest-status')?.textContent, shareDisabled: document.querySelector('#workshop-share-btn')?.disabled, drafts: JSON.parse(localStorage.getItem('turbogames:workshop:drafts') || '[]').length }));
      check('Imported files open in the editor as a fresh, unplaytested draft', imported.name === 'Five by Five' && imported.test === 'Not playtested yet' && imported.shareDisabled === true && imported.drafts === 1, imported);
      // Importing from the editor must keep the pending draft.
      await page.locator('#workshop-name-input').fill('Pending Edit');
      await page.locator('#workshop-import-btn').click();
      await page.waitForSelector('#workshop-import-text');
      await page.locator('#workshop-import-text').fill(shareLink);
      await page.locator('#workshop-import-confirm').click();
      await page.waitForSelector('#workshop-grid');
      const replaced = await page.evaluate(() => ({
        name: document.querySelector('#workshop-name-input')?.value,
        test: document.querySelector('#workshop-playtest-status')?.textContent,
        drafts: JSON.parse(localStorage.getItem('turbogames:workshop:drafts') || '[]').map(draft => draft.name)
      }));
      check('Importing a share link resets its playtest and preserves the previous draft', replaced.name === 'Five by Five' && replaced.test === 'Not playtested yet' && replaced.drafts.includes('Pending Edit'), replaced);
      check('No page errors during import checks', errors.length === 0, errors);
      await context.close();
    }
    {
      const { context, page } = await newPage(browser, desktop);
      for (const [hash, expected] of [['#l=w1.%%%', /damaged|valid/i], ['#l=w1.AAAA', /not contain valid data/i], ['#l=w1.' + 'A'.repeat(18000), /damaged or too long/i]]) {
        await page.goto(pageUrl(hash), { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#ws-screen-invalid:not([hidden])');
        const text = await page.locator('#ws-screen-invalid').innerText();
        check(`Malformed link ${hash.slice(0, 12)} shows the invalid-link screen`, expected.test(text) && /No level was loaded/.test(text));
        const drafts = await page.evaluate(() => JSON.parse(localStorage.getItem('turbogames:workshop:drafts') || '[]').length);
        check('Malformed link does not change saved drafts', drafts === 0);
        await page.locator('#workshop-invalid-home').click();
        await page.waitForSelector('#workshop-new-btn');
        check('Back to Workshop clears the malformed hash', await page.evaluate(() => location.hash) === '');
      }
      await context.close();
    }

    // ---------- Incoming link, shared play and mobile layout ----------
    {
      const { context, page, errors } = await newPage(browser, mobile);
      await page.goto(shareLink, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#ws-screen-incoming:not([hidden])');
      const incoming = await page.locator('#ws-screen-incoming').innerText();
      const incomingOverflow = await overflow(page);
      check('A valid share link opens the incoming level on mobile', /SHARED LEVEL/.test(incoming) && /Five by Five/.test(incoming) && /Sokoban Warehouse/.test(incoming) && /Solved in 1 move/.test(incoming) && incomingOverflow.scroll <= incomingOverflow.client + 1, incomingOverflow);
      await rsShot(page, 'workshop-check-incoming-mobile.png');
      await page.locator('#workshop-incoming-save').click();
      await page.waitForFunction(() => document.getElementById('workshop-incoming-save')?.textContent === 'Saved to collection');
      check('Saving an incoming level shows confirmation and locks the button', /Saved to your collection/.test(await page.locator('#workshop-toast').innerText()) && await page.locator('#workshop-incoming-save').isDisabled());
      await page.locator('#workshop-incoming-play').click();
      await solveWithRight(page, 1);
      const sharedSolved = await page.locator('#ws-screen-solved').innerText();
      check('Shared level solvable on mobile and offers the save action', /SHARED LEVEL SOLVED/.test(sharedSolved) && /Save to my collection/.test(sharedSolved), sharedSolved.slice(0, 130));
      await rsShot(page, 'workshop-check-solved-mobile.png');
      await page.locator('#workshop-save-shared-btn').click();
      await page.waitForFunction(() => document.getElementById('workshop-save-shared-btn')?.textContent === 'Saved to collection');
      check('Saving a solved shared level detects the existing copy', /already in your collection/.test(await page.locator('#workshop-toast').innerText()));
      await page.locator('#workshop-solved-home-btn').click();
      await page.waitForSelector('.ws-level-card');
      const mobileHome = await page.evaluate(() => ({
        cards: document.querySelectorAll('.ws-level-card').length,
        cardText: document.querySelector('.ws-level-card')?.innerText || '',
        buttons: [...document.querySelectorAll('.ws-level-card .ws-btn')].map(button => Math.round(button.getBoundingClientRect().height)),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      }));
      check('Incoming save appears in the mobile collection with finger-sized actions', mobileHome.cards === 1 && /Five by Five/.test(mobileHome.cardText) && /Playtested · 1 move/.test(mobileHome.cardText) && mobileHome.buttons.every(height => height >= 44) && !mobileHome.overflow, mobileHome);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.ws-level-card');
      check('Mobile collection survives reload with no errors', await page.locator('.ws-level-card').count() === 1 && errors.length === 0, errors);
      await rsShot(page, 'workshop-check-home-mobile.png');
      await context.close();
    }

    // ---------- Small phone layout sweep ----------
    for (const viewport of [mobile, small]) {
      const { context, page, errors } = await newPage(browser, viewport);
      await home(page);
      let metrics = await overflow(page);
      const homeOk = metrics.scroll <= metrics.client + 1;
      await page.locator('#workshop-new-btn').click();
      await page.waitForSelector('#workshop-grid');
      await page.waitForTimeout(350);
      metrics = await overflow(page);
      const editor = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        tools: [...document.querySelectorAll('#ws-screen-editor .ws-tool')].map(button => Math.round(button.getBoundingClientRect().height)),
        buttons: [...document.querySelectorAll('#ws-screen-editor .ws-action-grid .ws-btn')].map(button => Math.round(button.getBoundingClientRect().height)),
        cells: document.querySelectorAll('#workshop-grid .ws-cell').length
      }));
      check(`${viewport.width}px home and editor fit with usable controls`, homeOk && !editor.overflow && editor.cells === 63 && editor.tools.every(height => height >= 44) && editor.buttons.every(height => height >= 44), { metrics, editor });
      if (viewport.width === 390) await rsShot(page, 'workshop-check-editor-mobile.png');
      await page.locator('#workshop-editor-back-btn').click();
      await page.waitForSelector('.ws-example-card');
      await page.locator('[data-example="example-opening-shift"] .ws-example-play').click();
      await page.waitForSelector('#workshop-frame');
      await page.waitForTimeout(400);
      metrics = await overflow(page);
      const play = await page.evaluate(() => ({
        frame: (() => { const r = document.getElementById('workshop-frame').getBoundingClientRect(); return { width: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right), height: Math.round(r.height) }; })(),
        pad: [...document.querySelectorAll('#workshop-frame')].length
      }));
      check(`${viewport.width}px play screen fits without horizontal scroll`, metrics.scroll <= metrics.client + 1 && play.frame.left >= 0 && play.frame.right <= viewport.width && play.frame.width > viewport.width - 40, { metrics, play });
      await page.locator('#workshop-play-back-btn').click();
      await page.waitForSelector('.ws-example-card');
      await page.locator('#workshop-import-btn').click();
      await page.waitForSelector('#workshop-dialog');
      await page.waitForTimeout(250);
      const dialog = await page.evaluate(() => {
        const host = document.getElementById('workshop-dialog');
        const card = document.querySelector('.ws-dialog-card').getBoundingClientRect();
        return { overflow: host.scrollWidth > host.clientWidth + 1, cardWidth: Math.round(card.width), viewport: window.innerWidth, cardLeft: Math.round(card.left), cardRight: Math.round(card.right) };
      });
      check(`${viewport.width}px import dialog fits the viewport`, !dialog.overflow && dialog.cardLeft >= 0 && dialog.cardRight <= dialog.viewport, dialog);
      check(`${viewport.width}px layout sweep has no page errors`, errors.length === 0, errors);
      await context.close();
    }

    report.passed = true;
  } catch (error) {
    report.error = error.stack || String(error);
    console.error('FAILED:', error.stack || error);
  } finally {
    await browser.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`REPORT ${reportPath}`);
    console.log(`CHECKS ${report.checks.filter(item => item.pass).length}/${report.checks.length}`);
  }
  if (!report.passed) process.exit(1);
})();

async function rsShot(page, filename) {
  try {
    const target = path.join(outDir, filename);
    await page.waitForTimeout(400);
    await page.screenshot({ path: target, fullPage: false });
    report.screenshots.push(target);
  } catch {}
}
