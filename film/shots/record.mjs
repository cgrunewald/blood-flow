// Records the film's diagrams: node record.mjs <out.mp4> [mono font]   or   node record.mjs --stills <folder> <seconds,…> [mono font]
// Every picture is taken with the clock stopped, so the recording shows what blood-flow draws and not how fast it does.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from '../../bench/serve.mjs';

const FPS = 60, args = process.argv.slice(2), stills = args[0] === '--stills' && args.shift();
const [out, times] = stills ? args : [args[0]], font = args[stills ? 2 : 1];
const server = await serve(fileURLToPath(new URL('.', import.meta.url)));
// Without a window Chromium still has the graphics card for WebGL, which is what draws the edges here.
// Each shot gets a browser of its own, because one browser takes its pictures one after another.
async function open() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/No available adapters|GL Driver Message/.test(m.text())) console.error('console:', m.text().slice(0, 300)); });
  await page.route('**/mono.ttf', (r) => (font ? r.fulfill({ path: font }) : r.fulfill({ status: 404 })));
  await page.goto(server.url);
  await page.waitForFunction(() => window.seek);
  return page;
}
const close = (page) => page.context().browser().close();
/** Shows a time. In the shot where something is dragged, a real mouse does it. */
async function show(page, now, drag) {
  if (now >= drag.from && now < drag.to) {
    const m = await page.evaluate((t) => window.mouseAt(t), now - drag.from);
    await page.mouse.move(m.x, m.y);
    if (m.down !== drag.down) { await page.mouse[m.down ? 'down' : 'up'](); drag.down = m.down; }
  }
  await page.evaluate((t) => window.seek(t), now);
}
/** Mounts a shot and gives it time to load the core and to measure its nodes. A hair later than `now`, so that `now` is drawn anew. */
async function begin(page, now) { await page.evaluate((t) => window.seek(t), now + 0.0001); await page.waitForTimeout(2500); }

const first = await open(), S = await first.evaluate(() => { document.fonts.load('12px "Film Mono"'); return window.STARTS; });
const shots = Object.keys(S).filter((n) => n !== 'stop').map((name, i, all) => ({ name, from: S[name] / 2, to: S[all[i + 1] ?? 'stop'] / 2 }));
const dragShot = shots.find((s) => s.name === 'drag');
await close(first);
if (stills) {
  mkdirSync(out, { recursive: true });
  await Promise.all(times.split(',').map(async (t) => {
    const page = await open(), drag = { ...dragShot, down: false }, shot = shots.findLast((s) => +t >= s.from);
    await begin(page, shot.from);
    if (shot === dragShot) for (let at = shot.from; at < +t; at += 1 / FPS) await show(page, at, drag);
    await show(page, +t, drag);
    await page.screenshot({ path: join(out, `${t}.png`), animations: 'allow' });
    await close(page);
  }));
} else {
  const dir = mkdtempSync(join(tmpdir(), 'film-shots-')), began = Date.now();
  // Pieces of two seconds, 14 at a time. A drag can't start in the middle, so that shot stays whole.
  const pieces = shots.flatMap((s) => (s === dragShot ? [s] : Array.from({ length: Math.ceil((s.to - s.from) / 2) }, (_, i) => ({ name: s.name, from: s.from + i * 2, to: Math.min(s.to, s.from + i * 2 + 2) }))));
  const waiting = pieces.map((shot, i) => [shot, i]);
  const record = async ([shot, i]) => {
    const page = await open(), drag = { ...dragShot, down: false }, file = join(dir, `${i}.mp4`);
    await begin(page, shot.from);
    // Without colour subsampling, which would smear thin red lines on black.
    const video = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', `${FPS}`, '-c:v', 'png', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv444p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '6', '-bf', '0', '-g', '30',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-video_track_timescale', '60000', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((yes, no) => video.on('close', (code) => (code ? no(new Error(`ffmpeg: ${code}`)) : yes())));
    const frames = Math.round((shot.to - shot.from) * FPS);
    for (let f = 0; f < frames; f++) {
      await show(page, shot.from + f / FPS, drag);
      const picture = await page.screenshot({ animations: 'allow' });
      if (!video.stdin.write(picture)) await new Promise((r) => video.stdin.once('drain', r));
    }
    video.stdin.end();
    await done;
    await close(page);
  };
  await Promise.all(Array.from({ length: 14 }, async () => { while (waiting.length) await record(waiting.shift()); }));
  console.log(`${pieces.length} pieces in ${Math.round((Date.now() - began) / 1000)} s`);
  writeFileSync(join(dir, 'list.txt'), pieces.map((_, i) => `file '${i}.mp4'`).join('\n'));
  await new Promise((yes, no) => spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', join(dir, 'list.txt'), '-c', 'copy', out], { stdio: 'inherit' }).on('close', (c) => (c ? no(new Error('ffmpeg')) : yes())));
  rmSync(dir, { recursive: true });
}
await server.close();
