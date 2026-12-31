/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * CM-6 WATERFALL in the rack, in a headless Chrome: its keys, its two lines, the trigger capture, pauses and its pictures.
 *
 * Usage, from the XTM (Ward-Beck XTM console) that holds this repository: node --test "SUB MODULE - Scanalyzers.WBSps.ca/test/browser.test.mjs"
 *   UPDATE_REFERENCE=1   writes the pictures of test/reference/ again: look at each of them before you commit it
 *   PICTURES=<folder>    also writes there each picture that was compared, and the whole page beside it
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RACK, startRack } from './rack-page.mjs';

const REFERENCE = join(RACK, 'test/reference');
/** The share of the pixels that may differ from a reference picture. Why: the letters differ a little from computer to computer. */
const MOST_DIFFERENT = 0.01;
const isOn = (selector) => page.run(`(() => { const key = document.querySelector('${selector}'); return key.classList.contains('active') && key.getAttribute('aria-pressed') === 'true'; })()`);
const stored = (key) => page.run(`localStorage.getItem('${key}')`);
const words = () => page.run('rack.words()');
const play = (sound, seconds) => page.run(`rack.play('${sound}', ${seconds})`);
const pause = (seconds) => page.run(`rack.pause(${seconds})`);
const labels = () => page.run('rack.labels()');
/** The ages on the time scale, in seconds, from the front to the back. */
const ages = async () => (await labels()).filter((text) => /^-?[\d.]+S$/.test(text)).map((text) => Math.abs(parseFloat(text)));

let page;
before(async () => { page = await startRack(); });
after(async () => { await page?.close(); });

/** Compares the canvas of CM-6 with its reference picture. */
async function looksAs(name) {
  const file = join(REFERENCE, `${name}.png`);
  if (process.env.PICTURES) { mkdirSync(process.env.PICTURES, { recursive: true }); writeFileSync(join(process.env.PICTURES, `${name}.png`), await page.picture()); writeFileSync(join(process.env.PICTURES, `${name}-page.png`), await page.shot()); }
  if (process.env.UPDATE_REFERENCE) { mkdirSync(REFERENCE, { recursive: true }); writeFileSync(file, await page.picture()); return; }
  assert.ok(existsSync(file), `${file} is there`);
  const different = await page.compare(readFileSync(file));
  assert.ok(typeof different === 'number' && different <= MOST_DIFFERENT, `${name}: ${typeof different === 'number' ? `${(different * 100).toFixed(1)} percent of the pixels differ` : different}`);
}

test('3D and FULL / BASS change the picture, and the browser keeps them', async () => {
  await page.open();
  await play('music', 5);
  assert.equal(await isOn('[data-sz-3d]'), false);
  await looksAs('flat-full');
  await page.press('[data-sz-bass]');
  assert.equal(await page.run(`document.querySelector('[data-sz-bass]').textContent`), 'BASS');
  assert.equal(await isOn('[data-sz-bass]'), true);
  assert.equal(await stored('xtm.sz.bass'), '1');
  assert.deepEqual(await labels(), ['20', '30', '50', '70', '100', '150', '250']);
  await looksAs('flat-bass');
  await page.press('[data-sz-3d]');
  assert.equal(await isOn('[data-sz-3d]'), true);
  assert.equal(await stored('xtm.sz.3d'), '1');
  await play('music', 5);
  assert.ok(await page.run('rack.scan.displaySpectra.length') > 200, 'the display spectra come while 3D is on');
  await looksAs('ridges-bass');
  await page.press('[data-sz-bass]');
  assert.equal(await page.run(`document.querySelector('[data-sz-bass]').textContent`), 'FULL');
  assert.equal(await stored('xtm.sz.bass'), '0');
  await looksAs('ridges-full');
  await page.press('[data-sz-bass]'); await page.press('[data-sz-length]');
  await page.reload();
  assert.equal(await isOn('[data-sz-3d]'), true, '3D stays after a load');
  assert.equal(await isOn('[data-sz-bass]'), true, 'BASS stays after a load');
  assert.equal(await page.run(`document.querySelector('[data-sz-length]').textContent`), '1 S', 'the length stays after a load');
  await play('music', 1);
  assert.deepEqual((await labels()).slice(5, 12), ['20', '30', '50', '70', '100', '150', '250'], 'the kept range is drawn');
  await page.press('[data-sz-3d]');
  assert.equal(await page.run('rack.scan.displaySpectra.length'), 0, 'no display spectra without 3D');
});

test('a scroll back shows the earlier sound, also in BASS', async () => {
  await page.open({ store: { 'xtm.sz.3d': '1', 'xtm.sz.bass': '1' } });
  await play('music', 4); await play('silence', 6);
  const [horizontal, vertical] = await page.run(`(() => { const box = rack.canvas().getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
  for (let turn = 0; turn < 6; turn++) await page.mouse('mouseWheel', horizontal, vertical, { button: 'none', deltaX: 0, deltaY: 100 });
  await page.run('rack.frames(4)');
  assert.equal(await words(), `${await page.run('Math.round(rack.scan.history.at(-61).peakDecibels)')} DBFS`);
  assert.equal((await ages())[0], 6);
  await looksAs('ridges-bass-scrolled-back');
});

test('the floor and the ceiling cut the picture, by mouse and by keys', async () => {
  await page.open();
  await play('music', 5);
  const box = (line) => page.run(`(() => { const box = document.querySelector('[data-sz-level="${line}"]').getBoundingClientRect(), track = document.querySelector('.sz-level-track').getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2, track.height / 96]; })()`);
  const [floorHorizontal, floorVertical, pixelsForEachDecibel] = await box('floor');
  await page.mouse('mousePressed', floorHorizontal, floorVertical);
  await page.mouse('mouseMoved', floorHorizontal, floorVertical - 36 * pixelsForEachDecibel);
  await page.mouse('mouseReleased', floorHorizontal, floorVertical - 36 * pixelsForEachDecibel);
  assert.equal(await page.run('rack.levels.levelWindow().floor'), -60, 'the drag moves the floor');
  await page.run(`document.querySelector('[data-sz-level="ceiling"]').focus()`);
  for (let count = 0; count < 5; count++) await page.key('PageDown');
  await page.key('ArrowUp');
  assert.deepEqual(await page.run('rack.levels.levelWindow()'), { floor: -60, ceiling: -29 });
  assert.equal(await stored('xtm.level-window'), '{"floor":-60,"ceiling":-29}');
  await looksAs('flat-floor-ceiling');
  await page.press('[data-sz-3d]'); await play('music', 5);
  await looksAs('ridges-floor-ceiling');
  const [ceilingHorizontal, ceilingVertical] = await box('ceiling');
  await page.mouse('mousePressed', ceilingHorizontal, ceilingVertical); await page.mouse('mouseReleased', ceilingHorizontal, ceilingVertical);
  await page.mouse('mousePressed', ceilingHorizontal, ceilingVertical, { clickCount: 2 }); await page.mouse('mouseReleased', ceilingHorizontal, ceilingVertical, { clickCount: 2 });
  assert.deepEqual(await page.run('rack.levels.levelWindow()'), { floor: -96, ceiling: 0 }, 'a double click puts both back');
});

const FLOOR = { 'xtm.level-window': '{"floor":-40,"ceiling":0}' };

test('TRIGGER waits, captures a clap and freezes it; a second press goes live', async () => {
  await page.open({ store: FLOOR });
  await play('quiet', 1);
  await page.press('[data-sz-trigger]');
  assert.equal(await isOn('[data-sz-trigger]'), true);
  assert.equal(await words(), 'ARMED -40');
  await play('quiet', 1);
  assert.equal(await words(), 'ARMED -40', 'the room noise does not start it');
  await play('clap', 0.3);
  assert.equal(await words(), 'CAPTURE');
  await play('quiet', 1);
  assert.equal(await words(), 'FROZEN');
  await looksAs('frozen-flat');
  const frozen = await page.picture();
  await play('loud', 2);
  assert.equal(await words(), 'FROZEN');
  assert.ok(frozen.equals(await page.picture()), 'new sound does not change the frozen picture');
  await page.press('[data-sz-3d]');
  await page.run('rack.frames(4)');
  await looksAs('frozen-ridges');
  await page.press('[data-sz-bass]');
  await looksAs('frozen-ridges-bass');
  await page.press('[data-sz-trigger]');
  assert.equal(await isOn('[data-sz-trigger]'), false);
  await play('loud', 0.5);
  assert.match(await words(), /DBFS$/);
});

test('TRIGGER pressed in a pause after loud sound does not start on the end of that sound', async () => {
  await page.open({ store: FLOOR });
  await play('loud', 2);
  await pause(3);
  assert.equal(await words(), 'NO INPUT');
  await page.press('[data-sz-trigger]');
  await play('quiet', 1);
  assert.equal(await words(), 'ARMED -40');
  await play('clap', 1.5);
  assert.equal(await words(), 'FROZEN', 'the next hit starts it');
});

test('a floor that moves in a pause does not start the capture either', async () => {
  await page.open({ store: { 'xtm.level-window': '{"floor":-5,"ceiling":0}' } });
  await play('quiet', 1);
  await page.press('[data-sz-trigger]');
  await play('loud', 2);
  assert.equal(await words(), 'ARMED -5');
  await pause(3);
  await page.run(`rack.levels.setLevelLine('floor', -40)`);
  await play('quiet', 1);
  assert.equal(await words(), 'ARMED -40');
});

test('the capture and the rack off the screen: armed stays armed, a capture freezes with what it has', async () => {
  const show = (on) => page.run(`(async () => { document.getElementById('scanalyzersStage').style.visibility = ''; document.getElementById('scanalyzersStage').style.display = '${on ? 'block' : 'none'}'; await new Promise((done) => setTimeout(done, 300)); await rack.frames(4); })()`);
  await page.open({ store: FLOOR });
  await play('quiet', 1);
  await page.press('[data-sz-trigger]');
  await show(false);
  assert.equal(await page.run('rack.audio.blockTaps.size'), 0, 'no block goes to the analysis');
  await page.run('advanceClock(20)');
  await show(true);
  await play('quiet', 1);
  assert.equal(await words(), 'ARMED -40');
  await play('clap', 0.3);
  assert.equal(await words(), 'CAPTURE');
  await show(false);
  await page.run('advanceClock(20)');
  await show(true);
  assert.equal(await words(), 'FROZEN');
  await play('loud', 1);
  assert.equal(await words(), 'FROZEN');
});

test('input that stops freezes a capture, and a frozen capture stays after the 5 minutes of the history, with its age', async () => {
  await page.open({ store: { ...FLOOR, 'xtm.sz.3d': '1' } });
  await play('quiet', 1);
  await page.press('[data-sz-trigger]');
  await play('clap', 0.3);
  await pause(1);
  assert.equal(await words(), 'FROZEN');
  await pause(310);
  await play('quiet', 1);
  assert.ok(await page.run('rack.scan.history.length') <= 11, 'the old windows are gone');
  assert.equal(await words(), 'FROZEN');
  assert.equal((await ages())[0], 312);
});

test('the ages count a pause and the time off the screen', async () => {
  await page.open({ store: { 'xtm.sz.3d': '1' } });
  await play('loud', 4);
  assert.deepEqual(await ages(), [0, 2, 4], 'no gap: the count of the windows');
  await pause(60);
  assert.deepEqual(await ages(), [60, 62, 64], 'without input the ages go up');
  await play('quiet', 3);
  assert.deepEqual(await ages(), [0, 2, 64], 'the sound from before the pause is a minute older');
  const [horizontal, vertical] = await page.run(`(() => { const box = rack.canvas().getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
  for (let turn = 0; turn < 4; turn++) await page.mouse('mouseWheel', horizontal, vertical, { button: 'none', deltaX: 0, deltaY: 100 });
  await page.run('rack.frames(4)');
  assert.equal((await ages())[0], 64, 'also after a scroll back');
  assert.equal(await page.run(`rack.screen('chords0')`), '-64S', 'the screen of CM-1 says the same');
});

test('no script error in all of this', () => { assert.deepEqual(page.errors, []); });
