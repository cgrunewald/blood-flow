// Your own edges, resizing, reconnecting, keys, focus, the extras and the hooks: the same input into React Flow and
// blood-flow must give the same reports and the same screen.
// Usage: node conformance/features.mjs [--gpu | --webgl] [name filter]   (build first: pnpm --filter bench exec vite build)
import { fileURLToPath } from 'node:url';
import { launch, watchDrawing } from '../bench/browser.mjs';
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
const run = (code) => async (p) => { (p.answers ??= []).push(await p.evaluate(`(async () => { const { it, lib, stores, stored, log } = window; const get = (name) => stores[name + 'Store'].getState(); return ${code}; })()`)); await p.waitForTimeout(60); };
const button = (title) => (p) => p.locator(`.react-flow__controls-button[title="${title}"]`).click();
const onMap = (fx, fy, tx, ty) => async (p) => {
  const b = await p.locator('.react-flow__minimap-svg').boundingBox();
  const at = (x, y) => [Math.round(b.x + b.width * x), Math.round(b.y + b.height * y)];
  if (tx === undefined) return p.mouse.click(...at(fx, fy));
  await drag(at(fx, fy), at(tx, ty))(p);
};
const still = (p) => p.waitForTimeout(350);

const A = [90, 60], B = [290, 60];
/** Which handles are marked as part of a connection. */
const MARKED = '[...document.querySelectorAll(".react-flow__handle")].flatMap((h) => ["connectingfrom", "connectingto", "clickconnecting"].filter((c) => h.classList.contains(c)).map((c) => `${h.dataset.nodeid} ${h.dataset.handleid} ${c}`)).sort()';
const MADE = '(() => { const n = it.getInternalNode("a"); const h = n.internals.handleBounds.source[0]; return { inProgress: true, isValid: null, from: { x: 90, y: 80 }, fromHandle: h, fromPosition: h.position, fromNode: n, to: { x: 400, y: 200 }, toHandle: null, toPosition: "top", toNode: null, pointer: { x: 400, y: 200 } }; })()';
const LINE = '(await new Promise((r) => setTimeout(r, 60)), (({ inProgress, isValid, to }) => [inProgress, isValid, to && [Math.round(to.x), Math.round(to.y)]])(get("connection").connection).concat(document.querySelector(".react-flow__connection-path")?.getAttribute("d").match(/-?[\\d.]+/g).map(Math.round) ?? "no line"))';
const WORN = '[".react-flow__node[data-id=a]", ".react-flow__edge[data-id=ab]", ".react-flow__edge[data-id=bc]"].map((c) => { const e = document.querySelector(c); return ["title", "data-mine", "aria-label", "role"].map((k) => e.getAttribute(k)); })';
const HEAR = '(window.heard = new Set(), window.unhear = [...it.getNodes().map((n) => get("options").pubSub.subscribeToNode(n.id, () => heard.add(`node ${n.id}`))), ...it.getEdges().map((e) => get("options").pubSub.subscribeToEdge(e.id, () => heard.add(`edge ${e.id}`))), ...["a", "b"].flatMap((nodeId) => ["source", "target"].map((type) => get("options").pubSub.subscribeToConnectionForHandle({ nodeId, id: null, type }, () => heard.add(`handle ${nodeId} ${type}`))))], null)';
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
  'tab brings a node into view': [press('Shift+Tab'), still, { skip: ['lines', 'ends', 'labels', 'stacking'], options: { noExtras: true, edgesFocusable: false } }],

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
  'stores: as they start': [run('stored()')],
  'stores: after some work': [click(...A), drag(A, [150, 130]), click(...B, { key: 'Control' }), drag([700, 600], [760, 560]), wheel(300, 300, 0, 130), run('stored()')],
  'stores: while panning': [drag([700, 600], [760, 560], { keep: true }), run('stored()')],
  'stores: while selecting': [drag([20, 15], [600, 160], { key: 'Shift', keep: true }), run('stored()'), { options: { autoPanOnSelection: false } }],
  'stores: after selecting': [drag([20, 15], [600, 160], { key: 'Shift' }), run('stored()'), { options: { autoPanOnSelection: false } }],
  'stores: while connecting': [drag([90, 80], [490, 80], { keep: true }), run('[get("connection").connection.fromNode.id, get("connection").connection.toNode?.id, get("connection").connection.isValid, get("connection").connection.inProgress]')],
  'stores: while connecting by clicks': [click(90, 80), run('get("connection").connectionClickStartHandle')],
  'stores: their own state': [run('[get("options").hasDefaultNodes, get("options").hasDefaultEdges]'), { options: { defaults: true } }],
  'stores: select': [
    run('(get("options").addSelectedNodes(["a", "free"]), null)'), run('(get("options").addSelectedEdges(["ab"]), null)'), run('(get("options").addSelectedNodes(["b"]), null)'), run('stored()'),
    run('(get("options").unselectNodesAndEdges({ nodes: [it.getNode("b")], edges: [] }), null)'), run('(get("options").addSelectedNodes(["b", "c"]), null)'), run('(get("options").resetSelectedElements(), null)'), run('stored()'),
  ],
  'stores: actions': [
    run('(get("options").setMinZoom(0.9), get("options").setMaxZoom(1.2), null)'), wheel(300, 300, 0, 900), run('stored()'), run('get("options").panBy({ x: 30, y: -20 })'), run('get("options").setCenter(300, 200, { zoom: 1 })'),
    run('(get("options").setNodeExtent([[0, 0], [600, 600]]), null)'), run('stored().nodes'),
  ],
  'stores: write options': [run('(stores.optionsStore.setState({ nodesDraggable: false, elementsSelectable: false }), null)'), drag(A, [150, 130]), click(...B), { options: { panOnDrag: false } }],
  'stores: hide the selection': [drag([20, 15], [600, 160], { key: 'Shift' }), run('(stores.optionsStore.setState({ nodesSelectionActive: false }), null)'), run('!!document.querySelector(".react-flow__nodesselection-rect")'), { options: { autoPanOnSelection: false } }],
  'stores: start a connection by clicks': [run('(get("options").updateConnectionClickStart({ nodeId: "a", type: "source", id: null }), null)'), run('get("connection").connectionClickStartHandle'), run(MARKED), click(490, 80), run('get("connection").connectionClickStartHandle'), run(MARKED)],
  'stores: start one by writing, and give it up': [run('(stores.connectionStore.setState({ connectionClickStartHandle: { nodeId: "a", type: "source", id: null } }), null)'), run('(get("options").updateConnectionClickStart(null), null)'), run('get("connection").connectionClickStartHandle'), click(490, 80), run('get("connection").connectionClickStartHandle')],
  'stores: show a connection': [
    run('it.setViewport({ x: 10, y: 20, zoom: 1.5 })'), run(`(get("options").updateConnection(${MADE}), null)`), run(LINE), run(MARKED),
    run('it.setViewport({ x: 60, y: 20, zoom: 1 })'), run(LINE), run('(get("options").cancelConnection(), null)'), run(LINE), run(MARKED),
  ],
  'stores: show one, then make one by hand': [run(`(get("options").updateConnection(${MADE}), null)`), drag([90, 80], [490, 80], { keep: true }), run(LINE), run(MARKED), (p) => p.mouse.up(), run(LINE), run(MARKED)],
  'stores: write a connection': [run('it.setViewport({ x: 10, y: 20, zoom: 1.5 })'), run(`(stores.connectionStore.setState({ connection: ${MADE} }), null)`), run(LINE)],
  'stores: hear of single nodes': [run(HEAR), drag(A, [150, 130]), run('[...window.heard].sort()'), run('(window.heard.clear(), it.updateNodeData("b", { more: 1 }), null)'), run('[...window.heard].sort()'), run('(window.heard.clear(), it.setEdges((es) => es.map((e) => (e.id === "ab" ? { ...e, animated: true } : e))), null)'), run('[...window.heard].sort()')],
  'stores: hear of handles': [run(HEAR), click(90, 80), run('[...window.heard].sort()'), run('(window.heard.clear(), get("options").updateConnectionClickStart(null), null)'), run('[...window.heard].sort()'), run('(window.heard.clear(), null)'), drag([90, 80], [490, 80], { keep: true }), run('[...window.heard].sort()')],
  'stores: tell and stop listening': [run(HEAR), run('(get("options").pubSub.publishNodes(new Set(["a"])), get("options").pubSub.publishEdges(new Set(["ab", "none"])), null)'), run('[...window.heard].sort()'), run('(window.heard.clear(), window.unhear.forEach((f) => f()), get("options").pubSub.reset(), null)'), drag(A, [150, 130]), run('[...window.heard]')],
  'events: nodes and the pane': [hover([700, 40], A, [95, 62], [700, 40]), click(...A), (p) => p.mouse.dblclick(...A), click(...A, { button: 'right' }), click(700, 40), click(700, 40, { button: 'right' }), { options: { look: true, zoomOnDoubleClick: false } }],
  'what elements wear': [run('worn()'), click(...A), click(320, 95, { key: 'Control' }), run('worn()'), resize('a', { nodes: { b: { draggable: false, className: 'mine' }, c: { selectable: false } }, edges: { ab: { animated: true, className: 'mine' } } })],
  'what handles wear during a connection': [drag([90, 80], [290, 45], { keep: true }), run('worn()[".react-flow__handle"]'), (p) => p.mouse.up(), run('worn()[".react-flow__handle"]'), click(90, 80), run('worn()[".react-flow__handle"]'), click(700, 40), run('worn()[".react-flow__handle"]')],
  'what handles wear when any two connect': [drag([90, 80], [700, 40], { keep: true }), run('worn()[".react-flow__handle"]'), { options: { connectionMode: 'loose' } }],
  'what elements wear with other names': [run('worn()'), { options: { noPanClassName: 'stay', id: 'my-flow' } }],
  'what elements wear when moved inside': [run('(it.updateNode("free", { parentId: "a" }), it.updateNode("grow", { parentId: undefined }), 0)'), still, run('worn()')],
  'events: moving the view': [(p) => p.mouse.dblclick(700, 40), still, run('it.setViewport({ x: 3, y: 4, zoom: 1 })'), run('it.zoomIn({ duration: 50 })'), drag([700, 40], [650, 60]), wheel(700, 40, 0, 40), { options: { look: true } }],
  'events: moving the view on the map': [onMap(0.5, 0.5, 0.55, 0.6), still, { options: { look: true, minimap: { pannable: true, zoomable: true } } }],
  'events: edges': [hover([700, 40], [320, 95], [700, 40]), click(320, 95), (p) => p.mouse.dblclick(320, 95), click(320, 95, { button: 'right' }), { options: { look: true, zoomOnDoubleClick: false } }],
  'events: stopped': [click(...A), (p) => p.mouse.dblclick(...A), click(...A, { button: 'right' }), click(320, 95), click(700, 40), click(700, 40, { button: 'right' }), { options: { look: true, stop: true, zoomOnDoubleClick: false } }],
  'events: selecting': [drag([20, 20], [360, 140], { key: 'Shift' }), click(100, 100, { button: 'right' }), wheel(700, 40, 0, 40), { options: { look: true, zoomOnScroll: false } }],
  'events: reconnecting': [drag([490, 80], [290, 130]), { options: { look: true, edges: { bc: { type: 'smoothstep' } } } }],
  'events: resizing': [drag([140, 80], [191, 133]), resize('a', { look: true })],
  'events: on the map': [onMap(0.5, 0.5), { options: { look: true } }],
  'errors': [still, drag(B, [300, 90]), run('[...errors].sort()'), { options: { nodes: { c: { type: 'nope' }, b: { extent: 'parent' } }, edges: { ab: { type: 'what' }, ag: { sourceHandle: 'gone' }, cf: { targetHandle: 'lost', markerEnd: { type: 'star' } } } } }],
  'errors: helpers': [
    run('(window.told = [], window.opt = { onError: (...a) => told.push(a), getEdgeId: (e) => `mine ${e.source}` }, lib.addEdge({ source: "a", target: "" }, [], opt), lib.reconnectEdge({ id: "no" }, { source: "a", target: "b" }, [], opt), lib.reconnectEdge({ id: "no" }, { source: "", target: "b" }, [], opt), told)'),
    run('[lib.addEdge({ source: "a", target: "b", sourceHandle: null, targetHandle: "x" }, [], opt), lib.addEdge({ source: "a", target: "b", sourceHandle: null, targetHandle: null }, []), lib.reconnectEdge({ id: "o", source: "a", target: "c" }, { source: "a", target: "b", sourceHandle: null, targetHandle: null }, [{ id: "o" }], opt)].map((l) => l.map((e) => [Object.entries(e).sort()]))'),
    run('lib.getNodesBounds(["child", "b", "none"], { nodeLookup: get("nodes").nodeLookup })'), run('lib.getNodesBounds([it.getInternalNode("child"), "a"], { nodeLookup: get("nodes").nodeLookup })'),
  ],
  'started by the provider': [still, run('[it.getNodes().length, it.getEdges().length, get("options").minZoom]'), drag(A, [120, 90]), { options: { noNodes: 'initial', nodes: Object.fromEntries(['a', 'b', 'c', 'group', 'child', 'free', 'big', 'grow', 'far'].map((id) => [id, { measured: { width: id === 'group' ? 300 : id === 'big' ? 220 : 100, height: id === 'group' ? 200 : id === 'big' ? 160 : 40 } }])), provider: { initialMinZoom: 0.2, nodeOrigin: [0, 0] } } }],
  'kept by the provider': [still, drag(A, [120, 90]), run('[it.getNodes().length, it.getEdges().length]'), { options: { noNodes: 'default', provider: { fitView: true, initialMaxZoom: 0.6 } } }],
  'view: hidden nodes': [run('(it.updateNode("far", { hidden: true }), 0)'), still, run('it.fitView({ includeHiddenNodes: true })'), run('Object.values(it.getViewport()).map((v) => Math.round(v * 100))'), run('it.fitView()')],
  'view: ways there': [

    ...['smooth', 'linear', undefined].map((interpolate) => run(`(it.setViewport({ x: 10, y: 20, zoom: 0.8 }), window.go = it.setViewport({ x: -900, y: -400, zoom: 1.7 }, { duration: 400, ease: () => 0.3, interpolate: ${JSON.stringify(interpolate)} }), await new Promise((r) => setTimeout(r, 120)), window.mid = Object.values(it.getViewport()).map((v) => Math.round(v * 100) / 100), await go, mid)`)),
    run('(window.go = it.zoomTo(1.9, { duration: 400 }), await new Promise((r) => setTimeout(r, 60)), it.setViewport({ x: 0, y: 0, zoom: 1 }), await go)'),
  ],
  'stores: what is inside': [
    run('(({ fitViewQueued, fitViewResolver, onError, onViewportChangeStart, onViewportChangeEnd, onSelectionChangeHandlers, onNodesChangeMiddlewareMap, onEdgesChangeMiddlewareMap }) => [fitViewQueued, fitViewResolver, typeof onError, typeof onViewportChangeStart, typeof onViewportChangeEnd, Array.isArray(onSelectionChangeHandlers), onNodesChangeMiddlewareMap instanceof Map, onEdgesChangeMiddlewareMap instanceof Map])(get("options"))'),
    run('(stores.optionsStore.setState({ onViewportChangeStart: () => log.push(["start"]), onViewportChangeEnd: () => log.push(["end"]), onSelectionChangeHandlers: [(s) => log.push(["handler", s.nodes.length])] }), await it.setViewport({ x: 5, y: 5, zoom: 1 }), 0)'), click(...A),
    run('(get("options").onNodesChangeMiddlewareMap.set("mine", (cs) => cs.filter((c) => c.type !== "position")), it.updateNode("a", { position: { x: 0, y: 0 } }), 0)'), drag(B, [300, 200]),
    run('(stores.optionsStore.setState({ fitViewQueued: true, fitViewOptions: { nodes: [{ id: "a" }, { id: "b" }] } }), it.updateNodeData("a", { count: 1 }), await new Promise((r) => setTimeout(r, 100)), [get("options").fitViewQueued, ...Object.values(it.getViewport()).map(Math.round)])'),
  ],
  'attributes of your own': [
    run('(it.updateNode("a", { ariaRole: "figure", domAttributes: DRESS }), ["ab", "bc"].forEach((id) => it.updateEdge(id, { domAttributes: DRESS })), null)'.replaceAll('DRESS', '{ title: "mine", "data-mine": 1, "aria-label": "own", onPointerDown: () => log.push(["own handler"]) }')),
    run(WORN), (p) => p.mouse.dblclick(...A), (p) => p.mouse.dblclick(320, 95), run('(it.updateNode("a", { domAttributes: undefined }), ["ab", "bc"].forEach((id) => it.updateEdge(id, { domAttributes: {} })), null)'), run(WORN), (p) => p.mouse.dblclick(...A), (p) => p.mouse.dblclick(320, 95), { options: { zoomOnDoubleClick: false } },
  ],
  'stores: listen': [run('(window.heard = 0, stores.viewportStore.subscribe((s, was) => { if (s.transform !== was.transform) window.heard = [s.transform[0], was.transform[0]]; }), null)'), run('it.setViewport({ x: 5, y: 6, zoom: 1 })'), run('window.heard')],
  'changes on their way': [drag(A, [150, 130]), click(...B), press('ArrowDown'), run('(it.updateNode("c", { position: { x: 500, y: 7 } }), null)'), { options: { middleware: true } }],

  'stacking: auto': [click(150, 210), { options: { zIndexMode: 'auto' } }],
  'stacking: auto, a node in the second group': [click(550, 340), { options: { zIndexMode: 'auto', edges: { ag: { zIndex: 3 } } } }],
  'stacking: manual': [click(...A), click(320, 95, { key: 'Control' }), { options: { zIndexMode: 'manual', nodes: { a: { zIndex: 5 } }, edges: { ab: { zIndex: 2 } } } }],
  'stacking: basic': [click(...A), click(150, 210, { key: 'Control' })],
  'a pan too short': [drag([700, 600], [712, 609]), { options: { paneDragThreshold: 20 } }],
  'a pan long enough': [drag([700, 600], [760, 560]), { options: { paneDragThreshold: 20 } }],
  'a selection too short': [click(...A), drag([700, 600], [712, 609]), { options: { selectionOnDrag: true, paneDragThreshold: 20 } }],
  'moving is announced': [click(...A), press('ArrowRight', 'ArrowRight', 'Shift+ArrowDown')],
  'other words': [button('Größer'), still, { options: { ariaLabelConfig: { 'controls.zoomIn.ariaLabel': 'Größer', 'node.a11yDescription.default': 'Wählen', 'edge.a11yDescription.default': 'Kante', 'minimap.ariaLabel': 'Karte' } } }],
  'without keyboard help': [{ options: { disableKeyboardA11y: true } }],
  'dark': [{ options: { forceColorMode: 'dark' } }],
  'light': [{ options: { forceColorMode: 'light' } }],
  'style around the connection line': [drag([90, 80], [490, 80], { keep: true }), run('document.querySelector("svg.react-flow__connectionline").style.opacity'), { options: { connectionLineContainerStyle: { opacity: 0.5 } } }],

  'functions': [
    run('[lib.isNode(it.getNode("a")), lib.isNode(it.getEdge("ab")), lib.isEdge(it.getEdge("ab")), lib.isEdge(it.getNode("a")), lib.isNode(3)].map(Boolean)'),
    run('lib.getEdgeCenter({ sourceX: 9, sourceY: 2, targetX: -40, targetY: 71 })'), run('lib.getBezierEdgeCenter({ sourceX: 9, sourceY: 2, targetX: -40, targetY: 71, sourceControlX: 5, sourceControlY: 30, targetControlX: 11, targetControlY: 44 })'),
    run('lib.getSimpleBezierPath({ sourceX: 1, sourceY: 2, targetX: 90, targetY: 70, sourcePosition: "right", targetPosition: "top" })'), run('lib.getConnectedEdges([{ id: "b" }], it.getEdges()).map((e) => e.id)'), run('lib.getOutgoers({ id: "a" }, it.getNodes(), it.getEdges()).map((n) => n.id)'),
    run('lib.getIncomers({ id: "b" }, it.getNodes(), it.getEdges()).map((n) => n.id)'), run('lib.getViewportForBounds({ x: 5, y: 9, width: 300, height: 200 }, 800, 600, 0.5, 2, 0.1)'), run('lib.getNodesBounds(it.getNodes().filter((n) => !n.parentId))'),
    run('lib.reconnectEdge(it.getEdge("ab"), { source: "a", target: "c", sourceHandle: null, targetHandle: null }, it.getEdges()).map((e) => e.id)'), run('[lib.Position.Left, lib.MarkerType.ArrowClosed, lib.BackgroundVariant.Dots, lib.SelectionMode.Full, lib.ConnectionMode.Loose, lib.ConnectionLineType.SmoothStep, lib.PanOnScrollMode.Free, lib.ResizeControlVariant.Line]'),
  ],
};

const args = process.argv.slice(2);
const webgl = args.includes('--webgl');
const gpu = webgl || args.includes('--gpu');
const way = webgl ? 'webgl' : gpu ? 'webgpu' : 'svg';
const used = new Set();
const filter = args.find((a) => !a.startsWith('-')) ?? '';
const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page: first } = await launch({ headless: !gpu, webgpu: !webgl });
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
    if (lib === 'bf') used.add(await page.evaluate(() => window.drawnBy));
    await page.mouse.up();
    for (const k of ['Space', 'x', 's', 'Control', 'Shift']) await page.keyboard.up(k);
  }
  // What the pointer passes during a drag depends on how fast frames are drawn, so `hover` tests that alone.
  if (name !== 'hover') for (const x of results) x.log = x.log.filter((l) => !/Mouse(Enter|Leave)/.test(l[0]));
  const [want, got] = results;
  const diffs = errors.map((e) => `error: ${e}`);
  // Edges on the GPU have no elements to compare, or to take the focus from the mouse. The rest is compared.
  if (gpu) {
    const shown = Object.keys(got.lines);
    want.lines = Object.fromEntries(Object.entries(want.lines).filter(([id]) => shown.includes(id)));
    want.stacking = want.stacking.filter((e) => got.stacking.includes(e) || !(e.split(' ')[0] in want.edges) || shown.includes(e.split(' ')[0]));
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
  await watchDrawing(page);
  for (let next; (next = queue.shift());) await play(page, ...next, errors);
}));
await browser.close();
await server.close();
console.log(`${count - bad} of ${count} cases equal, with edges drawn by ${[...used].join(' and ')}`);
// A diagram whose edges all need elements is SVG in any case.
if (![...used].every((w) => w === way || w === 'svg') || !used.has(way)) { console.log(`They should have been drawn by ${way}`); bad++; }
process.exit(bad || !count ? 1 : 0);
