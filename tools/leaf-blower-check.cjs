// Play the pinned GameMaker build through TurboGames. Only real pointer
// input changes game state. Capture the menus for visual verification.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { gunzipSync } = require("node:zlib");
const { existsSync, mkdirSync, mkdtempSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const id = "library-source/html5-games/clleafblower.html";
const upstream = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const directory = process.env.TURBO_ARTIFACT_DIR || tmpdir();
const routing = process.env.TURBO_ROUTING !== "off";

(async () => {
  const profile = mkdtempSync(join(tmpdir(), "tg-leaf-"));
  const launch = () => chromium.launchPersistentContext(profile, {
    viewport: { width: 1280, height: 834 }, deviceScaleFactor: 1,
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--mute-audio"],
    ...(upstream ? { proxy: { server: upstream, bypass: "localhost,127.0.0.1" } } : {})
  });
  let context;
  const errors = [];
  const newPage = async route => {
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("crash", () => errors.push("Player crashed"));
    await page.goto(new URL(route, site).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboApp && window.TurboProxy);
    return page;
  };
  mkdirSync(directory, { recursive: true });
  let page;
  const capture = name => page.screenshot({ path: join(directory, "leaf-" + name + ".jpg"), quality: 90 });
  const wait = ms => page.waitForTimeout(ms);
  // The engine draws its entire UI into one WebGL canvas. Sample the
  // on-screen buttons and rewards panel, without accessing game internals.
  const screen = async () => {
    const png = await page.screenshot({ clip: { x: 200, y: 125, width: 880, height: 660 } });
    return page.evaluate(async data => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0);
      image.close();
      function matches(x, y, width, height, accept) {
        const pixels = ctx.getImageData(x - 200, y - 125, width, height).data;
        let n = 0;
        for (let i = 0; i < pixels.length; i += 4) if (accept(pixels[i], pixels[i + 1], pixels[i + 2])) n++;
        return n / (width * height);
      }
      const pale = (r, g, b) => r > 205 && g > 190 && b > 140;
      if (matches(262, 151, 110, 28, pale) > .25) return "field";
      if (matches(462, 586, 135, 23, pale) > .4) return "menu";
      if (matches(330, 400, 590, 130, (r, g, b) => r > 120 && r < 180 && g > 80 && g < 135 && b < 100) > .9) return "panel";
      return "loading";
    }, png.toString("base64"));
  };
  const click = async (x, y) => {
    await page.mouse.move(x, y);
    await wait(160);
    await page.mouse.click(x, y, { delay: 320 });
  };
  const reachField = async (label, allowMenu = true) => {
    // The idle game may show rewards even on the first visit if software
    // rendering stalls. Close the panel and wait for the live HUD.
    for (let i = 0; i < 8; i++) {
      const view = await screen();
      if (view === "field") return;
      if (view === "menu") {
        assert.ok(allowMenu, "Gameplay unexpectedly returned to the menu");
        await click(532, 597);
      }
      if (view === "panel") {
        await capture(label);
        await click(965, 218);
      }
      await wait(1800);
    }
    assert.equal(await screen(), "field", "Expected the playable field and its HUD");
  };
  const leafCounter = async () => {
    // Only the white digits in the leaf counter. Discard the animated
    // blades of grass and leaves behind the transparent HUD.
    const bytes = await page.screenshot({ clip: { x: 998, y: 193, width: 60, height: 16 } });
    const pixels = await page.evaluate(async data => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      const rgba = ctx.getImageData(0, 0, image.width, image.height).data;
      image.close();
      const positions = [];
      for (let i = 0; i < rgba.length; i += 4) {
        if (Math.min(rgba[i], rgba[i+1], rgba[i+2]) > 215) positions.push(i / 4);
      }
      return positions;
    }, bytes.toString("base64"));
    assert.ok(pixels.length, "Leaf counter should be visible");
    return pixels;
  };
  const open = async () => {
    if (routing) await page.waitForFunction(() => TurboProxy.routingStatus().active);
    await page.evaluate(id => TurboApp.openItem(TurboApp.findItem(id)), id);
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    await frame.waitForFunction(() => window.TurboLeafStorage && window.GXMFS &&
      document.querySelector("#canvas")?.width >= 1280, null, { timeout: 120000 });
    // The runner creates the canvas before the first interactive GameMaker room.
    await wait(3800);
    return frame;
  };
  const snapshot = () => page.evaluate(id => {
    const item = JSON.parse(localStorage.getItem(TurboGameSaves.keyFor(id)) || "{}");
    return item.__turbo_leaf_files_v1 || "{}";
  }, id);
  const stored = async () => {
    const files = JSON.parse(await snapshot());
    return Object.entries(files).filter(([, entry]) => entry.data)
      .map(([name, entry]) => ({ name, size: entry.size, time: entry.time, chars: entry.data.length }));
  };
  try {
    context = await launch();
    page = await newPage(routing ? "?panel=proxies" : "");
    if (routing) {
      await page.waitForFunction(() => TurboProxy.status().ok);
      await page.locator("label[for=tg-proxy-toggle]").click();
      await page.keyboard.press("Escape");
    }
    await open();
    await capture("start");
    await reachField("initial-rewards");
    await capture("field");
    const initial = await leafCounter();
    // Sweep falling leaves off both edges of the field.
    for (const [i, y] of [220, 280, 340, 405, 478, 530, 610, 710].entries()) {
      await page.mouse.move(i % 2 ? 1052 : 220, y, { steps: 18 });
    }
    await reachField("play-rewards", false);
    await capture("played");
    assert.notDeepEqual(await leafCounter(), initial, "Sweeping the field should change the visible leaf count");
    console.log("Leaf counter changed during play");
    await click(274, 165); // Options
    await wait(650);
    for (let i = 0; i < 2; i++) {
      await click(510, 606); // Save again to exercise the backup
      await wait(1500);
    }
    await capture("saved");
    await page.waitForFunction(id => {
      const data = TurboGameSaves.read(id).__turbo_leaf_files_v1;
      return data && Object.keys(JSON.parse(data)).some(key => key.endsWith("/save.dat-1"));
    }, id, { timeout: 12000 });
    const before = (await stored()).find(file => file.name.endsWith("/save.dat"));
    assert.ok(before?.size > 0);
    // A new backup can arrive before the corresponding primary. Closing the
    // player flushes pending writes, so compare the final snapshot on disk.
    await page.locator("#close-dialog").click();
    await page.locator("#game-frame").waitFor({ state: "detached" });
    const files = await stored();
    const primary = files.find(file => file.name === before.name);
    assert.ok(primary?.size > 0 && primary.time >= before.time);
    assert.ok(files.some(file => file.name.endsWith("/save.dat-1") && file.size > 0));
    const saved = await snapshot();
    console.log("Saved", files.map(file => [file.name.split("/").pop(), file.size, file.chars]));
    await context.close();
    context = await launch();
    page = await newPage("");
    assert.ok(await snapshot() === saved, "Save or backup changed across a full browser restart");
    const frame = await open();
    // Decode the stored copies independently and compare both complete
    // files with what GameMaker receives from its filesystem adapter.
    const expected = Object.entries(JSON.parse(saved)).filter(([name]) => /\/save\.dat(?:-1)?$/.test(name))
      .map(([name, entry]) => {
        const bytes = Buffer.from(entry.data, "base64");
        const decoded = entry.gzip ? gunzipSync(bytes) : bytes;
        assert.equal(decoded.length, entry.size);
        return { name, size: entry.size, time: entry.time, digest: createHash("sha256").update(decoded).digest("hex") };
      });
    assert.equal(expected.length, 2);
    const restored = await frame.evaluate(async names => {
      const storage = await window.oprt.gameStorage.open("/_savedata");
      try {
        return await Promise.all(names.map(async name => {
          const file = await storage.get(name);
          const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", file.contents));
          const digest = Array.from(hash, n => n.toString(16).padStart(2, "0")).join("");
          return { name, size: file.contents.length, time: file.timestamp.getTime(), digest };
        }));
      } finally { await storage.close(); }
    }, expected.map(file => file.name));
    assert.deepEqual(restored, expected);
    console.log("Main save and backup matched after decompression and restart");
    await capture("load-menu");
    await reachField("rewards");
    await capture("resumed");
    assert.notDeepEqual(await leafCounter(), initial, "The restored field should retain the collected leaves");
    assert.doesNotMatch(await page.locator("#game-dialog").innerText(), /loading error|failed to load/i);
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, "routing", routing, "saved, reopened and read", primary.size, "bytes");
  } catch (error) {
    if (page) await capture("failed").catch(() => {});
    console.error(errors);
    throw error;
  } finally {
    await context?.close();
    rmSync(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
