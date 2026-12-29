// Plays the same mouse and key input into React Flow and blood-flow and requires the same reports and result.
// Usage: node conformance/interact.mjs [--gpu | --webgl] [name filter]   (build first: pnpm --filter bench exec vite build)
// Runs headless with SVG edges, several cases at once. With --gpu or --webgl: one visible window with edges drawn by WebGPU or WebGL.
import { fileURLToPath } from 'node:url';
import { launch, watchDrawing } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';

const drag = (from, to, { steps = 6, key } = {}) => async (p) => {
  if (key) await p.keyboard.down(key);
  await p.mouse.move(...from);
  await p.mouse.down();
  // Whole pixels, because React Flow reads mouse events, which drop fractions.
  for (let i = 1; i <= steps; i++) await p.mouse.move(...[0, 1].map((k) => Math.round(from[k] + ((to[k] - from[k]) * i) / steps)));
  await p.mouse.up();
  if (key) await p.keyboard.up(key);
};
const click = (x, y, key) => async (p) => {
  if (key) await p.keyboard.down(key);
  await p.mouse.click(x, y);
  if (key) await p.keyboard.up(key);
};
const press = (...keys) => async (p) => { for (const k of keys) await p.keyboard.press(k); };
const A = [70, 65], B = [270, 65], C = [470, 105];
const boxAll = drag([20, 15], [600, 160], { key: 'Shift' });
const wheel = (x, y, dy) => async (p) => { await p.mouse.move(x, y); await p.mouse.wheel(0, dy); await p.waitForTimeout(300); };

const INSIDE = { grow: { position: { x: 60, y: 30 } } };
const hold = (from, to, ms, { key, during } = {}) => async (p) => {
  if (key) await p.keyboard.down(key);
  await p.mouse.move(...from);
  await p.mouse.down();
  for (let i = 1; i <= 40; i++) await p.mouse.move(...[0, 1].map((k) => Math.round(from[k] + ((to[k] - from[k]) * i) / 40)));
  await p.waitForTimeout(ms);
  await during?.(p);
  await p.mouse.up();
  if (key) await p.keyboard.up(key);
};
const touch = (...frames) => async (p) => {
  const cdp = await p.context().newCDPSession(p);
  let before = 0;
  for (const points of frames) {
    const type = points.length > before || !before ? 'touchStart' : points.length < before ? 'touchEnd' : 'touchMove';
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    before = points.length;
    await p.waitForTimeout(20);
  }
};
// Auto-pan runs on a clock, so these cases compare what happened, not exact numbers.
const under = (x, y) => (p) => p.evaluate(([x, y]) => {
  const v = state().view;
  return { panned: [v[0], v[1]].map((n) => (Math.abs(n) < 20 ? 0 : Math.sign(n))), node: document.elementFromPoint(x, y)?.closest('.react-flow__node')?.dataset.id ?? null, selected: Object.keys(state().nodes).filter((id) => state().nodes[id].includes('selected')) };
}, [x, y]);
const on = { autoPanOnSelection: true, autoPanOnNodeDrag: true, autoPanOnConnect: true };

const cases = {
  'auto-pan right while dragging': [hold(A, [1270, 400], 500), { options: on, probe: under(1270, 400) }],
  'auto-pan up and left': [hold(A, [3, 3], 400), { options: on, probe: under(3, 3) }],
  'auto-pan stops at an extent': [hold(A, [1270, 400], 500), { options: { ...on, nodeExtent: [[0, 0], [900, 600]] }, probe: under(1270, 400) }],
  'auto-pan while selecting': [hold([700, 30], [3, 500], 400, { key: 'Shift' }), { options: on, probe: under(3, 500) }],
  'auto-pan while connecting': [hold([90, 80], [1270, 400], 400), { options: on, probe: under(640, 780) }],
  'dragged node removed mid-drag': [hold(A, [200, 150], 30, { during: async (p) => { await p.evaluate(() => dropNode('a')); await p.waitForTimeout(50); await p.mouse.move(260, 170); } }), drag(C, [500, 200]), { ignore: /node drag Stop|position/ }],
  'touch drag': [touch([A], [[80, 90]], [[133, 171]], []), { touch: true }],
  'touch pan': [touch([[20, 550]], [[60, 560]], [[120, 500]], []), { touch: true }],
  'pinch zoom': [touch([[300, 500]], [[300, 500], [500, 500]], [[250, 500], [550, 500]], [[200, 480], [560, 520]], []), { touch: true, probe: async (p) => ({ zoomed: (await p.evaluate(() => state().view[2])) > 1.5 }) }],

  'drag one node': [drag(A, [133, 171])],
  'drag at another zoom': [wheel(300, 300, 250), drag([160, 145], [222, 201])],
  'move under the threshold is a click': [drag(A, [71, 65], { steps: 1 })],
  'drag an unselected node leaves the selection': [click(...A), drag(B, [300, 130])],
  'drag a selected node takes the selection': [click(...A), click(...B, 'Control'), drag(B, [300, 130])],
  'drag with the multi key': [click(...A), drag(B, [310, 120], { key: 'Control' })],
  'drag a group': [drag([330, 220], [380, 260])],
  'drag a group and its selected child': [click(230, 340), click(330, 220, 'Control'), drag([330, 220], [380, 260])],
  'child stops at its parent': [drag([100, 260], [700, 700]), drag([300, 370], [10, 10])],
  'child leaves its parent': [drag([230, 340], [20, 90])],
  'parent grows right': [drag([500, 310], [740, 420])],
  // React Flow's callback reports a negative position that the node never gets; ours reports the real one.
  'parent grows left and up': [drag([500, 310], [430, 200]), { ignore: /node drag/ }],
  'fixed node does not move': [drag([790, 60], [850, 100])],
  'only the grip drags': [drag([800, 170], [830, 150]), drag([775, 150], [800, 200])],
  'nodrag inside a node': [drag([815, 262], [850, 300])],
  'node without a size': [drag([800, 380], [850, 420])],
  'snap one': [drag(A, [133, 171]), { options: { snapToGrid: true, snapGrid: [25, 20] } }],
  'snap many': [click(...A), click(...C, 'Control'), drag(C, [533, 171]), { options: { snapToGrid: true, snapGrid: [25, 20] } }],
  'node extent': [drag(B, [900, 700]), { options: { nodeExtent: [[0, 0], [600, 450]] } }],
  'group at the node extent': [boxAll, drag(B, [560, 80]), { options: { nodeExtent: [[0, 0], [600, 450]] } }],
  'own extent': [drag(B, [900, 700]), { nodes: { b: { extent: [[200, 0], [500, 300]] } } }],
  'own extent in a parent': [drag([230, 340], [700, 700]), { nodes: { free: { extent: [[10, 10], [280, 180]] } } }],
  // `grow` starts inside its parent here. React Flow grows a parent on load but leaves the child outside it; ours moves both.
  'node origin': [drag([60, 45], [123, 151]), drag([190, 310], [220, 290]), { options: { nodeOrigin: [0.5, 0.5] }, nodes: INSIDE }],
  'parent grows with an origin': [drag([410, 210], [340, 150]), { options: { nodeOrigin: [0.5, 0.5] }, nodes: INSIDE, ignore: /node drag/ }],
  'no selection on drag': [click(...A), drag(B, [300, 130]), { options: { selectNodesOnDrag: false } }],
  'drag threshold': [drag(A, [90, 65], { steps: 10 }), { options: { nodeDragThreshold: 12 } }],
  'zero threshold': [drag(A, [90, 85]), { options: { nodeDragThreshold: 0 } }],
  'nothing draggable': [drag(A, [133, 171]), { options: { nodesDraggable: false } }],
  'box select': [boxAll],
  'box select partly': [drag([20, 15], [300, 60], { key: 'Shift' }), { options: { selectionMode: 'partial' } }],
  'box select then drag the box': [boxAll, drag([200, 100], [260, 150])],
  'box select then arrow keys': [boxAll, press('ArrowRight', 'Shift+ArrowDown')],
  'box select over nodes': [drag([80, 60], [600, 160], { key: 'Shift' })],
  'select by dragging the pane': [drag([20, 15], [600, 160]), { options: { selectionOnDrag: true, panOnDrag: false } }],
  'click selects, pane clears': [click(...A), click(...B), click(20, 550)],
  'multi select toggles': [click(...A), click(...B, 'Control'), click(...A, 'Control')],
  'escape deselects': [click(...A), press('Escape')],
  'arrow keys': [click(...A), press('ArrowRight', 'ArrowDown', 'Shift+ArrowRight')],
  'arrow keys on a grid': [click(...A), press('ArrowRight', 'ArrowDown'), { options: { snapToGrid: true, snapGrid: [25, 20] } }],
  'arrow keys at an extent': [click(100, 260), press('Shift+ArrowLeft', 'Shift+ArrowLeft', 'ArrowUp')],
  'delete a parent': [click(330, 220), press('Backspace')],
  'delete an edge': [click(190, 60), press('Backspace')],
  'typing does not delete': [click(...A), click(815, 262, 'Control'), press('x', 'Backspace')],
  'click an edge': [click(190, 60)],
  'click an edge above its group': [click(220, 295)],
  'click the edge of a selected node': [click(...B), click(190, 60)],
  'edge blocks panning': [drag([190, 60], [250, 120])],
  'pan': [drag([20, 550], [120, 500])],
  'pan from a fixed node': [drag([790, 60], [850, 100]), { options: { nodesDraggable: true } }],
  'pan is not a click': [click(...A), drag([20, 550], [120, 500])],
  'pan at the translate extent': [drag([20, 550], [420, 300]), { options: { translateExtent: [[-100, -50], [1500, 1200]] } }],
  'zoom': [wheel(300, 300, 250), wheel(500, 200, -900)],
  'connect': [drag([90, 80], [490, 80])],
  'connect backwards': [drag([490, 80], [90, 80])],
  'connect near a handle': [drag([90, 80], [478, 68])],
  'connect to nothing': [drag([90, 80], [400, 500])],
  'connect source to source': [drag([90, 80], [290, 80])],
  'connect loosely': [drag([90, 80], [290, 80]), { options: { connectionMode: 'loose' } }],
  'connect to a named handle': [drag([90, 80], [760, 379])],
  'connect by clicking': [click(90, 80), click(490, 80)],
  'connect then drag': [drag([90, 80], [490, 80]), drag(C, [500, 200])],
  'add and remove nodes, then drag': [(p) => p.evaluate(() => addNode()), drag(A, [133, 171]), (p) => p.evaluate(() => dropNode('b')), drag(C, [500, 200])],
};

const args = process.argv.slice(2);
const webgl = args.includes('--webgl');
const gpu = webgl || args.includes('--gpu');
const way = webgl ? 'webgl' : gpu ? 'webgpu' : 'svg';
const used = new Set();
const filter = args.find((a) => !a.startsWith('-')) ?? '';
const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page: first } = await launch({ headless: !gpu, webgpu: !webgl, hasTouch: true });
let bad = 0;
let count = 0;
async function run(page, name, steps, errors) {
  count++;
  const setup = typeof steps.at(-1) === 'object' ? steps.at(-1) : {};
  const results = [];
  errors.length = 0;
  for (const lib of ['rf', 'bf']) {
    const query = new URLSearchParams({ interact: lib, options: JSON.stringify({ ...(lib === 'bf' && { webgpu: gpu }), autoPanOnSelection: false, autoPanOnNodeDrag: false, autoPanOnConnect: false, ...setup.options }), nodes: JSON.stringify(setup.nodes ?? {}) });
    await page.goto(`${server.url}/?${query}`);
    await page.waitForFunction(() => window.state?.().view.length === 3 && document.querySelectorAll('.react-flow__node').length === 13 && state().nodes.auto.split(' ').length === 6 && !state().nodes.auto.endsWith(' '));
    await page.waitForTimeout(80);
    for (const step of steps) if (typeof step === 'function') { await step(page); await page.waitForTimeout(40); }
    await page.waitForTimeout(60);
    const result = setup.probe ? { log: [], ...(await setup.probe(page)) } : await page.evaluate(() => ({ log, ...state() }));
    if (lib === 'bf') used.add(await page.evaluate(() => window.drawnBy));
    if (setup.ignore) result.log = result.log.filter((l) => !setup.ignore.test(l[0]));
    results.push(result);
  }
  const [want, got] = results;
  const diffs = [];
  for (const key of Object.keys(want)) {
    const [w, g] = [want[key], got[key]];
    if (typeof w !== 'object') { if (w !== g) diffs.push(`${key}: want ${w}, got ${g}`); continue; }
    if (!w || !g) { if (w !== g) diffs.push(`${key}: want ${w}, got ${g}`); continue; }
    const names = Array.isArray(w) ? [...Array(Math.max(w.length, g.length)).keys()] : Object.keys({ ...w, ...g }).filter((id) => key !== 'z' || id in g); // we unmount nodes far off screen
    for (const i of names) if (JSON.stringify(w[i]) !== JSON.stringify(g[i])) diffs.push(`${key}.${i}: want ${JSON.stringify(w[i])}, got ${JSON.stringify(g[i])}`);
  }
  if (args.includes('-v') && setup.probe) console.log(`       ${name}: ${JSON.stringify(want)}`);
  if (!setup.probe && !want.log.length && !JSON.stringify(want).includes('selected') && !/fixed|pan|zoom|nothing|escape|delete|blocks/.test(name)) diffs.push('nothing was logged, so this case tests nothing');
  if (errors.length) diffs.push(...errors.map((e) => `page error: ${e}`));
  if (diffs.length || args.includes('-v')) console.log(`${diffs.length ? 'FAIL' : 'ok  '} ${name} (${want.log.length} reports)`);
  for (const d of diffs.slice(0, 5)) console.log(`       ${d}`);
  if (diffs.length) bad++;
}
const queue = Object.entries(cases).filter(([name]) => name.includes(filter));
const pages = [first];
while (!gpu && pages.length < Math.min(6, queue.length)) pages.push(await browser.newPage({ hasTouch: true, viewport: { width: 1280, height: 800 } }));
await Promise.all(pages.map(async (page) => {
  const errors = [];
  await watchDrawing(page);
  page.on('pageerror', (e) => errors.push(e.message));
  for (let next; (next = queue.shift());) await run(page, ...next, errors);
}));
await browser.close();
await server.close();
console.log(`${count - bad} of ${count} cases equal, with edges drawn by ${[...used].join(' and ')}`);
// A diagram whose edges all need elements is SVG in any case.
if (![...used].every((w) => w === way || w === 'svg') || !used.has(way)) { console.log(`They should have been drawn by ${way}`); bad++; }
process.exit(bad ? 1 : 0);
