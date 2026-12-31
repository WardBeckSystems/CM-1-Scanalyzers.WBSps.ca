/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The Web Worker of SCANALYZERS: the analysis off the page's thread. Blocks come in, and each 0.1 second window (with the
 * key, the tempo and the beat) goes out.
 *
 * Why: the FFTs (Fast Fourier Transforms) of the engine must not slow the page. Used by: scan.ts (new Worker).
 */
import { ScanEngine } from './engine';

/** The engine of this worker. */
const engine = new ScanEngine();
engine.onChange(() => {
  const analysisWindow = engine.history[engine.history.length - 1];
  (self as unknown as Worker).postMessage({ analysisWindow, key: engine.key, bpm: engine.bpm, beatInBar: engine.beatInBar });
  engine.history.length = 0; // The page keeps the history (scan.ts). The worker keeps no second copy.
});
engine.onDisplay((displaySpectrum, displayBassSpectrum, displaySeconds) => (self as unknown as Worker).postMessage({ displaySpectrum, displayBassSpectrum, displaySeconds }, [displaySpectrum.buffer, displayBassSpectrum.buffer]));
self.onmessage = (message: MessageEvent<{ samples?: Float32Array; rate?: number; displayWanted?: boolean; forgetSamples?: boolean }>) => {
  const { samples, rate, displayWanted, forgetSamples } = message.data;
  if (forgetSamples) engine.forgetSamples();
  if (displayWanted !== undefined) engine.displayWanted = displayWanted;
  if (samples) engine.push(samples, samples, rate!);
};
