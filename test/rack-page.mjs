/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The SCANALYZERS rack in a headless Chrome, for test/browser.test.mjs: the real page of the XTM (Ward-Beck XTM console), its keys and its worker.
 *
 * The page comes from the source files (vite's development server), so that the test reaches the same `scan` and `audio` objects as the rack.
 * The test gives made-up sound to the block taps, as a source does, and holds the clock of the page, so that a pause of a minute takes no
 * time and each run draws the same picture. The page can call this server only: never an Audio Tap. startChrome of the XTM shuts the ports of the
 * Tap for every host name, for pages and workers, before the first page loads; the policy of the server and the blocked addresses below come on top.
 * Needs: this repository mounted in the XTM with its node_modules, and Chrome.
 */
import { createServer as createHttpServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

/** The folder of this repository, and of the XTM that holds it. */
export const RACK = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SHELL = resolve(RACK, '..');
const RACK_ADDRESS = `/${encodeURIComponent(RACK.slice(SHELL.length + 1))}`;
const sleep = (milliseconds) => new Promise((wake) => setTimeout(wake, milliseconds));

/** Runs in the page before its own scripts: the held clock, no capture of the microphone. */
const BEFORE_THE_PAGE = `(() => {
  let heldAt = 1000;
  performance.now = () => heldAt;
  window.advanceClock = (seconds) => { heldAt += seconds * 1000; };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
})();`;

/** Runs in the page after the rack shows: the sound, and what the tests read. */
const IN_THE_PAGE = `(async () => {
  const [{ audio }, { scan }, levels] = await Promise.all([import('/src/audio/audio-engine.ts'), import('${RACK_ADDRESS}/web/scan.ts'), import('/src/modules/level-window.ts')]);
  audio.processAudioBlockBuffers = () => {}; // Only the test gives sound: a click can wake the page's own (silent) input.
  const RATE = 48000, BLOCK_LENGTH = 1024;
  let sampleCount = 0, noiseState = 7;
  const noise = () => { noiseState ^= noiseState << 13; noiseState ^= noiseState >>> 17; noiseState ^= noiseState << 5; return (noiseState >>> 0) / 2 ** 31 - 1; };
  // Each sound gives one sample from its time in seconds, and from the time since it began.
  const SOUNDS = {
    silence: () => 0,
    quiet: () => 0.006 * noise(),
    loud: (time) => 0.5 * Math.sin(2 * Math.PI * 440 * time) + 0.02 * noise(),
    music: (time) => [55, 110, 220, 440, 880, 3520].reduce((sum, hertz, position) => sum + 0.12 / (position + 1) * (1 + Math.sin(2 * Math.PI * (0.4 + position * 0.3) * time)) * Math.sin(2 * Math.PI * hertz * time), 0) + 0.004 * noise(),
    clap: (time, since) => 0.8 * Math.exp(-since * 6) * noise() + 0.5 * Math.exp(-since * 4) * Math.sin(2 * Math.PI * 80 * time) + 0.006 * noise(),
  };
  const frames = (count) => new Promise((done) => { const next = () => (count-- > 0 ? requestAnimationFrame(next) : done()); next(); });
  window.rack = {
    audio, scan, levels, frames,
    /** Plays a sound for some seconds, and waits until the worker answered all of it and the rack drew it. The clock goes on with the sound. */
    async play(name, seconds) {
      const begun = sampleCount;
      for (let block = 0; block < Math.round(seconds * RATE / BLOCK_LENGTH); block++) {
        const samples = Float32Array.from({ length: BLOCK_LENGTH }, (unused, position) => SOUNDS[name]((sampleCount + position) / RATE, (sampleCount + position - begun) / RATE));
        sampleCount += BLOCK_LENGTH;
        window.advanceClock(BLOCK_LENGTH / RATE);
        audio.blockTaps.forEach((listener) => listener(samples, samples, RATE));
        // The worker answers each block before the next one comes, so that the arrival times are the times of the sound.
        await new Promise((done) => setTimeout(done, 0));
        if (block % 8 === 7) await window.rack.settle();
      }
      await window.rack.settle();
      await frames(3);
    },
    /** Waits until no new window or display spectrum comes. */
    async settle() {
      // The worker loads its files first.
      if (sampleCount >= 12 * BLOCK_LENGTH) for (let wait = 0; wait < 400 && !scan.history.length; wait++) await new Promise((done) => setTimeout(done, 50));
      const count = () => scan.history.length + '/' + (scan.history.at(-1)?.time ?? 0) + '/' + scan.displaySpectra.length;
      for (let last = '', same = 0; same < 3;) { await new Promise((done) => setTimeout(done, 12)); const now = count(); same = now === last ? same + 1 : 0; last = now; }
    },
    /** A pause: the clock goes on and no block comes. */
    async pause(seconds) { window.advanceClock(seconds); await frames(4); },
    /** The words on a red screen, and on that of CM-6. The dots are drawn from a list whose first entry is the text. */
    screen: (key) => JSON.parse(document.querySelector('[data-sz-screen="' + key + '"] [data-dm]').dataset.dm)[0].trim(),
    words: () => window.rack.screen('waterfall0'),
    /** The words that the next drawing of CM-6 writes on its canvas. */
    async labels(redraw = true) {
      const context = window.rack.canvas().getContext('2d'), written = [];
      context.fillText = function (text, ...place) { written.push(text); return CanvasRenderingContext2D.prototype.fillText.call(this, text, ...place); };
      if (redraw) window.dispatchEvent(new StorageEvent('storage', { key: null })), levels.setLevelLine('floor', levels.levelWindow().floor + 1), levels.setLevelLine('floor', levels.levelWindow().floor - 1);
      await frames(3);
      delete context.fillText;
      return written;
    },
    canvas: () => document.querySelector('canvas[data-sz-hist="waterfall"]'),
  };
})()`;

/**
 * The development server of the XTM adds the style sheet of the view to each source file beside it, also to those of the worker, where there is no
 * page to style: the worker stops at its start. Only the rack's own file keeps the style sheet here. A build does not have this fault.
 */
const NO_STYLE_IN_THE_WORKER = {
  name: 'no-style-in-the-worker', enforce: 'post',
  transform: (code, id) => (id.startsWith(join(RACK, 'web')) && /\.ts(\?|$)/.test(id) && !/[\\/]index\.ts/.test(id) ? { code: code.replace(/^\s*import\s+["'][^"']*\.css["'];?/gm, ''), map: null } : null),
};

/** Starts the page. Gives what a test does with it. */
export async function startRack() {
  const requireFromShell = createRequire(join(SHELL, 'package.json'));
  const { createServer } = await import(pathToFileURL(join(dirname(requireFromShell.resolve('vite/package.json')), 'dist/node/index.js')).href);
  const looks = await import(pathToFileURL(join(SHELL, 'tools/check-looks.mjs')).href);
  const { startChrome } = looks;
  // The rule that shuts the ports of the Tap: in tools/no-tap.mjs of the XTM, and in check-looks.mjs of an XTM from before that file.
  const NO_TAP = looks.NO_TAP ?? (await import(pathToFileURL(join(SHELL, 'tools/no-tap.mjs')).href).catch(() => ({}))).NO_TAP;
  const vite = await createServer({ root: SHELL, configFile: join(SHELL, 'vite.config.ts'), logLevel: 'error', plugins: [NO_STYLE_IN_THE_WORKER], server: { middlewareMode: true, hmr: false, watch: null } });
  const server = createHttpServer((request, answer) => {
    answer.setHeader('content-security-policy', "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'");
    vite.middlewares(request, answer);
  });
  await new Promise((listening) => server.listen(0, '127.0.0.1', listening));
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (!NO_TAP?.includes('MAP *:8467 ~NOTFOUND')) throw new Error('this XTM does not shut the port of the Audio Tap: no page is opened');
  const chrome = await startChrome();
  const errors = [];
  let sessionId, browserContextId;
  const send = (method, parameters) => chrome.send(method, parameters, sessionId);
  chrome.on((message) => { if (message.method === 'Runtime.exceptionThrown') errors.push((message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text).split('\n')[0]); });
  /** Makes a page with a storage of its own, in place of the last one. Why: a new page of the same storage can still read what the old page had. */
  const newPage = async () => {
    if (browserContextId) await chrome.send('Target.disposeBrowserContext', { browserContextId });
    ({ browserContextId } = await chrome.send('Target.createBrowserContext'));
    const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank', browserContextId });
    ({ sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true }));
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Network.setBypassServiceWorker', { bypass: true });
    await send('Network.setBlockedURLs', { urls: ['*://localhost*', '*:8467*', '*:9000*', '*:901*'] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE_THE_PAGE });
  };

  /** Evaluates an expression in the page and gives its value. */
  const run = async (expression) => {
    const evaluation = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (evaluation.exceptionDetails) throw new Error(evaluation.exceptionDetails.exception?.description ?? evaluation.exceptionDetails.text);
    return evaluation.result.value;
  };
  /** Opens the rack with CM-6 (the second one; the third on a phone, one module wide) on a fresh page. `store` is what the browser kept from before; without it the storage is empty. */
  const open = async ({ store = {}, look = 'wbs-ca', width = 1900, height = 1050, pixelRatio = 1, rack = 2 } = {}) => {
    await newPage();
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: pixelRatio, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (window === top && location.protocol === 'http:' && !sessionStorage.getItem('begun')) { sessionStorage.setItem('begun', '1'); for (const [key, value] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(key, value); }` });
    await send('Page.navigate', { url: `${origin}/?popout#scanalyzers-${rack}/${look}` });
    await shown();
  };
  /** Loads the page again with the storage that it has now. */
  const reload = async () => { await send('Page.reload'); await sleep(300); await shown(); };
  const shown = async () => {
    const deadline = Date.now() + 120_000;
    while (!await run(`!!document.querySelector('canvas[data-sz-hist="waterfall"]')?.clientWidth`).catch(() => false)) {
      if (Date.now() > deadline) throw new Error(`the rack did not show: ${errors.join(' | ')}`);
      await sleep(200);
    }
    await run(IN_THE_PAGE);
    await run('document.fonts.ready.then(() => rack.frames(5))');
  };
  /** Clicks a part with the mouse, as a person does. */
  const press = async (selector) => {
    const [horizontal, vertical] = await run(`(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
    await mouse('mousePressed', horizontal, vertical); await mouse('mouseReleased', horizontal, vertical);
    await run('rack.frames(4)');
  };
  const mouse = (type, horizontal, vertical, more = {}) => send('Input.dispatchMouseEvent', { type, x: horizontal, y: vertical, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
  const key = async (name, code = name) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code }); await run('rack.frames(4)'); };
  /** Gives the canvas of CM-6 as a PNG (Portable Network Graphics) picture. */
  const picture = async () => Buffer.from((await run(`rack.canvas().toDataURL('image/png')`)).split(',')[1], 'base64');
  /** Compares the canvas of CM-6 with a picture: the share of the pixels that differ clearly. The sizes must agree. */
  const compare = (reference) => run(`(async () => {
    const image = new Image(); image.src = 'data:image/png;base64,${reference.toString('base64')}'; await image.decode();
    const canvas = rack.canvas();
    if (image.width !== canvas.width || image.height !== canvas.height) return 'the picture is ' + image.width + 'x' + image.height + ', the canvas ' + canvas.width + 'x' + canvas.height;
    const pixels = (source) => { const copy = document.createElement('canvas'); copy.width = image.width; copy.height = image.height; const context = copy.getContext('2d'); context.drawImage(source, 0, 0); return context.getImageData(0, 0, image.width, image.height).data; };
    const expected = pixels(image), actual = pixels(canvas);
    let different = 0;
    for (let pixel = 0; pixel < expected.length; pixel += 4) if (Math.max(...[0, 1, 2].map((part) => Math.abs(expected[pixel + part] - actual[pixel + part]))) > 40) different++;
    return different / (expected.length / 4);
  })()`);
  /** Gives the share of the canvas in each of five colours: the background, blue, green, yellow and red. Why: a look with a canvas of another size has no picture to compare with. */
  const colours = () => run(`(() => {
    const canvas = rack.canvas(), { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height), shares = { dark: 0, blue: 0, green: 0, yellow: 0, red: 0 };
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      const red = data[pixel], green = data[pixel + 1], blue = data[pixel + 2];
      shares[Math.max(red, green, blue) < 60 ? 'dark' : blue > red && blue > green ? 'blue' : green > 1.3 * red ? 'green' : green > 0.6 * red ? 'yellow' : 'red'] += 4 / data.length;
    }
    return shares;
  })()`);
  /** Takes a picture of the whole page. Why: a person looks at it. */
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  const close = async () => { await chrome.close(); server.close(); await vite.close(); };
  return { open, reload, run, press, mouse, key, picture, compare, colours, shot, errors, close };
}
