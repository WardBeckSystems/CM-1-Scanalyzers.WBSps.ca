/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The pitch detector of the guitar tuner. First ported from APK.audio WEB.Frontend-Assets/SRC/FrontEnd/shared/pitch-detect.js (MIT).
 * The peak is now picked from the normalized autocorrelation, after the McLeod pitch method.
 *
 * Why: one pitch by autocorrelation is a different job from the song analysis. Used by: glide.ts (it re-exports it).
 */

/** The lowest and the highest pitch, in hertz. Why: the guitar's range. */
const LOWEST_HERTZ = 60, HIGHEST_HERTZ = 1400;
/** The least likeness of one period to the next (1 = the same, 0 = noise) that is a pitch. Why: noise must give no reading, not a guess. */
const CLEAR = 0.7;
/** A peak this near to the highest peak is as good as it. Why: two or three periods match as well as one, and the first is the pitch. */
const NEAR = 0.9;

/**
 * Gives one pitch in hertz, or −1 (too quiet, or no clear pitch). Why: CM-4 tunes a guitar.
 *
 * The likeness of the sound to itself, `lag` samples later: 2·Σ x·y / Σ (x² + y²). It is never more than 1, and it is 1 at
 * lag 0. (The sum divided by its count alone can be larger at lag 1 than at lag 0. The search then stopped in the peak at
 * lag 0 and read kilohertz, and it took two or three periods for one.) The search starts after the first fall below 0, so the
 * peak at lag 0 is never the answer, and it takes the first peak that is near the highest one.
 */
export function autoCorrelate(samples: Float32Array, rate: number): number {
  const sampleCount = samples.length;
  let mean = 0;
  for (let index = 0; index < sampleCount; index++) mean += samples[index]!;
  mean /= sampleCount;
  const centred = new Float32Array(sampleCount); // Without the DC (direct current) offset: an offset alone looks like a period of any length.
  let power = 0;
  for (let index = 0; index < sampleCount; index++) { centred[index] = samples[index]! - mean; power += centred[index]! * centred[index]!; }
  if (Math.sqrt(power / sampleCount) < 0.01) return -1;
  const longestLag = Math.min(sampleCount >> 1, Math.ceil(rate / LOWEST_HERTZ)), shortestLag = Math.floor(rate / HIGHEST_HERTZ);
  const like = new Float64Array(longestLag + 2);
  let both = 2 * power; // Σ (x² + y²) over the samples that overlap.
  for (let lag = 0; lag < like.length; lag++) {
    let sum = 0;
    for (let index = 0; index < sampleCount - lag; index++) sum += centred[index]! * centred[index + lag]!;
    like[lag] = both > 0 ? (2 * sum) / both : 0;
    both -= centred[lag]! * centred[lag]! + centred[sampleCount - 1 - lag]! * centred[sampleCount - 1 - lag]!;
  }
  let from = 0;
  while (from <= longestLag && like[from]! > 0) from++;
  const peaks: number[] = [];
  let top = 0;
  for (let lag = Math.max(from, shortestLag, 1); lag <= longestLag; lag++) {
    if (like[lag]! < CLEAR || like[lag]! < like[lag - 1]! || like[lag]! <= like[lag + 1]!) continue;
    peaks.push(lag);
    top = Math.max(top, like[lag]!);
  }
  const first = peaks.find((lag) => like[lag]! >= NEAR * top);
  if (!first) return -1;
  // Noise puts small peaks on the side of the wide one: take the highest lag near the first.
  let at = first;
  for (let lag = first; lag <= Math.min(longestLag, first * 1.2); lag++) if (like[lag]! > like[at]!) at = lag;
  // The top of the parabola that fits the points round the peak best. Why: three points alone follow the noise.
  const half = Math.max(1, Math.min(Math.round(at / 24), longestLag + 1 - at));
  let offsetSquaredSum = 0, offsetFourthSum = 0, likenessSum = 0, offsetLikenessSum = 0, offsetSquaredLikenessSum = 0;
  for (let offset = -half; offset <= half; offset++) {
    const likeness = like[at + offset]!;
    offsetSquaredSum += offset * offset; offsetFourthSum += offset ** 4; likenessSum += likeness;
    offsetLikenessSum += offset * likeness; offsetSquaredLikenessSum += offset * offset * likeness;
  }
  const count = 2 * half + 1, bend = (count * offsetSquaredLikenessSum - offsetSquaredSum * likenessSum) / (count * offsetFourthSum - offsetSquaredSum * offsetSquaredSum);
  return rate / (at + (bend < 0 ? Math.max(-half, Math.min(half, -offsetLikenessSum / offsetSquaredSum / (2 * bend))) : 0));
}
