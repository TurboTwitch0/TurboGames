// Follow the site links as a visitor would. No requests or game pages are mocked.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const games = [
  ["clkimjonguntilepuzzle", "https://www.y8.com/games/kim_jong_un_tile_puzzle", /Kim Jong Un Tile Puzzle/i],
  ["slope", "https://www.y8.com/games/slope", /Slope/i, "games"],
  ["sandspiel", "https://sandspiel.club/", /Sandspiel/i, "games"],
  ["orb-farm", "https://orb.farm/", /Orb\.Farm/i, "games"],
  ["cldontyoulectureme", "https://thirtydollar.website/", /Thirty Dollar Website/i],
  ["cltowerblocks", "https://script.google.com/macros/s/AKfycbyLWFYJx-2JHloJ6N4ur-dbi73G9696alxyaOzi-ikNB0HIOI6JeK13brJQbb2fU9Cksg/exec", /Tower Blocks/i],
  ["clmonkeymart", "https://poki.com/en/g/monkey-mart", /Monkey Mart/i],
  ["clslopeplus", "https://coweggs.itch.io/slope-plus", /Slope Plus/i],
  ["clfnfdocumic.txtv3", "https://gamaverse.com/fnf-vs-documic-txt-v3-restored-game/", /Documic.*V3/i],
  ["cljourneydownhill", "https://1001games.co.nz/game/down-the-mountain.html", /Down The Mountain/i, "html5-games", /^Journey Downhill$/],
  ["clsnipershot", "https://www.crazygames.com/game/sniper-shot-bullet-time", /Sniper Shot/i],
  ["clmelee", "https://nikhilunni.github.io/melee/", /Melee/i],
  ["clcreepynightfunkin", "https://gamaverse.com/fnf-creepy-night-pasta-game/", /Creepy Night/i],
  ["clspiralroll", "https://www.miniplay.com/game/spiral-roll", /Spiral Roll/i],
  ["clfnfasdf", "https://gamaverse.com/fnf-asdfs-endless-muffin-time-official-game/", /Asdf.*Endless Muffin Time/i],
  ["clfnfironlung", "https://gamaverse.com/fnf-vs-iron-lung-game/", /Iron Lung/i],
  ["clfnfcorrosion", "https://gamaverse.com/fnf-corrosion-v2-phineas-and-ferb-game/", /Corrosion/i],
  ["clblackjackhhhh", "https://showcase.codethislab.com/games/blackjack/", /Blackjack/i],
  ["cldubstep", "https://yandex.com/games/app/crazy-crash-landing-377234", /Crazy Crash Landing/i],
  ["clqtrewired", "https://gamaverse.com/fnf-vs-qt-rewired-game/", /QT.*Rewired/i],
  ["clfnfcandycarrier", "https://gamaverse.com/fnf-x-the-amazing-digital-circus-candy-carrier-chaos-game/", /Candy Carrier Chaos/i],
  ["clfnfrhythmicrev", "https://gamaverse.com/fnf-rhythmic-revolution-game/", /Rhythmic Revolution/i],
  ["clintellisphere", "https://stylemistake.itch.io/intellisphere", /Intellisphere/i],
  ["clgranny2", "https://yandex.com/games/app/granny-vs-grandpa-online-389848", /Granny (?:vs Grandpa )?Online/i],
  ["cltanktrouble", "https://tanktrouble.com/", /Tank ?Trouble/i, "flash"],
  ["clyohohoio", "https://yohoho.io/", /YoHoHo\.io/i],
  ["clmakesureitsclosed", "https://corpsepile.itch.io/make-sure-its-closed", /Make Sure It['’]?s Closed/i],
  ["clprismarine", "https://prismarinejs.github.io/prismarine-web-client/", /Prismarine(?: Web)? Client/i],
  ["Bank Robbery", "https://www.crazygames.com/game/bank-robbery", /Bank Robbery/i],
  ["clbankrobbery1", "https://www.crazygames.com/game/bank-robbery", /Bank Robbery/i],
  ["clbridgerace", "https://www.crazygames.com/game/bridge-race", /Bridge Race/i],
  ["clantarttycoon", "https://poki.com/en/g/ant-art-tycoon", /Ant Art Tycoon/i],
  ["cldreadheadparkour", "https://poki.com/en/g/dreadhead-parkour", /Dreadhead Parkour/i],
  ["clCellToSingularity", "https://celltosingularity.com/play/", /Cell to Singularity/i],
  ["clBFDIBranches", "https://teambranches.itch.io/bfdi-branches", /BFDI.*Branches/i]
];
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    const requested = new Set(process.argv.slice(2));
    const selected = requested.size ? games.filter(([id]) => requested.has(id)) : games;
    if (requested.size) assert.equal(selected.length, requested.size, "Unknown game identifier");
    for (const [width, height] of [[1140, 810], [320, 568], [568, 320], [390, 844]]) {
      const phone = width < 900;
      const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      for (const [slug, address, expected, folder = "html5-games", heading = expected] of selected) {
        const id = folder === "games" ? slug : "library-source/" + folder + "/" + slug + ".html";
        const url = new URL(site);
        url.searchParams.set("play", id);
        await page.goto(url.href, { waitUntil: "domcontentloaded" });
        await page.locator("#game-dialog[open]").waitFor();
        await page.locator("#player-loading").waitFor({ state: "hidden" });
        const desktop = slug === "clBFDIBranches";
        if (slug === "clmelee") {
          assert.equal(await page.locator("#player-category").textContent(), "Disc required");
        }
        const frame = page.frameLocator("#game-frame");
        const link = desktop ? page.locator("#creator-site-link") : frame.locator("a");
        await link.waitFor();
        const click = target => phone ? target.tap() : target.click();
        assert.equal(await page.locator("#open-game-tab").getAttribute("href"), address);
        assert.equal(await link.getAttribute("href"), address);
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
        if (desktop) {
          assert.match(await link.textContent(), /desktop demo/i);
          assert.equal(await page.locator("#game-frame").count(), 0);
          assert.match(await page.locator("#recovery-description").textContent(), /Windows, macOS and Linux/);
        } else {
          assert.equal(await frame.locator("script, iframe").count(), 0);
          assert.equal(await page.locator("#game-frame").getAttribute("sandbox"), "allow-popups allow-popups-to-escape-sandbox");
          assert.match(await frame.locator("h1").textContent(), heading);
          assert.ok(await frame.locator("img").evaluate(img => img.complete && img.naturalWidth > 0));
          const fit = await link.evaluate(a => ({
            overflow: document.documentElement.scrollWidth - innerWidth,
            bottom: a.getBoundingClientRect().bottom - innerHeight,
            height: a.getBoundingClientRect().height
          }));
          assert.ok(fit.bottom <= 1 && fit.overflow <= 1 && fit.height >= 44, slug + " " + width + " " + JSON.stringify(fit));
        }
        if (process.env.TURBO_CAPTURE_DIR) {
          await page.screenshot({ path: process.env.TURBO_CAPTURE_DIR + "/" + slug + "-" + width + ".jpg", quality: 81 });
        }
        if (!phone) {
          const [tab] = await Promise.all([page.waitForEvent("popup"), click(link)]);
          await tab.waitForLoadState("domcontentloaded", { timeout: 44000 });
          assert.equal(new URL(tab.url()).host, new URL(address).host);
          if (slug === "cltowerblocks") {
            // Apps Script gives the game a nested document and leaves the tab title empty.
            const game = tab.frameLocator("#sandboxFrame").frameLocator("#userHtmlFrame");
            await game.locator("#start-button").waitFor();
            await click(game.locator("#start-button"));
            await game.locator("#container.playing").waitFor();
            await tab.waitForTimeout(1000);
            await click(game.locator("#container"));
            await game.getByText("1", { exact: true }).waitFor();
          } else assert.match(await tab.title(), expected);
          assert.ok(await tab.evaluate(() => !window.opener));
          await tab.close();
        }
        await click(page.locator("#close-dialog"));
        await page.locator("#game-dialog").waitFor({ state: "hidden" });
        console.log("PASS", site.host, width, slug);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
