/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The drawing kit that the SCANALYZERS modules share: the red dot-matrix screen, the zoom, the canvas in the theme's
 * meter face, and the log frequency axis.
 *
 * Why: CM-1 … CM-7 draw the same way. Used by: index.ts and each CM-n.ts.
 */
import { renderDotMatrix } from '../../src/views/xtm/lib/dot-matrix';
import { LOWEST_FREQUENCY, HIGHEST_FREQUENCY } from './engine';
import { MIDI_LOWEST, MIDI_HIGHEST } from './glide';

/** The colours of a lit and an unlit dot of the red screen. */
const DM_ON = '#ff3b2f', DM_OFF = 'rgba(255, 59, 47, 0.08)';
/** Gives the SVG of a red dot-matrix screen with `cols` characters. Why: each module's screen. */
export const dotMatrix = (text: string, cols = text.length): string => {
  const t = text.slice(0, cols).padEnd(cols);
  return `<svg viewBox="-0.8 -0.8 ${(cols * 6.2 - 1.2 + 1.6).toFixed(1)} 7.6" preserveAspectRatio="xMidYMid meet">${renderDotMatrix(t, 0, 0, 1, DM_ON, DM_OFF)}</svg>`;
};
/** Gives the text in capitals with # and b, not ♯ and ♭. Why: the dot-matrix font has no ♯ or ♭. */
export const ascii = (s: string) => s.replace(/♯/g, '#').replace(/♭/g, 'b').toUpperCase();

/** The start zoom: px for each window (0.1 s), the NOTES keys that show, the GUITAR cents on each side. Why: a double click goes back to it. */
export const Z0 = { row: 2, lo: MIDI_LOWEST - 0.5, hi: MIDI_HIGHEST + 0.5, cents: 50 };
/** The current zoom. Why: the wheel and the pinch change it, and each module draws with it. */
export const Z = { ...Z0 };
/** Keeps v in a … b. */
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A sized canvas and the theme's meter-face colours (--sz-*, css/themes/<theme>.css): the lettering, the traces, the red, in tune, the grid. */
export interface G { ctx: CanvasRenderingContext2D; w: number; h: number; ink: string; mark: string; mark2: string; red: string; ok: string; dim: string }
/** Gives a CSS custom property, or d. */
const tok = (cs: CSSStyleDeclaration, k: string, d: string) => cs.getPropertyValue(k).trim() || d;
/** Sizes the canvas to the device's pixels, draws in CSS pixels, clears it, and gives it with the theme's colours; null while it has no size. Why: each module draws with it. */
export function sized(c: HTMLCanvasElement): G | null {
  const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return null;
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cs = getComputedStyle(c);
  return { ctx, w, h, ink: tok(cs, '--sz-label', '#141008'), mark: tok(cs, '--sz-ink', '#141008'), mark2: tok(cs, '--sz-ink2', '#991b1b'),
    red: tok(cs, '--sz-red', '#c1121f'), ok: tok(cs, '--sz-ok', '#15803d'), dim: tok(cs, '--sz-grid', 'rgba(20, 16, 8, 0.28)') };
}

/** The font of the labels. Why: all modules use one label font. */
export const LABEL = '600 9px ui-monospace, monospace';

// CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY: the Scanalyzer's Examiner layers (spectrum, waterfall freq, 3D
// spectrum) and its song assay, live. The frequency is across on a log scale, `LOWEST_FREQUENCY` … `HIGHEST_FREQUENCY`, as the Scanalyzer draws it.

/** The log span of the frequency axis. */
const LOG_SPAN = Math.log(HIGHEST_FREQUENCY / LOWEST_FREQUENCY);
/** Gives the x position (0 … 1) of a frequency in Hz. Why: the frequency axis is logarithmic. */
export const fx = (hz: number) => Math.log(hz / LOWEST_FREQUENCY) / LOG_SPAN;

/** Draws a line and the name at the A of each octave (A1 55 Hz … A9), the Scanalyzer's axis marks. Why: the spectrum and the waterfall need a frequency scale. */
export function octaveMarks(g: G, top: number, bottom: number, labels = true): void {
  const { ctx, w } = g;
  ctx.font = LABEL; ctx.textAlign = 'center';
  for (let o = 1, hz = 55; hz <= HIGHEST_FREQUENCY; o++, hz *= 2) {
    const x = fx(hz) * w;
    ctx.fillStyle = g.dim; ctx.fillRect(Math.round(x), top, 1, bottom - top);
    if (labels) { ctx.fillStyle = g.ink; ctx.fillText(`A${o}`, x, bottom + 9); }
  }
}
