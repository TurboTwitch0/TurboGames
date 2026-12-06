const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const site = new URL(process.env.TURBO_TEST_URL || 'https://turbogames.vercel.app/');
site.searchParams.set('play', 'library-source/emulated/nes/cltetris.html');

(async () => {
  const browser = await chromium.launch({ executablePath:'/usr/bin/chromium',headless:true,args:['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  try {
    await page.goto(site.href, {waitUntil:'domcontentloaded'});
    const host = page.locator('#game-frame');
    await page.locator('#player-loading').waitFor({ state:'hidden' });
    const nes = await (await host.elementHandle()).contentFrame();
    await nes.getByRole('button', { name:'PLAY',exact:true }).click();
    await nes.locator('#game canvas').first().waitFor({timeout:45000});
    await nes.waitForFunction(() => Boolean(window.EJS_emulator?.started), null, { timeout: 35000 }).catch(()=>{});
    const describe = () => nes.evaluate(() => {
      const e = window.EJS_emulator;
      return {
        emulator: !!e,
        started: e?.started,
        paused: e?.paused,
        canvas: Array.from(document.querySelectorAll('#game canvas')).map(x=>[x.width,x.height]),
        keyboard: Object.keys(e || {}).filter(x=>/key|input|control|button/i.test(x)).slice(0,25),
        buttons: Array.from(document.querySelectorAll('#game button, #game [role=button]')).map(x=>x.getAttribute('title')||x.getAttribute('aria-label')||x.textContent.trim()).filter(Boolean).slice(0,15),
      };
    });
    assert.equal((await describe()).emulator,true);
    await nes.locator('#game canvas').first().click();
    console.log('NES runtime state before physical input', await describe());
    await page.screenshot({path:'/tmp/turbo-dec6-nes-tetris-start.png'});
    await page.keyboard.press('Enter', {delay:160});
    await page.waitForTimeout(650);
    await page.keyboard.press('Enter', {delay:160});
    await page.waitForTimeout(650);
    await page.keyboard.press('KeyX', {delay:160});
    await page.waitForTimeout(1200);
    await page.screenshot({path:'/tmp/turbo-dec6-nes-tetris-playing.png'});
    console.log('NES runtime state after physical input', await describe());
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
