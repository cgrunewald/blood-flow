// Usage: node bench/run.mjs [--sizes 100,1000] [--zooms 1,0.2] [--reps 2] [--variants rf,rf-visible,bf]
//        node bench/run.mjs --diagrams nested,orgchart [--sizes 1000]   runs kinds of diagram instead of the plain grid
//        --webgl   leaves out the flags that turn WebGPU on, as in an ordinary Chromium here
import { mkdirSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { launch } from './browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const sizes = arg('sizes', '100,1000,10000').split(',').map(Number);
const zooms = arg('zooms', '1,0.2').split(',').map(Number);
const variants = arg('variants', 'rf,rf-visible,bf').split(',');
const kinds = arg('diagrams', 'grid').split(',');
const reps = +arg('reps', 2);
const root = new URL('.', import.meta.url).pathname;
const server = await preview({ root, preview: { port: 4197, strictPort: true } });
const { browser, page } = await launch({ webgpu: !process.argv.includes('--webgl') });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const STEPS = 60;
const scenarios = {
  async pan(z, grid) {
    if (!grid) {
      // A free spot, away from nodes and edges.
      const [x, y] = await page.evaluate(() => {
        for (let r = 20; r < 380; r += 10) for (let x = 640 - r; x <= 640 + r; x += 10) for (const y of [400 - r, 400 + r]) if (document.elementFromPoint(x, y)?.matches('.react-flow__pane')) return [x, y];
        throw new Error('no free spot to pan from');
      });
      await page.mouse.move(x, y); await page.mouse.down();
      return { step: (i) => page.mouse.move(x + (i > 30 ? i - 60 : -i) * 5, y + (i > 30 ? 60 - i : i) * 4), end: () => page.mouse.up() };
    }
    await page.mouse.move(125 * z, 20 * z); await page.mouse.down();
    return { step: (i) => page.mouse.move(125 * z - i * 5 + (i > 30 ? (i - 30) * 10 : 0), 20 * z + i * 4), end: () => page.mouse.up() };
  },
  async zoom() {
    await page.mouse.move(640, 400);
    return { step: (i) => page.mouse.wheel(0, i % 20 < 10 ? 40 : -40), end: async () => {} };
  },
  async drag(z, grid) {
    if (!grid) {
      const { grab, at } = await page.evaluate(() => window.target);
      const b = await page.locator(`.react-flow__node[data-id="${grab}"]`).boundingBox();
      const [x, y] = at ? [b.x + at[0] * z, b.y + at[1] * z] : [b.x + b.width * 0.35, b.y + b.height / 2];
      await page.mouse.move(x, y); await page.mouse.down();
      return { step: (i) => page.mouse.move(x + i * 3, y + i * 2), end: () => page.mouse.up() };
    }
    const box = await page.locator('[data-id=n0]').boundingBox();
    await page.mouse.move(box.x + 50 * z, box.y + 20 * z); await page.mouse.down();
    return { step: (i) => page.mouse.move(box.x + 50 * z + i * 8, box.y + 20 * z + i * 5), end: () => page.mouse.up() };
  },
};
// Loading ends when a node and an edge are both on screen, whether the edge is an element or drawn by the graphics card, and
// the frame after that has begun. `nodes` is when the first node was. Both count from the start of the navigation.
await page.addInitScript(() => {
  let drawn = false;
  const watch = (proto, name, count) => { if (!proto) return; const was = proto[name]; proto[name] = function (...a) { if (a[count] > 0) drawn = true; return was.apply(this, a); }; };
  watch(globalThis.GPURenderPassEncoder?.prototype, 'draw', 1);
  watch(globalThis.WebGL2RenderingContext?.prototype, 'drawArraysInstanced', 3);
  window.opened = new Promise((done) => {
    let nodes = 0;
    const look = () => {
      const n = document.querySelector('.react-flow__node');
      if (!nodes && n && getComputedStyle(n).visibility === 'visible') nodes = performance.now();
      if (!nodes || !(drawn || document.querySelector('.react-flow__edge path'))) return requestAnimationFrame(look);
      requestAnimationFrame(() => requestAnimationFrame(() => done({ nodes, load: performance.now() })));
    };
    requestAnimationFrame(look);
  });
});
const rows = [];
for (let rep = 0; rep < reps; rep++) for (const kind of kinds) for (const n of sizes) for (const z of zooms) {
  for (const variant of rep % 2 ? [...variants].reverse() : variants) {
    const lib = variant.startsWith('rf') ? 'rf' : 'bf';
    const grid = kind === 'grid';
    await page.goto(`http://localhost:4197/?lib=${lib}&zoom=${z}&visible=${variant.endsWith('-visible') ? 1 : 0}&${grid ? `n=${n}` : `diagram=${kind}&size=${n}&centre=1`}`);
    const { load, nodes } = await page.evaluate(() => window.opened);
    await page.waitForTimeout(400);
    for (const name of ['drag', 'pan', 'zoom']) {
    const s = await scenarios[name](z, grid);
    await s.step(1);
    await page.evaluate(() => window.startFrames());
    const a = await metrics();
    for (let i = 2; i <= STEPS; i++) await s.step(i);
    const b = await metrics();
    const frames = await page.evaluate(() => window.stopFrames());
    await s.end();
    const per = (k) => ((b[k] - a[k]) * 1000) / Math.max(1, frames.length);
    rows.push({ kind, n, zoom: z, scenario: name, variant, rep, frames: frames.length, p50: pct(frames, 0.5), p95: pct(frames, 0.95), p99: pct(frames, 0.99),
      task: per('TaskDuration'), script: per('ScriptDuration'), layout: per('LayoutDuration') + per('RecalcStyleDuration'), load, nodes,
      dom: await page.locator('.react-flow__node').count(), heapMB: b.JSHeapUsedSize / 1e6 });
    await page.waitForTimeout(150);
    }
  }
}
const version = browser.version();
await browser.close(); await server.close();
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const table = [];
for (const kind of kinds) for (const n of sizes) for (const z of zooms) for (const s of Object.keys(scenarios)) for (const v of variants) {
  const r = rows.filter((r) => r.kind === kind && r.n === n && r.zoom === z && r.scenario === s && r.variant === v);
  const f = (k) => mean(r.map((x) => x[k])).toFixed(1);
  table.push(`| ${kind} | ${n} | ${z} | ${s} | ${v} | ${f('p50')} | ${f('p95')} | ${f('p99')} | ${f('task')} | ${f('script')} | ${f('layout')} | ${f('load')} | ${r[0].dom} |`);
}
const text = ['| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|', ...table].join('\n');
mkdirSync(`${root}results`, { recursive: true });
const tag = arg('tag', new Date().toISOString().slice(0, 16).replace(':', ''));
writeFileSync(`${root}results/${tag}.json`, JSON.stringify({ chromium: version, reps, rows }, null, 1));
writeFileSync(`${root}results/${tag}.md`, `Chromium ${version}, ${reps} runs per row, 1280x800 window, hardware GPU.\n\n${text}\n`);
console.log(text);
process.exit(0);
