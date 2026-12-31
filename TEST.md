# Test: SCANALYZERS (MUSIC)

The song analyzer, live on what the XTM meters: CM-1 CHORDS … CM-4 GUITAR, then CM-5 SPECTRUM, CM-6 WATERFALL and
CM-7 ASSAY.

## Automated test

From a clone of this repository alone: `node test/run.mjs` (it fetches the shell that
[module-interface.json](module-interface.json) names and writes `test/results/`; the guide is "Test a module" in the XTM's
[docs/SDK.md](https://github.com/WardBeckSystems/XTM.WBSps.ca/blob/main/docs/SDK.md#test-a-module)).

Run this command in the XTM ([XTM.WBSps.ca](https://github.com/WardBeckSystems/XTM.WBSps.ca), where this repo is a
submodule):

```sh
node tools/module-test.mjs Scanalyzers.WBSps.ca
```

The command uses [test/module-test.json](test/module-test.json). It checks these items:

| Check | What it checks |
|---|---|
| Links | Each link in the Markdown and HTML of this repo goes to a file that git tracks, and each `#anchor` to a heading |
| The XTM, headless, on ANALYZERS → MUSIC | Bucket 1: 4 or more modules; CM-1, CM-2, CM-3 and CM-4 show; `.sz-screen`. Bucket 2: CM-5, CM-6 and CM-7 show; the floor and ceiling lines of CM-6, `[data-sz-level]`. No part goes out of its module. No script error |
| The tuner (`test/pitch.test.mjs`) | The six strings from 50 cents flat to 50 cents sharp, as a pure tone and with harmonics, with noise and DC: a reading within a few cents. Silence and noise: no reading |
| The display spectrum (`test/engine.test.mjs`) | One each 1024 samples, sent only while wanted; the windows, notes and chords do not change with it; a drum hit decays without steps; the live surface is filled from the history, FULL and BASS; a slow sine sweep from 30 to 200 Hz draws one peak that moves with no steps, FULL and BASS; a steady sine has the same level on both sides of 250 Hz |
| The MIDI file (CM-2) | The notes, the times and the tempo of EXPORT MIDI |
| The islands (CM-6) | The runs of bands above the floor |
| The drawing (CM-6, its `test/canvas.test.mjs`) | On a canvas that writes down what is drawn: the 3D slices stay on the canvas, floor and ceiling, FULL and BASS, a frozen capture, the ages across a gap |
| The keys (`test/browser.test.mjs`) | The rack in a headless Chrome with made-up sound: 3D, FULL / BASS, TRIGGER, the length key, the floor and ceiling lines by mouse and keys, what the browser keeps, a scroll back, a pause, the rack off the screen, the 5 minutes; the canvas of CM-6 against the pictures in `test/reference/` |
| The looks (`test/looks.test.mjs`) | The 3D view in each look, on screens with 1.5, 2 and 3 pixels for each CSS pixel, and on a phone |
| The trigger capture (CM-6) | With made-up spectra: it waits, starts where the level crosses the floor, lasts its length, freezes, goes live |

The pictures in `test/reference/` change only with a meant change of the drawing: run `test/browser.test.mjs` with
`UPDATE_REFERENCE=1`, and look at each picture before you commit it.

Exit 0: each part passed or was skipped. A failure shows the reason below the summary table. The screenshot is in the
scratch folder.

`npx tsc --noEmit -p .` in the XTM checks the types.

## Test by hand

Start the Audio Tap (`http://localhost:8467`) and open the XTM.

1. Play music into the meters and open ANALYZERS → MUSIC.
2. Make sure that CM-1 shows the key and the chord now, CM-2 the notes on the keyboard, CM-3 the tempo with the beat
   lamps, and CM-4 the nearest note and its cents (green within ±5).
3. Turn the wheel on a history: it goes back in time. Ctrl+wheel zooms. A double click goes back to now, without zoom.
4. On the second bucket, make sure that CM-5 shows the spectrum with its red peak hold, CM-6 the waterfall (3D:
   a surface coloured by level), and CM-7 the crest factor.
5. Leave the view for more than five minutes and come back. Make sure that nothing older than five minutes shows.

Last test by hand: no record.

## Links

[.github/workflows/links.yml](.github/workflows/links.yml) checks each Markdown link on each push, on each pull request
and each week (two at a time; a 429 counts as a pass). To check the links to other sites, add `--external` to the
command above.
