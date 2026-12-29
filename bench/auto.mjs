// Automatic layout in a page with WebGPU: how long until it is on screen, and what a frame costs then. Opens a Chromium window.
// Usage: node bench/auto.mjs [1000,3000]   (build first: pnpm --filter bench exec vite build)
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
const server = await serve(fileURLToPath(new URL('.', import.meta.url)));
const { browser, page } = await launch();
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
for (const n of (process.argv[2] ?? '1000,3000').split(',').map(Number)) {
  let seed = 5;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, type: 'box', position: { x: 0, y: 0 }, data: { label: `Node ${i}`, width: 120, height: 40 } })), edges = [];
  for (let i = 1; i < n; i++) for (let k = r() < 0.5 ? 2 : 1; k--;) edges.push({ id: `e${edges.length}`, source: `n${Math.max(0, i - 1 - Math.floor(r() * r() * 24))}`, target: `n${i}` });
  const loads = [];
  for (let run = 0; run < 3; run++) {
    await page.goto('about:blank');
    const t = Date.now();
    await page.goto(`${server.url}/?auto=1&gpu=1&all=0#${encodeURIComponent(JSON.stringify({ nodes, edges }))}`);
    await page.waitForFunction(() => window.it?.getNodes().every((n) => n.measured) && document.querySelector('.react-flow__renderer') && document.querySelector('.react-flow__renderer').style.opacity !== '0', null, { timeout: 60000 });
    loads.push(Date.now() - t);
  }
  const out = [`${n} nodes, ${edges.length} edges: on screen after ${Math.min(...loads)} ms`];
  for (const zoom of [1, 'everything in view']) {
    await page.evaluate((zoom) => { const p = it.getNode('n20').position; return zoom === 1 ? it.setCenter(p.x, p.y, { zoom }) : it.fitView(); }, zoom);
    await page.waitForTimeout(500);
    const before = await busy();
    await page.evaluate(async () => { const v = it.getViewport(); for (let i = 1; i <= 60; i++) { it.setViewport({ ...v, x: v.x + i * 3 }); await new Promise(requestAnimationFrame); } });
    out.push(`pan, ${zoom === 1 ? 'zoom 1' : zoom}: ${((await busy() - before) / 60).toFixed(1)} ms a frame`);
  }
  console.log(out.join('; '));
}
await browser.close();
await server.close();
process.exit();
