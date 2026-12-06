const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const site=process.env.TURBO_TEST_URL||'http://127.0.0.1:8004/';
const phone=process.argv.includes('--phone');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--enable-unsafe-swiftshader']});
  try{
    const context=await browser.newContext(phone?{viewport:{width:844,height:390},isMobile:true,hasTouch:true}:{viewport:{width:1280,height:900}});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    const start=Date.now();
    await page.goto(new URL('?play=library-source%2Fhtml5-games%2FclColorboxmustard.html',site).href,{waitUntil:'domcontentloaded'});
    const game=page.frameLocator('#game-frame');
    const flag=game.locator('#launch');
    await flag.waitFor({state:'visible',timeout:120000});
    const flagMs=Date.now()-start;
    const frame=await (await page.locator('#game-frame').elementHandle()).contentFrame();
    const stage=await game.locator('#app canvas').first().boundingBox();
    const at=(x,y)=>({x:stage.x+(x-173)*stage.width/934,y:stage.y+(y-139)*stage.height/700});
    const cdp=phone?await context.newCDPSession(page):null;
    async function tap(point,delay=130){
      if(!phone){await page.mouse.click(point.x,point.y,{delay});return;}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await page.waitForTimeout(delay);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    async function drag(from,to){
      if(!phone){
        await page.mouse.move(from.x,from.y);await page.mouse.down();
        await page.waitForTimeout(120);
        await page.mouse.move(to.x,to.y,{steps:12});await page.waitForTimeout(120);await page.mouse.up();return;
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});
      await page.waitForTimeout(160);
      for(const step of [.2,.4,.6,.8,1]){
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{
          x:from.x+(to.x-from.x)*step,y:from.y+(to.y-from.y)*step
        }]});
        await page.waitForTimeout(60);
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    if(phone) await flag.tap(); else await flag.click();
    await page.waitForTimeout(1800);
    await tap(at(798,692));
    await frame.waitForFunction(()=>window.vm.runtime.targets.some(t=>t.sprite.name==='Reset button'&&t.visible),null,{timeout:85000});
    await page.waitForTimeout(4300);
    const mixerMs=Date.now()-start;
    assert.equal(await frame.evaluate(()=>window.vm.runtime.targets.filter(t=>t.visible&&t.sprite.name==='Intro').length),0);
    await drag(at(280,655),at(644,410));
    const tracks=phone?['polos//Beat 1']:['polos//Beat 1','polos//Effect 5'];
    if(!phone){
      await drag(at(978,651),at(1041,411));
      await frame.waitForFunction(()=>window.vm.runtime.targets.some(t=>t.visible&&t.sprite.name==='polos//Effect 5'),null,{timeout:15000});
      const muted=await frame.evaluate(()=>window.vm.runtime.targets.find(t=>t.sprite.name==='polos//Effect 5')?.volume===0);
      if(muted){
        const hover=at(1040,460);
        await page.mouse.move(hover.x,hover.y);
        await page.waitForTimeout(750);
        await tap(at(1018,572),350);
      }
    }
    await frame.waitForFunction(names=>names.every(name=>window.vm.runtime.targets.some(t=>
      t.visible&&t.sprite.name===name&&t.volume>0&&Object.values(t.sprite.soundBank?.soundPlayers||{}).some(s=>s.isPlaying)
    )),tracks,{timeout:35000});
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:true,site,phone,flagMs,mixerMs,tracks}));
    await page.screenshot({path:'/tmp/turbo-dec6-color-'+(phone?'phone':'desktop')+'-'+new URL(site).hostname+'.png'});
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
