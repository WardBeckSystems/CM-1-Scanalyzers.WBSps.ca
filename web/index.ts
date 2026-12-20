/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * SCANALYZERS: the Scanalyzer's song analyzer (APK.audio SCANALYZER.Like.audio, Song Glide) as a rack, live on what
 * the XTM meters. Each row of Song Glide is a module, and the guitar tuner is one more (a rack of ten):
 * - CM-1 CHORDS, 3 units: the key and the chord now. History: the 12 pitch classes and each chord change.
 * - CM-2 NOTES, 3 units: the notes that sound. History: max. five voice lines over a keyboard.
 *   EXPORT MIDI: the voice lines of the whole history (max. 5 minutes) as a .mid file (user, 2026-12-16).
 * - CM-3 RHYTHM, 2 units: the tempo and the beat in the bar. History: the attacks, the beats and the bars.
 * - CM-4 GUITAR, 2 units: the tuner (the nearest note and its cents) and the shape of the chord. History: the cents.
 * - CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY: the second rack.
 * SLOW on CM-1 (user, 2026-12-04: "a slower version or less detailed drawing one … with a probability"): the history
 * shows a chord guess each 2 s (the sum of the windows' pitch classes), the likeliest three and their probabilities.
 * Each history goes down from the top (the newest), 0.1 s for each step. The wheel goes back through 5 minutes.
 * Ctrl+wheel (a trackpad pinch) zooms: the time on all modules together, and across NOTES (the keys) and the GUITAR
 * cents about the pointer. A double click goes back to now, without zoom.
 * Why: the user asked for the Scanalyzer's data tools in the XTM (user, 2026-12-05: "all of them in the data
 * scanalizers"). The analysis is in engine.ts and glide.ts. Each module has one file (CM-1.ts … CM-7.ts), and the
 * shared parts are in kit.ts. This file is the rack. Used by: the XTM src/app.ts.
 */
import { audio } from '../../src/audio/audio-engine';
import { scan } from './scan';
import { onShown, ShownFrames } from '../../src/modules/visible-loop';
import { chordOdds, noteName, VOICES } from './glide';
import { ascii, clamp, dotMatrix, sized, zoom, ZOOM_START } from './kit';
import { BLOCK, drawChords, drawGuesses, sumChroma } from '../CM-1.WBSps.ca/web/CM-1';
import { drawNotes } from '../CM-2.WBSps.ca/web/CM-2';
import { downloadMidi, hasNotes } from '../CM-2.WBSps.ca/web/midi-file';
import { drawRhythm } from '../CM-3.WBSps.ca/web/CM-3';
import { FaceBall, faceBallFace } from '../../src/modules/faceball';
import { drawCents, drawShape, drawTuner, tuning } from '../CM-4.WBSps.ca/web/CM-4';
import { drawSpectrum, hertzText } from '../CM-5.WBSps.ca/web/CM-5';
import { drawRidges, drawWaterfall } from '../CM-6.WBSps.ca/web/CM-6';
import { drawAssay } from '../CM-7.WBSps.ca/web/CM-7';

/** The localStorage key of SLOW on CM-1. */
const SLOW_KEY = 'xtm.sz.slow';
/** True when SLOW is on. Why: CM-1 then shows the chord guesses. */
let slow = (() => { try { return localStorage.getItem(SLOW_KEY) === '1'; } catch { return false; } })();
/** The localStorage key of 3D on CM-6: the waterfall flat (the Scanalyzer's Sunset spectrogram) or as ridgelines (its 3D spectrum). */
const RIDGE_KEY = 'xtm.sz.3d';
/** True when 3D is on CM-6. */
let ridge = (() => { try { return localStorage.getItem(RIDGE_KEY) === '1'; } catch { return false; } })();

/** The id of a module in the rack. */
type ModId = 'chords' | 'notes' | 'rhythm' | 'guitar' | 'spectrum' | 'waterfall' | 'assay';
/** The modules of the two racks: id, model number, name, width in units and the widths of its screens. Why: slot builds each module from it. */
const MODS: { id: ModId; model: string; does: string; units: number; screens: number[] }[] = [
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
  /** True while no input comes: CM-5, CM-6 and CM-7 then show their scale and NO INPUT. */
  private quiet = true;
  private screens = new Map<string, string>();
  /** What the beat lamps, the tuner and the chord box show now (drawn again only after a change). */
  private beat = -2;
  private drawn = { tuner: '', shape: '' };
  /** Keeps the container. Why: build fills it. */
  constructor(private el: HTMLElement) {}

  /** Builds the racks and connects the lazy analysis, the wheel, the fingers, the keys and the double click. Why: app.ts calls it once. */
  build(): this {
    // Lazy: the metered blocks go to the analysis only while the rack is on the screen (else the tap is off and the worker ended).
    const tap = (l: Float32Array, r: Float32Array, rate: number) => scan.push(l, r, rate);
    const frames = new ShownFrames(() => {
      if (scan.quiet !== this.quiet) { this.quiet = !this.quiet; this.dirty = true; }
      if (!this.dirty) return;
      this.dirty = false;
      this.paint();
    });
    onShown(this.el, (on) => {
      if (on) { scan.start(); audio.blockTaps.add(tap); this.dirty = true; }
      else { audio.blockTaps.delete(tap); scan.stop(); }
    });
    frames.watch(this.el);
    scan.onChange(() => { this.dirty = true; });
    // CM-10 4D FACE BALL (Visualizers.WBSps.ca, through the shell src/modules/faceball.ts) beside the music modules
    // when their rack has 3 free blanks (user, 2026-12-08). It is a spare (rack-ratio.ts): it uses only the blanks' room.
    this.el.innerHTML = `<div class="wbs-bay ir-bay sz-bay">${MODS.map((m) => this.slot(m) + (m.id === 'guitar' ? `<div class="ir-slot sz-slot sz-spare" data-rack-spare data-rack-units="3" style="display:none;width:525px;min-width:525px">${faceBallFace()}</div>` : '')).join('')}</div>`;
    // Each window draws when its tab opens. Why: without input nothing else draws it, and its scale did not show.
    for (const c of this.el.querySelectorAll('canvas[data-sz-hist]')) onShown(c, (on) => { if (on) this.dirty = true; });
    const ball = this.el.querySelector<HTMLCanvasElement>('.sz-spare canvas');
    if (ball) new FaceBall(ball);
    this.el.addEventListener('wheel', (e) => {
      if (!(e.target as HTMLElement).closest('.sz-hist')) return;
      e.preventDefault();
      if (e.ctrlKey) this.zoom(e);
      else this.back = clamp(this.back + Math.sign(e.deltaY) * Math.max(1, Math.round(20 / zoom.row)), 0, Math.max(0, scan.history.length - 10));
      this.dirty = true;
    }, { passive: false });
    // Fingers (touch audit, 2026-12-12): one finger drags the history back and forth; two fingers pinch to zoom, as Ctrl+wheel does.
    const fingers = new Map<number, [number, number]>();
    let drag: { y: number; back: number } | null = null, pinch: { d: number; row: number; lo: number; hi: number; cents: number } | null = null;
    const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; };
    this.el.addEventListener('pointerdown', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLCanvasElement>('.sz-hist');
      if (!c || e.pointerType === 'mouse') return;
      c.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 2) { drag = null; pinch = { d: gap(), row: zoom.row, lo: zoom.lowestNote, hi: zoom.highestNote, cents: zoom.cents }; }
      else if (fingers.size === 1) drag = { y: e.clientY, back: this.back };
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const c = e.target as HTMLCanvasElement;
      if (pinch && fingers.size >= 2) {
        Object.assign(zoom, { row: pinch.row, lo: pinch.lo, hi: pinch.hi, cents: pinch.cents });
        const [a, b] = [...fingers.values()], r = c.getBoundingClientRect();
        this.zoomBy(gap() / pinch.d, c, ((a[0] + b[0]) / 2 - r.left) / (r.width || 1));
      } else if (drag) {
        this.back = clamp(drag.back + Math.round((e.clientY - drag.y) / Math.max(1, zoom.row)), 0, Math.max(0, scan.history.length - 10));
        this.dirty = true;
      }
    });
    const lift = (e: PointerEvent) => { if (!fingers.delete(e.pointerId)) return; if (fingers.size < 2) pinch = null; if (!fingers.size) drag = null; };
    this.el.addEventListener('pointerup', lift);
    this.el.addEventListener('pointercancel', lift);
    this.el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-sz-midi]')) { downloadMidi(scan.history, scan.bpm); return; }
      const k = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sz-slow], [data-sz-3d]');
      if (!k) return;
      const isSlow = k.hasAttribute('data-sz-slow');
      const on = isSlow ? (slow = !slow) : (ridge = !ridge);
      try { localStorage.setItem(isSlow ? SLOW_KEY : RIDGE_KEY, on ? '1' : '0'); } catch {}
      k.classList.toggle('active', on);
      k.setAttribute('aria-pressed', String(on));
      this.dirty = true;
    });
    this.el.addEventListener('dblclick', (e) => { if ((e.target as HTMLElement).closest('.sz-hist')) { this.back = 0; Object.assign(zoom, ZOOM_START); this.dirty = true; } });
    return this;
  }

  /** Zooms for Ctrl+wheel: in (up) or out. The time on all modules, and the keys or the cents about the pointer. Why: the user looks closely at the history. */
  private zoom(e: WheelEvent): void {
    const c = e.target as HTMLCanvasElement;
    this.zoomBy(Math.exp(-clamp(e.deltaY, -60, 60) * 0.01), c, e.offsetX / (c.clientWidth || 1));
  }

  /** Zooms in by `f` (> 1) or out, about the position `fx` (0 … 1) across `c`. Why: the wheel and the pinch use it. */
  private zoomBy(f: number, c: HTMLCanvasElement, fx: number): void {
    fx = clamp(fx, 0, 1);
    zoom.row = clamp(zoom.row * f, 0.5, 24);
    if (c.dataset.szHist === 'notes') {
      const mid = zoom.lowestNote + fx * (zoom.highestNote - zoom.lowestNote);
      const span = clamp((zoom.highestNote - zoom.lowestNote) / f, 6, ZOOM_START.highestNote - ZOOM_START.lowestNote);
      zoom.lowestNote = clamp(mid - fx * span, ZOOM_START.lowestNote, ZOOM_START.highestNote - span);
      zoom.highestNote = zoom.lowestNote + span;
    } else if (c.dataset.szHist === 'guitar') zoom.cents = clamp(zoom.cents / f, 5, 50);
    this.dirty = true;
  }

  /** Gives the HTML of one module in its rack slot. Why: build puts each module of MODS in the rack. */
  private slot(m: (typeof MODS)[number]): string {
    const w = 175 * m.units;
    const lamps = m.id === 'rhythm' ? `<div class="sz-lamps">${[1, 2, 3, 4].map((n) => `<i data-sz-beat="${n - 1}"><b>${n}</b></i>`).join('')}</div>` : '';
    const keys = m.id === 'chords' ? `<div class="sz-keys"><button type="button" class="wbs-key${slow ? ' active' : ''}" data-sz-slow aria-pressed="${slow}" title="A chord guess each 2 s, with how likely it is">SLOW</button></div>`
      : m.id === 'notes' ? `<div class="sz-keys"><button type="button" class="wbs-key" data-sz-midi disabled title="The notes of the history (5 minutes at most) as a MIDI file, a track for each voice">EXPORT MIDI</button></div>`
      : m.id === 'waterfall' ? `<div class="sz-keys"><button type="button" class="wbs-key${ridge ? ' active' : ''}" data-sz-3d aria-pressed="${ridge}" title="The spectra as ridgelines, the newest at the front">3D</button></div>` : '';
    const box = m.id === 'guitar' ? '<canvas class="sz-tuner" data-sz-tuner></canvas>' : '';
    const shape = m.id === 'guitar' ? '<canvas class="sz-shape" data-sz-shape></canvas>' : '';
    return `<div class="ir-slot sz-slot" data-rack-units="${m.units}" style="width:${w}px;min-width:${w}px">
      <section class="wbs-mod ir-mod sz-mod" data-sz="${m.id}" style="--rack-units:${m.units}" aria-label="${m.model} ${m.does}">
        <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${m.model}</span></div>
        <div class="wbs-mod-grp sz-face">
          <div class="sz-screens">${m.screens.map((c, i) => `<div class="sz-screen" data-sz-screen="${m.id}${i}" style="flex:${c}"></div>`).join('')}</div>
          ${lamps}${keys}${box}
          <canvas class="sz-hist" data-sz-hist="${m.id}"></canvas>
          ${shape}
        </div>
        <div class="wbs-mod-does">${m.does}</div>
      </section></div>`;
  }

  /** Writes a text on a red screen, only when it changes. Why: a dot-matrix SVG is costly to build. */
  private screen(key: string, text: string, cols: number): void {
    if (this.screens.get(key) === text) return;
    this.screens.set(key, text);
    const el = this.el.querySelector(`[data-sz-screen="${key}"]`);
    if (el) el.innerHTML = dotMatrix(text, cols);
  }

  /** Draws the screens, the beat lamps, each history, the tuner and the chord box. Why: the frame loop calls it after each change. */
  private paint(): void {
    const h = scan.history;
    this.back = Math.min(this.back, Math.max(0, h.length - 10)); // The purge can remove history during a scroll-back.
    const live = this.back === 0;
    const end = h.length - this.back;
    const now = h[end - 1];
    const ago = live ? '' : `-${((this.back * 0.1) | 0)}S`;
    // The screens: now, or the moment at the top of the history after a scroll back.
    this.screen('chords0', ago || ascii(scan.key?.name ?? '--'), 8);
    // SLOW: the guess of the 2 s up to the top of the history, and its probability.
    const guess = slow ? chordOdds(sumChroma(h, Math.max(0, end - BLOCK), end))[0] : undefined;
    this.screen('chords1', slow ? (guess ? `${ascii(guess.name)} ${Math.round(guess.probability * 100)}%` : '--') : ascii(now?.chord ?? '--'), slow ? 10 : 8);
    // Each voice in its own place, three characters each (user, 2026-12-05: "always be 3 chars so they dont bounce
    // around"). D3 and C#3 have the same width. A quiet voice is blank.
    const voices = now ? [...now.voices] : [];
    const notes = Array.from({ length: VOICES }, (_, k) => { const v = voices[k]; return (v === undefined || isNaN(v) ? '' : ascii(noteName(v))).padEnd(3).slice(0, 3); });
    this.screen('notes0', notes.some((n) => n.trim()) ? notes.join(' ') : '--', VOICES * 4 - 1);
    const midi = this.el.querySelector<HTMLButtonElement>('[data-sz-midi]');
    if (midi) midi.disabled = !hasNotes(h);
    this.screen('rhythm0', scan.bpm > 0 ? `${scan.bpm.toFixed(1)} BPM` : '--- BPM', 9);
    const t = tuning(now?.pitchHertz ?? -1);
    this.screen('guitar0', t ? `${ascii(t.note)} ${t.cents >= 0 ? '+' : ''}${t.cents}C` : '--', 9);
    const pk = now && now.peakHertz > 0 ? now : null;
    const none = live && this.quiet;
    this.screen('spectrum0', none ? 'NO INPUT' : pk ? `${ascii(noteName(Math.round(69 + 12 * Math.log2(pk.peakHertz / 440))))} ${hertzText(pk.peakHertz)}` : '--', 9);
    this.screen('waterfall0', none ? 'NO INPUT' : pk ? `${Math.round(pk.peakDecibels)} DBFS` : '-- DBFS', 9);
    this.screen('assay0', none ? 'NO INPUT' : now && now.crest > 0 ? `CF ${now.crest.toFixed(1)}DB` : 'CF --', 9);
    const beat = live ? scan.beatInBar : -1;
    if (beat !== this.beat) {
      this.beat = beat;
      this.el.querySelectorAll<HTMLElement>('[data-sz-beat]').forEach((b) => b.classList.toggle('sz-on', Number(b.dataset.szBeat) === beat));
    }
    const rows = h.slice(Math.max(0, end - Math.ceil(800 / zoom.row)), end).reverse(); // The newest first.
    for (const c of this.el.querySelectorAll<HTMLCanvasElement>('canvas[data-sz-hist]')) {
      const g = sized(c);
      if (!g) continue;
      const id = c.dataset.szHist as ModId;
      if (id === 'chords') { if (slow) drawGuesses(g, h, end); else drawChords(g, rows); }
      else if (id === 'notes') drawNotes(g, rows);
      else if (id === 'rhythm') drawRhythm(g, rows);
      else if (id === 'spectrum') drawSpectrum(g, none ? [] : rows); // The spectrum is now: without input it is only the scale.
      else if (id === 'waterfall') { if (ridge) drawRidges(g, rows); else drawWaterfall(g, rows); }
      else if (id === 'assay') drawAssay(g, rows);
      else drawCents(g, rows);
    }
    // Draw the tuner and the chord box again only when their content, their size or the theme changed.
    const look = `${document.documentElement.className}|${document.body.className}`;
    const tuner = this.el.querySelector<HTMLCanvasElement>('canvas[data-sz-tuner]');
    const tk = tuner && `${look}|${tuner.clientWidth}x${tuner.clientHeight}|${t ? `${t.note}${t.cents}/${t.string}` : ''}`;
    if (tuner && tk !== this.drawn.tuner) { this.drawn.tuner = tk!; const tg = sized(tuner); if (tg) drawTuner(tg, t); }
    const shape = this.el.querySelector<HTMLCanvasElement>('canvas[data-sz-shape]');
    const sk = shape && `${look}|${shape.clientWidth}x${shape.clientHeight}|${now?.chord ?? ''}`;
    if (shape && sk !== this.drawn.shape) { this.drawn.shape = sk!; const sg = sized(shape); if (sg) drawShape(sg, now?.chord ?? null); }
  }
}
