// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
// The display spectrum of the engine (CM-6 3D, three-dimensional). Run: node --test test/engine.test.mjs (Node 22.18 or later: it reads the .ts files itself).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The sources import each other without a file extension, as the XTM (Ward-Beck XTM console) build does.
registerHooks({ resolve: (specifier, context, nextResolve) => nextResolve(/^\.{1,2}\/[\w/.-]*\/?[\w-]+$/.test(specifier) && context.parentURL.endsWith('.ts') ? `${specifier}.ts` : specifier, context) });
// ENGINE=<file> tests another version of the engine, for example an old one, to see that the sweep test finds its faults.
const { ScanEngine, BANDS, DISPLAY_HOP, FULL_RANGE, BASS_RANGE } = await import(process.env.ENGINE ? pathToFileURL(resolve(process.env.ENGINE)).href : '../web/engine.ts');

const RATE = 48000;
const BLOCK_LENGTH = 1024;

/** A noise that is the same on each run. */
function noise(seed) { let state = seed; return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 2 ** 31 - 1; }; }
/** Three seconds: a chord of C, E and G, and at 1 second a drum hit (noise that decays). */
function sound() {
  const random = noise(7);
  return Float32Array.from({ length: 3 * RATE }, (_, sampleIndex) => {
    const time = sampleIndex / RATE, hit = time >= 1 ? Math.exp(-(time - 1) * 12) : 0;
    return [261.63, 329.63, 392].reduce((sum, hertz) => sum + 0.01 * Math.sin(2 * Math.PI * hertz * time), 0) + 0.8 * hit * random();
  });
}
/** Runs the engine on `samples` in blocks, and gives its windows and its display spectra. */
function run(samples, displayWanted, blockLength = BLOCK_LENGTH) {
  const engine = new ScanEngine(), spectra = [], bassSpectra = [], steps = [];
  engine.displayWanted = displayWanted;
  engine.onDisplay((spectrum, bassSpectrum, seconds) => { spectra.push(spectrum); bassSpectra.push(bassSpectrum); steps.push(seconds); });
  for (let start = 0; start + blockLength <= samples.length; start += blockLength) {
    const block = samples.subarray(start, start + blockLength);
    engine.push(block, block, RATE);
  }
  return { engine, spectra, bassSpectra, steps };
}

test('a display spectrum each 1024 samples, after the first 8192, only while it is wanted', () => {
  const samples = sound().subarray(0, 96 * BLOCK_LENGTH);
  assert.equal(run(samples, false).spectra.length, 0);
  const { spectra, steps } = run(samples, true);
  assert.equal(spectra.length, 96 - 8192 / DISPLAY_HOP + 1);
  assert.equal(steps[0], DISPLAY_HOP / RATE);
});

test('blocks of another length give the same display spectra', () => {
  const samples = sound().subarray(0, 96 * BLOCK_LENGTH);
  assert.deepEqual(run(samples, true, 4096).spectra, run(samples, true).spectra);
  assert.deepEqual(run(samples, true, 128).spectra, run(samples, true).spectra);
  assert.deepEqual(run(samples, true, 4096).bassSpectra, run(samples, true).bassSpectra);
  assert.deepEqual(run(samples, true, 128).bassSpectra, run(samples, true).bassSpectra);
});

test('the notes, the chords and the windows do not change with the display spectrum', () => {
  const samples = sound();
  const without = run(samples, false).engine, withDisplay = run(samples, true).engine;
  assert.ok(without.history.length >= 25);
  assert.deepEqual(withDisplay.history, without.history);
  assert.equal(withDisplay.chord, without.chord);
});

test('a drum hit comes and goes smoothly', (testContext) => {
  const { spectra } = run(sound(), true);
  // The mean level of the bands above the chord (band 60 and up is above 700 hertz): only the hit is there.
  const levels = spectra.map((spectrum) => spectrum.subarray(60, BANDS).reduce((sum, level) => sum + level, 0) / (BANDS - 60) * 96 / 255);
  const loudest = levels.indexOf(Math.max(...levels));
  const tail = levels.slice(loudest, loudest + 20);
  const largestFall = Math.max(...tail.slice(1).map((level, index) => tail[index] - level)), largestRise = Math.max(0, ...tail.slice(1).map((level, index) => level - tail[index]));
  testContext.diagnostic(`20 steps after the loudest: ${(tail[0] - tail[19]).toFixed(1)} decibels down, largest fall ${largestFall.toFixed(1)}, largest rise ${largestRise.toFixed(1)}`);
  assert.ok(tail[0] - tail[19] > 20, 'the hit decays');
  assert.ok(largestFall < 6, 'no step in the decay');
  assert.ok(largestRise < 2, 'the decay does not come back');
});

/** A sine at -12 decibels whose frequency goes slowly from 30 to 200 hertz in 20 seconds. */
function sweep(rate) {
  let phase = 0;
  return Float32Array.from({ length: 20 * rate }, (_, sampleIndex) => { phase += (2 * Math.PI * 30 * (200 / 30) ** (sampleIndex / (20 * rate))) / rate; return 0.25 * Math.sin(phase); });
}
/** The place of the one peak of a spectrum, in bands: a parabola through the loudest band and its neighbours (the middle of a flat top). */
function peakPlace(spectrum) {
  const top = Math.max(...spectrum), first = spectrum.indexOf(top), last = spectrum.lastIndexOf(top);
  if (last > first) return (first + last) / 2;
  const below = spectrum[first - 1] ?? top, above = spectrum[first + 1] ?? top, curve = below - 2 * top + above;
  return first + (curve ? (below - above) / (2 * curve) : 0);
}

for (const rate of [44100, 48000, 96000]) for (const [name, range, key] of [['FULL', FULL_RANGE ?? { lowestHertz: 30, highestHertz: 16000 }, 'spectrum'], ['BASS', BASS_RANGE, 'bassSpectrum']]) {
  test(`${name} at ${rate}: a sine that goes from 30 to 200 hertz draws one peak that moves with no steps`, { skip: !range }, (testContext) => {
    const engine = new ScanEngine(), samples = sweep(rate);
    for (let start = 0; start + BLOCK_LENGTH <= samples.length; start += BLOCK_LENGTH) engine.push(samples.subarray(start, start + BLOCK_LENGTH), samples.subarray(start, start + BLOCK_LENGTH), rate);
    const windows = engine.history.slice(5);
    const places = windows.map((analysisWindow) => peakPlace(analysisWindow[key]));
    // The expected place: the frequency at the middle of the window (the low end window is about 0.34 seconds).
    const expected = windows.map((analysisWindow) => Math.log((30 * (200 / 30) ** ((analysisWindow.time - 0.17) / 20)) / range.lowestHertz) / Math.log(range.highestHertz / range.lowestHertz) * BANDS - 0.5);
    const largestError = Math.max(...places.map((place, index) => Math.abs(place - expected[index])));
    const moves = places.slice(1).map((place, index) => place - places[index]);
    // A step: the peak stands, then jumps. Compare each move over 0.5 seconds with the move that the sweep makes.
    const spans = places.slice(5).map((place, index) => (place - places[index]) / (expected[index + 5] - expected[index]));
    testContext.diagnostic(`largest error ${largestError.toFixed(2)} bands, largest move back ${(-Math.min(0, ...moves)).toFixed(2)}, move over 0.5 s: ${Math.min(...spans).toFixed(2)} to ${Math.max(...spans).toFixed(2)} of the sweep's`);
    assert.ok(largestError < 1.5, 'the peak is where the sine is');
    assert.ok(Math.min(...moves) > -0.25, 'it does not go back');
    assert.ok(Math.min(...spans) > 0.4 && Math.max(...spans) < 1.8, 'it does not stand and then jump');
    for (const analysisWindow of windows) {
      const spectrum = analysisWindow[key], place = Math.round(peakPlace(spectrum)), top = spectrum[place];
      // One peak: more than 8 bands from it (and more than 12 hertz), everything is 24 decibels or more below it.
      const hertzOf = (band) => range.lowestHertz * (range.highestHertz / range.lowestHertz) ** ((band + 0.5) / BANDS);
      const second = Math.max(0, ...spectrum.filter((_, band) => Math.abs(band - place) > 8 && Math.abs(hertzOf(band) - hertzOf(place)) > 12));
      assert.ok((top - second) * 96 / 255 > 24, `one peak at ${analysisWindow.time.toFixed(1)} s`);
    }
  });
}

test('forgotten samples are not in the next window: after a pause only the new sound is there', () => {
  const loudest = (engine) => Math.max(...engine.history.at(-1).spectrum) * 96 / 255 - 96;
  const sine = (level, blocks, engine) => { for (let block = 0; block < blocks; block++) { const samples = Float32Array.from({ length: BLOCK_LENGTH }, (_, sampleIndex) => level * Math.sin((2 * Math.PI * 440 * (block * BLOCK_LENGTH + sampleIndex)) / RATE)); engine.push(samples, samples, RATE); } };
  for (const forgets of [false, true]) {
    const engine = new ScanEngine();
    sine(0.5, 94, engine);
    if (forgets) engine.forgetSamples();
    const before = engine.history.length;
    while (engine.history.length === before) sine(0.005, 1, engine);
    if (forgets) assert.ok(loudest(engine) < -45, `${loudest(engine)}`);
    else assert.ok(loudest(engine) > -30, 'without it the old sound is still there');
  }
});

test('the two ranges are 30 hertz to 16 kilohertz and 20 to 250 hertz', () => {
  assert.deepEqual(FULL_RANGE, { lowestHertz: 30, highestHertz: 16000 });
  assert.deepEqual(BASS_RANGE, { lowestHertz: 20, highestHertz: 250 });
});

// Below 250 hertz the bands come from the longer FFT (Fast Fourier Transform), above it from the main one: a sine must read the same level from both.
for (const rate of [44100, 48000, 96000, 192000]) {
  test(`at ${rate}: a steady sine at -12 decibels has the same level on both sides of 250 hertz`, () => {
    for (const hertz of [100, 200, 235, 245, 255, 265, 300, 1000]) {
      const samples = Float32Array.from({ length: rate }, (_, sampleIndex) => 0.25 * Math.sin((2 * Math.PI * hertz * sampleIndex) / rate));
      const engine = new ScanEngine();
      for (let start = 0; start + BLOCK_LENGTH <= samples.length; start += BLOCK_LENGTH) engine.push(samples.subarray(start, start + BLOCK_LENGTH), samples.subarray(start, start + BLOCK_LENGTH), rate);
      const level = Math.max(...engine.history.at(-1).spectrum) * 96 / 255 - 96;
      assert.ok(Math.abs(level + 12) < 1.6, `${hertz} hertz reads ${level.toFixed(1)}`);
    }
  });
}

test('the page keeps the longest time that CM-6 3D shows, at each sample rate', async (testContext) => {
  // scan.ts with a worker that only takes messages: the replies are given to it by hand. Its purge timer is not started.
  testContext.mock.timers.enable({ apis: ['setInterval'] });
  globalThis.Worker = class { postMessage() {} terminate() {} };
  testContext.after(() => { delete globalThis.Worker; });
  const { scan } = await import('../web/scan.ts');
  scan.wantDisplay(true);
  scan.start();
  // 96 slices, each 8 display spectra of 48 kHz: the zoom farthest out.
  const longest = 96 * 8 * DISPLAY_HOP / 48000;
  for (const rate of [44100, 48000, 96000, 192000]) {
    for (let index = 0; index < 4000; index++) scan.worker.onmessage({ data: { displaySpectrum: new Uint8Array(BANDS), displayBassSpectrum: new Uint8Array(BANDS), displaySeconds: DISPLAY_HOP / rate } });
    const kept = scan.displaySpectra.length * DISPLAY_HOP / rate;
    assert.ok(kept >= longest && kept < longest + 2, `${rate}: ${kept.toFixed(1)} seconds kept`);
    assert.equal(scan.displayBassSpectra.length, scan.displaySpectra.length, 'both ranges keep the same time');
  }
  scan.stop();
});

test('a gap in the input is counted once, and blocks that come late and then all at once are no gap', async (testContext) => {
  testContext.mock.timers.enable({ apis: ['setInterval'] });
  let time = 0;
  testContext.mock.method(performance, 'now', () => time);
  globalThis.Worker = class { postMessage() {} terminate() {} };
  testContext.after(() => { delete globalThis.Worker; });
  const { scan } = await import('../web/scan.ts');
  scan.start();
  const block = new Float32Array(100), spectrum = new Uint8Array(BANDS);
  const comes = (seconds) => { time += seconds * 1000; scan.push(block, block, 1000); }; // Blocks of 0.1 seconds.
  comes(5);
  scan.worker.onmessage({ data: { analysisWindow: { spectrum, bassSpectrum: new Uint8Array(BANDS) }, key: null, bpm: 0, beatInBar: -1 } });
  assert.equal(scan.gapsSince(spectrum), 0, 'nothing before the first block counts');
  for (let count = 0; count < 50; count++) comes(count % 2 ? 0.02 : 0.18);
  assert.equal(scan.gapsSince(spectrum), 0, 'early and late blocks are no gap');
  comes(2);
  for (let count = 0; count < 19; count++) comes(0);
  assert.ok(Math.abs(scan.gapsSince(spectrum)) <= 0.5, `a busy page: ${scan.gapsSince(spectrum)}`);
  const before = scan.gapsSince(spectrum);
  time += 10_000;
  assert.ok(Math.abs(scan.gapsSince(spectrum) - before - 10) < 0.6, 'it grows while nothing comes');
  comes(20);
  assert.ok(Math.abs(scan.gapsSince(spectrum) - before - 29.9) < 0.6, 'and stays when input comes again');
  assert.equal(scan.openGapSeconds, 0);
  assert.ok(Math.abs(scan.soundSince(spectrum) - 7.1) < 1e-6);
  assert.equal(scan.gapsSince(new Uint8Array(BANDS)), 0, 'a spectrum that did not come from the worker');
  scan.stop();
});

test('the worker sends display spectra to the page only while they are wanted', async (testContext) => {
  // worker.ts and scan.ts joined without a thread: each message goes straight to the other side.
  testContext.mock.timers.enable({ apis: ['setInterval'] });
  let page = null;
  globalThis.self = { postMessage: (data) => page?.onmessage({ data }) };
  globalThis.Worker = class { constructor() { page = this; } postMessage(data) { globalThis.self.onmessage({ data }); } terminate() { page = null; } };
  testContext.after(() => { delete globalThis.Worker; delete globalThis.self; });
  await import('../web/worker.ts');
  const { scan } = await import('../web/scan.ts');
  scan.wantDisplay(false);
  const samples = sound();
  let position = 0, told = 0;
  const push = (count) => { for (let index = 0; index < count; index++, position += BLOCK_LENGTH) { const block = samples.subarray(position, position + BLOCK_LENGTH); scan.push(block, block, RATE); } };
  scan.onDisplay(() => told++);

  scan.wantDisplay(true); // Before the start: start() asks the new worker.
  scan.start();
  push(20);
  assert.ok(scan.displaySpectra.length >= 10, 'the spectra come');
  assert.equal(told, scan.displaySpectra.length);
  const newest = scan.displaySpectra[0];
  push(1);
  assert.equal(scan.displaySpectra[1], newest, 'the newest is first');

  scan.wantDisplay(false);
  assert.equal(scan.displaySpectra.length, 0);
  assert.equal(scan.displayBassSpectra.length, 0);
  told = 0;
  push(20);
  assert.equal(told, 0, 'the worker sends none');
  scan.wantDisplay(true);
  push(2);
  assert.ok(told > 0, 'the worker sends them again');

  // The ages that the new display spectra do not reach come from the history windows, so the surface stays full.
  const live = scan.liveSpectra();
  assert.equal(live[0], scan.displaySpectra[0]);
  const age = scan.displaySpectra.length * scan.displaySeconds;
  assert.equal(live[scan.displaySpectra.length], scan.history[scan.history.length - 1 - Math.floor(age / 0.1)].spectrum);
  assert.equal(live.at(-1), scan.history[0].spectrum, 'it goes back to the oldest window');
  const liveBass = scan.liveSpectra(true);
  assert.equal(liveBass.length, live.length);
  assert.equal(liveBass[0], scan.displayBassSpectra[0]);
  assert.equal(liveBass[scan.displayBassSpectra.length], scan.history[scan.history.length - 1 - Math.floor(age / 0.1)].bassSpectrum);
  assert.equal(liveBass.at(-1), scan.history[0].bassSpectrum, 'BASS goes back to the oldest window too');
  scan.stop();
});
