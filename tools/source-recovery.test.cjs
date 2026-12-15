const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { creatorHref, setCreatorLink } = require("../source-recovery.js");

test("creator destinations must be absolute HTTPS URLs without credentials or control characters", () => {
  assert.equal(creatorHref("https://thirtydollar.website/"), "https://thirtydollar.website/");
  assert.equal(creatorHref("https://example.com/a path?q=a&b=c"), "https://example.com/a%20path?q=a&b=c");
  for (const value of [null, {}, "", "/relative", "//example.com", "javascript:alert(1)", "data:text/html,test", "http://example.com", "https://user:password@example.com", "https://example.com/\njavascript:alert(1)", "https://example.com/\u0000"]) {
    assert.equal(creatorHref(value), null, String(value));
  }
});

test("switching from a creator destination to another failed title removes the old link", () => {
  const link = { hidden: true, removeAttribute(name) { delete this[name]; } };
  assert.equal(setCreatorLink(link, "https://thirtydollar.website/"), true);
  assert.equal(link.hidden, false);
  assert.equal(link.href, "https://thirtydollar.website/");
  for (const value of [undefined, "javascript:alert(1)"]) {
    assert.equal(setCreatorLink(link, value), false);
    assert.equal(link.hidden, true);
    assert.equal(Object.hasOwn(link, "href"), false);
  }
});

test("browser and Node exports enforce the same recovery link rules", () => {
  const context = { window: {}, URL };
  vm.runInNewContext(fs.readFileSync(require.resolve("../source-recovery.js"), "utf8"), context);
  assert.equal(context.window.TurboSourceRecovery.creatorHref("https://thirtydollar.website/"), creatorHref("https://thirtydollar.website/"));
  assert.equal(context.window.TurboSourceRecovery.creatorHref("javascript:alert(1)"), null);
});

test("publisher launchers stay script-free and link to the exact catalog destination", () => {
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, "catalog.js"), "utf8"), context);
  const items = context.window.TURBO_CATALOG.filter(item => item.launchMode === "official" || item.externalKind === "desktop");
  assert.ok(items.some(item => item.id === "realmz-io"));
  for (const item of items) {
    assert.equal(creatorHref(item.externalUrl), item.externalUrl, item.title);
    const src = fs.readFileSync(path.join(root, item.source), "utf8");
    assert.doesNotMatch(src, /<(?:script|iframe|base|object|embed|form)\b|\bon\w+\s*=|http-equiv\s*=/i, item.title);
    assert.equal(src.match(/<a\s/gi)?.length, 1, item.title);
    assert.ok(src.includes('<a href="' + item.externalUrl + '" target="_blank" rel="noopener noreferrer">'), item.title);
    for (const [, local] of src.matchAll(/<(?:img|link)\b[^>]*\b(?:src|href)="([^"]+)"/gi)) {
      const resolved = path.resolve(root, path.dirname(item.source), local);
      assert.ok(resolved.startsWith(root + path.sep) && fs.existsSync(resolved), local);
    }
  }
});
