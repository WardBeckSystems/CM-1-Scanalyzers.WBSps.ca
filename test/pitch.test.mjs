// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
// The pitch detector of the CM-4 tuner. Run: node --test test/pitch.test.mjs (Node 22.18 or later: it reads the .ts file itself).
// PITCH=<file> tests another version of it, e.g. an old one, to see that the test finds its faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { autoCorrelate } = await import(process.env.PITCH ? pathToFileURL(resolve(process.env.PITCH)).href : '../web/pitch.ts');

const N = 4096; // the window that engine.ts gives it
const STRINGS = { E2: 40, A2: 45, D3: 50, G3: 55, B3: 59, E4: 64 };
const DETUNE = [-50, -25, -5, 0, 5, 25, 50];
/** The levels of the partials 1, 2, 3 …: a pure tone, a plucked string, and a string whose second partial is the loudest. */
const SOUNDS = { pure: [1], plucked: [1, 0.6, 0.4, 0.25, 0.15], 'weak fundamental': [0.5, 1, 0.5, 0.3] };

/** A noise that is the same on each run. */
function noise(seed) { let s = seed; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 2 ** 31 - 1; }; }
/** One window: `hz` with its partials at RMS `rms`, its phase, and white noise `snr` dB below it. */
function tone(hz, partials, rate, phase, { rms = 0.1, snr = Infinity, dc = 0, seed = 1 } = {}) {
  const r = noise(seed), k = rms / Math.hypot(...partials.map((a) => a / Math.SQRT2)), nk = rms * 10 ** (-snr / 20) * Math.sqrt(3);
  return Float32Array.from({ length: N }, (_, i) => dc + (nk ? nk * r() : 0)
    + k * partials.reduce((y, a, p) => y + a * Math.sin((p + 1) * (2 * Math.PI * hz * i / rate + phase) + p * p), 0));
}
/** The errors in cents over the strings, the detunings, the sounds, the rates and 8 phases. */
function errors(opt = {}) {
  const out = [];
  for (const [name, midi] of Object.entries(STRINGS)) for (const cents of DETUNE) for (const [sound, partials] of Object.entries(SOUNDS))
    for (const rate of [44100, 48000]) for (let p = 0; p < 8; p++) {
      const hz = 440 * 2 ** ((midi - 69 + cents / 100) / 12), got = autoCorrelate(tone(hz, partials, rate, (p * Math.PI) / 4, { ...opt, seed: 7 + out.length }), rate);
      out.push({ what: `${name} ${cents} ${sound} ${rate} phase ${p}`, string: name, err: got > 0 ? 1200 * Math.log2(got / hz) : NaN });
    }
  return out;
}
/** Every reading is within `max` cents; says the largest error of each string. */
function within(t, list, max) {
  for (const s of Object.keys(STRINGS)) {
    const e = list.filter((x) => x.string === s).map((x) => Math.abs(x.err));
    t.diagnostic(`${s}: largest error ${Math.max(...e).toFixed(2)} cents, mean ${(e.reduce((a, b) => a + b, 0) / e.length).toFixed(2)}`);
  }
  const bad = list.filter((x) => !(Math.abs(x.err) <= max));
  assert.equal(bad.length, 0, `${bad.length} of ${list.length} wrong, e.g. ${bad.slice(0, 3).map((x) => `${x.what}: ${x.err.toFixed(1)} cents`).join('; ')}`);
}

test('six strings, 50 cents flat to 50 cents sharp, three sounds: within 2 cents', (t) => within(t, errors(), 2));
test('the same with noise 30 dB down: within 3 cents', (t) => within(t, errors({ snr: 30 }), 3));
test('the same with noise 20 dB down: within 5 cents', (t) => within(t, errors({ snr: 20 }), 5));
test('the same, loud, quiet and with a DC offset: within 2 cents', (t) => { within(t, errors({ rms: 0.4 }), 2); within(t, errors({ rms: 0.012 }), 2); within(t, errors({ dc: 0.3 }), 2); });
test('no reading of silence, DC, a tone too quiet, or noise alone', () => {
  assert.equal(autoCorrelate(new Float32Array(N), 48000), -1);
  assert.equal(autoCorrelate(new Float32Array(N).fill(0.5), 48000), -1);
  assert.equal(autoCorrelate(tone(110, [1], 48000, 0, { rms: 0.003 }), 48000), -1);
  for (let seed = 1; seed <= 200; seed++) { const r = noise(seed * 7919); assert.equal(autoCorrelate(Float32Array.from({ length: N }, () => 0.3 * r()), 48000), -1, `noise ${seed}`); }
});
