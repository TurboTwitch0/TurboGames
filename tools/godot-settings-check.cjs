// Save progress or settings through the real game menus, close the tab completely and
// read the game's own IDBFS file from a new, isolated game frame.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const output = process.env.TURBO_ARTIFACT_DIR;
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const folder = "/userfs/godot/app_userdata/";
const games = {
  cl20smallmazes: "/userfs/Saves/savegame1.save",
  clcrazycattle3d: folder + "CrazyCattle3D/crazysavefile.tres",
  clcrazychicken3D: folder + "CrazyChicken3D Remaster/savefile.tres",
  clletitconsume: folder + "Let It Consume/savegame.json",
  clsuperliquidsoccer: "/userfs/slssettings.cfg"
};

async function open(context, slug, key, errors) {
  const page = await context.newPage();
  page.setDefaultTimeout(80000);
  page.on("request", req => {
    if (req.url().endsWith("/vendor/games/touch-pad.js")) errors.push("Desktop requested phone controls");
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  const url = new URL(site);
  url.searchParams.set("play", key);
  await page.goto(url.href, { waitUntil:"domcontentloaded" });
  const el = await page.waitForSelector("#game-frame[srcdoc]");
  const frame = await el.contentFrame();
  await frame.waitForFunction(maze => {
    const canvas = document.querySelector("#canvas");
    return canvas?.width > 300 && (maze || localStorage.getItem("__turbo_userfs_v1"))
      && !document.querySelector("#status-progress")?.getClientRects().length
      && !document.querySelector("#status-indeterminate")?.getClientRects().length;
  }, slug === "cl20smallmazes");
  if (slug === "cl20smallmazes") await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await page.waitForTimeout(slug === "clletitconsume" ? 7500 : 3000);
  assert.equal(await frame.evaluate(() => self.origin), "null");
  async function press(x, y, delay = 630) {
    const box = await el.boundingBox();
    // Let It Consume sometimes enters fullscreen at launch. Its 16:9
    // content stays centered with black bars above and below the menu.
    if (slug === "clletitconsume") {
      const scale = box.width / box.height / (16 / 9);
      x = .5 + (x - .5) / Math.max(1, scale);
      y = .5 + (y - .5) * Math.min(1, scale);
    }
    await page.mouse.click(box.x + x * box.width, box.y + y * box.height, { delay:90 });
    await page.waitForTimeout(delay);
  }
  async function inspect() {
    return frame.evaluate(file => new Promise((resolve, reject) => {
      const req = indexedDB.open("/userfs");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const read = db.transaction("FILE_DATA").objectStore("FILE_DATA").get(file);
        read.onerror = () => reject(read.error);
        read.onsuccess = () => resolve(new TextDecoder().decode(read.result?.contents));
        db.close();
      };
    }), games[slug]);
  }
  async function capture(label) {
    if (!output) return;
    fs.mkdirSync(output, {recursive:true});
    await page.screenshot({ path:path.join(output, site.hostname + "-" + slug + "-" + label + ".jpg") });
  }
  return { page, frame, press, inspect, capture };
}

function setting(slug, text) {
  if (slug === "cl20smallmazes") return text.includes("res://Scenes/Foldable.tscn");
  if (slug === "clletitconsume") return JSON.parse(text).audio_settings.muted;
  if (slug === "clsuperliquidsoccer") return Number(text.match(/skillLevel=([\d.]+)/)[1]);
  return Number(text.match(/musicvol = (-?[\d.]+)/)[1]);
}
async function check(browser, slug) {
  assert.ok(Object.hasOwn(games, slug), "Unknown game " + slug);
  const key = "library-source/html5-games/" + slug + ".html";
  const context = await browser.newContext({viewport:{width:1140,height:814}, reducedMotion:"reduce"});
  const errors = [];
  try {
    const g = await open(context, slug, key, errors);
    const before = setting(slug, await g.inspect());
    await g.capture("before");
    if (slug === "cl20smallmazes") {
      // Move the cursor through the first slot. This game only creates
      // a file once its animated cursor reaches the end of the path.
      assert.equal(before, false);
      await g.press(.377, .318);
      await g.page.keyboard.down("ArrowRight");
      await g.frame.waitForFunction(() => localStorage.getItem("__turbo_userfs_v1")?.includes("Saves/savegame1.save"));
      await g.page.keyboard.up("ArrowRight");
      await g.capture("changed");
    } else if (slug === "clsuperliquidsoccer") {
      await g.page.keyboard.down("ArrowRight");
      await g.page.waitForTimeout(1500);
      await g.page.keyboard.up("ArrowRight");
      // Godot polls Escape during the next frame. A down/up pair in the
      // same frame can leave the game running and clicks on the pitch.
      const paused = g.page.waitForEvent("console", {
        predicate:message => message.text().includes("PokiSDK--gameplayStop"), timeout:5500
      });
      await g.page.keyboard.press("Escape", {delay:240});
      await paused;
      await g.page.waitForTimeout(950);
      await g.press(.267,.77,3400);
      await g.press(.90,.148,1050);
      await g.press(.727,.484);
      await g.capture("changed");
      await g.press(.55,.898);
    } else if (slug === "clletitconsume") {
      await g.press(.755,.302);
      await g.press(.965,.042);
      await g.press(.833,.271);
      await g.capture("changed");
    } else {
      await g.press(.382,.699);
      await g.press(.230,.714);
      await g.capture("changed");
      await g.press(.352,.835);
    }
    // IDBFS flushes on a timer. Wait for the real write before reading
    // the parent snapshot, even if the menu already shows the new value.
    let saved;
    for (let i = 0; i < 25; i++) {
      await g.page.waitForTimeout(500);
      saved = await g.inspect();
      if (setting(slug, saved) !== before) break;
    }
    const after = setting(slug, saved);
    assert.notEqual(after, before, slug + " setting unchanged");
    await g.frame.waitForFunction(({name, saved}) => {
      const file = JSON.parse(localStorage.getItem("__turbo_userfs_v1"))?.[name];
      return file && new TextDecoder().decode(Uint8Array.from(atob(file.bytes), c => c.charCodeAt(0))) === saved;
    }, { name:games[slug].startsWith(folder) ? games[slug].split("/").pop() : games[slug].slice("/userfs/".length), saved }, {timeout:7000});
    const expected = await g.frame.evaluate(() => localStorage.getItem("__turbo_userfs_v1"));
    await g.page.waitForFunction(({key, expected}) =>
      JSON.parse(localStorage.getItem("turbogames:save:" + key))?.__turbo_userfs_v1 === expected,
    {key, expected}, {timeout:7000});
    await g.page.close();
    const next = await open(context, slug, key, errors);
    await next.capture("restored");
    const restored = await next.inspect();
    assert.equal(setting(slug, restored), after);
    if (slug === "cl20smallmazes") assert.equal(restored, saved);
    if (slug.startsWith("clcrazy")) assert.equal(restored.match(/savename = .*/)[0], saved.match(/savename = .*/)[0]);
    assert.deepEqual(errors, []);
    console.log("PASS", site.hostname, slug, before, "to", after, "restored");
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    const choices = process.argv.slice(2);
    for (const slug of choices.length ? choices : Object.keys(games)) {
      try { await check(browser, slug); }
      catch (error) { console.error("FAIL", slug, error); process.exitCode = 1; }
    }
  } finally { await browser.close(); }
})();
