/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The page's side of the SCANALYZERS engine. Each metered block (mono) goes to the worker (worker.ts), which runs
 * engine.ts. Each window that it sends back goes into the history here. The page's thread only copies samples.
 *
 * Why:
 * - Lazy (user, 2026-12-04: "if not on screen … not consuming things"): the worker starts when the rack comes on the
 *   screen (start) and ends when it goes (stop). The history grows only while the rack shows.
 * - Nothing older than 5 minutes (user, 2026-12-05: "no more than 5 `min` history ever"): each window gets a time
 *   stamp when it arrives, and the purge uses the wall clock, on the screen or off.
 * Used by: index.ts.
 */
import type { Key } from './glide';
import { HOP_SECONDS, type AnalysisWindow } from './engine';

/** The most windows kept: five minutes, as in engine.ts. */
const KEEP = 3000;
/** The greatest age of a window, in milliseconds (5 minutes). */
const OLDEST_AGE_MILLISECONDS = 5 * 60 * 1000;
/** The time of display spectra kept, in seconds, at each sample rate. Why: the longest time that CM-6 3D shows is about 16.4 seconds; a fixed count of spectra is too short at 96 kHz and above. */
const KEEP_DISPLAY_SECONDS = 17;
/** The time without a block after which no input comes, in milliseconds, as on CM-12 (Visualizers). */
const QUIET_MILLISECONDS = 300;
/** The input is this much later than its samples say, in seconds: a gap. Why: blocks come a little early or late, and that is no gap. */
const SMALLEST_GAP_SECONDS = 0.5;

/** The history, the key, the tempo and the beat that the worker sends, and the start and stop of the worker. Why: one object, `scan`. */
class Scan {
  readonly history: AnalysisWindow[] = [];
  key: Key | null = null;
  bpm = 0;
  beatInBar = -1;
  /** The time of the last block (performance.now()). */
  private pushedAt = -Infinity;
  /** True when no block came in the last `QUIET_MILLISECONDS`. Why: CM-5, CM-6 and CM-7 then say NO INPUT. */
  get quiet(): boolean { return performance.now() - this.pushedAt > QUIET_MILLISECONDS; }
  /** The time that the samples until now reach (performance.now()); all the sound and all the gaps in the input until now, in seconds. */
  private heardUntil = -Infinity;
  private soundSeconds = 0;
  private gapSeconds = 0;
  /** The gap that lasts now, in seconds; 0 while input comes. Why: the ages on CM-6 3D go up while nothing comes. */
  get openGapSeconds(): number {
    const late = (performance.now() - this.heardUntil) / 1000;
    return Number.isFinite(late) && late > SMALLEST_GAP_SECONDS ? late : 0;
  }
  /** The display spectra (CM-6 3D), one each `displaySeconds`, the newest first. Empty while no view wants them. */
  readonly displaySpectra: Uint8Array[] = [];
  /** The same for the BASS range, in step with `displaySpectra`. */
  readonly displayBassSpectra: Uint8Array[] = [];
  displaySeconds = 1024 / 48000;
  private displayWanted = false;
  /** The arrival time of the newest display spectrum (performance.now()). */
  private displayAt = -Infinity;
  private displayed = new Set<() => void>();
  private changed = new Set<() => void>();
  private worker: Worker | null = null;
  /** The arrival time of each window in the history (performance.now()). */
  private at: number[] = [];
  /** `soundSeconds` and `gapSeconds` when each spectrum came, of the windows and of the display spectra. A frozen capture keeps its spectra after the purge, and this with them. */
  private cameAfter = new WeakMap<Uint8Array, { sound: number; gaps: number }>();
  constructor() { setInterval(() => this.purge(), 5000); }
  /** Removes each window older than 5 minutes. Why: the worker's audio clock starts again at each start, so the wall clock decides. */
  private purge(): void {
    const old = performance.now() - OLDEST_AGE_MILLISECONDS;
    let removeCount = 0;
    while (removeCount < this.at.length && this.at[removeCount]! < old) removeCount++;
    if (this.history.length > KEEP) removeCount = Math.max(removeCount, this.history.length - KEEP);
    if (this.displayAt < old) this.forgetDisplay();
    if (!removeCount) return;
    this.history.splice(0, removeCount);
    this.at.splice(0, removeCount);
    this.changed.forEach((listener) => listener());
  }
  /** Starts the analysis: makes the worker. Why: the rack comes on the screen. */
  start(): void {
    if (this.worker) return;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (message: MessageEvent<{ analysisWindow: AnalysisWindow; key: Key | null; bpm: number; beatInBar: number } | { analysisWindow?: undefined; displaySpectrum: Uint8Array; displayBassSpectrum: Uint8Array; displaySeconds: number }>) => {
      const reply = message.data;
      if (!reply.analysisWindow) {
        if (!this.displayWanted) return;
        this.displaySeconds = reply.displaySeconds;
        this.displayAt = performance.now();
        this.stamp(reply.displaySpectrum, reply.displayBassSpectrum);
        this.displayBassSpectra.unshift(reply.displayBassSpectrum);
        this.displaySpectra.unshift(reply.displaySpectrum);
        while (this.displaySpectra.length > Math.ceil(KEEP_DISPLAY_SECONDS / this.displaySeconds)) { this.displaySpectra.pop(); this.displayBassSpectra.pop(); }
        this.displayed.forEach((listener) => listener());
        return;
      }
      this.history.push(reply.analysisWindow);
      this.at.push(performance.now());
      this.stamp(reply.analysisWindow.spectrum, reply.analysisWindow.bassSpectrum);
      this.purge();
      this.key = reply.key; this.bpm = reply.bpm; this.beatInBar = reply.beatInBar;
      this.changed.forEach((listener) => listener());
    };
    if (this.displayWanted) this.worker.postMessage({ displayWanted: true });
  }
  /** Asks the worker for display spectra, or stops them. Why: only CM-6 3D draws them. */
  wantDisplay(wanted: boolean): void {
    if (wanted === this.displayWanted) return;
    this.displayWanted = wanted;
    if (!wanted) this.forgetDisplay();
    this.worker?.postMessage({ displayWanted: wanted });
  }
  /** Removes the display spectra of both ranges. */
  private forgetDisplay(): void { this.displaySpectra.length = 0; this.displayBassSpectra.length = 0; }
  /**
   * Gives the spectra of the live CM-6 3D in one range (FULL, or BASS when `bass` is true), the newest first: the display spectra, then, for the ages that they do not reach yet, the spectra of the history windows at the same step.
   * Why: the display spectra start again when the rack or CM-6 comes back on the screen. Without this the surface shows the history and then falls to one slice.
   */
  liveSpectra(bass = false): Uint8Array[] {
    const spectra = (bass ? this.displayBassSpectra : this.displaySpectra).slice();
    while (spectra.length < Math.ceil(KEEP_DISPLAY_SECONDS / this.displaySeconds)) {
      const analysisWindow = this.history[this.history.length - 1 - Math.floor((spectra.length * this.displaySeconds) / HOP_SECONDS)];
      if (!analysisWindow) break;
      spectra.push(bass ? analysisWindow.bassSpectrum : analysisWindow.spectrum);
    }
    return spectra;
  }
  /**
   * Gives the seconds of all the gaps since a spectrum came: the rack off the screen, or no input. Its age is the count of the windows after it and these gaps.
   * 0 for a spectrum that did not come from the worker (a measured room).
   * Why: the count of the windows alone makes the sound from before a gap too young. The times of arrival alone would let the ages tremble.
   */
  gapsSince(spectrum: Uint8Array | undefined): number {
    const before = spectrum && this.cameAfter.get(spectrum);
    return before ? this.gapSeconds - before.gaps + this.openGapSeconds : 0;
  }
  /** Gives the seconds of sound since a spectrum came, without the gaps. Why: a frozen capture that is older than the history has no windows to count. */
  soundSince(spectrum: Uint8Array | undefined): number {
    const before = spectrum && this.cameAfter.get(spectrum);
    return before ? this.soundSeconds - before.sound : 0;
  }
  /** Keeps when the two spectra of one reply came. */
  private stamp(...spectra: Uint8Array[]): void {
    for (const spectrum of spectra) this.cameAfter.set(spectrum, { sound: this.soundSeconds, gaps: this.gapSeconds });
  }
  /** Compares the time of a block of `blockSeconds` with the time that it was due, and adds a gap. Blocks that come all at once after a busy moment of the page take their gap back. */
  private countGap(blockSeconds: number): void {
    this.soundSeconds += blockSeconds;
    const now = performance.now(), late = (now - this.heardUntil) / 1000 - blockSeconds;
    if (Math.abs(late) <= SMALLEST_GAP_SECONDS) { this.heardUntil += blockSeconds * 1000; return; }
    if (Number.isFinite(late)) this.gapSeconds += late; // The first block of all has no gap before it.
    this.heardUntil = now;
  }
  /** Removes the samples that the worker still holds. Why: after a pause, the next windows would else hold sound from before it. */
  forgetSamples(): void { this.worker?.postMessage({ forgetSamples: true }); }
  /** Calls the listener after each new display spectrum. Why: CM-6 3D draws again, more often than the windows come. */
  onDisplay(listener: () => void): void { this.displayed.add(listener); }
  /** Stops the analysis: ends the worker. Nothing runs, and the purge removes the old history. Why: the rack goes off the screen. */
  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.forgetDisplay();
    this.beatInBar = -1;
  }
  /** Calls the listener after each new window or purge. Why: the rack draws again. */
  onChange(listener: () => void): void { this.changed.add(listener); }
  /** Sends one metered block to the worker: left and right mixed to mono, transferred (not copied two times). Why: the engine's block tap calls it. */
  push(left: Float32Array, right: Float32Array, rate: number): void {
    this.pushedAt = performance.now();
    this.countGap(left.length / rate);
    if (!this.worker) return;
    const samples = new Float32Array(left.length);
    const both = right && right.length === left.length && right !== left;
    for (let index = 0; index < samples.length; index++) samples[index] = both ? (left[index]! + right[index]!) * 0.5 : left[index]!;
    this.worker.postMessage({ samples, rate }, [samples.buffer]);
  }
}

/** The one SCANALYZERS analysis of the page. Why: the rack uses it. */
export const scan = new Scan();
