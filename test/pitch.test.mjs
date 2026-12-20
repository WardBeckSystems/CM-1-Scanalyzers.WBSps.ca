// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
// The pitch detector of the CM-4 tuner. Run: node --test test/pitch.test.mjs (Node 22.18 or later: it reads the .ts file itself).
// PITCH=<file> tests another version of it, for example an old one, to see that the test finds its faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { autoCorrelate } = await import(process.env.PITCH ? pathToFileURL(resolve(process.env.PITCH)).href : '../web/pitch.ts');

const WINDOW_LENGTH = 4096; // the window that engine.ts gives it
const STRINGS = { E2: 40, A2: 45, D3: 50, G3: 55, B3: 59, E4: 64 };
const DETUNE = [-50, -25, -5, 0, 5, 25, 50];
/** The levels of the partials 1, 2, 3 …: a pure tone, a plucked string, and a string whose second partial is the loudest. */
const SOUNDS = { pure: [1], plucked: [1, 0.6, 0.4, 0.25, 0.15], 'weak fundamental': [0.5, 1, 0.5, 0.3] };

/** A noise that is the same on each run. */
function noise(seed) { let state = seed; return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 2 ** 31 - 1; }; }
/** One window: `hertz` with its partials at the root mean square level `rms`, its phase, and white noise `signalToNoise` decibels below it. */
function tone(hertz, partials, rate, phase, { rms = 0.1, signalToNoise = Infinity, offset = 0, seed = 1 } = {}) {
  const random = noise(seed), toneScale = rms / Math.hypot(...partials.map((level) => level / Math.SQRT2)), noiseScale = rms * 10 ** (-signalToNoise / 20) * Math.sqrt(3);
  return Float32Array.from({ length: WINDOW_LENGTH }, (_, sampleIndex) => offset + (noiseScale ? noiseScale * random() : 0)
    + toneScale * partials.reduce((sum, level, partialIndex) => sum + level * Math.sin((partialIndex + 1) * (2 * Math.PI * hertz * sampleIndex / rate + phase) + partialIndex * partialIndex), 0));
}
/** The errors in cents over the strings, the detunings, the sounds, the rates and 8 phases. */
function errors(options = {}) {
  const out = [];
  for (const [name, midi] of Object.entries(STRINGS)) for (const cents of DETUNE) for (const [sound, partials] of Object.entries(SOUNDS))
    for (const rate of [44100, 48000]) for (let phaseIndex = 0; phaseIndex < 8; phaseIndex++) {
      const hertz = 440 * 2 ** ((midi - 69 + cents / 100) / 12), got = autoCorrelate(tone(hertz, partials, rate, (phaseIndex * Math.PI) / 4, { ...options, seed: 7 + out.length }), rate);
      out.push({ what: `${name} ${cents} ${sound} ${rate} phase ${phaseIndex}`, string: name, error: got > 0 ? 1200 * Math.log2(got / hertz) : NaN });
    }
  return out;
}
/** Every reading is within `most` cents; says the largest error of each string. */
function within(testContext, list, most) {
  for (const stringName of Object.keys(STRINGS)) {
    const sizes = list.filter((reading) => reading.string === stringName).map((reading) => Math.abs(reading.error));
    testContext.diagnostic(`${stringName}: largest error ${Math.max(...sizes).toFixed(2)} cents, mean ${(sizes.reduce((sum, size) => sum + size, 0) / sizes.length).toFixed(2)}`);
  }
  const bad = list.filter((reading) => !(Math.abs(reading.error) <= most));
  assert.equal(bad.length, 0, `${bad.length} of ${list.length} wrong, for example ${bad.slice(0, 3).map((reading) => `${reading.what}: ${reading.error.toFixed(1)} cents`).join('; ')}`);
}

test('six strings, 50 cents flat to 50 cents sharp, three sounds: within 2 cents', (testContext) => within(testContext, errors(), 2));
test('the same with noise 30 decibels down: within 3 cents', (testContext) => within(testContext, errors({ signalToNoise: 30 }), 3));
test('the same with noise 20 decibels down: within 5 cents', (testContext) => within(testContext, errors({ signalToNoise: 20 }), 5));
test('the same, loud, quiet and with a direct current offset: within 2 cents', (testContext) => { within(testContext, errors({ rms: 0.4 }), 2); within(testContext, errors({ rms: 0.012 }), 2); within(testContext, errors({ offset: 0.3 }), 2); });
test('no reading of silence, a direct current offset, a tone too quiet, or noise alone', () => {
  assert.equal(autoCorrelate(new Float32Array(WINDOW_LENGTH), 48000), -1);
  assert.equal(autoCorrelate(new Float32Array(WINDOW_LENGTH).fill(0.5), 48000), -1);
  assert.equal(autoCorrelate(tone(110, [1], 48000, 0, { rms: 0.003 }), 48000), -1);
  for (let seed = 1; seed <= 200; seed++) { const random = noise(seed * 7919); assert.equal(autoCorrelate(Float32Array.from({ length: WINDOW_LENGTH }, () => 0.3 * random()), 48000), -1, `noise ${seed}`); }
});
