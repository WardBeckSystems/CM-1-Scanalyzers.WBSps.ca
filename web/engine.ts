/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The live engine of SCANALYZERS: the Scanalyzer's Song Glide and song assay (glide.ts) on what the XTM (Ward-Beck XTM console) meters.
 *
 * Each 0.1 seconds (a Song Glide window), it takes the last 8192 samples (about 5 hertz bins, enough to tell E2 from F2).
 * It keeps a window in the history: the notes that sound (at most five lines), the chord, the beat, and one pitch for
 * the tuner. Between the windows, each 1024 samples, the spectral flux finds the attacks. The tempo and the beat grid
 * come from the attacks. The key comes from the chroma of about the last 20 seconds.
 * The samples come from XtmAudioEngine.blockTaps: each source that the meters show (the sound card, a browser tab,
 * an MXL (Media eXchange Layer) flow from the TAP) goes through it.
 * Why: the analysis runs in the worker (worker.ts). This file has no DOM (Document Object Model). Used by: worker.ts; its types by scan.ts,
 * kit.ts and CM-*.
 */
import { Fft, MIDI_LOWEST, MIDI_HIGHEST, NOTE_BIN_COUNT, VOICES, detectChord, chordLabel, pickPitches, voiceSlots, detectKey, detectTempo, autoCorrelate, type Key } from './glide';

/** The time between two windows, in seconds. Why: Song Glide's window step. */
export const HOP_SECONDS = 0.1;
/** The most windows in the history (five minutes). */
const KEEP = 3000;
/** The length of the window FFT (Fast Fourier Transform), in samples. Why: about 5 hertz bins tell E2 from F2. */
const WINDOW_LENGTH = 8192;
/** The length and the step of the flux FFT, in samples. Why: the attacks need a fine time step. */
const FLUX_LENGTH = 2048, FLUX_HOP = 1024;
/** The RMS (Root Mean Square) below which a window is silence (about −50 dBFS (decibels relative to full scale)). */
const SILENT_RMS = 0.003;
/** The step of the display spectrum, in samples (about 21 milliseconds at 48 kHz). Why: CM-6 3D draws a surface that flows, and a drum hit decays smoothly. */
export const DISPLAY_HOP = 1024;
/**
 * The spectrum of CM-5 SPECTRUM and CM-6 WATERFALL: BANDS logarithmic bands, `LOWEST_FREQUENCY` … `HIGHEST_FREQUENCY` hertz, one
 * byte each (0 = `DECIBEL_FLOOR` dBFS or less, 255 = 0 dBFS). Each band is the loudest of its bins and of the values between bins at its two edges, so that
 * neighbour bands that are narrower than a bin draw a slope, not a step.
 */
export const BANDS = 120, LOWEST_FREQUENCY = 30, HIGHEST_FREQUENCY = 16000, DECIBEL_FLOOR = -96;
/** The two ranges of the spectrum: FULL (CM-5 and CM-6) and BASS (the range key of CM-6). Each has `BANDS` logarithmic bands. */
export const FULL_RANGE = { lowestHertz: LOWEST_FREQUENCY, highestHertz: HIGHEST_FREQUENCY }, BASS_RANGE = { lowestHertz: 20, highestHertz: 250 };
/**
 * The low end has a longer FFT: the input, low-pass filtered and at about `LOW_RATE` samples each second (each `decimation`th sample), in a window of `LOW_WINDOW_LENGTH`
 * samples (about 0.34 seconds, twice the main window), with zeros up to `LOW_FFT_LENGTH` (about 0.73 hertz between bins). Bands with their centre below `LOW_CROSSOVER_HERTZ` come from it.
 */
const LOW_RATE = 6000, LOW_WINDOW_LENGTH = 2048, LOW_FFT_LENGTH = 8192, LOW_RING_LENGTH = 4096, LOW_CROSSOVER_HERTZ = 250;
/** The cut-off of the low-pass filter before the low end FFT, in hertz. */
const LOW_PASS_HERTZ = 1000;

/** Gives the magnitude at a position between two bins, linearly between them. */
const magnitudeAt = (real: Float64Array, imaginary: Float64Array, position: number): number => {
  const lower = Math.floor(position), fraction = position - lower;
  return Math.hypot(real[lower]!, imaginary[lower]!) * (1 - fraction) + Math.hypot(real[lower + 1]!, imaginary[lower + 1]!) * fraction;
};

/** Gives the centre of a band, in hertz. Why: CM-5 names the frequency of a band. */
export const bandHertz = (band: number) => LOWEST_FREQUENCY * Math.pow(HIGHEST_FREQUENCY / LOWEST_FREQUENCY, (band + 0.5) / BANDS);

/** One window (0.1 seconds) of the analysis. Why: the history is a list of windows, and each module draws from it. */
export interface AnalysisWindow {
  /** The engine's clock, in seconds. */
  time: number;
  /** Five voice lines, MIDI (Musical Instrument Digital Interface) note numbers (NaN: no sound), from low to high. */
  voices: Float32Array;
  chord: string | null;
  /** The strongest attack in the window, 0 … 1. */
  onset: number;
  /** 0 no beat, 1 a beat, 2 the downbeat of a bar. */
  beat: 0 | 1 | 2;
  /** One pitch for the tuner, in hertz (−1: none). */
  pitchHertz: number;
  rms: number;
  /** The pitch classes of the window, C = 0, with a sum of 1 (all 0: silence). */
  chroma: Float32Array;
  /** The spectrum: BANDS logarithmic bands (bytes, `DECIBEL_FLOOR` … 0 dBFS); all 0: silence. */
  spectrum: Uint8Array;
  /** The same for `BASS_RANGE`: BANDS logarithmic bands, 20 … 250 hertz. */
  bassSpectrum: Uint8Array;
  /** The centre of the loudest band in hertz (−1: silence), and its level in dBFS. */
  peakHertz: number;
  peakDecibels: number;
  /** The song assay (the Scanalyzer's `songAssay`): the spectral centroid in hertz; the flatness 0 (tonal) … 1 (noise); the crest factor in decibels. */
  centroid: number;
  flatness: number;
  crest: number;
}

/** The live engine: the ring of samples, the FFTs and the history of windows. Why: the worker makes one. */
export class ScanEngine {
  readonly history: AnalysisWindow[] = [];
  key: Key | null = null;
  bpm = 0;
  /** The chord now (it stays until another chord lasts 0.3 seconds). */
  chord: string | null = null;
  /** The beat in the bar, 0 … 3, while there is a tempo (else −1). */
  beatInBar = -1;
  private changed = new Set<() => void>();

  /** True while a view draws the display spectrum (CM-6 3D). Why: nothing is calculated that nobody sees. */
  displayWanted = false;
  private sinceDisplay = 0;
  private displayListeners = new Set<(spectrum: Uint8Array, bassSpectrum: Uint8Array, seconds: number) => void>();
  private displaySamples = new Float32Array(WINDOW_LENGTH);

  private rate = 48000;
  private ring = new Float32Array(16384);
  private writePosition = 0;
  private total = 0;
  private sinceWindow = 0;
  private sinceFlux = 0;
  private fft = new Fft(WINDOW_LENGTH);
  private real = new Float64Array(WINDOW_LENGTH);
  private imaginary = new Float64Array(WINDOW_LENGTH);
  private hannWindow = new Float64Array(WINDOW_LENGTH);
  private fluxFft = new Fft(FLUX_LENGTH);
  private fluxReal = new Float64Array(FLUX_LENGTH);
  private fluxImaginary = new Float64Array(FLUX_LENGTH);
  private fluxHannWindow = new Float64Array(FLUX_LENGTH);
  private previousMagnitude = new Float64Array(FLUX_LENGTH >> 1);
  private binMidi = new Int16Array(WINDOW_LENGTH >> 1);
  /** The low-pass filter of the low end, the filtered samples at the low rate, and their FFT. */
  private decimation = 1;
  private lowPass = new Float64Array(0);
  private sinceLowSample = 0;
  private lowRing = new Float32Array(LOW_RING_LENGTH);
  private lowWritePosition = 0;
  private lowFft = new Fft(LOW_FFT_LENGTH);
  private lowReal = new Float64Array(LOW_FFT_LENGTH);
  private lowImaginary = new Float64Array(LOW_FFT_LENGTH);
  private lowHannWindow = new Float64Array(LOW_WINDOW_LENGTH);
  private binRate = 0;
  private previousVoices = new Array<number>(VOICES).fill(NaN);
  private gap = new Array<number>(VOICES).fill(0);
  private chroma = new Float64Array(12);
  private labels: (string | null)[] = [];
  /** The flux at about 47 hertz for the last 10 seconds, and the attacks in it (in seconds). */
  private flux: number[] = [];
  private onsets: { time: number; strength: number }[] = [];
  private pendingOnset = 0;
  private gridBeatTime = 0; // A beat on the grid, in seconds.
  private downOffset = 0; // The beat of the grid that is a downbeat.
  private lastTempoAt = 0;

  /** Makes the two Hann windows. Why: the FFTs use them. */
  constructor() {
    for (let sampleIndex = 0; sampleIndex < WINDOW_LENGTH; sampleIndex++) this.hannWindow[sampleIndex] = 0.5 - 0.5 * Math.cos((2 * Math.PI * sampleIndex) / WINDOW_LENGTH);
    for (let sampleIndex = 0; sampleIndex < FLUX_LENGTH; sampleIndex++) this.fluxHannWindow[sampleIndex] = 0.5 - 0.5 * Math.cos((2 * Math.PI * sampleIndex) / FLUX_LENGTH);
    for (let sampleIndex = 0; sampleIndex < LOW_WINDOW_LENGTH; sampleIndex++) this.lowHannWindow[sampleIndex] = 0.5 - 0.5 * Math.cos((2 * Math.PI * sampleIndex) / LOW_WINDOW_LENGTH);
    this.makeLowPass();
  }

  /** Makes the low-pass filter of the low end for the sample rate: a windowed sinc (Blackman window), 16 taps for each step of the decimation. */
  private makeLowPass(): void {
    this.decimation = Math.max(1, Math.round(this.rate / LOW_RATE));
    const length = 16 * this.decimation + 1, middle = (length - 1) / 2, cutoff = LOW_PASS_HERTZ / this.rate;
    this.lowPass = new Float64Array(length);
    let sum = 0;
    for (let tap = 0; tap < length; tap++) {
      const offset = tap - middle;
      const sinc = offset ? Math.sin(2 * Math.PI * cutoff * offset) / (Math.PI * offset) : 2 * cutoff;
      this.lowPass[tap] = sinc * (0.42 - 0.5 * Math.cos((2 * Math.PI * tap) / (length - 1)) + 0.08 * Math.cos((4 * Math.PI * tap) / (length - 1)));
      sum += this.lowPass[tap]!;
    }
    for (let tap = 0; tap < length; tap++) this.lowPass[tap] = this.lowPass[tap]! / sum;
    this.sinceLowSample = 0;
  }

  /** Calls `listener` after each window. Why: the worker sends each window to the page. */
  onChange(listener: () => void): void { this.changed.add(listener); }

  /**
   * Calls `listener` with each display spectrum (the last `WINDOW_LENGTH` samples, each `DISPLAY_HOP` samples) and its step in seconds, while `displayWanted`.
   * Why: CM-6 3D. The windows, their notes and their chords do not change with it. A quiet spectrum is not set to zero, so that a decay goes down to the floor.
   */
  onDisplay(listener: (spectrum: Uint8Array, bassSpectrum: Uint8Array, seconds: number) => void): void { this.displayListeners.add(listener); }

  /** The engine's clock now: the seconds of audio heard. */
  get now(): number { return this.total / this.rate; }

  /** Adds a block of the metered input (XtmAudioEngine.blockTaps), and runs the flux steps and the windows that are due. Why: the worker calls it for each block. */
  push(left: Float32Array, right: Float32Array, rate: number): void {
    if (rate !== this.rate) { this.rate = rate; this.binRate = 0; this.makeLowPass(); }
    const ring = this.ring, ringLength = ring.length;
    for (let sampleIndex = 0; sampleIndex < left.length; sampleIndex++) {
      ring[this.writePosition] = right && right.length === left.length ? (left[sampleIndex]! + right[sampleIndex]!) * 0.5 : left[sampleIndex]!;
      this.writePosition = (this.writePosition + 1) % ringLength;
      if (++this.sinceLowSample >= this.decimation) { this.sinceLowSample = 0; this.addLowSample(); }
    }
    this.total += left.length;
    this.sinceFlux += left.length;
    this.sinceWindow += left.length;
    while (this.sinceFlux >= FLUX_HOP) { this.sinceFlux -= FLUX_HOP; this.fluxStep(); }
    if (this.displayWanted) {
      this.sinceDisplay += left.length;
      while (this.sinceDisplay >= DISPLAY_HOP) { this.sinceDisplay -= DISPLAY_HOP; this.displayStep(this.sinceDisplay); }
    }
    const hop = Math.round(this.rate * HOP_SECONDS);
    if (this.sinceWindow >= hop) {
      this.sinceWindow %= hop;
      if (this.total >= WINDOW_LENGTH) this.window();
    }
  }

  /** Puts silence in place of the samples that the next windows would read again. Why: TRIGGER of CM-6, pressed in a pause, waits for new sound and not for the end of the old one. */
  forgetSamples(): void { this.ring.fill(0); this.lowRing.fill(0); }

  /** Copies `sampleCount` samples that end `samplesAgo` samples before the newest into `out`, the oldest first. */
  private last(sampleCount: number, out: Float32Array, samplesAgo = 0): Float32Array {
    const ringLength = this.ring.length;
    let readPosition = (this.writePosition - samplesAgo - sampleCount + 2 * ringLength) % ringLength;
    for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) { out[sampleIndex] = this.ring[readPosition]!; readPosition = (readPosition + 1) % ringLength; }
    return out;
  }

  private fluxSamples = new Float32Array(FLUX_LENGTH);
  /** Calculates the spectral flux of the last `FLUX_LENGTH` samples and finds an attack. Why: the tempo and the beat come from the attacks. */
  private fluxStep(): void {
    const samples = this.last(FLUX_LENGTH, this.fluxSamples);
    for (let sampleIndex = 0; sampleIndex < FLUX_LENGTH; sampleIndex++) { this.fluxReal[sampleIndex] = samples[sampleIndex]! * this.fluxHannWindow[sampleIndex]!; this.fluxImaginary[sampleIndex] = 0; }
    this.fluxFft.transform(this.fluxReal, this.fluxImaginary);
    let fluxSum = 0;
    for (let bin = 1; bin < FLUX_LENGTH >> 1; bin++) {
      const magnitude = Math.log1p(Math.hypot(this.fluxReal[bin]!, this.fluxImaginary[bin]!));
      const rise = magnitude - this.previousMagnitude[bin]!;
      if (rise > 0) fluxSum += rise;
      this.previousMagnitude[bin] = magnitude;
    }
    const fluxFrameRate = this.rate / FLUX_HOP;
    this.flux.push(fluxSum);
    if (this.flux.length > fluxFrameRate * 10) this.flux.shift();
    // An attack: the frame before the last is a peak, above the local mean + 1.4 σ, and 60 milliseconds or more after the last attack.
    const fluxHistory = this.flux, candidateIndex = fluxHistory.length - 2;
    if (candidateIndex < 3) return;
    const candidateFlux = fluxHistory[candidateIndex]!;
    if (candidateFlux < fluxHistory[candidateIndex - 1]! || candidateFlux < fluxHistory[candidateIndex + 1]!) return;
    const neighbourhood = Math.max(3, Math.round(fluxFrameRate * 0.25));
    let sum = 0, sumOfSquares = 0, count = 0, top = 0;
    for (let fluxIndex = Math.max(0, candidateIndex - neighbourhood); fluxIndex < fluxHistory.length; fluxIndex++) { sum += fluxHistory[fluxIndex]!; sumOfSquares += fluxHistory[fluxIndex]! * fluxHistory[fluxIndex]!; count++; }
    for (const fluxValue of fluxHistory) if (fluxValue > top) top = fluxValue;
    const mean = sum / count, standardDeviation = Math.sqrt(Math.max(0, sumOfSquares / count - mean * mean));
    if (candidateFlux <= mean + 1.4 * standardDeviation || candidateFlux < top * 0.05) return;
    const attackTime = (this.total - FLUX_HOP * 1.5) / this.rate;
    const lastOnset = this.onsets[this.onsets.length - 1];
    if (lastOnset && attackTime - lastOnset.time < 0.06) return;
    const strength = top > 0 ? candidateFlux / top : 0;
    this.onsets.push({ time: attackTime, strength });
    while (this.onsets.length && this.onsets[0]!.time < attackTime - 10) this.onsets.shift();
    this.pendingOnset = Math.max(this.pendingOnset, strength);
  }

  /** Makes the table of the note of each FFT bin for a sample rate, once. Why: the notes and the chords come from it. */
  private makeTables(sampleRate: number): void {
    const half = WINDOW_LENGTH >> 1;
    if (this.binRate !== sampleRate) {
      this.binRate = sampleRate;
      this.binMidi.fill(-1);
      for (let bin = 1; bin < half; bin++) {
        const note = Math.round(69 + 12 * Math.log2((bin * sampleRate) / WINDOW_LENGTH / 440));
        if (note >= MIDI_LOWEST && note <= MIDI_HIGHEST) this.binMidi[bin] = note - MIDI_LOWEST;
      }
    }
  }

  /** Filters the newest samples into one sample at the low rate. */
  private addLowSample(): void {
    const ring = this.ring, ringLength = ring.length, lowPass = this.lowPass;
    let sum = 0;
    for (let tap = 0, readPosition = (this.writePosition - 1 + ringLength) % ringLength; tap < lowPass.length; tap++) {
      sum += lowPass[tap]! * ring[readPosition]!;
      readPosition = readPosition ? readPosition - 1 : ringLength - 1;
    }
    this.lowRing[this.lowWritePosition] = sum;
    this.lowWritePosition = (this.lowWritePosition + 1) % LOW_RING_LENGTH;
  }

  /** Transforms the low end of the samples that end `samplesAgo` samples before the newest into `lowReal` and `lowImaginary`. */
  private transformLow(samplesAgo: number): void {
    const lowSamplesAgo = Math.ceil(Math.max(0, samplesAgo - this.sinceLowSample) / this.decimation);
    const start = this.lowWritePosition - lowSamplesAgo - LOW_WINDOW_LENGTH + 2 * LOW_RING_LENGTH;
    this.lowReal.fill(0); this.lowImaginary.fill(0);
    for (let sampleIndex = 0; sampleIndex < LOW_WINDOW_LENGTH; sampleIndex++) this.lowReal[sampleIndex] = this.lowRing[(start + sampleIndex) % LOW_RING_LENGTH]! * this.lowHannWindow[sampleIndex]!;
    this.lowFft.transform(this.lowReal, this.lowImaginary);
  }

  /** Writes the bands of `range` into `spectrum`, from the transformed main window and low end. */
  private bandSpectrum(range: typeof FULL_RANGE, spectrum: Uint8Array): void {
    const ratio = range.highestHertz / range.lowestHertz;
    for (let band = 0; band < BANDS; band++) {
      const lowHertz = range.lowestHertz * Math.pow(ratio, band / BANDS), highHertz = range.lowestHertz * Math.pow(ratio, (band + 1) / BANDS);
      const isLow = lowHertz * highHertz < LOW_CROSSOVER_HERTZ * LOW_CROSSOVER_HERTZ; // The centre of a logarithmic band.
      const real = isLow ? this.lowReal : this.real, imaginary = isLow ? this.lowImaginary : this.imaginary;
      const binsPerHertz = isLow ? (LOW_FFT_LENGTH * this.decimation) / this.rate : WINDOW_LENGTH / this.rate;
      const lastPosition = (isLow ? LOW_FFT_LENGTH : WINDOW_LENGTH) / 2 - 2;
      const from = Math.min(lowHertz * binsPerHertz, lastPosition), to = Math.min(highHertz * binsPerHertz, lastPosition);
      let loudest = Math.max(magnitudeAt(real, imaginary, from), magnitudeAt(real, imaginary, to));
      for (let bin = Math.ceil(from); bin <= Math.floor(to); bin++) loudest = Math.max(loudest, Math.hypot(real[bin]!, imaginary[bin]!));
      const decibels = 20 * Math.log10((loudest * 4) / (isLow ? LOW_WINDOW_LENGTH : WINDOW_LENGTH) + 1e-12);
      spectrum[band] = Math.max(0, Math.min(255, Math.round(((decibels - DECIBEL_FLOOR) / -DECIBEL_FLOOR) * 255)));
    }
  }

  /** Gives the loudest bin of the main window in `LOWEST_FREQUENCY` … `HIGHEST_FREQUENCY`. Why: the screens of CM-5 and CM-6 name it. */
  private loudestBinOfRange(): { loudest: number; loudestBin: number } {
    const firstBin = Math.max(1, Math.round((LOWEST_FREQUENCY * WINDOW_LENGTH) / this.rate)), lastBin = Math.min((WINDOW_LENGTH >> 1) - 1, Math.round((HIGHEST_FREQUENCY * WINDOW_LENGTH) / this.rate) - 1);
    let loudest = 0, loudestBin = -1;
    for (let bin = firstBin; bin <= lastBin; bin++) { const magnitude = Math.hypot(this.real[bin]!, this.imaginary[bin]!); if (magnitude > loudest) { loudest = magnitude; loudestBin = bin; } }
    return { loudest, loudestBin };
  }

  /** Calculates one display spectrum of the samples that end `samplesAgo` samples before the newest. Why: push calls it each `DISPLAY_HOP` samples. */
  private displayStep(samplesAgo: number): void {
    if (this.total - samplesAgo < WINDOW_LENGTH || WINDOW_LENGTH + samplesAgo > this.ring.length) return;
    this.makeTables(this.rate);
    const samples = this.last(WINDOW_LENGTH, this.displaySamples, samplesAgo);
    for (let sampleIndex = 0; sampleIndex < WINDOW_LENGTH; sampleIndex++) { this.real[sampleIndex] = samples[sampleIndex]! * this.hannWindow[sampleIndex]!; this.imaginary[sampleIndex] = 0; }
    this.fft.transform(this.real, this.imaginary);
    this.transformLow(samplesAgo);
    const spectrum = new Uint8Array(BANDS), bassSpectrum = new Uint8Array(BANDS);
    this.bandSpectrum(FULL_RANGE, spectrum);
    this.bandSpectrum(BASS_RANGE, bassSpectrum);
    this.displayListeners.forEach((listener) => listener(spectrum, bassSpectrum, DISPLAY_HOP / this.rate));
  }

  private windowSamples = new Float32Array(WINDOW_LENGTH);
  /** Analyses the last `WINDOW_LENGTH` samples into one window and adds it to the history. Why: push calls it each 0.1 seconds. */
  private window(): void {
    const sampleRate = this.rate, half = WINDOW_LENGTH >> 1;
    this.makeTables(sampleRate);
    const samples = this.last(WINDOW_LENGTH, this.windowSamples);
    let sumOfSquares = 0, peak = 0;
    for (let sampleIndex = 0; sampleIndex < WINDOW_LENGTH; sampleIndex++) { const sample = samples[sampleIndex]!; sumOfSquares += sample * sample; if (Math.abs(sample) > peak) peak = Math.abs(sample); this.real[sampleIndex] = sample * this.hannWindow[sampleIndex]!; this.imaginary[sampleIndex] = 0; }
    const rms = Math.sqrt(sumOfSquares / WINDOW_LENGTH);
    const spectrum = new Uint8Array(BANDS), bassSpectrum = new Uint8Array(BANDS);
    let peakHertz = -1, peakDecibels = DECIBEL_FLOOR, centroid = 0, flatness = 0;
    const crest = rms > 0 ? 20 * Math.log10(peak / rms) : 0;
    const time = this.now;
    const voices = new Float32Array(VOICES).fill(NaN);
    let label: string | null = null, pitchHertz = -1;
    const windowChroma = new Float32Array(12);
    if (rms >= SILENT_RMS) {
      this.fft.transform(this.real, this.imaginary);
      // The spectrum in logarithmic bands (a full-scale sine: |X| = `WINDOW_LENGTH` / 4, 0 dBFS), the centroid and the flatness.
      const fullScaleFactor = 4 / WINDOW_LENGTH;
      let top: number, topBin: number, weightedFrequencySum = 0, magnitudeSum = 0, logPowerSum = 0, powerSum = 0, binCount = 0;
      for (let bin = 1; bin < half; bin++) {
        const magnitude = Math.hypot(this.real[bin]!, this.imaginary[bin]!);
        const frequency = (bin * sampleRate) / WINDOW_LENGTH;
        weightedFrequencySum += frequency * magnitude; magnitudeSum += magnitude;
        if (frequency >= LOWEST_FREQUENCY && frequency <= HIGHEST_FREQUENCY) { const power = magnitude * magnitude + 1e-20; logPowerSum += Math.log(power); powerSum += power; binCount++; }
      }
      this.transformLow(0);
      this.bandSpectrum(FULL_RANGE, spectrum);
      this.bandSpectrum(BASS_RANGE, bassSpectrum);
      ({ loudest: top, loudestBin: topBin } = this.loudestBinOfRange());
      if (topBin > 0) { peakHertz = (topBin * sampleRate) / WINDOW_LENGTH; peakDecibels = 20 * Math.log10(top * fullScaleFactor + 1e-12); }
      centroid = magnitudeSum > 0 ? weightedFrequencySum / magnitudeSum : 0;
      flatness = binCount && powerSum > 0 ? Math.exp(logPowerSum / binCount) / (powerSum / binCount) : 0;
      const noteEnergy = new Float32Array(NOTE_BIN_COUNT);
      for (let bin = 1; bin < half; bin++) {
        const noteIndex = this.binMidi[bin]!;
        if (noteIndex < 0) continue;
        const magnitude = Math.hypot(this.real[bin]!, this.imaginary[bin]!);
        if (magnitude > noteEnergy[noteIndex]!) noteEnergy[noteIndex] = magnitude;
      }
      // The notes, each on the line nearest to its last note (Song Glide). A line stays through 3 empty windows.
      const pitches = pickPitches(noteEnergy);
      const slots = voiceSlots(pitches, this.previousVoices);
      const got = new Array<number>(VOICES).fill(NaN);
      pitches.slice(-VOICES).forEach((pitch, pitchIndex) => { got[slots[pitchIndex]!] = pitch; });
      for (let voice = 0; voice < VOICES; voice++) {
        if (!isNaN(got[voice]!)) { voices[voice] = got[voice]!; this.previousVoices[voice] = got[voice]!; this.gap[voice] = 0; }
        else if (!isNaN(this.previousVoices[voice]!) && pitches.length > 0 && ++this.gap[voice]! <= 3) voices[voice] = this.previousVoices[voice]!;
        else { this.gap[voice] = 99; this.previousVoices[voice] = NaN; }
      }
      const chroma = new Float64Array(12);
      for (let noteIndex = 0; noteIndex < NOTE_BIN_COUNT; noteIndex++) {
        const note = MIDI_LOWEST + noteIndex;
        if (note >= 40 && note <= 88) chroma[note % 12] = chroma[note % 12]! + noteEnergy[noteIndex]!;
      }
      const detectedChord = detectChord(chroma);
      label = detectedChord ? chordLabel(detectedChord) : null;
      // The key: the chroma of about the last 20 seconds, normalized for each window, so that a loud passage does not decide.
      let chromaSum = 0;
      for (let pitchClass = 0; pitchClass < 12; pitchClass++) chromaSum += chroma[pitchClass]!;
      for (let pitchClass = 0; pitchClass < 12; pitchClass++) { const share = chromaSum > 0 ? chroma[pitchClass]! / chromaSum : 0; windowChroma[pitchClass] = share; this.chroma[pitchClass] = this.chroma[pitchClass]! * 0.995 + share; }
      pitchHertz = autoCorrelate(samples.subarray(WINDOW_LENGTH - 4096), sampleRate);
    } else {
      this.previousVoices.fill(NaN);
      this.chroma.forEach((level, pitchClass) => { this.chroma[pitchClass] = level * 0.995; });
    }
    this.key = detectKey(this.chroma) ?? this.key;
    // The chord now: a new chord must stay for 3 windows (0.3 seconds) to replace it (Song Glide's steadying, live).
    this.labels.push(label);
    if (this.labels.length > 3) this.labels.shift();
    if (this.labels.length === 3 && this.labels.every((previousLabel) => previousLabel === label)) this.chord = label;
    if (rms < SILENT_RMS) this.chord = null;
    // The tempo and the beat grid, once each second, from the attacks of the last 10 seconds.
    if (time - this.lastTempoAt >= 1) { this.lastTempoAt = time; this.fitTempo(time); }
    let beat: 0 | 1 | 2 = 0;
    if (this.bpm > 0) {
      const beatPeriod = 60 / this.bpm;
      const firstBeat = Math.ceil((time - HOP_SECONDS - this.gridBeatTime) / beatPeriod), lastBeat = Math.floor((time - this.gridBeatTime) / beatPeriod);
      if (lastBeat >= firstBeat) {
        const beatNumber = lastBeat;
        this.beatInBar = ((beatNumber - this.downOffset) % 4 + 4) % 4;
        beat = this.beatInBar === 0 ? 2 : 1;
      }
    } else this.beatInBar = -1;
    this.history.push({ time, voices, chord: this.chord, onset: this.pendingOnset, beat, pitchHertz, rms, chroma: windowChroma, spectrum, bassSpectrum, peakHertz, peakDecibels, centroid, flatness, crest: rms >= SILENT_RMS ? crest : 0 });
    this.pendingOnset = 0;
    if (this.history.length > KEEP) this.history.splice(0, this.history.length - KEEP);
    this.changed.forEach((listener) => listener());
  }

  /** Fits the tempo, the phase of the beat grid and the downbeat to the attacks. Why: window calls it once each second. */
  private fitTempo(time: number): void {
    const fluxFrameRate = this.rate / FLUX_HOP;
    const tempo = this.onsets.length >= 6 ? detectTempo(this.flux, fluxFrameRate) : null;
    if (!tempo || tempo.confidence < 0.05) { if (!this.onsets.length || time - this.onsets[this.onsets.length - 1]!.time > 4) this.bpm = 0; return; }
    // Steady: follow a new tempo slowly, unless it is far off.
    this.bpm = this.bpm && Math.abs(tempo.bpm - this.bpm) < 4 ? this.bpm * 0.8 + tempo.bpm * 0.2 : tempo.bpm;
    const beatPeriod = 60 / this.bpm;
    // The phase of the grid: the phase that the attacks fit best (Song Glide's `beatGrid`).
    let bestPhase = 0, bestScore = -1;
    for (let step = 0; step < 40; step++) {
      const phase = (step / 40) * beatPeriod;
      let score = 0;
      for (const onset of this.onsets) {
        const offset = (((onset.time - phase) % beatPeriod) + beatPeriod) % beatPeriod;
        const error = Math.min(offset, beatPeriod - offset) / beatPeriod;
        score += onset.strength * Math.exp(-(error * error) / 0.004);
      }
      if (score > bestScore) { bestScore = score; bestPhase = phase; }
    }
    // The downbeat: the beat of four with the most attack.
    const slot = [0, 0, 0, 0];
    for (const onset of this.onsets) {
      const beatNumber = Math.round((onset.time - bestPhase) / beatPeriod);
      if (Math.abs(onset.time - (bestPhase + beatNumber * beatPeriod)) < beatPeriod * 0.2) slot[((beatNumber % 4) + 4) % 4] = slot[((beatNumber % 4) + 4) % 4]! + onset.strength;
    }
    this.gridBeatTime = bestPhase;
    this.downOffset = slot.indexOf(Math.max(...slot));
  }
}

