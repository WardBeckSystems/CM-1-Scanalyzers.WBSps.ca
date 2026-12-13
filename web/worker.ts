/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The Web Worker of SCANALYZERS: the analysis off the page's thread. Blocks come in, and each 0.1 s window (with the
 * key, the tempo and the beat) goes out.
 *
 * Why: the FFTs of the engine must not slow the page. Used by: scan.ts (new Worker).
 */
import { ScanEngine } from './engine';

/** The engine of this worker. */
const e = new ScanEngine();
e.onChange(() => {
  const win = e.history[e.history.length - 1];
  (self as unknown as Worker).postMessage({ win, key: e.key, bpm: e.bpm, beatInBar: e.beatInBar });
  e.history.length = 0; // The page keeps the history (scan.ts). The worker keeps no second copy.
});
self.onmessage = (m: MessageEvent<{ x: Float32Array; rate: number }>) => e.push(m.data.x, m.data.x, m.data.rate);
