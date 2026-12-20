/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The radix-2 FFT (Fast Fourier Transform) of the SCANALYZERS engine. Ported from APK.audio AUDIO.PitchClass-SongAnalyzer/src/fftEngine.ts (MIT).
 *
 * Why: the FFT is a math job, separate from the song analysis. Used by: glide.ts (it re-exports it), engine.ts.
 */

/** A radix-2 FFT in place, with its tables made once for the transform length. Why: the engine runs an FFT 10 times each second. */
export class Fft {
  readonly length: number;
  private bitReversed: Uint32Array;
  private cosine: Float64Array;
  private sine: Float64Array;
  constructor(length: number) {
    this.length = length;
    const levels = Math.round(Math.log2(length));
    this.bitReversed = new Uint32Array(length);
    for (let index = 0; index < length; index++) {
      let remainingBits = index, reversed = 0;
      for (let level = 0; level < levels; level++) { reversed = (reversed << 1) | (remainingBits & 1); remainingBits >>= 1; }
      this.bitReversed[index] = reversed >>> 0;
    }
    this.cosine = new Float64Array(length >> 1);
    this.sine = new Float64Array(length >> 1);
    for (let twiddleIndex = 0; twiddleIndex < length >> 1; twiddleIndex++) {
      this.cosine[twiddleIndex] = Math.cos((2 * Math.PI * twiddleIndex) / length);
      this.sine[twiddleIndex] = Math.sin((2 * Math.PI * twiddleIndex) / length);
    }
  }
  /** Transforms the real and the imaginary parts in place (both of the transform length). */
  transform(real: Float64Array, imaginary: Float64Array): void {
    const length = this.length, bitReversed = this.bitReversed, cosine = this.cosine, sine = this.sine;
    for (let index = 0; index < length; index++) {
      const swapIndex = bitReversed[index]!;
      if (swapIndex > index) {
        let held = real[index]!; real[index] = real[swapIndex]!; real[swapIndex] = held;
        held = imaginary[index]!; imaginary[index] = imaginary[swapIndex]!; imaginary[swapIndex] = held;
      }
    }
    for (let size = 2; size <= length; size <<= 1) {
      const half = size >> 1, step = length / size;
      for (let blockStart = 0; blockStart < length; blockStart += size) {
        for (let upper = blockStart, twiddleIndex = 0; upper < blockStart + half; upper++, twiddleIndex += step) {
          const lower = upper + half, cosineValue = cosine[twiddleIndex]!, sineValue = sine[twiddleIndex]!;
          const realProduct = real[lower]! * cosineValue + imaginary[lower]! * sineValue, imaginaryProduct = -real[lower]! * sineValue + imaginary[lower]! * cosineValue;
          real[lower] = real[upper]! - realProduct; imaginary[lower] = imaginary[upper]! - imaginaryProduct;
          real[upper] = real[upper]! + realProduct; imaginary[upper] = imaginary[upper]! + imaginaryProduct;
        }
      }
    }
  }
}
