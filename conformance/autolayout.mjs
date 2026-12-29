// Automatic layout as it ends up on screen: nothing overlaps, no edge crosses a node, and it reacts as it should.
// Usage: node conformance/autolayout.mjs [--gpu] [--shots folder]   (build first: pnpm --filter bench exec vite build)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';

const shots = process.argv.includes('--shots') && process.argv[process.argv.indexOf('--shots') + 1];
const random = (seed) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
/** Boxes of many sizes in groups, some of which hold another, with edges mostly from shortly before. One in `back` leads back. */
function graph(n, seed, { groups = false, back = 0, labels = false } = {}) {
  const r = random(seed + 77), nodes = [], edges = [];
  if (groups) for (let i = 0; i < Math.ceil(n / 5); i++) nodes.push({ id: `g${i}`, type: 'group', position: { x: 0, y: 0 }, data: { label: `Group ${i}` }, ...(i % 3 === 2 ? { parentId: `g${i - 1}` } : {}) });
  for (let i = 0; i < n; i++) nodes.push({ id: `n${i}`, type: 'box', position: { x: 0, y: 0 }, data: { label: `Node ${i}`, width: 80 + Math.floor(r() * 12) * 10, height: 36 + Math.floor(r() * 3) * 20 }, ...(groups ? { parentId: `g${Math.floor(i / 5)}` } : {}) });
  for (let i = 1; i < n; i++) for (let k = r() < 0.4 ? 2 : 1; k--;) {
    let [a, b] = [Math.max(0, i - 1 - Math.floor(r() * r() * 12)), i];
    if (back && r() < 1 / back) [a, b] = [b, a];
    if (a !== b && !edges.some((e) => e.source === `n${a}` && e.target === `n${b}`)) edges.push({ id: `e${edges.length}`, source: `n${a}`, target: `n${b}`, ...(labels && i % 4 === 0 ? { label: 'maybe' } : {}) });
  }
  return { nodes, edges };
}
/** Runs in the page: what is wrong with the picture. */
const judge = () => {
  const nodes = it.getNodes().map((n) => ({ n, ...it.getInternalNode(n.id).internals.positionAbsolute, w: it.getInternalNode(n.id).measured.width, h: it.getInternalNode(n.id).measured.height }));
  const byId = new Map(nodes.map((b) => [b.n.id, b]));
  const within = (id, group) => { for (let b = byId.get(id); b; b = byId.get(b.n.parentId)) if (b.n.id === group) return true; return false; };
  const overlaps = [], through = new Set(), outside = [];
  nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => {
    if (within(a.n.id, b.n.id) || within(b.n.id, a.n.id)) return;
    if (a.x + 0.1 < b.x + b.w && b.x + 0.1 < a.x + a.w && a.y + 0.1 < b.y + b.h && b.y + 0.1 < a.y + a.h) overlaps.push(`${a.n.id} ${b.n.id}`);
  }));
  for (const b of nodes) {
    const p = byId.get(b.n.parentId);
    if (p && (b.x < p.x || b.y < p.y || b.x + b.w > p.x + p.w + 0.1 || b.y + b.h > p.y + p.h + 0.1)) outside.push(b.n.id);
    const r = document.querySelector(`.react-flow__node[data-id="${b.n.id}"]`).getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) outside.push(`${b.n.id} off screen`);
  }
  const drawn = [...document.querySelectorAll('.react-flow__edge')];
  for (const el of drawn) {
    const e = it.getEdge(el.dataset.id), path = el.querySelector('path'), length = path.getTotalLength();
    for (let d = 0; d <= length; d += 3) {
      const p = path.getPointAtLength(d);
      for (const b of nodes) {
        if (p.x < b.x + 1 || p.x > b.x + b.w - 1 || p.y < b.y + 1 || p.y > b.y + b.h - 1) continue;
        if ((b.n.id === e.source || b.n.id === e.target) || (!within(e.source, b.n.id) && !within(e.target, b.n.id))) through.add(`${e.id} ${b.n.id}`);
      }
    }
  }
  return { overlaps, outside, through: [...through], drawn: drawn.length, edges: it.getEdges().length };
};
const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page: first } = await launch({ headless: !process.argv.includes('--gpu') });
const open = async (page, given, query = {}) => {
  await page.goto('about:blank');
  await page.goto(`${server.url}/?${new URLSearchParams({ auto: 1, ...query })}#${encodeURIComponent(JSON.stringify(given))}`);
  await page.waitForFunction(() => window.it?.getNodes().length && it.getNodes().every((n) => n.measured) && document.querySelector('.react-flow__renderer').style.opacity !== '0' && (document.querySelectorAll('.react-flow__edge').length || new URLSearchParams(location.search).get('gpu')), null, { timeout: 8000 });
  await page.waitForTimeout(query.gpu ? 400 : 80);
};
let bad = 0, count = 0;
const check = async (name, fn) => {
  count++;
  try { await fn(); } catch (e) { bad++; console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 12).join('\n     ').slice(0, 900)}`); }
};
const clean = { overlaps: [], outside: [], through: [] };
const gpu = process.argv.includes('--gpu');
const looks = async (page) => { const { drawn, edges, ...faults } = await page.evaluate(judge); assert.equal(drawn, edges, 'edges drawn'); assert.deepEqual(faults, clean); };

const jobs = [];
const kinds = { plain: {}, back: { back: 7 }, groups: { groups: true }, both: { groups: true, back: 9, labels: true } };
for (const [kind, o] of Object.entries(kinds)) for (const [k, direction] of ['down', 'right', 'up', 'left'].entries()) for (const type of ['default', 'smoothstep', 'straight']) {
  jobs.push([`${kind} ${direction} ${type}`, async (page) => {
    await open(page, graph(20 + k * 8, k * 3 + type.length, o), { direction, type });
    if (shots && k < 2) await page.screenshot({ path: `${shots}/auto-${kind}-${direction}-${type}.png` });
    await looks(page);
  }]);
}
const places = (page) => page.evaluate(() => Object.fromEntries(it.getNodes().map((n) => [n.id, [n.position.x, n.position.y]])));
const pathOf = (page, id) => page.evaluate((id) => document.querySelector(`.react-flow__edge[data-id="${id}"] path`).getAttribute('d'), id);
const centre = async (page, id) => { const b = await page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const drag = async (page, [x, y], dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(80); };
/** a leads to b, b to c, and a past b to c. */
const small = () => ({ nodes: ['a', 'b', 'c'].map((id) => ({ id, type: 'box', position: { x: 0, y: 0 }, data: { label: id, width: 100, height: 40 } })), edges: [['a', 'b'], ['b', 'c'], ['a', 'c']].map(([source, target]) => ({ id: source + target, source, target })) });
/** On the GPU an edge can only be found with the pointer: on its way, not on the direct line, and it has no SVG. */
const pointed = async (page, x, y) => { await page.mouse.move(x, y); await page.waitForTimeout(60); return page.evaluate(() => document.querySelector('.react-flow__pane').classList.contains('over-edge')); };
const wide = () => { const g = small(); g.nodes[1].data.width = 300; return g; };
if (gpu) {
  jobs.length = 0;
  for (const type of ['default', 'straight']) jobs.push([`GPU: ${type} edges take their way`, async (page) => {
    await open(page, wide(), { gpu: 1, type });
    if (shots) await page.screenshot({ path: `${shots}/auto-gpu-${type}.png` });
    assert.equal(await page.locator('.react-flow__edge').count(), 0);
    const { b, way } = await page.evaluate(() => {
      const r = document.querySelector('.react-flow__node[data-id=b]').getBoundingClientRect();
      const p = it.flowToScreenPosition(it.flow.getBends().ac[0]);
      return { b: [r.x, r.y, r.width, r.height], way: p };
    });
    assert.ok(way.x < b[0] || way.x > b[0] + b[2], 'the way is beside b');
    assert.ok(await pointed(page, way.x, way.y + b[3] / 2), 'the edge is on its way');
    assert.ok(!await pointed(page, way.x, 5), 'and nowhere else');
    // Dragged away from its place, the edge goes straight there; the two edges of c are found at c.
    const at = await centre(page, 'c');
    await drag(page, at, 250, -60);
    assert.ok(!await pointed(page, way.x, way.y + b[3] / 2), 'the way is given up');
    const errors = await page.evaluate(() => it.flow.onGpu.size);
    assert.equal(errors, 0);
  }]);
  jobs.push(['GPU: an edge is found under the direct line of one that goes around', async (page) => {
    await open(page, graph(20, 3, {}), { gpu: 1 });
    // Points where the core finds an edge that isn't there, and others that only a click between two pixels gets wrong.
    const { under, border } = await page.evaluate(() => {
      const f = it.flow, r = f.pane.getBoundingClientRect(), under = [], border = [], none = 0xffffffff;
      for (let y = 20; y < 780; y += 5) for (let x = 20; x < 1260; x++) {
        if (document.elementFromPoint(x, y) !== f.pane) continue;
        const at = (x) => f.edgeIndexAt(x - r.x, y - r.y);
        const here = at(x);
        if (here !== undefined && at(x + 0.6) !== here && border.length < 3) border.push({ x: x + 0.6, y, id: f.live[here].id });
        const first = f.e.bf_edge_at(f.h, x - r.x, y - r.y, 6, none) >>> 0;
        if (first === none || !f.onGpu.has(first) || at(x) === first) continue;
        let next = first;
        while (next !== none && f.onGpu.has(next)) next = f.e.bf_edge_at(f.h, x - r.x, y - r.y, 6, next) >>> 0;
        if (next !== none && at(x) === next | at(x) === undefined && !under.some((u) => u.id === f.live[next].id)) under.push({ x, y, id: f.live[next].id });
      }
      return { under: under.slice(0, 3), border };
    });
    assert.ok(under.length && border.length, `points to try: ${under.length}, ${border.length}`);
    for (const { x, y, id } of [...under, ...border]) {
      await page.evaluate(() => setEdges((es) => es.map((e) => ({ ...e, selected: false }))));
      await page.waitForTimeout(80);
      await page.mouse.click(x, y);
      await page.waitForTimeout(80);
      assert.deepEqual(await page.evaluate(() => it.getEdges().filter((e) => e.selected).map((e) => e.id)), [id], `at ${x}, ${y}`);
    }
  }]);
  jobs.push(['GPU: clicking an edge on its way selects it', async (page) => {
    await open(page, wide(), { gpu: 1 });
    const way = await page.evaluate(() => it.flowToScreenPosition(it.flow.getBends().ac[0]));
    await page.mouse.click(way.x, way.y + 10);
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => it.getEdge('ac').selected), true);
    assert.equal(await page.locator('.react-flow__edge.selected').count(), 1);
    assert.match(await pathOf(page, 'ac'), /C.*C/);
  }]);
} else jobs.push(
  ['a new node and a new edge arrange it again', async (page) => {
    await open(page, small());
    const was = await places(page);
    await page.evaluate(() => { setNodes((ns) => [...ns, { id: 'd', type: 'box', position: { x: 0, y: 0 }, data: { label: 'd', width: 100, height: 40 } }]); setEdges((es) => [...es, { id: 'ad', source: 'a', target: 'd' }]); });
    await page.waitForTimeout(250);
    const now = await places(page);
    assert.notDeepEqual([now.a, now.b], [was.a, was.b]);
    assert.equal(now.d[1], now.b[1]);
    await page.evaluate(() => it.fitView());
    await looks(page);
  }],
  ['a node that is dragged stays, and its edges go straight', async (page) => {
    await open(page, small());
    const [was, path] = [await places(page), await pathOf(page, 'ac')];
    assert.match(path, /C.*C/);
    await drag(page, await centre(page, 'c'), 60, 30);
    const now = await places(page);
    assert.deepEqual([now.a, now.b], [was.a, was.b]);
    assert.notDeepEqual(now.c, was.c);
    assert.equal((await pathOf(page, 'ac')).split('C').length, 2);
  }],
  ['a way moves along with both its nodes', async (page) => {
    const g = small();
    g.nodes = [{ id: 'g', type: 'group', position: { x: 0, y: 0 }, data: { label: 'g' } }, ...g.nodes.map((n) => ({ ...n, parentId: 'g' }))];
    await open(page, g);
    const before = await pathOf(page, 'ac');
    const b = await page.locator('.react-flow__node[data-id=g]').boundingBox();
    await drag(page, [b.x + 6, b.y + b.height - 6], 50, 20);
    const after = await pathOf(page, 'ac');
    assert.notEqual(after, before);
    assert.equal(after.split('C').length, before.split('C').length);
  }],
  ['a node that grows arranges it again', async (page) => {
    await open(page, small());
    const was = await places(page);
    await page.evaluate(() => it.updateNodeData('a', { height: 160 }));
    await page.waitForTimeout(250);
    const now = await places(page);
    assert.equal(now.b[1] - was.b[1], 120);
  }],
  ['when asked, with nodes gliding', async (page) => {
    await open(page, small(), { own: 1 });
    assert.deepEqual((await places(page)).b, [0, 0]);
    const seen = await page.evaluate(async () => {
      const seen = new Set();
      const timer = setInterval(() => seen.add(it.getNode('c').position.x), 8);
      await it.layout({ direction: 'right', duration: 200 });
      clearInterval(timer);
      await it.fitView();
      return seen.size;
    });
    assert.ok(seen > 4, `${seen} places on the way`);
    await page.waitForTimeout(80);
    const now = await places(page);
    assert.ok(now.a[0] < now.b[0] && now.b[0] < now.c[0]);
    assert.match(await pathOf(page, 'ac'), /C.*C/);
    await looks(page);
  }],
);
const pages = [first];
while (!gpu && pages.length < 8) pages.push(await browser.newPage({ viewport: { width: 1280, height: 800 } }));
await Promise.all(pages.map(async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (let job; (job = jobs.shift());) await check(job[0], async () => { errors.length = 0; await job[1](page); assert.deepEqual(errors, []); });
}));
await browser.close();
await server.close();
console.log(`${count - bad} of ${count} layouts right`);
process.exit(bad ? 1 : 0);
