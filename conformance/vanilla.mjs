// Checks the core without React: measuring, dragging, selecting, connecting, deleting and cleaning up.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';
const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page } = await launch({ headless: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${server.url}/?vanilla=1`);
await page.waitForFunction(() => window.state?.().nodes.every((n) => n.measured));
const state = () => page.evaluate(() => state());
const centre = async (sel) => { const b = await page.locator(sel).boundingBox(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
const drag = async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 2, from[1]); await page.mouse.move(...to, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(50); };
try {
  const a = await centre('[data-id=a]');
  await drag(a, [a[0] + 52, a[1] + 40]);
  let s = await state();
  assert.deepEqual(s.nodes[0].position, { x: 150, y: 140 });
  assert.equal(s.nodes[0].selected, true);
  await drag(await centre('[data-id=b] .source'), await centre('[data-id=c] .target'));
  s = await state();
  assert.deepEqual(s.edges.map((e) => e.id), ['ab', 'b-c']);
  assert.equal(await page.locator('.react-flow__edge').count(), 2);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(50);
  s = await state();
  assert.deepEqual([s.nodes.map((n) => n.id), s.edges.map((e) => e.id)], [['b', 'c'], ['b-c']]);
  await page.evaluate(() => flow.fitView({ padding: '10%' }));
  assert.ok((await page.evaluate(() => flow.getViewport().zoom)) > 1);
  await page.evaluate(() => flow.destroy());
  assert.equal(await page.locator('.react-flow__renderer').count(), 0);
  assert.deepEqual(errors, []);
  console.log('vanilla: ok');
} catch (e) { console.error(e.message, errors); process.exitCode = 1; }
await browser.close();
await server.close();
process.exit();
