// Your own edges, resizing, reconnecting, keys, focus, the extras and the hooks: the same input into React Flow and
// blood-flow must give the same reports and the same screen.
// Usage: node conformance/features.mjs [--gpu] [name filter]   (build first: pnpm --filter bench exec vite build)
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';

const drag = (from, to, { steps = 6, key, button = 'left', keep } = {}) => async (p) => {
  if (key) await p.keyboard.down(key);
  await p.mouse.move(...from);
  await p.mouse.down({ button });
  for (let i = 1; i <= steps; i++) await p.mouse.move(...[0, 1].map((k) => Math.round(from[k] + ((to[k] - from[k]) * i) / steps)));
  if (keep) return;
  await p.mouse.up({ button });
  if (key) await p.keyboard.up(key);
};
const click = (x, y, o = {}) => async (p) => { if (o.key) await p.keyboard.down(o.key); await p.mouse.click(x, y, o); if (o.key) await p.keyboard.up(o.key); };
const press = (...keys) => async (p) => { for (const k of keys) await p.keyboard.press(k); };
const wheel = (x, y, dx, dy, key) => async (p) => { await p.mouse.move(x, y); if (key) await p.keyboard.down(key); await p.mouse.wheel(dx, dy); await p.waitForTimeout(60); if (key) await p.keyboard.up(key); await p.waitForTimeout(250); };
const hover = (...points) => async (p) => { for (const [x, y] of points) { await p.mouse.move(x, y); await p.waitForTimeout(50); } };
/** Runs code in the page with the instance as `it`, and compares what it returns. */
const run = (code) => async (p) => { (p.answers ??= []).push(await p.evaluate(`(async () => { const { it, lib } = window; return ${code}; })()`)); await p.waitForTimeout(60); };
const button = (title) => (p) => p.locator(`.react-flow__controls-button[title="${title}"]`).click();
const onMap = (fx, fy, tx, ty) => async (p) => {
  const b = await p.locator('.react-flow__minimap-svg').boundingBox();
  const at = (x, y) => [Math.round(b.x + b.width * x), Math.round(b.y + b.height * y)];
  if (tx === undefined) return p.mouse.click(...at(fx, fy));
  await drag(at(fx, fy), at(tx, ty))(p);
};
const still = (p) => p.waitForTimeout(350);

const A = [90, 60], B = [290, 60];
const resize = (id, more) => ({ options: { only: id, ...more } });
const cases = {
  'as it starts': [],
  'without the extras': [{ options: { noExtras: true } }],

  'resize a corner': [drag([140, 80], [191, 133]), resize('a')],
  'resize the top left corner': [drag([40, 40], [22, 61]), resize('a')],
  'resize a line': [drag([140, 60], [177, 90]), resize('a')],
  'resize to the smallest': [drag([140, 80], [30, 20]), resize('a')],
  'resize within limits': [drag([140, 80], [400, 300]), resize('a', { resizer: { maxWidth: 170, maxHeight: 95 } })],
  'resize in proportion': [drag([140, 80], [200, 90]), resize('a', { resizer: { keepAspectRatio: true } })],
  'resize a line in proportion': [drag([40, 60], [10, 60]), resize('a', { resizer: { keepAspectRatio: true } })],
  'resize a group from the top left': [drag([60, 200], [31, 169]), resize('group')],
  'resize a group onto its child': [drag([60, 200], [250, 380]), resize('group')],
  'resize a child inside its parent': [drag([200, 290], [700, 700]), resize('child')],
  'resize a child up to its parent': [drag([100, 250], [10, 10]), resize('child')],
  'resize a child that its parent grows around': [drag([620, 360], [760, 480]), resize('grow')],
  'resize such a child to the top left': [drag([520, 320], [420, 220]), resize('grow')],
  'resize on a grid': [drag([140, 80], [191, 133]), resize('a', { snapToGrid: true, snapGrid: [25, 20] })],
  'resize with an origin': [drag([90, 60], [130, 100]), resize('a', { nodeOrigin: [0.5, 0.5], nodes: { grow: { position: { x: 100, y: 80 } }, child: { position: { x: 100, y: 80 } } } })],
  'resize only the width': [drag([140, 80], [191, 133]), resize('a', { control: { resizeDirection: 'horizontal' } })],
  'resize with your own control': [drag([90, 80], [90, 133]), resize('a', { control: { position: 'bottom', variant: 'line' } })],
  'resize at another zoom': [run('it.setViewport({ x: 30, y: 20, zoom: 0.5 })'), drag([100, 60], [150, 101]), resize('a')],
  'press a corner and let go': [click(140, 80), resize('a')],

  'reconnect a target': [drag([290, 28], [490, 80])],
  'reconnect a source': [drag([90, 92], [490, 120])],
  'reconnect to nothing': [drag([290, 28], [700, 180])],
  'reconnect to the wrong kind': [drag([290, 28], [490, 120])],
  // React Flow's connections of a node lose one of two edges that run in opposite directions.
  'reconnect your own edge': [drag([490, 68], [90, 40]), { skip: ['seen'] }],
  'reconnect only one end': [drag([90, 92], [490, 120]), drag([290, 28], [490, 80]), { options: { edges: { ab: { reconnectable: 'target' } } } }],
  'reconnecting turned off': [drag([290, 28], [490, 80]), { options: { edgesReconnectable: false } }],
  'reconnect with a large radius': [drag([290, 12], [490, 80]), { options: { reconnectRadius: 25 } }],
  'reconnect halfway': [drag([290, 28], [600, 200], { keep: true })],

  'click your own edge': [click(320, 95)],
  'click a label': [click(390, 80)],
  'drag a node with your own edge': [drag(B, [330, 150])],
  'delete your own edge': [click(320, 95), press('Backspace')],
  'connect from a sibling of the flow': [drag([90, 80], [490, 80], { keep: true })],

  'space pans': [drag([700, 600], [760, 560], { key: 'Space' }), { options: { panOnDrag: false } }],
  'space pans instead of selecting': [drag([20, 15], [600, 160], { key: 'Space' }), { options: { selectionOnDrag: true, panOnDrag: false } }],
  'space and the wheel pan': [wheel(700, 500, 0, 120, 'Space')],
  'another key pans': [drag([700, 600], [760, 560], { key: 'q' }), { options: { panOnDrag: false, panActivationKeyCode: 'q' } }],
  'a key makes the wheel zoom': [wheel(700, 500, 0, 120, 'z'), { options: { panOnScroll: true, zoomActivationKeyCode: 'z' } }],
  'scroll only down': [wheel(700, 500, 90, 120), { options: { panOnScroll: true, panOnScrollMode: 'vertical' } }],
  'scroll only sideways': [wheel(700, 500, 90, 120), { options: { panOnScroll: true, panOnScrollMode: 'horizontal' } }],
  'the middle button pans over a node': [drag(A, [150, 130], { button: 'middle' })],
  'delete with either key': [click(...A), press('Delete'), { options: { deleteKeyCode: ['Backspace', 'Delete'] } }],
  'delete with two keys': [click(...A), press('d'), click(...B), press('Control+d'), { options: { deleteKeyCode: 'Control+d' } }],
  'keys for a hook': [async (p) => { await p.keyboard.down('Space'); await p.keyboard.down('x'); }],
  'a combination for a hook': [async (p) => { await p.keyboard.down('Control'); await p.keyboard.down('s'); }],

  'tab to the first edge': [press('Tab')],
  'tab through the edges': [press('Tab', 'Tab', 'Tab')],
  'tab on to the nodes': [press('Tab', 'Tab', 'Tab', 'Tab', 'Tab'), { options: { noExtras: true } }],
  'tab back': [press('Tab', 'Tab', 'Tab', 'Shift+Tab'), { options: { noExtras: true } }],
  'select an edge by key': [press('Tab', 'Enter')],
  'select and leave an edge by key': [press('Tab', 'Enter', 'Escape')],
  'delete an edge by key': [press('Tab', 'Space', 'Backspace')],
  'edges out of reach': [press('Tab'), { options: { edgesFocusable: false, noExtras: true } }],
  // Only the outermost node: React Flow centres on a child's position within its parent, so it shows the wrong place.
  'tab brings a node into view': [press('Shift+Tab'), still, { skip: ['lines', 'ends', 'labels'], options: { noExtras: true, edgesFocusable: false } }],

  'zoom with the buttons': [button('Zoom In'), still, button('Zoom In'), still, button('Zoom Out'), still],
  'zoom as far as it goes': [button('Zoom In'), still, { options: { maxZoom: 1.1 } }],
  'fit with the button': [button('Fit View'), still],
  // A locked node lets the pane pan here, as with `nodesDraggable={false}` in both; React Flow's button leaves it in the way.
  'lock with the button': [button('Toggle Interactivity'), drag(A, [150, 130]), click(...B), { options: { panOnDrag: false } }],
  'lock and unlock': [button('Toggle Interactivity'), button('Toggle Interactivity'), drag(A, [150, 130])],

  'map: click': [onMap(0.5, 0.5)],
  'map: click a node': [async (p) => p.mouse.click(...(await p.evaluate(() => { const at = new DOMPoint(1550, 920).matrixTransform(document.querySelector('.react-flow__minimap-svg').getScreenCTM()); return [Math.round(at.x), Math.round(at.y)]; })))],
  'map: drag': [onMap(0.3, 0.3, 0.5, 0.45), still, { options: { minimap: { pannable: true } } }],
  'map: drag the other way': [onMap(0.3, 0.3, 0.5, 0.45), still, { options: { minimap: { pannable: true, inversePan: true } } }],
  'map: wheel': [async (p) => { const b = await p.locator('.react-flow__minimap-svg').boundingBox(); await p.mouse.move(b.x + 60, b.y + 60); await p.mouse.wheel(0, 100); }, still, { options: { minimap: { zoomable: true } } }],
  'map: another size': [{ options: { minimap: { style: { width: 300, height: 120 }, offsetScale: 2, position: 'top-left' } } }],
  'background follows': [drag([700, 600], [731, 577]), wheel(300, 300, 0, 130)],
  'background of lines': [drag([700, 600], [731, 577]), { options: { background: { variant: 'lines', gap: [30, 50], offset: 7 } } }],
  'background of crosses': [drag([700, 600], [731, 577]), wheel(300, 300, 0, -130), { options: { background: { variant: 'cross', gap: 40, size: 10 } } }],

  'hover': [hover([700, 600], A, [190, 20], [700, 600], [320, 95], [700, 610])],
  'double click': [click(...A, { clickCount: 2 }), click(320, 95, { clickCount: 2 }), { options: { zoomOnDoubleClick: false } }],
  'context menus': [click(...A, { button: 'right' }), click(320, 95, { button: 'right' }), click(700, 600, { button: 'right' })],
  'selection is reported once': [click(...A), click(...B, { key: 'Control' }), click(320, 95), click(700, 600)],

  'instance: questions': [
    run('it.getNode("a").position'), run('it.getEdge("bc").type'), run('it.getNodesBounds(["a", "c", "free"])'), run('it.getIntersectingNodes({ x: 0, y: 0, width: 300, height: 300 }).map((n) => n.id)'),
    run('it.getIntersectingNodes({ x: 0, y: 0, width: 300, height: 300 }, false).map((n) => n.id)'), run('it.getIntersectingNodes({ id: "group" }).map((n) => n.id)'), run('it.isNodeIntersecting({ id: "a" }, { x: 130, y: 70, width: 50, height: 50 })'),
    run('it.getNodeConnections({ nodeId: "b" }).map((c) => c.edgeId).sort()'), run('it.getNodeConnections({ nodeId: "b", type: "source" }).map((c) => c.edgeId)'), run('it.toObject().nodes.length'), run('it.screenToFlowPosition({ x: 113, y: 77 }, { snapToGrid: true, snapGrid: [25, 20] })'),
  ],
  'instance: nodes and edges': [
    run('it.addNodes({ id: "new", type: "box", position: { x: 700, y: 60 }, width: 80, height: 40, data: {} })'), run('it.addEdges({ id: "cn", source: "c", target: "new" })'), run('it.updateNode("a", { position: { x: 60, y: 90 } })'),
    run('it.updateNodeData("b", (n) => ({ count: (n.data.count ?? 0) + 1 }))'), run('it.updateEdge("bc", { type: "straight" })'), run('it.updateEdgeData("ab", { w: 3 })'), run('it.setNodes((ns) => ns.filter((n) => n.id !== "far"))'),
    run('it.deleteElements({ nodes: [{ id: "group" }] }).then((d) => [d.deletedNodes.map((n) => n.id).sort(), d.deletedEdges.map((e) => e.id).sort()])'),
  ],
  'instance: several changes at once': [run('(it.addNodes({ id: "new", type: "box", position: { x: 700, y: 60 }, width: 80, height: 40, data: {} }), it.updateNodeData("new", { count: 5 }), it.updateNode("new", { width: 90 }), null)')],
  'instance: change parent': [run('(it.changeParent("free", null), null)'), run('(it.changeParent("a", "group"), null)')],
  'instance: view': [run('it.setViewport({ x: 10, y: 20, zoom: 0.8 })'), run('it.setCenter(500, 300, { zoom: 1.5 })'), run('it.fitBounds({ x: 0, y: 0, width: 400, height: 300 }, { padding: 0.2 })'), run('it.zoomTo(0.7)'), run('it.getZoom()'), run('it.fitView({ nodes: [{ id: "a" }, { id: "b" }] })')],
  'instance: fit a new node': [run('(it.addNodes({ id: "new", type: "box", position: { x: 2500, y: 60 }, width: 80, height: 40, data: {} }), it.fitView())')],
  'its own state': [drag(A, [150, 130]), drag([290, 80], [490, 80]), click(...B), press('Backspace'), run('it.getNodes().map((n) => n.id)'), run('it.getEdges().map((e) => e.id)'), { options: { defaults: true } }],
  'functions': [
    run('[lib.isNode(it.getNode("a")), lib.isNode(it.getEdge("ab")), lib.isEdge(it.getEdge("ab")), lib.isEdge(it.getNode("a")), lib.isNode(3)].map(Boolean)'),
    run('lib.getEdgeCenter({ sourceX: 9, sourceY: 2, targetX: -40, targetY: 71 })'), run('lib.getBezierEdgeCenter({ sourceX: 9, sourceY: 2, targetX: -40, targetY: 71, sourceControlX: 5, sourceControlY: 30, targetControlX: 11, targetControlY: 44 })'),
    run('lib.getSimpleBezierPath({ sourceX: 1, sourceY: 2, targetX: 90, targetY: 70, sourcePosition: "right", targetPosition: "top" })'), run('lib.getConnectedEdges([{ id: "b" }], it.getEdges()).map((e) => e.id)'), run('lib.getOutgoers({ id: "a" }, it.getNodes(), it.getEdges()).map((n) => n.id)'),
    run('lib.getIncomers({ id: "b" }, it.getNodes(), it.getEdges()).map((n) => n.id)'), run('lib.getViewportForBounds({ x: 5, y: 9, width: 300, height: 200 }, 800, 600, 0.5, 2, 0.1)'), run('lib.getNodesBounds(it.getNodes().filter((n) => !n.parentId))'),
    run('lib.reconnectEdge(it.getEdge("ab"), { source: "a", target: "c", sourceHandle: null, targetHandle: null }, it.getEdges()).map((e) => e.id)'), run('[lib.Position.Left, lib.MarkerType.ArrowClosed, lib.BackgroundVariant.Dots, lib.SelectionMode.Full, lib.ConnectionMode.Loose, lib.ConnectionLineType.SmoothStep, lib.PanOnScrollMode.Free, lib.ResizeControlVariant.Line]'),
  ],
};

const args = process.argv.slice(2);
const gpu = args.includes('--gpu');
const filter = args.find((a) => !a.startsWith('-')) ?? '';
const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page: first } = await launch({ headless: !gpu });
let bad = 0, count = 0;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.03;
const same = (a, b) => a === b || near(a, b) || (a && b && typeof a === 'object' && typeof b === 'object' && Object.keys({ ...a, ...b }).every((k) => same(a[k], b[k])));
async function play(page, name, steps, errors) {
  count++;
  const setup = typeof steps.at(-1) === 'object' ? steps.at(-1) : {};
  const results = [];
  errors.length = 0;
  for (const lib of ['rf', 'bf']) {
    await page.goto(`${server.url}/?${new URLSearchParams({ features: lib, options: JSON.stringify({ ...setup.options, gpu }) })}`);
    await page.waitForFunction(() => window.it?.viewportInitialized && window.seen().ready && document.querySelectorAll('.react-flow__node').length === 9, null, { timeout: 8000 }).catch(() => errors.push(`${lib} did not start`));
    await page.waitForTimeout(120);
    page.answers = [];
    // Both start with an empty selection and `onInit`, in a different order.
    const began = await page.evaluate(() => log.splice(0).map((l) => l[0]).filter((l) => !/Mouse/.test(l)).sort().join());
    if (began !== 'init,selection') errors.push(`${lib} began with ${began}`);
    for (const step of steps) if (typeof step === 'function') { try { await step(page); } catch (e) { errors.push(`${lib}: ${e.message.split('\n')[0]}`); } await page.waitForTimeout(40); }
    await page.waitForTimeout(80);
    results.push({ ...(await page.evaluate(() => ({ log, ...state() }))), answers: page.answers });
    await page.mouse.up();
    for (const k of ['Space', 'x', 's', 'Control']) await page.keyboard.up(k);
  }
  // What the pointer passes during a drag depends on how fast frames are drawn, so `hover` tests that alone.
  if (name !== 'hover') for (const x of results) x.log = x.log.filter((l) => !/Mouse(Enter|Leave)/.test(l[0]));
  const [want, got] = results;
  const diffs = errors.map((e) => `error: ${e}`);
  // Edges on the GPU have no elements to compare, or to take the focus from the mouse. The rest is compared.
  if (gpu) {
    const shown = Object.keys(got.lines);
    want.lines = Object.fromEntries(Object.entries(want.lines).filter(([id]) => shown.includes(id)));
    want.ends = want.ends.filter((e) => shown.includes(e.split(' ')[0]));
    if (got.focus === 'outside' && !name.includes('key') && !name.includes('tab')) want.focus = got.focus;
  }
  for (const key of Object.keys(want)) {
    if (setup.skip?.includes(key) || same(want[key], got[key])) continue;
    const [w, g] = [want[key], got[key]];
    if (typeof w !== 'object' || !w || !g) { diffs.push(`${key}: want ${JSON.stringify(w)}, got ${JSON.stringify(g)}`); continue; }
    for (const k of Object.keys({ ...w, ...g })) if (!same(w[k], g[k])) diffs.push(`${key}.${k}: want ${JSON.stringify(w[k])}, got ${JSON.stringify(g[k])}`);
  }
  if (diffs.length || args.includes('-v')) console.log(`${diffs.length ? 'FAIL' : 'ok  '} ${name} (${want.log.length} reports)`);
  if (args.includes('-v')) console.log(JSON.stringify({ log: want.log, answers: want.answers, focus: want.focus, view: want.view }));
  for (const d of diffs.slice(0, 6)) console.log(`       ${d.slice(0, 420)}`);
  if (diffs.length) bad++;
}
const queue = Object.entries(cases).filter(([name]) => name.includes(filter));
const pages = [first];
while (!gpu && pages.length < Math.min(8, queue.length)) pages.push(await browser.newPage({ viewport: { width: 1280, height: 800 } }));
await Promise.all(pages.map(async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (let next; (next = queue.shift());) await play(page, ...next, errors);
}));
await browser.close();
await server.close();
console.log(`${count - bad} of ${count} cases equal`);
process.exit(bad || !count ? 1 : 0);
