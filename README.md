# CM-1-Scanalyzers.WBSps.ca

<!-- made:top -->
No module of its own: The bucket and its engine: each face is a module of its own, and its card is in its own repo (CM-1.WBSps.ca to CM-7.WBSps.ca, mounted here).
<!-- /made:top -->

SCANALYZERS is two buckets of data tools in the Ward-Beck XTM (ANALYZERS ▸ MUSIC and ANALYZERS ▸ SPECTRUM). They are the song analyzer
(Song Glide) of the Scanalyzer, and its spectrum, waterfall and song assay.

- They show what the XTM meters: the sound card, a browser tab or an MXL flow from the Tap.
- The first bucket holds the rows of Song Glide and a guitar tuner. The second holds SPECTRUM, WATERFALL and ASSAY.
- Each module has a red dot-matrix screen. Below the screen, a window shows the history in the meter colours of the theme (`--sz-*`).
- The newest data is at the top. Each step is 0.1 s. The history keeps five minutes at most.
- Turn the wheel to go back. Use Ctrl+wheel (or pinch a trackpad) to zoom. Double-click to go back to now.

| Module | Units | Screen | History |
|---|---|---|---|
| **CM-1 CHORDS** | 3 | the key (Krumhansl-Schmuckler over the last ≈ 20 s), the chord now | the 12 pitch classes lit by their share; each chord where it holds. SLOW (a key, remembered): a chord guess each 2 s, the likeliest three with their probabilities (the screen: the first and its %) |
| **CM-2 NOTES** | 3 | the sounding notes | up to five voice lines over a keyboard, E1 … E7 |
| **CM-3 RHYTHM** | 2 | the tempo; four lamps for the beat in the bar | the attacks, a rule on every beat, red on each downbeat |
| **CM-4 GUITAR** | 2 | the nearest note and its cents | the six strings and a ±50 cent needle; the cents, green within ±5; the chord now as a chord box |
| **CM-5 SPECTRUM** | 4 | the loudest note and its frequency | the spectrum now (120 log bands, 30 Hz … 16 kHz, −96 … 0 dBFS), its peak held over 3 s red, the loudest frequency marked, an A on every octave (the Scanalyzer Examiner's spectrum, live) |
| **CM-6 WATERFALL** | 4 | the loudest band's level, dBFS | the spectra down the window in the Scanalyzer's Sunset colours (its waterfall freq); 3D: the same as a surface of slices coloured by level, the newest at the front (its 3d spectrum). Its FULL / BASS key sets the range: 30 Hz … 16 kHz, or 20 … 250 Hz. Beside it a dB scale with a floor and a ceiling line. TRIGGER waits for the level to rise above the floor line, captures what follows and freezes it; the key beside it sets the length, 250 ms … 4 s |
| **CM-7 ASSAY** | 2 | the crest factor | the spectral centroid (a log frequency line), the flatness (red, tonal … noise) and the crest factor (a bar), the Scanalyzer's song assay |

`web/scan.ts` sends each metered block (`XtmAudioEngine.blockTaps`) to a Web Worker (`web/worker.ts`). In the worker, `web/engine.ts`
analyses a window of 8192 samples each 0.1 s. The worker runs only while the bucket shows. The history stays.

- `web/glide.ts` does the song analysis.
- Each module is its own repository, mounted here as `CM-1.WBSps.ca/` … `CM-7.WBSps.ca/`. CM means Code Module (software only). The drawing is in `web/CM-n.ts`.
- `web/kit.ts` holds the shared parts. `web/index.ts` builds the buckets.

To use it, play music into the meters and open ANALYZERS ▸ MUSIC. The repository of each module gives its steps. The third bucket of this
view holds two [CM-14 Real-time Analysers](https://github.com/WardBeckSystems/CM-14-RTA.WBSps.ca) and a
[CM-15 Transfer Function Analyser](https://github.com/WardBeckSystems/CM-15-Transfer-Function.WBSps.ca). The Audio Tap runs those three.

To reuse the analysis, take `ScanEngine` (`web/engine.ts`): it needs no page ([the example](docs/example.ts)). The FFT, the
pitch detector and the chord, key and tempo finders are plain functions too.

## Manual

### What the bucket does

SCANALYZERS looks at music and sound for you. It finds the key, the chords, the notes, the tempo and the spectrum of what the console
meters. It does not change the sound. The seven faces share one engine: the page takes the metered sound and analyses it each 0.1 s, on
this computer. So all windows show the same moment, and the wheel moves all of them together in time. The engine works only while the
bucket is on the screen. It keeps the last five minutes.

CM-1 to CM-4 are on the first tab, CM-5 to CM-7 on the second. The third tab holds the CM-14 and the CM-15. The Audio Tap runs those, and
they have manuals of their own.

### How to get a signal in

1. Hold the key of INPUT 1 to open the list of inputs.
2. Pick a source: a sound card, a browser tab that you share, or a flow of the Audio Tap.
3. Play the source. The meters above the buckets must move.
4. Open SCANALYZERS. The newest sound comes in at the top of each window.
5. Turn the wheel on a window to go back in time. Double-click it to go back to now.

You need no Audio Tap for a sound card or a browser tab. You need it for its flows, and for the sweep of the CM-6.

### How to choose a module

| You want to know | Use |
|---|---|
| The key of a song, or its chords | CM-1 CHORDS |
| The melody, or a MIDI (Musical Instrument Digital Interface) file of it | CM-2 NOTES |
| The tempo, or if a player keeps time | CM-3 RHYTHM |
| If a guitar is in tune, or how to play a chord | CM-4 GUITAR |
| The frequency of a hum or a whistle that you hear now | CM-5 SPECTRUM |
| How the spectrum changes, one short hit, or how long a room rings | CM-6 WATERFALL |
| If a sound is bright, noisy or compressed | CM-7 ASSAY |

Each module has its full manual in its own repository, and as help over its face in the console.

### Faults

| What you see | Cause | What to do |
|---|---|---|
| All windows are empty | No input is selected, or the source is silent | Pick a source at INPUT 1 and play it |
| The windows do not move, but sound plays | You went back in time | Double-click a window |
| The history has a gap | The bucket was not on the screen, so the engine did not work | Keep the bucket open while you listen |
| A quiet source gives no notes and no chords | A sound below about −50 dBFS counts as silence | Turn the source up |
| The key is wrong just after a new song starts | The key comes from about the last 20 s | Wait 20 s |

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
| `const HOP_SECONDS` | [web/engine.ts](web/engine.ts) | The time between two windows, in seconds. |
| `const BANDS` | [web/engine.ts](web/engine.ts) | The spectrum of CM-5 SPECTRUM and CM-6 WATERFALL: BANDS logarithmic bands (below 250 Hz from a longer FFT (Fast Fourier Transform)), `LOWEST_FREQUENCY` … `HIGHEST_FREQUENCY` hertz, one byte each (0 = `DECIBEL_FLOOR` … |
| `const bandHertz` | [web/engine.ts](web/engine.ts) | Gives the centre of a band, in hertz. |
| `class ScanEngine` | [web/engine.ts](web/engine.ts) | The live engine: the ring of samples, the FFTs and the history of windows. |
| `class Fft` | [web/fft.ts](web/fft.ts) | A radix-2 FFT in place, with its tables made once for the transform length. |
| `const NOTE_NAMES` | [web/glide.ts](web/glide.ts) | The names of the 12 pitch classes from C, with ♯ and ♭. |
| `const MIDI_LOWEST` | [web/glide.ts](web/glide.ts) | The lowest MIDI (Musical Instrument Digital Interface) note of the analysis (E1). |
| `const MIDI_HIGHEST` | [web/glide.ts](web/glide.ts) | The highest MIDI note of the analysis (E7). |
| `const NOTE_BIN_COUNT` | [web/glide.ts](web/glide.ts) | The number of MIDI notes in the analysis. |
| `const VOICES` | [web/glide.ts](web/glide.ts) | The number of voice lines. |
| `noteName(midi)` | [web/glide.ts](web/glide.ts) | Gives the name of a MIDI note, for example 'E2'. |
| `const CHORD_TYPES` | [web/glide.ts](web/glide.ts) | The chord types: suffix, intervals from the root, and prior weight. |
| `detectChord(chroma)` | [web/glide.ts](web/glide.ts) | Gives the best chord for a 12-bin chroma (C = 0), or null when no chord matches. |
| `chordOdds(chroma, chordCount)` | [web/glide.ts](web/glide.ts) | Gives the most likely chords (chordCount of them) for a chroma, with their probabilities (a softmax of the match scores). |
| `const chordLabel` | [web/glide.ts](web/glide.ts) | Gives the name of a chord, for example 'Am7'. |
| `pickPitches(energy, mostVoices, relativeFloor)` | [web/glide.ts](web/glide.ts) | Gives the pitches that sound in one window's MIDI magnitudes: greedy peaks, and each pick removes its expected harmonics. |
| `voiceSlots(pitches, lastNotes, voices)` | [web/glide.ts](web/glide.ts) | Gives the voice line of each sorted pitch: slots that increase, nearest to the last note of each line (Song Glide's bestSubset). |
| `detectKey(chroma)` | [web/glide.ts](web/glide.ts) | Gives the key that best matches a chroma (Krumhansl-Schmuckler), or null for silence. |
| `detectTempo(flux, frameRate)` | [web/glide.ts](web/glide.ts) | Gives the tempo from the autocorrelation of the onset (flux) envelope, folded into 65 … 185 BPM (beats per minute). |
| `class ScanalyzersView` | [web/index.ts](web/index.ts) | The SCANALYZERS buckets: the modules, their screens, the scroll and zoom of the history. |
| `const dotMatrix` | [web/kit.ts](web/kit.ts) | Gives the SVG (Scalable Vector Graphics) of a red dot-matrix screen with `columns` characters. |
| `const ascii` | [web/kit.ts](web/kit.ts) | Gives the text in capitals with # and b, not ♯ and ♭. |
| `const ZOOM_START` | [web/kit.ts](web/kit.ts) | The start zoom: pixels for each window (0.1 seconds), the NOTES keys that show, the GUITAR cents on each side. |
| `const zoom` | [web/kit.ts](web/kit.ts) | The current zoom. |
| `const clamp` | [web/kit.ts](web/kit.ts) | Keeps the value in lowest … highest. |
| `sized(canvas)` | [web/kit.ts](web/kit.ts) | Sizes the canvas to the device's pixels, draws in CSS pixels, clears it, and gives it with the theme's colours; null while it has no size. |
| `const LABEL` | [web/kit.ts](web/kit.ts) | The font of the labels. |
| `const frequencyPosition` | [web/kit.ts](web/kit.ts) | Gives the horizontal position (0 … 1) of a frequency in hertz. |
| `octaveMarks(surface, top, bottom, labels)` | [web/kit.ts](web/kit.ts) | Draws a line and the name at the A of each octave (A1 55 hertz … A9), the Scanalyzer's axis marks. |
| `autoCorrelate(samples, rate)` | [web/pitch.ts](web/pitch.ts) | Gives one pitch in hertz, or −1 (too quiet, or no clear pitch). |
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
const chord = [261.63, 329.63, 392.0]; // C, E, G in hertz
for (let at = 0; at < 96000; at += 1024) {
  const block = Float32Array.from({ length: 1024 }, (_, sampleIndex) =>
    chord.reduce((sum, hertz) => sum + 0.1 * Math.sin((2 * Math.PI * hertz * (at + sampleIndex)) / 48000), 0));
  engine.push(block, block, 48000); // left, right, the sample rate
}
const now = engine.history.at(-1); // a window each 0.1 seconds: voices, chord, beat, pitch, spectrum …
console.log(engine.chord, now?.peakHertz, 'hertz', now?.crest, 'decibels crest');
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

## MIDI 2.0

This module has no plugin in the Audio Tap, so it is not a MIDI (Musical Instrument Digital Interface) 2.0 device yet. The generated
[midi/README.md](midi/README.md) and [midi/profile.json](midi/profile.json) say this. Do not edit them by hand. CM-2 can export its notes as a MIDI 1.0 file (EXPORT MIDI).

## Install

The two buckets are part of the XTM. They have no installer and no Tap plugin. Open https://xtm.wbsps.ca and go to ANALYZERS ▸ MUSIC.
To hear sound from the computer in the buckets, install the [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap).

## Licence

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version
2.0 (http://www.apache.org/licenses/LICENSE-2.0), except the parts ported from APK.audio under the MIT licence, which keep it: `web/chords.js` (AUDIO.GuitarChordTab) and the Song Glide and song assay analysis in `web/glide.ts`
(SCANALYZER.Like.audio), the FFT in `web/fft.ts` (AUDIO.PitchClass-SongAnalyzer) and the pitch detector in `web/pitch.ts`
(WEB.Frontend-Assets `pitch-detect.js`).
