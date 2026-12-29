/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The types of chords.js (APK.audio AUDIO.GuitarChordTab, MIT): only what the GUITAR module uses.
 *
 * Why: chords.js is JavaScript. TypeScript needs these declarations. Used by: SUB MODULE - CM-4.WBSps.ca/web/CM-4.ts.
 */
/** The fret of each string, or null (not played). */
export type Frets = (number | null)[];
/** A parsed chord: its name, root, bass and tones. */
export interface GuitarChord { name: string; root: string; rootPc: number; bassPc: number; flats: boolean; tones: { pc: number; deg: string; iv: number }[] }
/** One way to play a chord on the guitar. */
export interface Voicing { frets: Frets; score: number; fingers: number; barre: unknown; position: number }
/** The MIDI notes of the open strings. */
export const TUNING: number[];
/** The names of the strings. */
export const STRING_NAMES: string[];
/** Gives the chord of a name such as 'Am7', or null. */
export function parseChord(text: string): GuitarChord | null;
/** Gives the voicings of a chord, the best first. */
export function voicings(chord: GuitarChord, bassPc?: number, opts?: { maxFret?: number; span?: number; limit?: number }): Voicing[];
/** Gives the first fret of the chord box for these frets. */
export function windowStart(frets: Frets, rows?: number): number;
