// Checks the all-Blood app (examples/native) in Chromium with a real mouse.
// Usage: node conformance/native.mjs [--gpu] [--perf] [--shot FILE]
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';
const flag = (k) => process.argv.includes(`--${k}`);
const server = await serve(fileURLToPath(new URL('../examples/native', import.meta.url)));
const { browser, page } = await launch({ headless: !flag('gpu'), args: ['--disable-accelerated-2d-canvas'] });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.url);
// Hardware WebGPU needs Chromium's Vulkan flag here, which leaves accelerated 2D canvases (where
// `ui.web` draws text) blank. Hence the software 2D canvas above; it makes frames slower than usual.
if (flag('gpu')) console.log('WebGPU adapter:', await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? `${a.info.vendor} ${a.info.architecture}${a.info.isFallbackAdapter ? ' (software)' : ''}` : 'none'; }));
// Node buttons are named `key: count clicks`. The host mirrors every `ui` button as an HTML button, so their boxes show where nodes are.
const boxes = (name) => page.evaluate((name) => [...document.querySelectorAll('#access button')]
  .filter((b) => (b.getAttribute('aria-label') || b.textContent).startsWith(name))
  .map((b) => { const r = b.getBoundingClientRect(); return { name: b.getAttribute('aria-label') || b.textContent, x: r.x, y: r.y, w: r.width, h: r.height }; }), name);
const nodes = async () => Object.fromEntries((await boxes('')).filter((b) => /^\d+: /.test(b.name)).map((b) => [b.name.split(':')[0], b]));
const settle = () => page.waitForTimeout(60);
const drag = async (from, to) => {
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 2, from[1]);
  await page.mouse.move(...to, { steps: 5 }); await page.mouse.up(); await settle();
};
const press = async (name) => { const [b] = await boxes(name); await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2); await settle(); };
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} is not ${b}`);
try {
  await page.waitForFunction(() => document.querySelectorAll('#access button').length > 6);
  await press('Fit');
  const first = await nodes();
  assert.equal(Object.keys(first).length, 6);
  const zoom = first[1].w / 100;
  // Drag node 1 by its title.
  const grip = [first[1].x + 60 * zoom, first[1].y - 12 * zoom];
  await drag(grip, [grip[0] + 42, grip[1] + 90]);
  const now = await nodes();
  close(now[1].x - first[1].x, 40, 'drag x');
  close(now[1].y - first[1].y, 90, 'drag y');
  close(now[2].x, first[2].x, 'other nodes stay');
  // A button inside a node.
  await page.mouse.click(now[1].x + 10, now[1].y + 8); await settle();
  assert.equal((await nodes())[1].name, '1: 1 clicks');
  // Wheel zoom keeps the point under the pointer.
  await page.mouse.move(now[1].x, now[1].y);
  await page.mouse.wheel(0, -100); await settle();
  const zoomed = (await nodes())[1];
  close(zoomed.x, now[1].x, 'zoom anchor');
  close(100 * zoomed.w / now[1].w, 100 * 2 ** 0.2, 'zoom factor');
  // Pan with the empty pane.
  await drag([1000, 760], [1042, 730]);
  close((await nodes())[1].x - zoomed.x, 42, 'pan x');
  // Node 1 is still selected; X deletes it.
  await page.keyboard.press('x'); await settle();
  assert.equal((await nodes())[1], undefined);
  assert.equal(Object.keys(await nodes()).length, 5);
  await press('Small'); await press('Fit');
  await press('Arrange');
  const tidy = await nodes();
  for (const [a, b] of [[1, 2], [1, 3], [2, 5], [3, 6]]) assert.ok(tidy[a].x + tidy[a].w < tidy[b].x, `${a} is left of ${b}`);
  assert.ok(Math.abs(tidy[2].y - tidy[3].y) > tidy[2].h, 'nodes in one rank lie apart');
  if (flag('shot')) await page.screenshot({ path: process.argv[process.argv.indexOf('--shot') + 1] });
  if (flag('perf')) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const busy = async () => { const { metrics } = await cdp.send('Performance.getMetrics'); return metrics.find((m) => m.name === 'TaskDuration').value * 1000; };
    const run = async (label, from, step) => {
      await page.mouse.move(...from); await page.mouse.down();
      await page.evaluate(() => { window.gaps = []; let last = performance.now(); const f = (t) => { gaps.push(t - last); last = t; window.raf = requestAnimationFrame(f); }; window.raf = requestAnimationFrame(f); });
      const b0 = await busy();
      for (let i = 1; i <= 60; i++) await step(i);
      const ms = await busy() - b0;
      const gaps = await page.evaluate(() => { cancelAnimationFrame(raf); return gaps.slice(2); });
      await page.mouse.up();
      console.log(`${label.padEnd(18)} ${(ms / 60).toFixed(1)} ms busy per step, longest frame ${Math.max(...gaps).toFixed(0)} ms`);
    };
    for (const name of ['1,000', '10,000']) {
      const t = Date.now(); await press(name); console.log(`${name} nodes: ${Date.now() - t - 60} ms to load`);
      await run(`${name} pan`, [190, 85], (i) => page.mouse.move(190 - i * 4, 85));
      const c = Object.values(await nodes()).find((q) => q.x > 300 && q.y > 200 && q.x < 900);
      await run(`${name} drag`, [c.x + 60, c.y - 12], (i) => page.mouse.move(c.x + 60 + i * 3, c.y - 12 + i * 2));
      await page.mouse.move(640, 400);
      await run(`${name} zoom`, [190, 790], async (i) => { await page.mouse.wheel(0, i < 31 ? 40 : -40); });
    }
  }
  assert.deepEqual(errors, []);
  console.log('native: ok');
} catch (e) { console.error(e.message, errors); await page.screenshot({ path: join(tmpdir(), 'blood-flow-native-fail.png') }); process.exitCode = 1; }
await browser.close();
await server.close();
process.exit();
