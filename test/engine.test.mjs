// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
// The display spectrum of the engine (CM-6 3D, three-dimensional). Run: node --test test/engine.test.mjs (Node 22.18 or later: it reads the .ts files itself).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The sources import each other without a file extension, as the XTM (Ward-Beck XTM console) build does.
registerHooks({ resolve: (specifier, context, nextResolve) => nextResolve(/^\.{1,2}\/[\w/.-]*\/?[\w-]+$/.test(specifier) && context.parentURL.endsWith('.ts') ? `${specifier}.ts` : specifier, context) });
const { ScanEngine, BANDS, DISPLAY_HOP } = await import('../web/engine.ts');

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
  const engine = new ScanEngine(), spectra = [], steps = [];
  engine.displayWanted = displayWanted;
  engine.onDisplay((spectrum, seconds) => { spectra.push(spectrum); steps.push(seconds); });
  for (let start = 0; start + blockLength <= samples.length; start += blockLength) {
    const block = samples.subarray(start, start + blockLength);
    engine.push(block, block, RATE);
  }
  return { engine, spectra, steps };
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
    for (let index = 0; index < 4000; index++) scan.worker.onmessage({ data: { displaySpectrum: new Uint8Array(BANDS), displaySeconds: DISPLAY_HOP / rate } });
    const kept = scan.displaySpectra.length * DISPLAY_HOP / rate;
    assert.ok(kept >= longest && kept < longest + 2, `${rate}: ${kept.toFixed(1)} seconds kept`);
  }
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
  scan.stop();
});
