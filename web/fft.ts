/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The radix-2 FFT of the SCANALYZERS engine. Ported from APK.audio AUDIO.PitchClass-SongAnalyzer/src/fftEngine.ts (MIT).
 *
 * Why: the FFT is a math job, separate from the song analysis. Used by: glide.ts (it re-exports it), engine.ts.
 */

/** A radix-2 FFT in place, with its tables made once for the length n. Why: the engine runs an FFT 10 times each second. */
export class Fft {
  readonly n: number;
  private rev: Uint32Array;
  private cos: Float64Array;
  private sin: Float64Array;
  constructor(n: number) {
    this.n = n;
    const levels = Math.round(Math.log2(n));
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let x = i, r = 0;
      for (let j = 0; j < levels; j++) { r = (r << 1) | (x & 1); x >>= 1; }
      this.rev[i] = r >>> 0;
    }
    this.cos = new Float64Array(n >> 1);
    this.sin = new Float64Array(n >> 1);
    for (let k = 0; k < n >> 1; k++) { this.cos[k] = Math.cos((2 * Math.PI * k) / n); this.sin[k] = Math.sin((2 * Math.PI * k) / n); }
  }
  /** Transforms re and im in place (both of length n). */
  transform(re: Float64Array, im: Float64Array): void {
    const n = this.n, rev = this.rev, co = this.cos, si = this.sin;
    for (let i = 0; i < n; i++) {
      const j = rev[i]!;
      if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half, c = co[k]!, s = si[k]!;
          const tre = re[l]! * c + im[l]! * s, tim = -re[l]! * s + im[l]! * c;
          re[l] = re[j]! - tre; im[l] = im[j]! - tim; re[j] = re[j]! + tre; im[j] = im[j]! + tim;
        }
      }
    }
  }
}
