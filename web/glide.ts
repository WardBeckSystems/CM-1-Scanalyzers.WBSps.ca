/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The Scanalyzer's song analysis for a live input: the notes, the chords, the voices, the key and the tempo.
 *
 * Ported from APK.audio (MIT, Anthony Kuzub):
 * - SCANALYZER.Like.audio Web_Front/src/components/SongTab/songGlide.ts: the chords and the voices (Song Glide).
 * - SCANALYZER.Like.audio Web_Front/src/components/SongTab/songAssay.ts: the key (Krumhansl-Schmuckler), the tempo.
 * The FFT (Fast Fourier Transform) is in fft.ts, and the pitch detector of the tuner is in pitch.ts.
 * Why: pure functions, no DOM (Document Object Model). engine.ts gives them one window at a time. Used by: engine.ts, index.ts, kit.ts, CM-*.
 */

// The FFT and the pitch detector moved to fft.ts and pitch.ts. engine.ts imports them from here.
export { Fft } from './fft';
export { autoCorrelate } from './pitch';

/** The names of the 12 pitch classes from C, with ♯ and ♭. Why: the chords and the notes use them. */
export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** The lowest MIDI (Musical Instrument Digital Interface) note of the analysis (E1). Why: the low string of a bass. */
export const MIDI_LOWEST = 28;
/** The highest MIDI note of the analysis (E7). */
export const MIDI_HIGHEST = 100;
/** The number of MIDI notes in the analysis. Why: the energy array has one bin for each note. */
export const NOTE_BIN_COUNT = MIDI_HIGHEST - MIDI_LOWEST + 1;
/** The number of voice lines. Why: Song Glide shows at most five voices. */
export const VOICES = 5;

/** Gives the name of a MIDI note, for example 'E2'. Why: the screens and the keyboard show note names. */
export function noteName(midi: number): string {
  const roundedNote = Math.round(midi);
  return `${NOTE_NAMES[((roundedNote % 12) + 12) % 12]}${Math.floor(roundedNote / 12) - 1}`;
}

// Chords (Song Glide).
/** The chord types: suffix, intervals from the root, and prior weight. Why: detectChord and chordOdds match each type. */
export const CHORD_TYPES: { suffix: string; intervals: number[]; prior: number }[] = [
  { suffix: '', intervals: [0, 4, 7], prior: 1.0 },
  { suffix: 'm', intervals: [0, 3, 7], prior: 1.0 },
  { suffix: '7', intervals: [0, 4, 7, 10], prior: 0.97 },
  { suffix: 'maj7', intervals: [0, 4, 7, 11], prior: 0.97 },
  { suffix: 'm7', intervals: [0, 3, 7, 10], prior: 0.97 },
  { suffix: 'm9', intervals: [0, 3, 7, 10, 2], prior: 0.94 },
  { suffix: '9', intervals: [0, 4, 7, 10, 2], prior: 0.94 },
  { suffix: '7(♭9)', intervals: [0, 4, 7, 10, 1], prior: 0.93 },
  { suffix: 'dim', intervals: [0, 3, 6], prior: 0.95 },
  { suffix: 'sus4', intervals: [0, 5, 7], prior: 0.95 },
  { suffix: 'sus2', intervals: [0, 2, 7], prior: 0.95 },
];

/** A detected chord: the root pitch class, the suffix and the match score. */
export interface Chord { root: number; suffix: string; score: number }

/** Gives the best chord for a 12-bin chroma (C = 0), or null when no chord matches. Why: CM-1 shows the chord now. */
export function detectChord(chroma: ArrayLike<number>): Chord | null {
  let magnitude = 0;
  for (let pitchClass = 0; pitchClass < 12; pitchClass++) magnitude += chroma[pitchClass]! * chroma[pitchClass]!;
  if (!(magnitude > 0)) return null;
  magnitude = Math.sqrt(magnitude);
  let best: Chord | null = null;
  for (let root = 0; root < 12; root++) {
    for (const chordType of CHORD_TYPES) {
      let dot = 0;
      for (const interval of chordType.intervals) dot += chroma[(root + interval) % 12]!;
      const score = (dot / (magnitude * Math.sqrt(chordType.intervals.length))) * chordType.prior;
      if (!best || score > best.score) best = { root, suffix: chordType.suffix, score };
    }
  }
  return best && best.score > 0.45 ? best : null;
}

/**
 * Gives the most likely chords (chordCount of them) for a chroma, with their probabilities (a softmax of the match scores).
 *
 * Why: SLOW on CM-1 shows the likeliest three. A clear chord gets a high value, and an unclear chord spreads out.
 */
export function chordOdds(chroma: ArrayLike<number>, chordCount = 3): { name: string; probability: number }[] {
  let magnitude = 0;
  for (let pitchClass = 0; pitchClass < 12; pitchClass++) magnitude += chroma[pitchClass]! * chroma[pitchClass]!;
  if (!(magnitude > 0)) return [];
  magnitude = Math.sqrt(magnitude);
  const all: { name: string; score: number }[] = [];
  for (let root = 0; root < 12; root++) for (const chordType of CHORD_TYPES) {
    let dot = 0;
    for (const interval of chordType.intervals) dot += chroma[(root + interval) % 12]!;
    all.push({ name: NOTE_NAMES[root] + chordType.suffix, score: (dot / (magnitude * Math.sqrt(chordType.intervals.length))) * chordType.prior });
  }
  const TEMPERATURE = 0.035, topScore = Math.max(...all.map((candidate) => candidate.score));
  let sum = 0;
  for (const candidate of all) sum += Math.exp((candidate.score - topScore) / TEMPERATURE);
  return all.sort((first, second) => second.score - first.score).slice(0, chordCount).filter((candidate) => candidate.score > 0.45)
    .map((candidate) => ({ name: candidate.name, probability: Math.exp((candidate.score - topScore) / TEMPERATURE) / sum }));
}

/** Gives the name of a chord, for example 'Am7'. Why: the history keeps chords by name. */
export const chordLabel = (chord: { root: number; suffix: string }) => NOTE_NAMES[chord.root] + chord.suffix;

// Voices (Song Glide).
/** Gives the pitches that sound in one window's MIDI magnitudes: greedy peaks, and each pick removes its expected harmonics. Why: CM-2 draws the voices. */
export function pickPitches(energy: Float32Array, mostVoices = VOICES, relativeFloor = 0.03): number[] {
  const remaining = Float32Array.from(energy);
  let top = 0;
  for (let noteIndex = 0; noteIndex < remaining.length; noteIndex++) if (remaining[noteIndex]! > top) top = remaining[noteIndex]!;
  if (!(top > 0)) return [];
  const picks: number[] = [];
  const HARMONIC_OFFSETS = [12, 19, 24, 28, 31];
  const HARMONIC_WEIGHTS = [0.6, 0.45, 0.35, 0.3, 0.25];
  while (picks.length < mostVoices) {
    let bestIndex = -1, bestValue = top * relativeFloor;
    for (let noteIndex = 0; noteIndex < remaining.length; noteIndex++) {
      if (remaining[noteIndex]! > bestValue && (noteIndex === 0 || remaining[noteIndex]! >= remaining[noteIndex - 1]!)
        && (noteIndex === remaining.length - 1 || remaining[noteIndex]! >= remaining[noteIndex + 1]!)) { bestValue = remaining[noteIndex]!; bestIndex = noteIndex; }
    }
    if (bestIndex < 0) break;
    picks.push(MIDI_LOWEST + bestIndex);
    remaining[bestIndex] = 0;
    if (bestIndex > 0) remaining[bestIndex - 1] = Math.max(0, remaining[bestIndex - 1]! - bestValue * 0.8);
    if (bestIndex < remaining.length - 1) remaining[bestIndex + 1] = Math.max(0, remaining[bestIndex + 1]! - bestValue * 0.8);
    HARMONIC_OFFSETS.forEach((harmonicOffset, harmonicIndex) => {
      const harmonicNote = bestIndex + harmonicOffset;
      if (harmonicNote < remaining.length) remaining[harmonicNote] = Math.max(0, remaining[harmonicNote]! - bestValue * HARMONIC_WEIGHTS[harmonicIndex]!);
    });
  }
  return picks.sort((first, second) => first - second);
}

/** Gives the voice line of each sorted pitch: slots that increase, nearest to the last note of each line (Song Glide's bestSubset). Why: a voice stays on its line. */
export function voiceSlots(pitches: number[], lastNotes: number[], voices = VOICES): number[] {
  if (pitches.length >= voices) return pitches.slice(-voices).map((_, slotIndex) => slotIndex);
  let best: number[] = [], bestCost = Infinity;
  const pick: number[] = [];
  const search = (pitchIndex: number, from: number) => {
    if (pitchIndex === pitches.length) {
      let cost = 0;
      for (let pickedIndex = 0; pickedIndex < pitches.length; pickedIndex++) {
        const lastNote = lastNotes[pick[pickedIndex]!]!;
        cost += isNaN(lastNote) ? 6 + Math.abs(pick[pickedIndex]! - (pickedIndex + (voices - pitches.length) / 2)) : Math.abs(lastNote - pitches[pickedIndex]!);
      }
      if (cost < bestCost) { bestCost = cost; best = pick.slice(); }
      return;
    }
    for (let slot = from; slot <= voices - (pitches.length - pitchIndex); slot++) { pick.push(slot); search(pitchIndex + 1, slot + 1); pick.pop(); }
  };
  search(0, 0);
  return best;
}

// Key and tempo (song assay).
/** The Krumhansl-Schmuckler profile of a major key. Why: detectKey correlates the chroma with it. */
const KRUMHANSL_SCHMUCKLER_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
/** The Krumhansl-Schmuckler profile of a minor key. Why: see KRUMHANSL_SCHMUCKLER_MAJOR. */
const KRUMHANSL_SCHMUCKLER_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** A detected key: the pitch class, minor or major, the confidence 0 … 1 and the name. */
export interface Key { pitchClass: number; minor: boolean; confidence: number; name: string }

/** Gives the key that best matches a chroma (Krumhansl-Schmuckler), or null for silence. Why: CM-1 shows the key. */
export function detectKey(chroma: ArrayLike<number>): Key | null {
  let total = 0;
  for (let pitchClass = 0; pitchClass < 12; pitchClass++) total += chroma[pitchClass]!;
  if (!(total > 0)) return null;
  const mean = total / 12;
  let best: { correlation: number; pitchClass: number; minorMode: number } | null = null;
  for (let root = 0; root < 12; root++) {
    for (let minorMode = 0; minorMode < 2; minorMode++) {
      const profile = minorMode ? KRUMHANSL_SCHMUCKLER_MINOR : KRUMHANSL_SCHMUCKLER_MAJOR;
      const profileMean = profile.reduce((sumSoFar, weight) => sumSoFar + weight, 0) / 12;
      let covariance = 0, chromaVariance = 0, profileVariance = 0;
      for (let step = 0; step < 12; step++) {
        const chromaDeviation = chroma[(root + step) % 12]! - mean, profileDeviation = profile[step]! - profileMean;
        covariance += chromaDeviation * profileDeviation; chromaVariance += chromaDeviation * chromaDeviation; profileVariance += profileDeviation * profileDeviation;
      }
      const correlation = chromaVariance > 0 && profileVariance > 0 ? covariance / Math.sqrt(chromaVariance * profileVariance) : 0;
      if (!best || correlation > best.correlation) best = { correlation, pitchClass: root, minorMode };
    }
  }
  if (!best) return null;
  return { pitchClass: best.pitchClass, minor: !!best.minorMode, confidence: Math.max(0, Math.min(1, best.correlation)), name: `${NOTE_NAMES[best.pitchClass]} ${best.minorMode ? 'MIN' : 'MAJ'}` };
}

/** Gives the tempo from the autocorrelation of the onset (flux) envelope, folded into 65 … 185 BPM (beats per minute). Why: CM-3 shows the tempo and the beat. */
export function detectTempo(flux: ArrayLike<number>, frameRate: number): { bpm: number; confidence: number } | null {
  const frameCount = flux.length;
  if (frameCount < 60 || !(frameRate > 0)) return null;
  const prefixSums = new Float64Array(frameCount + 1);
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) prefixSums[frameIndex + 1] = prefixSums[frameIndex]! + flux[frameIndex]!;
  const halfWidth = Math.max(4, Math.round(frameRate * 0.5));
  const envelope = new Float64Array(frameCount);
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    const windowStart = Math.max(0, frameIndex - halfWidth), windowEnd = Math.min(frameCount, frameIndex + halfWidth + 1);
    envelope[frameIndex] = Math.max(0, flux[frameIndex]! - (prefixSums[windowEnd]! - prefixSums[windowStart]!) / (windowEnd - windowStart));
  }
  const shortestLag = Math.max(2, Math.round((frameRate * 60) / 210));
  const longestLag = Math.min(frameCount - 4, Math.round((frameRate * 60) / 55));
  if (longestLag <= shortestLag) return null;
  let best = -1, bestLag = 0, total = 0, lagCount = 0;
  for (let lag = shortestLag; lag <= longestLag; lag++) {
    let sum = 0;
    for (let frameIndex = 0; frameIndex + lag < frameCount; frameIndex++) sum += envelope[frameIndex]! * envelope[frameIndex + lag]!;
    sum /= frameCount - lag;
    total += sum; lagCount++;
    if (sum > best) { best = sum; bestLag = lag; }
  }
  if (bestLag <= 0 || best <= 0) return null;
  let bpm = (60 * frameRate) / bestLag;
  while (bpm < 65) bpm *= 2;
  while (bpm > 185) bpm /= 2;
  const average = lagCount ? total / lagCount : 1;
  return { bpm: Math.round(bpm * 10) / 10, confidence: Math.min(1, Math.max(0, (best / (average || 1) - 1) / 3)) };
}
