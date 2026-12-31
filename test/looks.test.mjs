/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The 3D (three-dimensional) view of CM-6 WATERFALL in each look of the XTM (Ward-Beck XTM console), on screens with more pixels, and on a phone, in a headless Chrome.
 *
 * Why a file of its own: each look opens a page, and a check of the module test has five minutes.
 * Usage, from the XTM that holds this repository: node --test "SUB MODULE - Scanalyzers.WBSps.ca/test/looks.test.mjs"
 *   PICTURES=<folder>    writes there what the pages show, for a person to look at
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SHELL, startRack } from './rack-page.mjs';

const { LOOKS } = await import(pathToFileURL(join(SHELL, 'tools/check-looks.mjs')).href);
const play = (sound, seconds) => page.run(`rack.play('${sound}', ${seconds})`);
const labels = () => page.run('rack.labels()');

let page;
before(async () => { page = await startRack(); if (process.env.PICTURES) mkdirSync(process.env.PICTURES, { recursive: true }); });
after(async () => { await page?.close(); });

test('each look draws the same 3D picture', async () => {
  let first, firstLabels;
  for (const look of LOOKS) {
    await page.open({ look, store: { 'xtm.sz.3d': '1' } });
    await play('music', 5);
    // The canvas of some looks has another size: compare its colours and its words, not its pixels.
    const colours = await page.colours(), written = await labels();
    first ??= colours; firstLabels ??= written;
    assert.deepEqual(written, firstLabels, look);
    for (const [name, share] of Object.entries(first)) assert.ok(Math.abs(colours[name] - share) < 0.03, `${look}: ${name} is ${colours[name].toFixed(3)}, not ${share.toFixed(3)}`);
    if (process.env.PICTURES) writeFileSync(join(process.env.PICTURES, `look-${look}-page.png`), await page.shot());
  }
});

for (const pixelRatio of [1.5, 2, 3]) {
  test(`a screen with ${pixelRatio} pixels for each CSS pixel draws the same picture, finer`, async () => {
    await page.open({ pixelRatio, store: { 'xtm.sz.3d': '1' } });
    await play('music', 5);
    const [width, height, clientWidth, clientHeight] = await page.run('[rack.canvas().width, rack.canvas().height, rack.canvas().clientWidth, rack.canvas().clientHeight]');
    assert.deepEqual([width, height], [Math.round(clientWidth * pixelRatio), Math.round(clientHeight * pixelRatio)]);
    // The corner is drawn: nothing is cut off or left empty.
    assert.deepEqual(await page.run(`[...rack.canvas().getContext('2d').getImageData(${width - 2}, ${height - 2}, 1, 1).data]`), [6, 2, 10, 255]);
    if (process.env.PICTURES) writeFileSync(join(process.env.PICTURES, `ratio-${pixelRatio}.png`), await page.picture());
  });
}

test('the canvas has the same size on a phone, so the labels have their room', async () => {
  await page.open({ width: 390, height: 844, rack: 3, store: { 'xtm.sz.3d': '1' } });
  await play('music', 5);
  const [width, height] = await page.run('[rack.canvas().clientWidth, rack.canvas().clientHeight]');
  assert.ok(width > 400 && height > 300, `${width}x${height}`);
  if (process.env.PICTURES) writeFileSync(join(process.env.PICTURES, 'phone-page.png'), await page.shot());
});

test('no script error in all of this', () => { assert.deepEqual(page.errors, []); });
