/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
// The song analysis without the page: two seconds of a C major chord. It runs in a page, a worker or a test.
import { ScanEngine } from '../web/engine';

const engine = new ScanEngine();
const chord = [261.63, 329.63, 392.0]; // C, E, G in hertz
for (let at = 0; at < 96000; at += 1024) {
  const block = Float32Array.from({ length: 1024 }, (_, sampleIndex) =>
    chord.reduce((sum, hertz) => sum + 0.1 * Math.sin((2 * Math.PI * hertz * (at + sampleIndex)) / 48000), 0));
  engine.push(block, block, 48000); // left, right, the sample rate
}
const now = engine.history.at(-1); // a window each 0.1 seconds: voices, chord, beat, pitch, spectrum …
console.log(engine.chord, now?.peakHertz, 'hertz', now?.crest, 'decibels crest');
