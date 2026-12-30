/** What goes beyond nodes and edges, in either library: your own edges, resizing, reconnecting, the extras and the hooks. */
import * as bf from '@grunewaldlabs/blood-flow';
import * as rf from '@xyflow/react';
import { useMemo } from 'react';

const q = new URLSearchParams(location.search);
const blood = q.get('features') === 'bf';
const { gpu, resizer = {}, only, control, defaults, minimap, background, noExtras, middleware, look, stop, retype, unstyled, quiet, provider = {}, noNodes, nodes: patch = {}, edges: edgePatch = {}, ...options } = JSON.parse(q.get('options') ?? '{}');
const lib: any = blood ? bf : rf;
const { Handle: H, NodeResizer, NodeResizeControl, NodeToolbar, BaseEdge, EdgeLabelRenderer, EdgeToolbar, Background, MiniMap, Controls, ControlButton, Panel, ReactFlowProvider, getBezierPath, reconnectEdge } = lib;
const Root: any = blood ? bf.BloodFlow : rf.ReactFlow;
if (unstyled) { /* To see what is said about that. */ }
else if (blood) await import('@grunewaldlabs/blood-flow-core/style.css');
else await import('@xyflow/react/dist/base.css');

const log: any[] = [];
const errors = new Set<string>();
/** What an event looks like to a handler. */
const seenAs = (name: string, e: any) => log.push([name, e.type, e.currentTarget?.dataset?.id ?? e.currentTarget?.getAttribute?.('class')?.split(' ')[0] ?? null, 'nativeEvent' in e, typeof e.isPropagationStopped, typeof e.persist, typeof e.clientX, 'target' in e]);
const round = (v: number) => Math.round(v * 1e3) / 1e3;
const box = (p: any) => ['x', 'y', 'width', 'height'].map((k) => round(p[k]));
const resize = {
  ...resizer,
  onResizeStart: (e: any, p: any) => { if (look) log.push(['d3', e.type, e.dx, e.dy, round(e.x), round(e.y), e.active, e.identifier, e.sourceEvent.type.slice(-4)]); log.push(['resize start', ...box(p)]); },
  onResize: (e: any, p: any) => { if (look) log.push(['d3', e.type, e.dx, e.dy, round(e.x), round(e.y), e.active, round(e.subject.x)]); log.push(['resize', ...box(p), ...p.direction.map((d: number) => d + 0)]); },
  onResizeEnd: (_: any, p: any) => log.push(['resize end', ...box(p)]),
};

const Box = ({ id, data, selected }: any) => (
  <div style={{ width: '100%', height: '100%', background: '#fff', outline: '1px solid #888' }}>
    {id === only && (control ? <NodeResizeControl {...resize} {...control} /> : <NodeResizer {...resize} />)}
    <NodeToolbar><button>edit {id}</button></NodeToolbar>
    <H type="target" position="top" />{id}{data.count ?? ''}<H type="source" position="bottom" />
    {selected && ' *'}
  </div>
);
const Mine = (p: any) => {
  const [path, x, y] = getBezierPath(p);
  return (
    <>
      <BaseEdge id={p.id} path={path} markerEnd={p.markerEnd} style={p.style} />
      <EdgeLabelRenderer><button className="nodrag nopan label" style={{ position: 'absolute', transform: `translate(-50%,-50%) translate(${x}px,${y}px)`, pointerEvents: 'all' }} onClick={() => log.push(['label', p.id])}>{p.data?.text ?? 'cut'}</button></EdgeLabelRenderer>
      <EdgeToolbar edgeId={p.id} x={x} y={y}><b>tools</b></EdgeToolbar>
    </>
  );
};
const nodeTypes = { box: Box };
const edgeTypes = { mine: Mine };
const node = (id: string, x: number, y: number, more = {}) => ({ id, type: 'box', position: { x, y }, width: 100, height: 40, data: {}, ...more, ...patch[id] });
const nodes0 = [
  node('a', 40, 40), node('b', 240, 40), node('c', 440, 80),
  node('group', 60, 200, { width: 300, height: 200 }), node('child', 40, 50, { parentId: 'group', extent: 'parent' }), node('free', 150, 120, { parentId: 'group' }),
  node('big', 460, 260, { width: 220, height: 160 }), node('grow', 60, 60, { parentId: 'big', expandParent: true }),
  node('far', 1500, 900),
];
const edge = (id: string, source: string, target: string, more = {}) => ({ id, source, target, ...more, ...edgePatch[id] });
const edges0 = [edge('ab', 'a', 'b'), edge('bc', 'b', 'c', { type: 'mine', markerEnd: { type: 'arrow' } }), edge('cf', 'child', 'free', { type: 'smoothstep' }), edge('ag', 'a', 'grow', { type: 'simplebezier' })];

const name = (x: any) => x?.id ?? null;
const events = Object.fromEntries([
  ...['onNodeDoubleClick', 'onNodeMouseEnter', 'onNodeMouseLeave', 'onNodeContextMenu', 'onEdgeDoubleClick', 'onEdgeMouseEnter', 'onEdgeMouseLeave', 'onEdgeContextMenu'].map((k) => [k, (e: any, x: any) => { if (look) seenAs(k, e); if (stop) e.stopPropagation(); log.push([k, name(x)]); }]),
  ...['onPaneClick', 'onPaneContextMenu', 'onPaneMouseEnter', 'onPaneMouseLeave'].map((k) => [k, (e: any) => { if (look) seenAs(k, e); if (stop) e.stopPropagation(); log.push([k]); }]),
  ...(quiet ? [] : [['onError', (id: string, message: string) => errors.add(`${id} ${message}`)]]),
  ...(look ? ['onNodeClick', 'onEdgeClick', 'onSelectionStart', 'onSelectionEnd', 'onSelectionContextMenu', ...(options.zoomOnScroll === false ? ['onPaneScroll'] : [])].map((k) => [k, (e: any) => { seenAs(k, e); if (stop) e.stopPropagation(); }]) : []),
  ...(look ? ['onMoveStart', 'onMoveEnd'].map((k) => [k, (e: any, v: any) => log.push([k, e?.type.replace('pointer', 'mouse') ?? null, Math.round(v.x), Math.round(v.y), round(v.zoom)])]) : []),
  // React Flow swallows a double click and a turn of the wheel that zoom. Here the page still hears of them.
  ...(look ? ['onClick', ...(options.zoomOnDoubleClick === false ? ['onDoubleClick'] : []), 'onContextMenu'].map((k) => [k, () => log.push(['root', k])]) : []),
]);

const change = (cs: any[]) => (middleware ? cs.map((c) => (c.type === 'position' && c.position ? { ...c, position: { x: c.position.x, y: 100 } } : c)) : cs);
/** What the stores hold, without what only one library has. */
const stored = (s: any) => {
  const [o, v, n, e, c] = [s.optionsStore, s.viewportStore, s.nodesStore, s.edgesStore, s.connectionStore].map((x) => x.getState());
  const options = ['minZoom', 'maxZoom', 'nodesDraggable', 'elementsSelectable', 'snapToGrid', 'snapGrid', 'nodeOrigin', 'connectionMode', 'connectionRadius', 'autoPanSpeed', 'nodesSelectionActive', 'userSelectionActive', 'multiSelectionActive', 'ariaLiveMessage', 'hasDefaultNodes', 'zIndexMode', 'rfId'];
  return {
    options: options.map((k) => [k, o[k]]), view: [...v.transform, v.width, v.height].map(round), dragging: v.paneDragging, nodes: [...n.nodeLookup].map(([id, x]: any) => [id, box({ ...x.internals.positionAbsolute, ...x.measured }), x.internals.z]), ready: n.nodesInitialized,
    parents: [...n.parentLookup].map(([id, m]: any) => [id, [...m.keys()]]).sort(), edges: [...e.edgeLookup.keys()],
    connections: [...e.connectionLookup].filter(([, m]: any) => m.size).map(([k, m]: any) => [k, [...m].map(([key, x]: any) => `${key} ${x.edgeId}`).sort()]).sort(), connecting: c.connection.inProgress, click: c.connectionClickStartHandle,
  };
};

function Outside() {
  const it = lib.useReactFlow();
  const connections = lib.useNodeConnections({ id: 'b' });
  const data = lib.useNodesData(['a', 'b']);
  const inside = lib.useInternalNode('free');
  const connection = lib.useConnection((c: any) => (c.inProgress ? `${c.fromNode.id} ${c.fromHandle.type}` : 'idle'));
  const zoom = lib.useViewport().zoom;
  const ready = lib.useNodesInitialized();
  const space = lib.useKeyPress('Space');
  const stores = lib.useReactFlowStoreApi();
  const moved = lib.useNodesStore(lib.useShallow((s: any) => s.nodes.filter((n: any) => n.selected).map((n: any) => n.id)));
  const scale = lib.useViewportStore((s: any) => s.transform[2]);
  const threshold = lib.useOptionsStore((s: any) => s.nodeDragThreshold);
  const joined = lib.useEdgesStore((s: any) => s.connectionLookup.get('b-target')?.size);
  const wires = lib.useConnectionStore((s: any) => s.connection.inProgress);
  const area = lib.useSelectionStore((s: any) => (s.userSelectionRect ? ['x', 'y', 'width', 'height', 'startX', 'startY'].map((k) => round(s.userSelectionRect[k])).join() : 'none'));
  lib.experimental_useOnNodesChangeMiddleware(change);
  const save = lib.useKeyPress(['Control+s', 'x']);
  if (connection !== 'idle' && log.at(-1)?.[1] !== connection) log.push(['connecting', connection]);
  Object.assign(window, {
    it, lib, log, stores, stored: () => stored(stores),
    seen: () => ({
      connections: connections.map((c: any) => `${c.edgeId} ${c.source} ${c.target}`).sort(), data: data.map((d: any) => [d.id, d.type, d.data]),
      free: inside && box({ ...inside.internals.positionAbsolute, ...inside.measured }), zoom: round(zoom), ready, space, save, moved, scale, threshold, joined, wires, area, nodeCount: lib.useNodes.length,
    }),
  });
  return null;
}

function Flow() {
  const [nodes, setNodes] = lib.useNodesState(nodes0);
  const [edges, setEdges] = lib.useEdgesState(edges0);
  const handlers = useMemo(() => ({
    onNodesChange: (cs: any) => {
      for (const c of cs.toArray()) if (c.type === 'dimensions' && 'resizing' in c) log.push(['size', c.id, round(c.dimensions.width), round(c.dimensions.height), c.resizing]);
        else if (c.type === 'remove' || c.type === 'add') log.push([`node ${c.type}`, c.id ?? c.item.id]);
      if (!defaults) setNodes((ns: any) => cs.applyTo(ns));
    },
    onEdgesChange: (cs: any) => { if (!defaults) setEdges((es: any) => cs.applyTo(es)); },
    onConnect: (c: any) => { log.push(['connect', c.source, c.target]); if (!defaults) setEdges((es: any) => lib.addEdge(c, es)); },
    onConnectStart: (_: any, p: any) => log.push(['connect start', p.nodeId, p.handleType]),
    onConnectEnd: (_: any, s: any) => log.push(['connect end', s.isValid]),
    onReconnectStart: (_: any, e: any, type: any) => { if (look) seenAs('reconnect', _); log.push(['reconnect start', e.id, type]); },
    onReconnect: (e: any, c: any) => { log.push(['reconnect', e.id, c.source, c.target]); setEdges((es: any) => reconnectEdge(e, c, es)); },
    onReconnectEnd: (_: any, e: any, type: any, s: any) => log.push(['reconnect end', e.id, type, s.isValid]),
    onSelectionChange: (s: any) => log.push(['selection', s.nodes.map(name).join(), s.edges.map(name).join()]),
    onInit: (i: any) => log.push(['init', typeof i.fitView, i.getNodes().length]),
  }), []);
  const data = noNodes ? {} : defaults ? { defaultNodes: nodes0, defaultEdges: edges0 } : { nodes, edges };
  return (
    <Root {...data} nodeTypes={retype ? { box: (p: any) => <Box {...p} /> } : nodeTypes} edgeTypes={edgeTypes} {...handlers} {...events} autoPanOnConnect={false} {...(blood ? { webgpu: !!gpu } : { proOptions: { hideAttribution: true } })} {...options}>
      {!noExtras && <><Background {...background} /><Controls><ControlButton title="mine">!</ControlButton></Controls><Panel position="top-right">panel</Panel>
        <MiniMap {...minimap} onClick={(e: any, p: any) => { if (look) seenAs('map', e); log.push(['map click', Math.round(p.x), Math.round(p.y)]); }} onNodeClick={(_: any, n: any) => log.push(['map node', n.id])} /></>}
    </Root>
  );
}

/** The attributes that apps, their stylesheets and their tests may look for. */
const worn = () => Object.fromEntries(['.react-flow', '.react-flow__viewport', '.react-flow__node', ...(gpu ? [] : ['.react-flow__edge', '.react-flow__edgeupdater']), '.react-flow__handle', '.react-flow__minimap', '.react-flow__controls', '.react-flow__background', '.react-flow__resize-control']
  .map((css) => [css, [...document.querySelectorAll(css)].map((e) => ['class', 'data-id', 'data-testid', 'data-handleid', 'data-nodeid', 'data-handlepos', 'role', 'tabindex', 'aria-label', 'aria-roledescription']
    .map((k) => (k === 'class' ? e.getAttribute(k)!.split(/\s+/).filter(Boolean).sort().join(' ') : e.getAttribute(k))).join(' | ')).sort()]));
Object.assign(window, { errors, worn });
/** What is on screen, in terms that both libraries share. */
Object.assign(window, {
  state: () => {
    const { it } = window as any;
    const root = document.querySelector('.react-flow')!.getBoundingClientRect();
    const at = (el: Element | null) => { if (!el) return null; const r = el.getBoundingClientRect(); return [r.x - root.x, r.y - root.y, r.width, r.height].map((v) => Math.round(v * 2) / 2); };
    const all = (css: string) => [...document.querySelectorAll<HTMLElement>(css)];
    // Where a dot of the background lies, modulo the distance between dots.
    const pattern = document.querySelector('.react-flow__background pattern');
    const phase = pattern && (() => {
      const n = (k: string) => +(pattern.getAttribute(k) ?? 0);
      const [, tx = 0, ty = 0] = /translate\(([-\d.e]+),\s*([-\d.e]+)\)/.exec(pattern.getAttribute('patternTransform') ?? '') ?? [];
      const own = pattern.closest('svg')!.getBoundingClientRect();
      const mod = (v: number, m: number) => { const r = ((v % m) + m) % m; return Math.abs(r - m) < 0.02 ? 0 : Math.round(r * 50) / 50; };
      return [mod(own.x - root.x + n('x') + +tx, n('width')), mod(own.y - root.y + n('y') + +ty, n('height')), round(n('width')), round(n('height'))];
    })();
    const map = document.querySelector('.react-flow__minimap-svg');
    return {
      nodes: Object.fromEntries((it.getNodes() as any[]).map((n) => [n.id, [round(n.position.x), round(n.position.y), n.width, n.height, n.measured?.width ?? n.width, n.measured?.height ?? n.height, n.parentId ?? '', n.selected ? 'selected' : '', n.resizing ? 'resizing' : ''].join(' ')])),
      edges: Object.fromEntries((it.getEdges() as any[]).map((e) => [e.id, `${e.source} ${e.target} ${e.selected ? 'selected' : ''}`])),
      view: Object.values(it.getViewport()).map((v: any) => round(v)),
      lines: Object.fromEntries(all('.react-flow__edge').map((e) => [e.dataset.id, [...e.querySelectorAll('.react-flow__edge-path')].filter((p) => p.checkVisibility()).map((p) => p.getAttribute('d')!.replace(/-?\d+\.\d+/g, (v) => String(round(+v)))).join().replace(/\s+/g, ' ').trim()]).sort()),
      ends: all('.react-flow__edgeupdater').map((c) => `${c.closest<HTMLElement>('.react-flow__edge')!.dataset.id} ${c.classList.contains('react-flow__edgeupdater-source') ? 'source' : 'target'} ${at(c)}`).sort(),
      labels: all('.label,.react-flow__edge-toolbar,.react-flow__node-toolbar').map((e) => `${e.textContent} ${at(e)}`).sort(),
      buttons: all('.react-flow__controls-button').map((b: any) => `${b.title} ${b.disabled} ${at(b)}`),
      panels: all('.react-flow__panel').filter((p) => !p.className.includes('attribution')).map((p) => String(at(p))).sort(),
      map: map && [map.getAttribute('viewBox')!.split(' ').map((v) => Math.round(+v * 10) / 10).join(' '), document.querySelector('.react-flow__minimap-mask')!.getAttribute('d')!.replace(/\s+/g, ' ').replace(/-?\d+\.?\d*(e-?\d+)?/g, (v) => String(Math.round(+v * 10) / 10 + 0))],
      phase,
      stacking: [...all('.react-flow__node').map((e) => `${e.dataset.id} ${e.style.zIndex}`), ...all('.react-flow__edge').map((e) => `${e.dataset.id} ${(e.closest('svg') as any).style.zIndex}`)].sort(),
      said: document.querySelector('[aria-live]')?.textContent || '',
      told: all('[id*="node-desc"],[id*="edge-desc"]').map((e) => e.textContent),
      dark: getComputedStyle(document.querySelector('.react-flow')!).colorScheme.replace('normal', 'light dark'),
      controls: all('.react-flow__resize-control').map((c) => String(at(c))).sort(),
      focus: ((e) => (e?.closest('.react-flow') ? e.dataset?.id ?? e.className : 'outside'))(document.activeElement as any),
      seen: (window as any).seen(),
    };
  },
});
const given = noNodes ? { [`${noNodes}Nodes`]: nodes0, [`${noNodes}Edges`]: edges0 } : {};
export const App = () => <ReactFlowProvider {...given} {...provider}><Outside /><Flow /></ReactFlowProvider>;
