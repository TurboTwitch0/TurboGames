/* Unit checks for performance-core.js: presets, validation, runtime mapping,
   game eligibility, frame analysis and honest recommendations. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const PF = require(path.join(root, 'performance-core.js'));

function catalog() {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'catalog.js'), 'utf8'), context, { filename: 'catalog.js' });
  return context.window.TURBO_CATALOG;
}

test('five presets exist with the expected names and every setting is valid', () => {
  assert.deepEqual([...PF.PRESET_ORDER], ['ultra-low', 'battery-saver', 'balanced', 'high-performance', 'custom']);
  assert.deepEqual(PF.PRESET_LIST.map(preset => preset.name), ['Ultra Low', 'Battery Saver', 'Balanced', 'High Performance', 'Custom']);
  assert.equal(PF.SETTING_KEYS.length, 12);
  assert.deepEqual([...PF.SETTING_KEYS], [
    'animations', 'backgroundEffects', 'particles', 'imageQuality', 'reducedMotion', 'gamePreloading',
    'dataSaver', 'memoryCaching', 'frameLimit', 'gameGraphics', 'backgroundPause', 'audioPerformance'
  ]);
  for (const key of PF.SETTING_KEYS) {
    assert.ok(PF.SETTINGS_META[key].label && PF.SETTINGS_META[key].hint && PF.SETTINGS_META[key].options.length >= 2);
    assert.ok(PF.SETTINGS_META[key].options.some(([value]) => value === PF.BALANCED[key]), `${key} balanced value is an option`);
  }
  for (const id of PF.PRESET_ORDER.filter(id => id !== 'custom')) {
    const preset = PF.PRESETS[id];
    assert.equal(preset.id, id);
    assert.equal(Object.keys(preset.settings).length, PF.SETTING_KEYS.length);
  }
});

test('normalize ignores invalid stored values and never trusts arbitrary objects', () => {
  assert.deepEqual(PF.normalize(null), { version: 1, preset: 'balanced', settings: { ...PF.BALANCED }, overlay: false });
  const dirty = PF.normalize({
    version: 99, preset: 'turbo-evil', overlay: 'yes',
    settings: { animations: 'blink', backgroundEffects: 'off', frameLimit: 120, dataSaver: 'true', gameGraphics: null, audioPerformance: 'max' }
  });
  assert.equal(dirty.preset, 'balanced');
  // A named preset always restores its own settings.
  assert.deepEqual(dirty.settings, { ...PF.BALANCED });
  assert.equal(dirty.overlay, false);
  const custom = PF.normalize({
    preset: 'custom', overlay: true,
    settings: { animations: 'reduced', backgroundEffects: 'off', particles: 'off', imageQuality: 'low', reducedMotion: 'on', gamePreloading: 'eager', dataSaver: true, memoryCaching: 'high', frameLimit: 'display', gameGraphics: 'medium', backgroundPause: false, audioPerformance: 'full', extra: 'ignored' }
  });
  assert.equal(custom.preset, 'custom');
  assert.equal(custom.overlay, true);
  assert.deepEqual(custom.settings, {
    animations: 'reduced', backgroundEffects: 'off', particles: 'off', imageQuality: 'low', reducedMotion: 'on', gamePreloading: 'eager',
    dataSaver: true, memoryCaching: 'high', frameLimit: 'display', gameGraphics: 'medium', backgroundPause: false, audioPerformance: 'full'
  });
  // Invalid custom values fall back safely to Balanced defaults.
  const partial = PF.normalize({ preset: 'custom', settings: { particles: 'mega', frameLimit: 999 } });
  assert.equal(partial.preset, 'custom');
  assert.equal(partial.settings.particles, 'full');
  assert.equal(partial.settings.frameLimit, 60);
});

test('setPreset, updateSetting and setOverlay keep state valid and immutable', () => {
  const base = PF.normalize(null);
  const frozen = JSON.stringify(base);
  const low = PF.setPreset(base, 'ultra-low');
  assert.equal(JSON.stringify(base), frozen, 'input state was not mutated');
  assert.equal(low.preset, 'ultra-low');
  assert.equal(low.settings.frameLimit, 30);
  assert.equal(PF.setPreset(base, 'unknown').preset, 'balanced');
  const withOverlay = PF.setOverlay(low, true);
  assert.equal(withOverlay.overlay, true);
  assert.equal(withOverlay.preset, 'ultra-low');
  assert.equal(PF.setOverlay(withOverlay, 'true').overlay, false, 'only boolean true enables the overlay');
  const custom = PF.updateSetting(PF.setPreset(withOverlay, 'custom'), 'imageQuality', 'balanced');
  assert.equal(custom.preset, 'custom');
  assert.equal(custom.overlay, true);
  assert.equal(custom.settings.imageQuality, 'balanced');
  // A setting that matches a named preset is recognized again.
  const lowMatchedAgain = PF.updateSetting(custom, 'imageQuality', 'low');
  assert.equal(lowMatchedAgain.preset, 'ultra-low');
  const changed = PF.updateSetting(PF.setPreset(base, 'custom'), 'frameLimit', 30);
  assert.equal(changed.preset, 'custom');
  const balancedAgain = PF.updateSetting(changed, 'frameLimit', 60);
  assert.equal(balancedAgain.preset, 'balanced');
  const customBase = PF.setPreset(base, 'custom');
  assert.equal(customBase.preset, 'custom');
  assert.deepEqual(customBase.settings, { ...PF.BALANCED });
  assert.equal(PF.updateSetting(customBase, 'frameLimit', 'display').preset, 'custom');
  assert.equal(PF.updateSetting(PF.updateSetting(customBase, 'frameLimit', 'display'), 'frameLimit', 60).preset, 'balanced');
  assert.equal(PF.updateSetting(customBase, 'frameLimit', 'bogus').settings.frameLimit, 60);
});

test('runtime maps every setting to real numeric limits and never exceeds safe ranges', () => {
  const low = PF.runtime(PF.setPreset(PF.normalize(null), 'ultra-low'));
  assert.deepEqual(low, {
    preset: 'ultra-low', frameLimit: 30, graphics: 'low', qualityScale: 0.6, particles: 'off', particleRate: 0,
    reducedMotion: true, backgroundPause: true, audio: 'minimal', maxVoices: 2,
    animations: 'off', backgroundEffects: 'off', imageQuality: 'low', gamePreloading: 'off', dataSaver: true, memoryCaching: 'off'
  });
  const battery = PF.runtime(PF.setPreset(PF.normalize(null), 'battery-saver'));
  assert.equal(battery.frameLimit, 30);
  assert.equal(battery.qualityScale, 0.6);
  assert.equal(battery.particleRate, 0.5);
  assert.equal(battery.maxVoices, 2);
  assert.equal(battery.reducedMotion, false);
  assert.equal(battery.dataSaver, true);
  const balanced = PF.runtime(PF.normalize(null), { prefersReducedMotion: true });
  assert.equal(balanced.frameLimit, 60);
  assert.equal(balanced.qualityScale, 1);
  assert.equal(balanced.particleRate, 1);
  assert.equal(balanced.maxVoices, 8);
  assert.equal(balanced.reducedMotion, true);
  assert.equal(balanced.backgroundPause, true);
  const high = PF.runtime(PF.setPreset(PF.normalize(null), 'high-performance'));
  assert.equal(high.frameLimit, 0);
  assert.equal(high.gamePreloading, 'eager');
  assert.equal(high.maxVoices, 0, 'zero means no extra voice cap');
  const medium = PF.updateSetting(PF.normalize(null), 'gameGraphics', 'medium');
  assert.equal(PF.runtime(medium).qualityScale, 0.8);
  assert.equal(PF.runtime(medium).frameLimit, 60);
});

test('effectiveReducedMotion follows the choice and device setting', () => {
  assert.equal(PF.effectiveReducedMotion({ reducedMotion: 'on' }, false), true);
  assert.equal(PF.effectiveReducedMotion({ reducedMotion: 'off' }, true), false);
  assert.equal(PF.effectiveReducedMotion({ reducedMotion: 'auto' }, true), true);
  assert.equal(PF.effectiveReducedMotion({ reducedMotion: 'auto' }, false), false);
  assert.equal(PF.effectiveReducedMotion({}, true), true, 'missing choice behaves like auto');
});

test('attributes drive CSS and runtime datasets and stay compatible with legacy look attributes', () => {
  const lowAttrs = PF.attributes(PF.setPreset(PF.normalize(null), 'ultra-low'));
  assert.equal(lowAttrs.animations, 'off');
  assert.equal(lowAttrs.bgEffects, 'off');
  assert.equal(lowAttrs.dataSaver, 'on');
  assert.equal(lowAttrs.reducedMotion, 'on');
  assert.equal(lowAttrs.frameLimit, '30');
  assert.equal(lowAttrs.motion, 'off');
  assert.equal(lowAttrs.glow, 'off');
  assert.equal(lowAttrs.lowpower, 'on');
  const balanced = PF.attributes(PF.normalize(null), { prefersReducedMotion: true });
  assert.equal(balanced.reducedMotion, 'on');
  assert.equal(balanced.motion, 'off');
  assert.equal(balanced.lowpower, 'off');
  assert.equal(balanced.dataSaver, 'off');
  assert.equal(balanced.gameGraphics, 'high');
  const reducedAnimations = PF.attributes(PF.updateSetting(PF.setPreset(PF.normalize(null), 'custom'), 'animations', 'reduced'));
  assert.equal(reducedAnimations.animations, 'reduced');
  assert.equal(reducedAnimations.motion, 'on');
  const offEffects = PF.attributes(PF.updateSetting(PF.normalize(null), 'backgroundEffects', 'off'));
  assert.equal(offEffects.bgEffects, 'off');
  assert.equal(offEffects.glow, 'off');
});

test('only the 61 first-party canvas originals receive game controls', () => {
  const items = catalog();
  const supported = items.filter(item => PF.supportsCanvasControls(item));
  assert.equal(supported.length, 61);
  const arcade = supported.filter(item => item.playerAssets === 'arcade');
  const tgo = supported.filter(item => /^library-source\/html5-games\/tgo-/.test(item.id));
  assert.equal(arcade.length, 12);
  assert.equal(tgo.length, 48);
  assert.equal(supported.filter(item => item.id === 'orbit-breaker').length, 1);
  for (const item of supported) {
    assert.equal(PF.supportsCanvasControls(item), true, `${item.id} is supported`);
  }
  const littleMatch = items.find(item => item.id === 'little-match');
  assert.ok(littleMatch);
  assert.equal(PF.supportsCanvasControls(littleMatch), false, 'DOM-only Little Match has no canvas controls');
  const thirdParty = items.find(item => item.id === 'library-source/html5-games/cl2048.html') || items.find(item => !/^library-source\/html5-games\/tgo-/.test(item.id));
  assert.ok(thirdParty);
  assert.equal(PF.supportsCanvasControls(thirdParty), false);
  assert.equal(PF.supportsCanvasControls(null), false);
  assert.equal(PF.supportsCanvasControls({ id: 'library-source/html5-games/tgo-<script>.html' }), false);
  assert.equal(PF.supportsCanvasControls({ playerAssets: 'arcade' }), true);
  assert.equal(PF.supportsCanvasControls({ id: 'orbit-breaker', playerAssets: 'arcade' }), true);
});

test('optionLabel and formatMs return readable, bounded text', () => {
  assert.equal(PF.optionLabel('frameLimit', 30), '30 FPS');
  assert.equal(PF.optionLabel('frameLimit', 'display'), 'Display rate');
  assert.equal(PF.optionLabel('dataSaver', true), 'On');
  assert.equal(PF.optionLabel('missing', 'x'), 'x');
  assert.equal(PF.formatMs(420), '420 ms');
  assert.equal(PF.formatMs(1234), '1.23 s');
  assert.equal(PF.formatMs(15300), '15.3 s');
  assert.equal(PF.formatMs(null), 'Not reported');
  assert.equal(PF.formatMs(-5), 'Not reported');
  assert.equal(PF.formatMs(Infinity), 'Not reported');
});

test('analyzeFrames reports real frame statistics and rejects empty samples', () => {
  assert.equal(PF.analyzeFrames([]), null);
  assert.equal(PF.analyzeFrames(null), null);
  assert.equal(PF.analyzeFrames([0, -1, NaN, 5000, 'x']), null);
  const steady = PF.analyzeFrames([16, 16, 16, 16]);
  assert.equal(steady.samples, 4);
  assert.equal(steady.fps, 62.5);
  assert.equal(steady.meanFrameMs, 16);
  assert.equal(steady.p95FrameMs, 16);
  assert.equal(steady.maxFrameMs, 16);
  assert.equal(steady.slowFrames, 0);
  assert.equal(steady.slowFrameRatio, 0);
  assert.equal(steady.droppedFrames, 0);
  const mixed = PF.analyzeFrames([10, 16, 20, 30, 40, 100, 4000, 5]);
  assert.equal(mixed.samples, 7, '4 second and longer gaps are treated as pauses, not frames');
  assert.equal(mixed.durationMs, 221);
  assert.equal(mixed.maxFrameMs, 100);
  assert.equal(mixed.slowFrames, 3);
  assert.equal(mixed.slowFrameRatio, 0.43);
  assert.equal(mixed.droppedFrames, 2);
  assert.equal(mixed.p95FrameMs, 100);
});

test('recommend maps measured and browser-reported conditions to presets without inventing facts', () => {
  const strong = { fps: 60, p95FrameMs: 17, slowFrameRatio: 0, hardwareConcurrency: 8, deviceMemoryGB: 8, effectiveType: '4g', downlinkMbps: 12, saveData: false };
  assert.equal(PF.recommend(strong).preset, 'high-performance');
  assert.match(PF.recommend(strong).reasons.join(' '), /60 FPS/);

  const slowFrameRate = PF.recommend({ ...strong, fps: 20, slowFrameRatio: 0.7, p95FrameMs: 50 });
  assert.equal(slowFrameRate.preset, 'ultra-low');
  assert.ok(slowFrameRate.reasons.some(reason => /20 FPS/.test(reason)));
  assert.ok(slowFrameRate.reasons.some(reason => /70%/.test(reason)));

  assert.equal(PF.recommend({ ...strong, fps: 55, slowFrameRatio: 0.35 }).preset, 'ultra-low');
  assert.equal(PF.recommend({ ...strong, fps: 55, slowFrameRatio: 0.1 }).preset, 'balanced', 'a small number of slow frames does not force a change and 55 FPS is not top-tier');
  assert.equal(PF.recommend({ ...strong, fps: 58 }).preset, 'high-performance');
  assert.equal(PF.recommend({ ...strong, fps: 40, slowFrameRatio: 0 }).preset, 'battery-saver');
  assert.equal(PF.recommend({ ...strong, fps: 50, slowFrameRatio: 0.2 }).preset, 'battery-saver');
  assert.equal(PF.recommend({ ...strong, effectiveType: '2g' }).preset, 'ultra-low');
  assert.equal(PF.recommend({ ...strong, effectiveType: 'slow-2g' }).preset, 'ultra-low');
  assert.equal(PF.recommend({ ...strong, effectiveType: '3g' }).preset, 'battery-saver');
  assert.equal(PF.recommend({ ...strong, saveData: true }).preset, 'battery-saver');
  assert.equal(PF.recommend({ ...strong, deviceMemoryGB: 2 }).preset, 'ultra-low');
  assert.equal(PF.recommend({ ...strong, deviceMemoryGB: 4 }).preset, 'battery-saver');
  assert.equal(PF.recommend({ ...strong, hardwareConcurrency: 2 }).preset, 'battery-saver');

  // Missing browser information is allowed and does not count as a reason.
  const unknown = PF.recommend({ fps: 60, p95FrameMs: 17, slowFrameRatio: 0 });
  assert.equal(unknown.preset, 'high-performance');
  assert.ok(unknown.reasons.every(reason => !/browser reports/i.test(reason)));
  const unknownButSlow = PF.recommend({ fps: 30 });
  assert.equal(unknownButSlow.preset, 'battery-saver');
  const empty = PF.recommend({});
  assert.equal(empty.preset, 'balanced');
  assert.deepEqual(empty.reasons, ['The benchmark measured steady frame timing.']);
  // Zero or negative measurements are ignored rather than treated as facts.
  const invalid = PF.recommend({ fps: 0, p95FrameMs: -1, hardwareConcurrency: 0, deviceMemoryGB: 0 });
  assert.equal(invalid.preset, 'balanced');
  assert.ok(Array.isArray(invalid.reasons) && invalid.reasons.length === 1);
});
