# CM-1-Scanalyzers.WBSps.ca

<!-- made:top -->
No module of its own: The bucket and its engine: each face is a module of its own, and its card is in its own repo (CM-1.WBSps.ca to CM-7.WBSps.ca, mounted here).
<!-- /made:top -->

SCANALYZERS, two buckets of the Ward-Beck XTM's data tools (the SCIENCE drop-up): the Scanalyzer's song analyzer (Song Glide) and its spectrum, waterfall and song assay, live on whatever the XTM meters
(sound card, browser tab or an MXL flow from the TAP). Song Glide's rows are each a module, and a guitar tuner makes
the first bucket ten wide; SPECTRUM, WATERFALL and ASSAY the second. Every module has a red dot-matrix screen and a history beneath it, a window in the theme's meter
face (lamp-lit, its ink and its red, `--sz-*` per theme): newest at the top, 0.1 s a step, five minutes kept and never more (older windows purged, on screen or off); the
wheel goes back; Ctrl+wheel (a trackpad pinch) zooms in: time on all four together, and across NOTES (the keys, named
when wide enough) and the GUITAR cents about the pointer; a double-click returns to now, unzoomed.

| Module | Units | Screen | History |
|---|---|---|---|
| **CM-1 CHORDS** | 3 | the key (Krumhansl-Schmuckler over the last ≈ 20 s), the chord now | the 12 pitch classes lit by their share; each chord where it holds. SLOW (a key, remembered): a chord guess each 2 s, the likeliest three with their probabilities (the screen: the first and its %) |
| **CM-2 NOTES** | 3 | the sounding notes | up to five voice lines over a keyboard, E1 … E7 |
| **CM-3 RHYTHM** | 2 | the tempo; four lamps for the beat in the bar | the attacks, a rule on every beat, red on each downbeat |
| **CM-4 GUITAR** | 2 | the nearest note and its cents | the six strings and a ±50 cent needle; the cents, green within ±5; the chord now as a chord box |
| **CM-5 SPECTRUM** | 4 | the loudest note and its frequency | the spectrum now (120 log bands, 30 Hz … 16 kHz, −96 … 0 dBFS), its peak held over 3 s red, the loudest frequency marked, an A on every octave (the Scanalyzer Examiner's spectrum, live) |
| **CM-6 WATERFALL** | 4 | the loudest band's level, dBFS | the spectra down the window in the Scanalyzer's Sunset colours (its waterfall freq); 3D: the same as ridgelines, the newest at the front (its 3d spectrum) |
| **CM-7 ASSAY** | 2 | the crest factor | the spectral centroid (a log frequency line), the flatness (red, tonal … noise) and the crest factor (a bar), the Scanalyzer's song assay |

`web/scan.ts` hands every metered block (`XtmAudioEngine.blockTaps`) to a Web Worker (`web/worker.ts`), off the page's
thread; there `web/engine.ts` analyses a window of 8192 samples every 0.1 s. The worker runs only while the bucket is on
screen; the history kept stays. `web/glide.ts` is the analysis; each module its own repo, mounted here as `CM-1.WBSps.ca/` CHORDS … `CM-7.WBSps.ca/` ASSAY (CM = Code Module, software only; its drawing in `web/CM-n.ts`), the parts they share in `web/kit.ts`; `web/index.ts` assembles the bucket; `web/scanalyzers.css`.

To use it, play music into the meters and open ANALYZERS ▸ SCANALYZERS. Each module's own repo has its steps. The third
bucket of that view holds two [CM-14 Real-time Analysers](https://github.com/WardBeckSystems/CM-14-RTA.WBSps.ca) and a
[CM-15 Transfer Function Analyser](https://github.com/WardBeckSystems/CM-15-Transfer-Function.WBSps.ca), which the Audio Tap runs.

To reuse the analysis, take `ScanEngine` (`web/engine.ts`): it needs no page ([the example](docs/example.ts)). The FFT, the
pitch detector and the chord, key and tempo finders are plain functions too.

## In its bucket

<!-- made:bucket -->
<img src="docs/bucket.png" alt="The whole bucket: Scanalyzers in the XTM" width="100%">
<!-- /made:bucket -->

## API

The two buckets use no Tap API. They read the blocks that the XTM meters (`XtmAudioEngine.blockTaps`).

## Hooks and handles

<!-- made:hooks -->
### Face

<details>
<summary>31 exports</summary>

| Export | File | What it is |
|---|---|---|
| `const HOP_S` | [web/engine.ts](web/engine.ts) | The time between two windows, in s. |
| `const BANDS` | [web/engine.ts](web/engine.ts) | The spectrum of CM-5 SPECTRUM and CM-6 WATERFALL: BANDS log bands, F_LO … F_HI Hz, one byte each (0 = DB_FLOOR dBFS or less, 255 = 0 dBFS). |
| `const bandHz` | [web/engine.ts](web/engine.ts) | Gives the centre of a band, in Hz. |
| `class ScanEngine` | [web/engine.ts](web/engine.ts) | The live engine: the ring of samples, the FFTs and the history of windows. |
| `class Fft` | [web/fft.ts](web/fft.ts) | A radix-2 FFT in place, with its tables made once for the length n. |
| `const NOTE_NAMES` | [web/glide.ts](web/glide.ts) | The names of the 12 pitch classes from C, with ♯ and ♭. |
| `const MIDI_LO` | [web/glide.ts](web/glide.ts) | The lowest MIDI note of the analysis (E1). |
| `const MIDI_HI` | [web/glide.ts](web/glide.ts) | The highest MIDI note of the analysis (E7). |
| `const NB` | [web/glide.ts](web/glide.ts) | The number of MIDI notes in the analysis. |
| `const VOICES` | [web/glide.ts](web/glide.ts) | The number of voice lines. |
| `noteName(midi)` | [web/glide.ts](web/glide.ts) | Gives the name of a MIDI note, for example 'E2'. |
| `const CHORD_TYPES` | [web/glide.ts](web/glide.ts) | The chord types: suffix, intervals from the root, and prior weight. |
| `detectChord(chroma)` | [web/glide.ts](web/glide.ts) | Gives the best chord for a 12-bin chroma (C = 0), or null when no chord matches. |
| `chordOdds(chroma, n)` | [web/glide.ts](web/glide.ts) | Gives the n most likely chords for a chroma, with their probabilities (a softmax of the match scores). |
| `const chordLabel` | [web/glide.ts](web/glide.ts) | Gives the name of a chord, for example 'Am7'. |
| `pickPitches(energy, maxVoices, rel)` | [web/glide.ts](web/glide.ts) | Gives the pitches that sound in one window's MIDI magnitudes: greedy peaks, and each pick removes its expected harmonics. |
| `voiceSlots(p, prev, voices)` | [web/glide.ts](web/glide.ts) | Gives the voice line of each sorted pitch: slots that increase, nearest to the last note of each line (Song Glide's bestSubset). |
| `detectKey(chroma)` | [web/glide.ts](web/glide.ts) | Gives the key that best matches a chroma (Krumhansl-Schmuckler), or null for silence. |
| `detectTempo(flux, frameRate)` | [web/glide.ts](web/glide.ts) | Gives the tempo from the autocorrelation of the onset (flux) envelope, folded into 65 … 185 BPM. |
| `class ScanalyzersView` | [web/index.ts](web/index.ts) | The SCANALYZERS buckets: the modules, their screens, the scroll and zoom of the history. |
| `const dotMatrix` | [web/kit.ts](web/kit.ts) | Gives the SVG of a red dot-matrix screen with `cols` characters. |
| `const ascii` | [web/kit.ts](web/kit.ts) | Gives the text in capitals with # and b, not ♯ and ♭. |
| `const Z0` | [web/kit.ts](web/kit.ts) | The start zoom: px for each window (0.1 s), the NOTES keys that show, the GUITAR cents on each side. |
| `const Z` | [web/kit.ts](web/kit.ts) | The current zoom. |
| `const clamp` | [web/kit.ts](web/kit.ts) | Keeps v in a … b. |
| `sized(c)` | [web/kit.ts](web/kit.ts) | Sizes the canvas to the device's pixels, draws in CSS pixels, clears it, and gives it with the theme's colours; null while it has no size. |
| `const LABEL` | [web/kit.ts](web/kit.ts) | The font of the labels. |
| `const fx` | [web/kit.ts](web/kit.ts) | Gives the x position (0 … 1) of a frequency in Hz. |
| `octaveMarks(g, top, bottom, labels)` | [web/kit.ts](web/kit.ts) | Draws a line and the name at the A of each octave (A1 55 Hz … A9), the Scanalyzer's axis marks. |
| `autoCorrelate(buf, rate)` | [web/pitch.ts](web/pitch.ts) | Gives one pitch in Hz, or −1 (too quiet, or no clear pitch). |
| `const scan` | [web/scan.ts](web/scan.ts) | The one SCANALYZERS analysis of the page. |

</details>

`data-*` handles (the code looks for them): `data-sz-3d`, `data-sz-beat`, `data-sz-hist`, `data-sz-midi`, `data-sz-screen`, `data-sz-shape`, `data-sz-slow`, `data-sz-tuner`.

`data-*` marks (the face writes them; the XTM's shell or CSS reads them): `data-rack-spare`, `data-rack-units`, `data-sz`.
<!-- /made:hooks -->

## Build with it

<!-- made:build -->
The example [docs/example.ts](docs/example.ts):

```ts
// The song analysis without the page: two seconds of a C major chord. It runs in a page, a worker or a test.
import { ScanEngine } from '../web/engine';

const engine = new ScanEngine();
const chord = [261.63, 329.63, 392.0]; // C, E, G in Hz
for (let at = 0; at < 96000; at += 1024) {
  const block = Float32Array.from({ length: 1024 }, (_, i) =>
    chord.reduce((sum, hz) => sum + 0.1 * Math.sin((2 * Math.PI * hz * (at + i)) / 48000), 0));
  engine.push(block, block, 48000); // left, right, the sample rate
}
const now = engine.history.at(-1); // a window each 0.1 s: voices, chord, beat, pitch, spectrum …
console.log(engine.chord, now?.peakHz, 'Hz', now?.crest, 'dB crest');
```

Build and test:

```sh
# the face, in the XTM
git clone --recurse-submodules https://github.com/WardBeckSystems/XTM.WBSps.ca && cd XTM.WBSps.ca
npm install && npx vite
```
<!-- /made:build -->

## Reuse it

<!-- made:reuse -->
- **As a face**: the XTM mounts this repo as `Scanalyzers.WBSps.ca/`. The face imports the parts that it shares (the module shell, the dot screens) from the `src/` of the XTM, so it runs inside the XTM or a page with that folder. The XTM uses it so (`src/views/scanalyzers-view.ts`):

  ```ts
  import { ScanalyzersView } from '../../Scanalyzers.WBSps.ca/web';
  ```
- **Licence**: Apache 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)). Keep the notices. Ward-Beck Systems is a trademark; the licence does not cover the name.
<!-- /made:reuse -->

## Test

<!-- made:test -->
The tests and the procedure by hand: [TEST.md](TEST.md). From the XTM's folder:

```sh
node tools/module-test.mjs Scanalyzers.WBSps.ca
```
<!-- /made:test -->

## Files

| File | Job |
|---|---|
| `web/index.ts` | The two buckets: the modules, their screens, the scroll and the zoom of the history |
| `web/scan.ts` | The page's side of the engine: the worker's start and stop, the history, the 5-minute purge |
| `web/worker.ts` | The Web Worker that runs the engine |
| `web/engine.ts` | The live engine: the windows (0.1 s), the attacks, the tempo, the beat grid |
| `web/glide.ts` | The song analysis: notes, chords, voices, key, tempo |
| `web/fft.ts` | The radix-2 FFT |
| `web/pitch.ts` | The pitch detector of the tuner |
| `web/kit.ts` | The shared drawing kit: the red screen, the zoom, the sized canvas, the log frequency axis |
| `web/chords.js`, `web/chords.d.ts` | The guitar chord shapes (AUDIO.GuitarChordTab) and their types |
| `web/scanalyzers.css` | The styles and the `--sz-*` defaults |
| `CM-1.WBSps.ca/` … `CM-7.WBSps.ca/` | One repo for each module: its history drawing in `web/CM-n.ts` |
| `module.json` | Why this repo has no card: each module's card is in its own repo |
| `docs/example.ts` | The analysis without the page |
| `test/module-test.json` | The checks for `tools/module-test.mjs` (see [TEST.md](TEST.md)) |

The spare CM-10 4D FACE BALL comes through the XTM shell (`src/modules/faceball.ts`), not from Visualizers.WBSps.ca.

## Licence

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version
2.0 (http://www.apache.org/licenses/LICENSE-2.0), except the parts ported from APK.audio under the MIT licence, which keep it: `web/chords.js` (AUDIO.GuitarChordTab) and the Song Glide and song assay analysis in `web/glide.ts`
(SCANALYZER.Like.audio), the FFT in `web/fft.ts` (AUDIO.PitchClass-SongAnalyzer) and the pitch detector in `web/pitch.ts`
(WEB.Frontend-Assets `pitch-detect.js`).
