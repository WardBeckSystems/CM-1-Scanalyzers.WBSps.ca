/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The drawing kit that the SCANALYZERS modules share: the red dot-matrix screen, the zoom, the canvas in the theme's
 * meter face, and the logarithmic frequency axis.
 *
 * Why: CM-1 … CM-7 draw the same way. Used by: index.ts and each CM-n.ts.
 */
import { renderDotMatrix } from '../../src/views/xtm/lib/dot-matrix';
import { LOWEST_FREQUENCY, HIGHEST_FREQUENCY } from './engine';
import { MIDI_LOWEST, MIDI_HIGHEST } from './glide';

/** The colours of a lit and an unlit dot of the red screen. */
const DOT_MATRIX_ON = '#ff3b2f', DOT_MATRIX_OFF = 'rgba(255, 59, 47, 0.08)';
/** Gives the SVG (Scalable Vector Graphics) of a red dot-matrix screen with `columns` characters. Why: each module's screen. */
export const dotMatrix = (text: string, columns = text.length): string => {
  const shown = text.slice(0, columns).padEnd(columns);
  return `<svg viewBox="-0.8 -0.8 ${(columns * 6.2 - 1.2 + 1.6).toFixed(1)} 7.6" preserveAspectRatio="xMidYMid meet">${renderDotMatrix(shown, 0, 0, 1, DOT_MATRIX_ON, DOT_MATRIX_OFF)}</svg>`;
};
/** Gives the text in capitals with # and b, not ♯ and ♭. Why: the dot-matrix font has no ♯ or ♭. */
export const ascii = (text: string) => text.replace(/♯/g, '#').replace(/♭/g, 'b').toUpperCase();

/** The start zoom: pixels for each window (0.1 seconds), the NOTES keys that show, the GUITAR cents on each side. Why: a double click goes back to it. */
export const ZOOM_START = { row: 2, lowestNote: MIDI_LOWEST - 0.5, highestNote: MIDI_HIGHEST + 0.5, cents: 50 };
/** The current zoom. Why: the wheel and the pinch change it, and each module draws with it. */
export const zoom = { ...ZOOM_START };
/** Keeps the value in lowest … highest. */
export const clamp = (value: number, lowest: number, highest: number) => Math.max(lowest, Math.min(highest, value));

/** A sized canvas and the theme's meter-face colours (--sz-*, css/themes/<theme>.css): the lettering, the traces, the red, in tune, the grid. */
export interface Surface { context: CanvasRenderingContext2D; width: number; height: number; ink: string; mark: string; mark2: string; red: string; ok: string; dim: string }
/** Gives a CSS (Cascading Style Sheets) custom property, or the fallback. */
const themeToken = (style: CSSStyleDeclaration, propertyName: string, fallback: string) => style.getPropertyValue(propertyName).trim() || fallback;
/** Sizes the canvas to the device's pixels, draws in CSS pixels, clears it, and gives it with the theme's colours; null while it has no size. Why: each module draws with it. */
export function sized(canvas: HTMLCanvasElement): Surface | null {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return null;
  const pixelRatio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * pixelRatio) || canvas.height !== Math.round(height * pixelRatio)) {
    canvas.width = Math.round(width * pixelRatio); canvas.height = Math.round(height * pixelRatio);
  }
  const context = canvas.getContext('2d')!;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  const style = getComputedStyle(canvas);
  return { context, width, height, ink: themeToken(style, '--sz-label', '#141008'), mark: themeToken(style, '--sz-ink', '#141008'), mark2: themeToken(style, '--sz-ink2', '#991b1b'),
    red: themeToken(style, '--sz-red', '#c1121f'), ok: themeToken(style, '--sz-ok', '#15803d'), dim: themeToken(style, '--sz-grid', 'rgba(20, 16, 8, 0.28)') };
}

/** The font of the labels. Why: all modules use one label font. */
export const LABEL = '600 9px ui-monospace, monospace';

// CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY: the Scanalyzer's Examiner layers (spectrum, waterfall frequency, 3D (three-dimensional)
// spectrum) and its song assay, live. The frequency is across on a logarithmic scale, `LOWEST_FREQUENCY` … `HIGHEST_FREQUENCY`, as the Scanalyzer draws it.

/** The logarithmic span of the frequency axis. */
const LOG_SPAN = Math.log(HIGHEST_FREQUENCY / LOWEST_FREQUENCY);
/** Gives the horizontal position (0 … 1) of a frequency in hertz. Why: the frequency axis is logarithmic. */
export const frequencyPosition = (hertz: number) => Math.log(hertz / LOWEST_FREQUENCY) / LOG_SPAN;

/** Draws a line and the name at the A of each octave (A1 55 hertz … A9), the Scanalyzer's axis marks. Why: the spectrum and the waterfall need a frequency scale. */
export function octaveMarks(surface: Surface, top: number, bottom: number, labels = true): void {
  const { context, width } = surface;
  context.font = LABEL; context.textAlign = 'center';
  for (let octave = 1, hertz = 55; hertz <= HIGHEST_FREQUENCY; octave++, hertz *= 2) {
    const horizontal = frequencyPosition(hertz) * width;
    context.fillStyle = surface.dim; context.fillRect(Math.round(horizontal), top, 1, bottom - top);
    if (labels) { context.fillStyle = surface.ink; context.fillText(`A${octave}`, horizontal, bottom + 9); }
  }
}
