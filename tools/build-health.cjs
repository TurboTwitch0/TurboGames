#!/usr/bin/env node
/* Merge catalog entries and measured browser audit runs into the health report,
   Markdown summary and dashboard data file. No untested entry gets a guess. */
const fs = require("node:fs");
const path = require("node:path");
const core = require("./health-core.cjs");

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}

function build(options = {}) {
  const root = path.resolve(options.root || path.resolve(__dirname, ".."));
  const rawPath = path.resolve(options.raw || path.join(root, "reports/game-health-raw.json"));
  const outPath = path.resolve(options.out || path.join(root, "reports/game-health.json"));
  const mdPath = path.resolve(options.md || path.join(root, "reports/game-health.md"));
  const jsPath = path.resolve(options.js || path.join(root, "game-health-data.js"));
  const items = core.loadCatalog(root);
  const raw = readJson(rawPath, { schema: 1, runs: {} });
  const engines = core.buildEngineMap(root, items);
  const bridgeIds = core.readBridgeIds(root);
  const previous = readJson(outPath, null);
  let report = core.mergeHealth({ items, raw, engines, bridgeIds, generatedAt: options.generatedAt || new Date().toISOString() });
  // Keep the previous timestamp when every measured value is unchanged, so a
  // daily refresh does not create a commit only for a new clock time.
  if (previous && previous.generatedAt && JSON.stringify({ ...previous, generatedAt: report.generatedAt }) === JSON.stringify(report)) {
    report = { ...report, generatedAt: previous.generatedAt };
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
  fs.writeFileSync(mdPath, core.markdownReport(report));
  fs.writeFileSync(jsPath, "window.TURBO_GAME_HEALTH = " + JSON.stringify(core.dashboardData(report)) + ";\n");
  return { report, rawPath, outPath, mdPath, jsPath };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes("--help")) {
    console.log("Usage: node tools/build-health.cjs [--root DIR] [--raw FILE] [--out FILE] [--md FILE] [--js FILE]");
    process.exit(0);
  }
  const result = build({ root: option("--root"), raw: option("--raw"), out: option("--out"), md: option("--md"), js: option("--js") });
  const s = result.report.summary;
  console.log(JSON.stringify({
    entries: s.entries, tested: s.tested, statuses: s.statuses, engines: Object.keys(s.engines).length,
    reports: [result.outPath, result.mdPath, result.jsPath].map(file => path.relative(process.cwd(), file))
  }, null, 2));
}

module.exports = { build };
