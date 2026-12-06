const { chromium } = require('playwright');
const site = new URL(process.env.TURBO_TEST_URL || 'http://127.0.0.1:8004/');
site.searchParams.set('play', 'little-match');
const events = ['touchstart','touchend','touchcancel','pointerdown','pointerup','pointercancel','mousedown','mouseup','click'];
function observe({ events, x, y }) {
  const describe = node => node && [node.tagName, node.id, node.getAttribute('class'), node.textContent?.trim().slice(0, 20)];
  let log = [];
  for (const name of events) document.addEventListener(name, e => {
    const point = e.changedTouches?.[0] || e;
    log.push({ name, target: describe(e.target), trusted: e.isTrusted, point: [point.clientX, point.clientY], prevented: e.defaultPrevented });
  }, true);
  document.addEventListener('securitypolicyviolation', e => log.push([e.violatedDirective, e.blockedURI]));
  window.turboTrace = {
    log,
    state: () => ({
      viewport: [innerWidth, innerHeight, visualViewport?.width, visualViewport?.height, devicePixelRatio],
      scroll: [scrollX, scrollY],
      focus: describe(document.activeElement),
      at: document.elementsFromPoint(x, y).slice(0, 5).map(describe),
      frame: document.querySelector('#game-frame')?.getAttribute('sandbox'),
      last: describe(document.querySelector('#grid button:last-child')),
      open: Array.from(document.querySelectorAll('#grid button.open')).map(describe),
    }),
  };
}
async function run(browser, width, height) {
  const page = await browser.newPage({ viewport: { width,height }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 240)); });
  try {
    await page.goto(site.href,{waitUntil:'domcontentloaded'});
    await page.locator('#player-loading').waitFor({state:'hidden',timeout:12000});
    const host = page.locator('#game-frame');
    const frame = await (await host.elementHandle()).contentFrame();
    const last = frame.locator('#grid button:last-child');
    await last.waitFor();
    const [box, local] = await Promise.all([
      last.boundingBox(),
      last.evaluate(el => { const r = el.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]; }),
    ]);
    await page.evaluate(observe, {events,x:box.x+box.width/2,y:box.y+box.height/2});
    await frame.evaluate(observe, {events,x:local[0],y:local[1]});
    const state = async () => ({ outer: await page.evaluate(() => window.turboTrace.state()), inner: await frame.evaluate(() => window.turboTrace.state()) });
    const before = await state();
    let tapError;
    try { await last.tap({timeout:3500}); } catch (e) { tapError=e.message; }
    await page.waitForTimeout(650);
    const after = await state();
    const touch = {
      outer: await page.evaluate(() => window.turboTrace.log.splice(0)),
      inner: await frame.evaluate(() => window.turboTrace.log.splice(0)),
    };
    let diagnostic;
    if (!after.inner.open.length) {
      await last.click({timeout:4000});
      await page.waitForTimeout(300);
      diagnostic = {
        state:await state(),
        outer: await page.evaluate(() => window.turboTrace.log),
        inner: await frame.evaluate(() => window.turboTrace.log),
      };
    }
    console.log(JSON.stringify({ width,height,box,local,errors:errors.slice(0,10),tapError,before,after,touch,diagnostic }));
  } finally { await page.close(); }
}
(async()=>{
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true});
  try { for (const dimensions of [[320,480],[390,844],[568,320],[844,390]]) await run(browser,...dimensions); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
