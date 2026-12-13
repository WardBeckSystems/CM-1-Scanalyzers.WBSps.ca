/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The pitch detector of the guitar tuner. Ported from APK.audio WEB.Frontend-Assets/SRC/FrontEnd/shared/pitch-detect.js (MIT).
 *
 * Why: one pitch by autocorrelation is a different job from the song analysis. Used by: glide.ts (it re-exports it).
 */

/** Gives one pitch in Hz, or −1: autocorrelation with parabolic peak interpolation, with lags in the guitar's range (approx. 60 Hz … 1.4 kHz). Why: CM-4 tunes a guitar. */
export function autoCorrelate(buf: Float32Array, rate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i]! * buf[i]!;
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.01) return -1;
  let r1 = 0, r2 = SIZE - 1;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]!) < 0.2) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]!) < 0.2) { r2 = SIZE - i; break; }
  const s = buf.subarray(r1, r2);
  const L = s.length;
  const maxLag = Math.min(L - 1, Math.ceil(rate / 60));
  if (maxLag < 4) return -1;
  const c = new Float32Array(maxLag + 1);
  for (let tau = 0; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < L - tau; i++) sum += s[i]! * s[i + tau]!;
    c[tau] = sum / (L - tau); // For each sample that overlaps: a sum without the scale prefers short lags (it reads sharp).
  }
  let d = 0;
  while (d < maxLag && c[d]! > c[d + 1]!) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i <= maxLag; i++) if (c[i]! > maxval) { maxval = c[i]!; maxpos = i; }
  if (maxpos <= 0) return -1;
  let T0 = maxpos;
  if (maxpos < maxLag) {
    const y1 = c[maxpos - 1]!, y2 = c[maxpos]!, y3 = c[maxpos + 1]!;
    const a = (y1 + y3 - 2 * y2) / 2, b = (y3 - y1) / 2;
    if (a !== 0) T0 = maxpos - b / (2 * a);
  }
  return rate / T0;
}
