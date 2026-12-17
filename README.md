# Scanalyzers.WBSps.ca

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
bucket of that view holds two [CM-14 Real-time Analysers](https://github.com/WardBeckSystems/RTA.WBSps.ca) and a
[CM-15 Transfer Function Analyser](https://github.com/WardBeckSystems/Transfer-Function.WBSps.ca), which the Audio Tap runs.

To reuse the analysis, take `ScanEngine` (`web/engine.ts`): it needs no page ([the example](docs/example.ts)). The FFT, the
pitch detector and the chord, key and tempo finders are plain functions too.

## API

The two buckets use no Tap API. They read the blocks that the XTM meters (`XtmAudioEngine.blockTaps`).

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

Test procedure and link check: [TEST.md](TEST.md).

## Licence

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version
2.0 (http://www.apache.org/licenses/LICENSE-2.0), except the parts ported from APK.audio under the MIT licence, which keep it: `web/chords.js` (AUDIO.GuitarChordTab) and the Song Glide and song assay analysis in `web/glide.ts`
(SCANALYZER.Like.audio), the FFT in `web/fft.ts` (AUDIO.PitchClass-SongAnalyzer) and the pitch detector in `web/pitch.ts`
(WEB.Frontend-Assets `pitch-detect.js`).
