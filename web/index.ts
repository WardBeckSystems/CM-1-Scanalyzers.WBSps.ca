/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * SCANALYZERS: the Scanalyzer's song analyzer (APK.audio SCANALYZER.Like.audio, Song Glide) as a rack, live on what
 * the XTM (Ward-Beck XTM console) meters. Each row of Song Glide is a module, and the guitar tuner is one more (a rack of ten):
 * - CM-1 CHORDS, 3 units: the key and the chord now. History: the 12 pitch classes and each chord change.
 * - CM-2 NOTES, 3 units: the notes that sound. History: at most five voice lines over a keyboard.
 *   EXPORT MIDI (Musical Instrument Digital Interface): the voice lines of the whole history (at most 5 minutes) as a .mid file (user, 2026-12-16).
 * - CM-3 RHYTHM, 2 units: the tempo and the beat in the bar. History: the attacks, the beats and the bars.
 * - CM-4 GUITAR, 2 units: the tuner (the nearest note and its cents) and the shape of the chord. History: the cents.
 * - CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY: the second rack.
 * SLOW on CM-1 (user, 2026-12-04: "a slower version or less detailed drawing one … with a probability"): the history
 * shows a chord guess each 2 seconds (the sum of the windows' pitch classes), the likeliest three and their probabilities.
 * Each history goes down from the top (the newest), 0.1 seconds for each step. The wheel goes back through 5 minutes.
 * Control+wheel (a trackpad pinch) zooms: the time on all modules together, and across NOTES (the keys) and the GUITAR
 * cents about the pointer. A double click goes back to now, without zoom.
 * Why: the user asked for the Scanalyzer's data tools in the XTM (user, 2026-12-05: "all of them in the data
 * scanalizers"). The analysis is in engine.ts and glide.ts. Each module has one file (CM-1.ts … CM-7.ts), and the
 * shared parts are in kit.ts. This file is the rack. Used by: the XTM src/app.ts.
 */
import { audio } from '../../src/audio/audio-engine';
import { scan } from './scan';
import { HOP_SECONDS } from './engine';
import { onShown, ShownFrames } from '../../src/modules/visible-loop';
import { chordOdds, noteName, VOICES } from './glide';
import { ascii, clamp, dotMatrix, sized, zoom, ZOOM_START, type Surface } from './kit';
import type { AnalysisWindow } from './engine';
import { BLOCK, drawChords, drawGuesses, sumChroma } from '../SUB MODULE - CM-1.WBSps.ca/web/CM-1';
import { drawNotes } from '../SUB MODULE - CM-2.WBSps.ca/web/CM-2';
import { downloadMidi, hasNotes } from '../SUB MODULE - CM-2.WBSps.ca/web/midi-file';
import { drawRhythm } from '../SUB MODULE - CM-3.WBSps.ca/web/CM-3';
import { FaceBall, faceBallFace } from '../../src/modules/faceball';
import { drawCents, drawShape, drawTuner, tuning } from '../SUB MODULE - CM-4.WBSps.ca/web/CM-4';
import { drawSpectrum, hertzText } from '../SUB MODULE - CM-5.WBSps.ca/web/CM-5';
import { drawRidges, drawWaterfall } from '../SUB MODULE - CM-6.WBSps.ca/web/CM-6';
import { attachLevelScale, levelScaleHtml } from '../SUB MODULE - CM-6.WBSps.ca/web/level-scale';
import { levelWindow, onLevelWindowChange } from '../../src/modules/level-window';
import { RoomClient, roomWords, slicesOfReply, type RoomSlices } from '../SUB MODULE - CM-6.WBSps.ca/web/room';
import { openDotMenu } from '../../src/views/xtm/lib/dot-select';
import { advanceCapture, CAPTURE_LENGTH_START, CAPTURE_LENGTHS, isAboveThreshold, nextCaptureLength, pressTrigger, type Capture } from '../SUB MODULE - CM-6.WBSps.ca/web/capture';
import { DECIBEL_FLOOR } from './engine';
import { drawAssay } from '../SUB MODULE - CM-7.WBSps.ca/web/CM-7';

/** The localStorage key of SLOW on CM-1. */
const SLOW_KEY = 'xtm.sz.slow';
/** True when SLOW is on. Why: CM-1 then shows the chord guesses. */
let slow = (() => { try { return localStorage.getItem(SLOW_KEY) === '1'; } catch { return false; } })();
/** The localStorage key of 3D (three-dimensional) on CM-6: the waterfall flat (the Scanalyzer's Sunset spectrogram) or as a surface coloured by level (its 3D spectrum). */
const RIDGE_KEY = 'xtm.sz.3d';
/** True when 3D is on CM-6. */
let ridge = (() => { try { return localStorage.getItem(RIDGE_KEY) === '1'; } catch { return false; } })();

/** The localStorage key of the trigger capture's length on CM-6, in seconds. */
const TRIGGER_KEY = 'xtm.sz.trigger-seconds';
/** The trigger capture's length on CM-6, in seconds. */
let triggerSeconds = (() => { try { const kept = Number(localStorage.getItem(TRIGGER_KEY)); return CAPTURE_LENGTHS.includes(kept) ? kept : CAPTURE_LENGTH_START; } catch { return CAPTURE_LENGTH_START; } })();
/** Gives the words of the length key. */
const lengthWords = (seconds: number) => (seconds < 1 ? `${seconds * 1000} MS` : `${seconds} S`);
/** True when a window's loudest band is above the threshold: the floor line of CM-6's scale. */
const isAboveFloor = (row: AnalysisWindow | undefined) => !!row && isAboveThreshold(row, levelWindow().floor, DECIBEL_FLOOR);
/** True when input comes now and its newest window is above the threshold. Why: without input the newest window is old. */
const isAboveFloorNow = () => !scan.quiet && isAboveFloor(scan.history[scan.history.length - 1]);
/** The localStorage key of the range of CM-6: FULL (30 hertz to 16 kilohertz) or BASS (20 to 250 hertz). */
const BASS_KEY = 'xtm.sz.bass';
/** True when CM-6 shows the BASS range. */
let bass = (() => { try { return localStorage.getItem(BASS_KEY) === '1'; } catch { return false; } })();

/** The id of a module in the rack. */
type ModuleId = 'chords' | 'notes' | 'rhythm' | 'guitar' | 'spectrum' | 'waterfall' | 'assay';
/** The modules of the two racks: id, model number, name, width in units and the widths of its screens. Why: slot builds each module from it. */
const MODULES: { id: ModuleId; model: string; does: string; units: number; screens: number[] }[] = [
  { id: 'chords', model: 'CM-1', does: 'CHORDS', units: 3, screens: [8, 8] },
  { id: 'notes', model: 'CM-2', does: 'NOTES', units: 3, screens: [17] },
  { id: 'rhythm', model: 'CM-3', does: 'RHYTHM', units: 2, screens: [9] },
  { id: 'guitar', model: 'CM-4', does: 'GUITAR', units: 2, screens: [9] },
  // The Scanalyzer's other data tools (user, 2026-12-05: "all of them in the data scanalizers"): a second rack of ten.
  { id: 'spectrum', model: 'CM-5', does: 'SPECTRUM', units: 4, screens: [9] },
  { id: 'waterfall', model: 'CM-6', does: 'WATERFALL', units: 4, screens: [9] },
  { id: 'assay', model: 'CM-7', does: 'ASSAY', units: 2, screens: [9] },
];

/** The SCANALYZERS racks: the modules, their screens, the scroll and zoom of the history. Why: app.ts makes one. */
export class ScanalyzersView {
  /** The number of windows back from now (the wheel); 0 = live. */
  private back = 0;
  private dirty = true;
  /** True when a display spectrum came: only CM-6 3D draws again. */
  private ridgeDirty = false;
  /** True while no input comes: CM-5, CM-6 and CM-7 then show their scale and NO INPUT. */
  private quiet = true;
  /** The whole seconds of the gap that lasts now, as the ages on the screen count them. */
  private openGap = 0;
  private screens = new Map<string, string>();
  /** What the beat lamps, the tuner and the chord box show now (drawn again only after a change). */
  private beat = -2;
  private drawn = { tuner: '', shape: '' };
  /** The trigger capture of CM-6, and the newest window that it has taken. */
  private capture: Capture<AnalysisWindow> = { phase: 'live' };
  private captured: AnalysisWindow | undefined;
  /** The measured decay of a room on CM-6: the Tap's client, what it measured, and whether ROOM shows it. */
  private room = new RoomClient(() => this.roomChanged());
  private measured: RoomSlices | null = null;
  private roomShown = false;
  private roomState = '';
  /** Keeps the container. Why: build fills it. */
  constructor(private element: HTMLElement) {}

  /** Builds the racks and connects the lazy analysis, the wheel, the fingers, the keys and the double click. Why: app.ts calls it once. */
  build(): this {
    // Lazy: the metered blocks go to the analysis only while the rack is on the screen (else the tap is off and the worker ended).
    const tap = (left: Float32Array, right: Float32Array, rate: number) => scan.push(left, right, rate);
    const frames = new ShownFrames(() => {
      if (scan.quiet !== this.quiet) {
        this.quiet = !this.quiet;
        this.dirty = true;
        // The input stopped during a capture: freeze what was kept. The analysis clock counts samples, so it shows no gap.
        if (this.quiet && this.capture.phase === 'capturing') { this.capture = { phase: 'frozen', rows: this.capture.rows }; this.showTrigger(); }
      }
      // Without input the history stands, and its ages go up: draw them again each second.
      const openGap = Math.floor(scan.openGapSeconds);
      if (openGap !== this.openGap) { this.openGap = openGap; if (scan.history.length) this.dirty = true; }
      if (this.dirty) { this.dirty = false; this.ridgeDirty = false; this.paint(); }
      else if (this.ridgeDirty) { this.ridgeDirty = false; this.paintRidges(); }
    });
    onShown(this.element, (on) => {
      if (on) { scan.start(); audio.blockTaps.add(tap); this.dirty = true; }
      else { audio.blockTaps.delete(tap); scan.stop(); }
    });
    frames.watch(this.element);
    scan.onChange(() => {
      this.dirty = true;
      // The capture takes each window as it comes, not only the ones that are drawn.
      const newest = scan.history[scan.history.length - 1];
      if (!newest || newest === this.captured) return;
      this.captured = newest;
      const before = this.capture.phase;
      this.capture = advanceCapture(this.capture, newest, isAboveFloor(newest), triggerSeconds);
      if (before !== this.capture.phase) this.showTrigger();
    });
    onLevelWindowChange(() => {
      // A new floor moves the threshold: an armed capture compares the level with it again, so that the move alone does not start it.
      if (this.capture.phase === 'armed') this.armOrRelease({ phase: 'live' });
      this.dirty = true;
    });
    scan.onDisplay(() => { if (this.back === 0) this.ridgeDirty = true; });
    // CM-10 4D FACE BALL (Visualizers.WBSps.ca, through the shell src/modules/faceball.ts) beside the music modules
    // when their rack has 3 free blanks (user, 2026-12-08). It is a spare (rack-ratio.ts): it uses only the blanks' room.
    this.element.innerHTML = `<div class="wbs-bay ir-bay sz-bay">${MODULES.map((moduleEntry) => this.slot(moduleEntry) + (moduleEntry.id === 'guitar' ? `<div class="ir-slot sz-slot sz-spare" data-rack-spare data-rack-units="3" style="display:none;width:525px;min-width:525px">${faceBallFace()}</div>` : '')).join('')}</div>`;
    attachLevelScale(this.element); // CM-6's floor and ceiling.
    // Each window draws when its tab opens. Why: without input nothing else draws it, and its scale did not show.
    for (const histogramCanvas of this.element.querySelectorAll('canvas[data-sz-hist]')) onShown(histogramCanvas, (on) => { if (on) this.dirty = true; });
    // The display spectra only while 3D is on and the CM-6 window shows: it is on another tab than the music modules.
    const waterfallCanvas = this.element.querySelector('canvas[data-sz-hist="waterfall"]');
    if (waterfallCanvas) onShown(waterfallCanvas, (on) => scan.wantDisplay(on && ridge));
    const ball = this.element.querySelector<HTMLCanvasElement>('.sz-spare canvas');
    if (ball) new FaceBall(ball);
    this.element.addEventListener('wheel', (wheelEvent) => {
      if (!(wheelEvent.target as HTMLElement).closest('.sz-hist')) return;
      wheelEvent.preventDefault();
      if (wheelEvent.ctrlKey) this.wheelZoom(wheelEvent);
      else this.back = clamp(this.back + Math.sign(wheelEvent.deltaY) * Math.max(1, Math.round(20 / zoom.row)), 0, Math.max(0, scan.history.length - 10));
      this.dirty = true;
    }, { passive: false });
    // Fingers (touch audit, 2026-12-12): one finger drags the history back and forth; two fingers pinch to zoom, as Control+wheel does.
    const fingers = new Map<number, [number, number]>();
    let drag: { startVertical: number; back: number } | null = null, pinch: { fingerGap: number; row: number; lowestNote: number; highestNote: number; cents: number } | null = null;
    const measureGap = () => { const [firstFinger, secondFinger] = [...fingers.values()]; return Math.hypot(secondFinger[0] - firstFinger[0], secondFinger[1] - firstFinger[1]) || 1; };
    this.element.addEventListener('pointerdown', (pointerEvent) => {
      const canvas = (pointerEvent.target as HTMLElement).closest<HTMLCanvasElement>('.sz-hist');
      if (!canvas || pointerEvent.pointerType === 'mouse') return;
      canvas.setPointerCapture(pointerEvent.pointerId);
      fingers.set(pointerEvent.pointerId, [pointerEvent.clientX, pointerEvent.clientY]);
      if (fingers.size === 2) { drag = null; pinch = { fingerGap: measureGap(), row: zoom.row, lowestNote: zoom.lowestNote, highestNote: zoom.highestNote, cents: zoom.cents }; }
      else if (fingers.size === 1) drag = { startVertical: pointerEvent.clientY, back: this.back };
    });
    this.element.addEventListener('pointermove', (pointerEvent) => {
      if (!fingers.has(pointerEvent.pointerId)) return;
      fingers.set(pointerEvent.pointerId, [pointerEvent.clientX, pointerEvent.clientY]);
      const canvas = pointerEvent.target as HTMLCanvasElement;
      if (pinch && fingers.size >= 2) {
        Object.assign(zoom, { row: pinch.row, lowestNote: pinch.lowestNote, highestNote: pinch.highestNote, cents: pinch.cents } satisfies typeof zoom);
        const [firstFinger, secondFinger] = [...fingers.values()], bounds = canvas.getBoundingClientRect();
        this.zoomBy(measureGap() / pinch.fingerGap, canvas, ((firstFinger[0] + secondFinger[0]) / 2 - bounds.left) / (bounds.width || 1));
      } else if (drag) {
        this.back = clamp(drag.back + Math.round((pointerEvent.clientY - drag.startVertical) / Math.max(1, zoom.row)), 0, Math.max(0, scan.history.length - 10));
        this.dirty = true;
      }
    });
    const lift = (pointerEvent: PointerEvent) => { if (!fingers.delete(pointerEvent.pointerId)) return; if (fingers.size < 2) pinch = null; if (!fingers.size) drag = null; };
    this.element.addEventListener('pointerup', lift);
    this.element.addEventListener('pointercancel', lift);
    this.element.addEventListener('click', (clickEvent) => {
      if ((clickEvent.target as HTMLElement).closest('[data-sz-midi]')) { downloadMidi(scan.history, scan.bpm); return; }
      if ((clickEvent.target as HTMLElement).closest('[data-sz-trigger]')) {
        this.armOrRelease(this.capture);
        this.showTrigger();
        this.dirty = true;
        return;
      }
      const lengthKey = (clickEvent.target as HTMLElement).closest<HTMLButtonElement>('[data-sz-length]');
      if (lengthKey) {
        triggerSeconds = nextCaptureLength(triggerSeconds);
        try { localStorage.setItem(TRIGGER_KEY, String(triggerSeconds)); } catch {}
        lengthKey.textContent = lengthWords(triggerSeconds);
        return;
      }
      const roomKey = (clickEvent.target as HTMLElement).closest<HTMLButtonElement>('[data-sz-microphone], [data-sz-sweep], [data-sz-room]');
      if (roomKey) { void this.roomPress(roomKey); return; }
      const rangeButton = (clickEvent.target as HTMLElement).closest<HTMLButtonElement>('[data-sz-bass]');
      if (rangeButton) {
        bass = !bass;
        try { localStorage.setItem(BASS_KEY, bass ? '1' : '0'); } catch {}
        rangeButton.classList.toggle('active', bass);
        rangeButton.setAttribute('aria-pressed', String(bass));
        rangeButton.textContent = bass ? 'BASS' : 'FULL';
        this.dirty = true;
        return;
      }
      const keyButton = (clickEvent.target as HTMLElement).closest<HTMLButtonElement>('[data-sz-slow], [data-sz-3d]');
      if (!keyButton) return;
      const isSlow = keyButton.hasAttribute('data-sz-slow');
      const on = isSlow ? (slow = !slow) : (ridge = !ridge);
      try { localStorage.setItem(isSlow ? SLOW_KEY : RIDGE_KEY, on ? '1' : '0'); } catch {}
      if (!isSlow) scan.wantDisplay(on);
      keyButton.classList.toggle('active', on);
      keyButton.setAttribute('aria-pressed', String(on));
      this.dirty = true;
    });
    this.element.addEventListener('dblclick', (mouseEvent) => { if ((mouseEvent.target as HTMLElement).closest('.sz-hist')) { this.back = 0; Object.assign(zoom, ZOOM_START); this.dirty = true; } });
    return this;
  }

  /** Presses TRIGGER on `capture`. In a pause the analysis still holds the last sound: it is forgotten, so that it does not start the capture when input comes again. */
  private armOrRelease(capture: Capture<AnalysisWindow>): void {
    this.capture = pressTrigger(capture, isAboveFloorNow());
    if (this.capture.phase === 'armed' && scan.quiet) scan.forgetSamples();
  }

  /** Lights the TRIGGER key while the capture is armed, capturing or frozen. */
  private showTrigger(): void {
    const triggerKey = this.element.querySelector('[data-sz-trigger]');
    triggerKey?.classList.toggle('active', this.capture.phase !== 'live');
    triggerKey?.setAttribute('aria-pressed', String(this.capture.phase !== 'live'));
  }

  /** The microphone, SWEEP and ROOM keys of CM-6. Why: a sweep is started by its own key and by nothing else. */
  private async roomPress(key: HTMLButtonElement): Promise<void> {
    if (key.hasAttribute('data-sz-sweep')) {
      await this.room.send(this.room.running ? { stop: true } : { start: true });
      return;
    }
    await this.room.read();
    const reply = this.room.reply;
    if (key.hasAttribute('data-sz-microphone')) {
      if (!reply) return;
      const choices = reply.flows.map((flow) => ({ value: flow.id, label: flow.label || flow.id }));
      openDotMenu(key, choices, reply.input, (value) => void this.room.send({ input: value }), key, 'Measurement microphone');
      return;
    }
    this.measured ??= slicesOfReply(reply);
    this.roomShown = !this.roomShown && !!this.measured;
    this.roomChanged();
  }

  /** Takes a new state of the measurement: a new result is kept and shown. */
  private roomChanged(): void {
    const state = this.room.reply?.state ?? '';
    if (state === 'done' && (this.roomState === 'running' || this.roomState === 'computing')) {
      this.measured = slicesOfReply(this.room.reply);
      this.roomShown = !!this.measured;
    }
    this.roomState = state;
    const lit = (selector: string, on: boolean) => {
      const key = this.element.querySelector(selector);
      key?.classList.toggle('active', on);
      key?.setAttribute('aria-pressed', String(on));
    };
    lit('[data-sz-sweep]', this.room.running);
    lit('[data-sz-room]', this.roomShown);
    this.dirty = true;
  }

  /** Zooms for Control+wheel: in (up) or out. The time on all modules, and the keys or the cents about the pointer. Why: the user looks closely at the history. */
  private wheelZoom(wheelEvent: WheelEvent): void {
    const canvas = wheelEvent.target as HTMLCanvasElement;
    this.zoomBy(Math.exp(-clamp(wheelEvent.deltaY, -60, 60) * 0.01), canvas, wheelEvent.offsetX / (canvas.clientWidth || 1));
  }

  /** Zooms in by `factor` (> 1) or out, about the position `position` (0 … 1) across `canvas`. Why: the wheel and the pinch use it. */
  private zoomBy(factor: number, canvas: HTMLCanvasElement, position: number): void {
    position = clamp(position, 0, 1);
    zoom.row = clamp(zoom.row * factor, 0.5, 24);
    if (canvas.dataset.szHist === 'notes') {
      const middle = zoom.lowestNote + position * (zoom.highestNote - zoom.lowestNote);
      const span = clamp((zoom.highestNote - zoom.lowestNote) / factor, 6, ZOOM_START.highestNote - ZOOM_START.lowestNote);
      zoom.lowestNote = clamp(middle - position * span, ZOOM_START.lowestNote, ZOOM_START.highestNote - span);
      zoom.highestNote = zoom.lowestNote + span;
    } else if (canvas.dataset.szHist === 'guitar') zoom.cents = clamp(zoom.cents / factor, 5, 50);
    this.dirty = true;
  }

  /** Gives the HTML (HyperText Markup Language) of one module in its rack slot. Why: build puts each module of MODS in the rack. */
  private slot(moduleEntry: (typeof MODULES)[number]): string {
    const slotWidth = 175 * moduleEntry.units;
    const lamps = moduleEntry.id === 'rhythm' ? `<div class="sz-lamps">${[1, 2, 3, 4].map((beatNumber) => `<i data-sz-beat="${beatNumber - 1}"><b>${beatNumber}</b></i>`).join('')}</div>` : '';
    const keys = moduleEntry.id === 'chords' ? `<div class="sz-keys"><button type="button" class="wbs-key${slow ? ' active' : ''}" data-sz-slow aria-pressed="${slow}" title="A chord guess each 2 s, with how likely it is">SLOW</button></div>`
      : moduleEntry.id === 'notes' ? `<div class="sz-keys"><button type="button" class="wbs-key" data-sz-midi disabled title="The notes of the history (5 minutes at most) as a MIDI file, a track for each voice">EXPORT MIDI</button></div>`
      : moduleEntry.id === 'waterfall' ? `<div class="sz-keys"><button type="button" class="wbs-key${bass ? ' active' : ''}" data-sz-bass aria-pressed="${bass}" title="The range: FULL, 30 Hz to 16 kHz, or BASS, 20 to 250 Hz">${bass ? 'BASS' : 'FULL'}</button><button type="button" class="wbs-key${ridge ? ' active' : ''}" data-sz-3d aria-pressed="${ridge}" title="The spectra as a surface coloured by level, the newest at the front">3D</button><button type="button" class="wbs-key" data-sz-trigger aria-pressed="false" title="Wait until the level rises above the floor line, capture what follows and freeze it. Press again to go live">TRIGGER</button><button type="button" class="wbs-key" data-sz-length title="How long the capture after the trigger is. Press to change it">${lengthWords(triggerSeconds)}</button></div><div class="sz-keys"><button type="button" class="wbs-key" data-sz-microphone aria-haspopup="listbox" title="The flow of the measurement microphone">MIC</button><button type="button" class="wbs-key" data-sz-sweep aria-pressed="false" title="Play the sweep on the flow wbs-room-sweep and measure the room. Send that flow to the loudspeaker first. Press again to stop">SWEEP</button><button type="button" class="wbs-key" data-sz-room aria-pressed="false" title="Show the measured decay of the room">ROOM</button></div>` : '';
    const box = moduleEntry.id === 'guitar' ? '<canvas class="sz-tuner" data-sz-tuner></canvas>' : '';
    const shape = moduleEntry.id === 'guitar' ? '<canvas class="sz-shape" data-sz-shape></canvas>' : '';
    const historyCanvas = `<canvas class="sz-hist" data-sz-hist="${moduleEntry.id}"></canvas>`;
    const historyWindow = moduleEntry.id === 'waterfall' ? `<div class="sz-levels">${historyCanvas}${levelScaleHtml()}</div>` : historyCanvas;
    return `<div class="ir-slot sz-slot" data-rack-units="${moduleEntry.units}" style="width:${slotWidth}px;min-width:${slotWidth}px">
      <section class="wbs-mod ir-mod sz-mod" data-sz="${moduleEntry.id}" style="--rack-units:${moduleEntry.units}" aria-label="${moduleEntry.model} ${moduleEntry.does}">
        <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${moduleEntry.model}</span></div>
        <div class="wbs-mod-grp sz-face">
          <div class="sz-screens">${moduleEntry.screens.map((flex, screenIndex) => `<div class="sz-screen" data-sz-screen="${moduleEntry.id}${screenIndex}" style="flex:${flex}"></div>`).join('')}</div>
          ${lamps}${keys}${box}
          ${historyWindow}
          ${shape}
        </div>
        <div class="wbs-mod-does">${moduleEntry.does}</div>
      </section></div>`;
  }

  /** Writes a text on a red screen, only when it changes. Why: a dot-matrix SVG (Scalable Vector Graphics) is costly to build. */
  private screen(key: string, text: string, columns: number): void {
    if (this.screens.get(key) === text) return;
    this.screens.set(key, text);
    const screenElement = this.element.querySelector(`[data-sz-screen="${key}"]`);
    if (screenElement) screenElement.innerHTML = dotMatrix(text, columns);
  }

  /** Gives the windows of a frozen trigger capture, the newest first, or null while CM-6 is not frozen. */
  private frozenRows(): AnalysisWindow[] | null {
    return this.capture.phase === 'frozen' ? [...this.capture.rows].reverse() : null;
  }

  /** Draws CM-6 3D: live from the display spectra (about 47 each second); after a scroll back from the windows of the history. */
  private ridges(surface: Surface, rows: AnalysisWindow[]): void {
    // A measured decay: the direct sound at the back, the latest slice at the front.
    if (this.roomShown && this.measured) { drawRidges(surface, bass ? this.measured.bass : this.measured.full, this.measured.sliceSeconds, bass, true); return; }
    const frozen = this.frozenRows(); // A frozen capture stays, also when display spectra still come.
    if (frozen) drawRidges(surface, frozen.map((row) => (bass ? row.bassSpectrum : row.spectrum)), HOP_SECONDS, bass, true);
    else if (this.back === 0 && scan.displaySpectra.length) drawRidges(surface, scan.liveSpectra(bass), scan.displaySeconds, bass);
    else drawRidges(surface, rows.map((row) => (bass ? row.bassSpectrum : row.spectrum)), HOP_SECONDS, bass);
  }

  /** Draws only CM-6 3D again, live. Why: a display spectrum comes more often than a window, and the other modules do not change with it. */
  private paintRidges(): void {
    if (!ridge || this.roomShown) return;
    const canvas = this.element.querySelector<HTMLCanvasElement>('canvas[data-sz-hist="waterfall"]');
    const surface = canvas && sized(canvas);
    if (surface) this.ridges(surface, []);
  }

  /** Draws the screens, the beat lamps, each history, the tuner and the chord box. Why: the frame loop calls it after each change. */
  private paint(): void {
    const history = scan.history;
    this.back = Math.min(this.back, Math.max(0, history.length - 10)); // The purge can remove history during a scroll-back.
    const live = this.back === 0;
    const end = history.length - this.back;
    const now = history[end - 1];
    const ago = live ? '' : `-${Math.floor(this.back * HOP_SECONDS + scan.gapsSince(now?.spectrum))}S`;
    // The screens: now, or the moment at the top of the history after a scroll back.
    this.screen('chords0', ago || ascii(scan.key?.name ?? '--'), 8);
    // SLOW: the guess of the 2 seconds up to the top of the history, and its probability.
    const guess = slow ? chordOdds(sumChroma(history, Math.max(0, end - BLOCK), end))[0] : undefined;
    this.screen('chords1', slow ? (guess ? `${ascii(guess.name)} ${Math.round(guess.probability * 100)}%` : '--') : ascii(now?.chord ?? '--'), slow ? 10 : 8);
    // Each voice in its own place, three characters each (user, 2026-12-05: "always be 3 chars so they dont bounce
    // around"). D3 and C#3 have the same width. A quiet voice is blank.
    const voices = now ? [...now.voices] : [];
    const notes = Array.from({ length: VOICES }, (_, voiceIndex) => { const note = voices[voiceIndex]; return (note === undefined || isNaN(note) ? '' : ascii(noteName(note))).padEnd(3).slice(0, 3); });
    this.screen('notes0', notes.some((shown) => shown.trim()) ? notes.join(' ') : '--', VOICES * 4 - 1);
    const midi = this.element.querySelector<HTMLButtonElement>('[data-sz-midi]');
    if (midi) midi.disabled = !hasNotes(history);
    this.screen('rhythm0', scan.bpm > 0 ? `${scan.bpm.toFixed(1)} BPM` : '--- BPM', 9);
    const reading = tuning(now?.pitchHertz ?? -1);
    this.screen('guitar0', reading ? `${ascii(reading.note)} ${reading.cents >= 0 ? '+' : ''}${reading.cents}C` : '--', 9);
    const peakWindow = now && now.peakHertz > 0 ? now : null;
    const none = live && this.quiet;
    this.screen('spectrum0', none ? 'NO INPUT' : peakWindow ? `${ascii(noteName(Math.round(69 + 12 * Math.log2(peakWindow.peakHertz / 440))))} ${hertzText(peakWindow.peakHertz)}` : '--', 9);
    // While the capture waits or holds, the screen says so, with the threshold that it waits at.
    const captureWords = this.capture.phase === 'armed' ? `ARMED ${levelWindow().floor}` : this.capture.phase === 'capturing' ? 'CAPTURE' : this.capture.phase === 'frozen' ? 'FROZEN' : null;
    this.screen('waterfall0', roomWords(this.room.reply, this.room.refused) ?? (this.roomShown ? 'ROOM' : null) ?? captureWords ?? (none ? 'NO INPUT' : peakWindow ? `${Math.round(peakWindow.peakDecibels)} DBFS` : '-- DBFS'), 9);
    this.screen('assay0', none ? 'NO INPUT' : now && now.crest > 0 ? `CF ${now.crest.toFixed(1)}DB` : 'CF --', 9);
    const beat = live ? scan.beatInBar : -1;
    if (beat !== this.beat) {
      this.beat = beat;
      this.element.querySelectorAll<HTMLElement>('[data-sz-beat]').forEach((lamp) => lamp.classList.toggle('sz-on', Number(lamp.dataset.szBeat) === beat));
    }
    const rows = history.slice(Math.max(0, end - Math.ceil(800 / zoom.row)), end).reverse(); // The newest first.
    for (const canvas of this.element.querySelectorAll<HTMLCanvasElement>('canvas[data-sz-hist]')) {
      const surface = sized(canvas);
      if (!surface) continue;
      const id = canvas.dataset.szHist as ModuleId;
      if (id === 'chords') { if (slow) drawGuesses(surface, history, end); else drawChords(surface, rows); }
      else if (id === 'notes') drawNotes(surface, rows);
      else if (id === 'rhythm') drawRhythm(surface, rows);
      else if (id === 'spectrum') drawSpectrum(surface, none ? [] : rows); // The spectrum is now: without input it is only the scale.
      else if (id === 'waterfall') {
        const frozen = this.frozenRows();
        if (ridge || (this.roomShown && this.measured)) this.ridges(surface, rows); else drawWaterfall(surface, frozen ?? rows, bass, !!frozen);
      }
      else if (id === 'assay') drawAssay(surface, rows);
      else drawCents(surface, rows);
    }
    // Draw the tuner and the chord box again only when their content, their size or the theme changed.
    const look = `${document.documentElement.className}|${document.body.className}`;
    const tuner = this.element.querySelector<HTMLCanvasElement>('canvas[data-sz-tuner]');
    const tunerKey = tuner && `${look}|${tuner.clientWidth}x${tuner.clientHeight}|${reading ? `${reading.note}${reading.cents}/${reading.string}` : ''}`;
    if (tuner && tunerKey !== this.drawn.tuner) { this.drawn.tuner = tunerKey!; const tunerSurface = sized(tuner); if (tunerSurface) drawTuner(tunerSurface, reading); }
    const shape = this.element.querySelector<HTMLCanvasElement>('canvas[data-sz-shape]');
    const shapeKey = shape && `${look}|${shape.clientWidth}x${shape.clientHeight}|${now?.chord ?? ''}`;
    if (shape && shapeKey !== this.drawn.shape) { this.drawn.shape = shapeKey!; const shapeSurface = sized(shape); if (shapeSurface) drawShape(shapeSurface, now?.chord ?? null); }
  }
}
