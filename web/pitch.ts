/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The pitch detector of the guitar tuner. First ported from APK.audio WEB.Frontend-Assets/SRC/FrontEnd/shared/pitch-detect.js (MIT).
 * The peak is now picked from the normalized autocorrelation, after the McLeod pitch method.
 *
 * Why: one pitch by autocorrelation is a different job from the song analysis. Used by: glide.ts (it re-exports it).
 */

/** The lowest and the highest pitch, in Hz. Why: the guitar's range. */
const HZ_MIN = 60, HZ_MAX = 1400;
/** The least likeness of one period to the next (1 = the same, 0 = noise) that is a pitch. Why: noise must give no reading, not a guess. */
const CLEAR = 0.7;
/** A peak this near to the highest peak is as good as it. Why: two or three periods match as well as one, and the first is the pitch. */
const NEAR = 0.9;

/**
 * Gives one pitch in Hz, or −1 (too quiet, or no clear pitch). Why: CM-4 tunes a guitar.
 *
 * The likeness of the sound to itself, `lag` samples later: 2·Σ x·y / Σ (x² + y²). It is never more than 1, and it is 1 at
 * lag 0. (The sum divided by its count alone can be larger at lag 1 than at lag 0. The search then stopped in the peak at
 * lag 0 and read kHz, and it took two or three periods for one.) The search starts after the first fall below 0, so the
 * peak at lag 0 is never the answer, and it takes the first peak that is near the highest one.
 */
export function autoCorrelate(buf: Float32Array, rate: number): number {
  const n = buf.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += buf[i]!;
  mean /= n;
  const x = new Float32Array(n); // Without DC: an offset alone looks like a period of any length.
  let power = 0;
  for (let i = 0; i < n; i++) { x[i] = buf[i]! - mean; power += x[i]! * x[i]!; }
  if (Math.sqrt(power / n) < 0.01) return -1;
  const maxLag = Math.min(n >> 1, Math.ceil(rate / HZ_MIN)), minLag = Math.floor(rate / HZ_MAX);
  const like = new Float64Array(maxLag + 2);
  let both = 2 * power; // Σ (x² + y²) over the samples that overlap.
  for (let lag = 0; lag < like.length; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += x[i]! * x[i + lag]!;
    like[lag] = both > 0 ? (2 * sum) / both : 0;
    both -= x[lag]! * x[lag]! + x[n - 1 - lag]! * x[n - 1 - lag]!;
  }
  let from = 0;
  while (from <= maxLag && like[from]! > 0) from++;
  const peaks: number[] = [];
  let top = 0;
  for (let lag = Math.max(from, minLag, 1); lag <= maxLag; lag++) {
    if (like[lag]! < CLEAR || like[lag]! < like[lag - 1]! || like[lag]! <= like[lag + 1]!) continue;
    peaks.push(lag);
    top = Math.max(top, like[lag]!);
  }
  const first = peaks.find((lag) => like[lag]! >= NEAR * top);
  if (!first) return -1;
  // Noise puts small peaks on the side of the wide one: take the highest lag near the first.
  let at = first;
  for (let lag = first; lag <= Math.min(maxLag, first * 1.2); lag++) if (like[lag]! > like[at]!) at = lag;
  // The top of the parabola that fits the points round the peak best. Why: three points alone follow the noise.
  const half = Math.max(1, Math.min(Math.round(at / 24), maxLag + 1 - at));
  let n2 = 0, n4 = 0, y0 = 0, y1 = 0, y2 = 0;
  for (let k = -half; k <= half; k++) { const y = like[at + k]!; n2 += k * k; n4 += k ** 4; y0 += y; y1 += k * y; y2 += k * k * y; }
  const count = 2 * half + 1, bend = (count * y2 - n2 * y0) / (count * n4 - n2 * n2);
  return rate / (at + (bend < 0 ? Math.max(-half, Math.min(half, -y1 / n2 / (2 * bend))) : 0));
}
