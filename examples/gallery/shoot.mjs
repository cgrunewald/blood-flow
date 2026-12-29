// Records the README's pictures: node shoot.mjs [demo …]   (opens a Chromium window, needs ffmpeg)
// Animations are taken one frame at a time with a clock of our own, so they show what is drawn, not how fast.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../bench/browser.mjs';
import { serve } from '../../bench/serve.mjs';

const out = fileURLToPath(new URL('../../docs/', import.meta.url));
const FPS = 20;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
/** A pointer that shows in the pictures. It glides to its places over a number of frames. */
const pointer = (page) => {
  let at = [0, 0];
  const put = async (x, y) => { at = [x, y]; await page.mouse.move(x, y); await page.evaluate(([x, y]) => { document.getElementById('pointer').style.translate = `${x}px ${y}px`; }, at); };
  return {
    show: (x, y) => page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<svg id="pointer" width="26" height="26" viewBox="0 0 24 24" style="position:fixed;left:-3px;top:-2px;z-index:99;pointer-events:none;filter:drop-shadow(0 2px 3px #0008)"><path d="M3 2l7 19 3-8 8-3z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>')).then(() => put(x, y)),
    glide: async (x, y, frames, frame) => { const [a, b] = at; for (let i = 1; i <= frames; i++) { const k = ease(i / frames); await put(a + (x - a) * k, b + (y - b) * k); await frame(); } },
  };
};
const centre = async (page, selector) => { const b = await page.locator(selector).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b]; };

const demos = {
  body: { size: [1100, 800], film: async (page, frame) => { for (let i = 0; i < FPS * 2; i++) await frame(); } },
  // With `canvas`, WebGPU is off: the flags that turn it on here leave other canvases blank.
  shader: { size: [1200, 560], canvas: true, film: async (page, frame) => {
    const p = pointer(page);
    await p.show(560, 520);
    const drag = async (name, ...stops) => {
      const [, y, b] = await centre(page, `[data-slider=${name}]`);
      const x = (share) => b.x + 6 + (b.width - 12) * share;
      const value = await page.locator(`[data-slider=${name}]`).evaluate((e) => (e.value - e.min) / (e.max - e.min));
      await p.glide(x(value), y, 9, frame);
      await page.mouse.down();
      for (const s of stops) await p.glide(x(s), y, 16, frame);
      await page.mouse.up();
    };
    const ramp = async (name) => { const [x, y] = await centre(page, `[data-ramp=${name}]`); await p.glide(x, y, 10, frame); await page.mouse.down(); await page.mouse.up(); for (let i = 0; i < 10; i++) await frame(); };
    await drag('rings-count', 0.75, 0.154);
    await drag('warp-strength', 1, 0.45);
    await ramp('Lagoon'); await ramp('Orchid'); await ramp('Magma');
    await p.glide(560, 520, 8, frame);
  } },
  tidy: { size: [1200, 470], film: async (page, frame) => {
    const p = pointer(page), hold = async (n) => { for (let i = 0; i < n; i++) await frame(); };
    await p.show(420, 450); await hold(16);
    for (const [selector, frames] of [['[data-do=tidy]', 60], ['[data-do=mess]', 26]]) {
      const [x, y] = await centre(page, selector);
      await p.glide(x, y, 10, frame); await page.mouse.down(); await frame(); await page.mouse.up(); await hold(frames);
    }
    await p.glide(420, 450, 8, frame);
  } },
  galaxy: { size: [1000, 600], canvas: true, quality: 45, film: async (page, frame) => {
    // Out from one node to all of them, and back in.
    const inner = await page.evaluate(() => { const n = window.flow.getNodes()[900]; return [n.position.x + 46, n.position.y + 20]; });
    const [near, far] = [1.6, 0.03];
    const show = async (k) => {
      const zoom = near * (far / near) ** k, share = (1 / zoom - 1 / near) / (1 / far - 1 / near);
      const [cx, cy] = inner.map((v) => v * (1 - share));
      await page.evaluate((v) => window.flow.setViewport(v), { x: 500 - cx * zoom, y: 300 - cy * zoom, zoom });
      await frame();
    };
    for (let i = 0; i < 8; i++) await show(0);
    for (let i = 1; i <= 44; i++) await show(ease(i / 44));
    for (let i = 0; i < 22; i++) await show(1);
    for (let i = 1; i <= 26; i++) await show(1 - ease(i / 26));
  } },
  schema: { size: [1000, 620] }, cloud: { size: [1240, 580] }, olympus: { size: [1140, 640] }, cat: { size: [1000, 600] },
};

const wanted = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = await serve(fileURLToPath(new URL('.', import.meta.url)));
for (const [name, { size: [width, height], quality = 72, canvas, film }] of Object.entries(demos)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const { browser, page: first } = await launch({ webgpu: !canvas });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: film ? 1 : 2 });
  await first.close();
  page.on('pageerror', (e) => console.error(`${name}:`, e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(`${name}:`, m.text().slice(0, 300)); });
  if (film) await page.clock.install({ time: 0 });
  await page.goto(`${server.url}/?demo=${name}&bare`);
  await page.waitForTimeout(name === 'galaxy' ? 6000 : 1500);
  if (!film) await page.screenshot({ path: `${out}${name}.png` });
  else {
    await page.clock.pauseAt(60_000);
    const dir = mkdtempSync(join(tmpdir(), 'gallery-'));
    let n = 0;
    await film(page, async () => {
      await page.clock.runFor(1000 / FPS);
      await page.evaluate((t) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; } }, (n * 1000) / FPS);
      await page.screenshot({ path: join(dir, `${String(n++).padStart(4, '0')}.png`), animations: 'allow' });
    });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', `${FPS}`, '-i', join(dir, '%04d.png'), '-c:v', 'libwebp_anim', '-quality', `${quality}`, '-compression_level', '6', '-loop', '0', `${out}${name}.webp`]);
    if (process.env.KEEP) console.log(dir); else rmSync(dir, { recursive: true });
    console.log(name, n, 'frames');
  }
  await browser.close();
}
await server.close();
