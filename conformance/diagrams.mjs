// Draws every kind of diagram in React Flow and blood-flow, works on it, and compares both after each step:
// node places, sizes and stacking, edge paths and arrowheads, labels, the viewport and the selection.
// Usage: node conformance/diagrams.mjs [-v] [name filter]
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';
const verbose = process.argv.includes('-v');
const filter = process.argv.slice(2).find((a) => !a.startsWith('-')) ?? '';
const names = 'flowchart orgchart mindmap nested deep swimlanes database states dependencies network pipeline classes family timeline mixed detailed single'.split(' ').filter((n) => n.includes(filter));

const snapshot = (page) => page.evaluate(() => {
  const r = (v) => Math.round(v * 100) / 100;
  const out = { ...state() };
  out.view = out.view.map(r);
  out.placed = Object.fromEntries([...document.querySelectorAll('.react-flow__node')].map((e) => [e.dataset.id, `${e.style.transform.replace(/-?[\d.]+/g, r)} z${e.style.zIndex || 0} ${e.offsetWidth}x${e.offsetHeight}`]).sort());
  out.drawn = Object.fromEntries([...document.querySelectorAll('.react-flow__edge')].map((g) => {
    const p = g.querySelector('.react-flow__edge-path');
    const mark = (n) => { const m = p.getAttribute(n)?.match(/#([^'")]+)/); const el = m && document.getElementById(m[1]); const l = el?.querySelector('polyline'); return l ? [l.getAttribute('class'), getComputedStyle(l).stroke, el.getAttribute('markerWidth')].join(' ') : ''; };
    const text = g.querySelector('text'), box = text?.getBoundingClientRect();
    const s = getComputedStyle(p);
    return [g.dataset.id, [p.getAttribute('d').match(/-?[\d.]+(e-?\d+)?/g).map((v) => r(+v)).join(' '), `z${g.closest('svg').style.zIndex || 0}`, mark('marker-start'), mark('marker-end'), s.strokeWidth, s.stroke, s.strokeDasharray,
      text ? `${text.textContent} ${Math.round(box.x + box.width / 2)},${Math.round(box.y + box.height / 2)}` : ''].join(' | ')];
  }).sort());
  return out;
});
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));
const drag = async (page, [x, y], [dx, dy]) => {
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(Math.round(x + (dx * i) / 5), Math.round(y + (dy * i) / 5));
  await page.mouse.up();
};
const inside = async (page, id, at) => {
  const b = await page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox();
  const zoom = (await page.evaluate(() => state().view[2]));
  return at ? [Math.round(b.x + at[0] * zoom), Math.round(b.y + at[1] * zoom)] : [Math.round(b.x + b.width * 0.35), Math.round(b.y + b.height / 2)];
};
const steps = {
  'fit': async () => {},
  'drag a node': async (p, t) => drag(p, await inside(p, t.grab, t.at), [60, 45]),
  'drag a container': async (p, t) => t.holder && drag(p, await inside(p, t.holder, [20, 8]), [-50, 35]),
  'zoom': async (p) => { await p.mouse.move(640, 400); await p.mouse.wheel(0, 180); await p.waitForTimeout(200); },
  'pan': async (p) => drag(p, [12, 790], [70, -40]),
  'click an edge': async (p, t, shared) => {
    // A bare stretch of the first edge that has one in React Flow. Both libraries click that point.
    if (shared.give) shared.give(await p.evaluate(() => {
      for (const path of document.querySelectorAll('.react-flow__edge-path')) for (let i = 1; i < 20; i++) {
        const q = path.getPointAtLength((path.getTotalLength() * i) / 20).matrixTransform(path.getScreenCTM());
        const [x, y] = [Math.round(q.x), Math.round(q.y)];
        const near = [[0, 0], [-14, 0], [14, 0], [0, 14], [0, -14]].map(([dx, dy]) => document.elementFromPoint(x + dx, y + dy));
        const other = near.some((el) => { const e = el?.closest('.react-flow__edge'); return e && e !== path.closest('.react-flow__edge'); });
        if (!other && near[0]?.closest('.react-flow__edge') && near.every((el) => el && !el.closest('.react-flow__node'))) return [x, y];
      }
    }));
    const at = await shared.point;
    if (at) await p.mouse.click(...at);
  },
  'delete a node': async (p, t) => { await p.mouse.click(...(await inside(p, t.grab, t.at))); await settle(p); await p.keyboard.press('Delete'); await p.waitForTimeout(60); },
  'delete a container': async (p, t) => { if (!t.holder) return; await p.mouse.click(...(await inside(p, t.holder, [20, 8]))); await settle(p); await p.keyboard.press('Delete'); await p.waitForTimeout(60); },
};

const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page: first } = await launch({ headless: true });
await first.close();
async function play(name, lib, point, give) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}/?diagram=${name}&lib=${lib}&gpu=0`);
  await page.waitForFunction(() => window.state && document.querySelector('.react-flow__node') && Object.values(state().nodes).every((n) => n[2] !== undefined || true) && getComputedStyle(document.querySelector('.react-flow__node')).visibility !== 'hidden');
  await page.waitForTimeout(150);
  const target = await page.evaluate(() => window.target);
  const seen = {};
  for (const [step, run] of Object.entries(steps)) { await run(page, target, { point, give }); await settle(page); seen[step] = await snapshot(page); }
  await page.close();
  return { seen, errors };
}
const compare = (a, b, path = '') => {
  if (typeof a === 'object' && a && typeof b === 'object' && b) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => compare(a[k], b[k], `${path}/${k}`));
  if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.02) return [];
  if (typeof a === 'string' && typeof b === 'string') {
    // Rounding may fall either way, so numbers inside text get the same tolerance; labels a pixel.
    const split = (s) => s.split(/(-?\d+(?:\.\d+)?)/);
    const [x, y] = [split(a), split(b)];
    if (x.length === y.length && x.every((v, i) => (i % 2 ? Math.abs(v - y[i]) <= (i > x.length - 5 && !a.endsWith('| ') ? 1 : 0.02) : v === y[i]))) return [];
  }
  return a === b ? [] : [`${path}\n      react flow: ${JSON.stringify(a)}\n      blood-flow: ${JSON.stringify(b)}`];
};
let bad = 0, checks = 0, values = 0;
const queue = [...names];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let name; (name = queue.shift());) {
    let give;
    const point = new Promise((r) => { give = r; });
    const [rf, bf] = await Promise.all([play(name, 'rf', point, give), play(name, 'bf', point)]);
    const diffs = Object.keys(steps).flatMap((s) => { checks++; values += Object.values(rf.seen[s]).reduce((n, v) => n + Object.keys(v).length, 0); return compare(rf.seen[s], bf.seen[s]).map((d) => `${s}: ${d}`); });
    diffs.push(...bf.errors.map((e) => `error: ${e}`));
    const [n, e] = [Object.keys(bf.seen.fit.nodes).length, bf.seen.fit.edges.length];
    console.log(`${diffs.length ? 'DIFFERENT' : 'equal    '} ${name.padEnd(13)} ${String(n).padStart(3)} nodes ${String(e).padStart(3)} edges${diffs.length ? `  ${diffs.length} differences` : ''}`);
    if (diffs.length) { bad++; for (const d of diffs.slice(0, verbose ? 40 : 1)) console.log('   ', d); }
  }
}));
console.log(`${names.length - bad} of ${names.length} diagrams equal over ${checks} steps (${values} values compared)`);
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
