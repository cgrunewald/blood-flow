/** The same small flow in either library, with everything it reports kept in `window.log`. */
import * as bf from '@grunewaldlabs/blood-flow';
import * as rf from '@xyflow/react';
import { useMemo } from 'react';

const q = new URLSearchParams(location.search);
export const isBlood = q.get('interact') === 'bf';
const options = JSON.parse(q.get('options') ?? '{}');
const patch: Record<string, any> = JSON.parse(q.get('nodes') ?? '{}');
const H: any = isBlood ? bf.Handle : rf.Handle;
const Root: any = isBlood ? bf.BloodFlow : rf.ReactFlow;
if (isBlood) await import('@grunewaldlabs/blood-flow-core/style.css');
else await import('@xyflow/react/dist/base.css');

const Box = ({ data, id }: any) => (
  <div className="box" style={{ width: '100%', height: '100%', background: '#fff', outline: '1px solid #888' }}>
    <H type="target" position="top" />
    <span className="grip">{id}</span>
    {data.input && <input className="nodrag" style={{ width: 40 }} />}
    <H type="source" position="bottom" />
  </div>
);
const Sides = ({ id }: any) => (
  <div style={{ padding: 10, background: '#ffd' }}>
    <H type="target" position="left" id="in" />{id} without a size<H type="source" position="right" id="out" />
  </div>
);
const nodeTypes = { box: Box, sides: Sides };
const box = (id: string, x: number, y: number, more = {}) => ({ id, type: 'box', position: { x, y }, width: 100, height: 40, data: {}, ...more, ...patch[id] });
const initial = [
  box('a', 40, 40), box('b', 240, 40), box('c', 440, 80),
  box('child', 20, 40, { parentId: 'group', extent: 'parent' }), box('free', 150, 120, { parentId: 'group' }),
  box('group', 60, 200, { width: 300, height: 200 }),
  box('big', 460, 260, { width: 220, height: 160 }), box('grow', 20, 30, { parentId: 'big', expandParent: true }), box('mate', 60, 100, { parentId: 'big' }),
  box('fixed', 760, 40, { draggable: false }), box('gripped', 760, 140, { dragHandle: '.grip' }), box('typed', 760, 240, { data: { input: true } }),
  { id: 'auto', type: 'sides', position: { x: 760, y: 360 }, data: {} },
];
const edges0 = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'cf', source: 'child', target: 'free' }];

const log: any[] = [];
const round = (v: number) => Math.round(v * 1e6) / 1e6;
const note = (name: string, nodes: any[]) => log.push([name, ...nodes.map((n) => `${n.id} ${round(n.position.x)},${round(n.position.y)}`)]);
const drags = Object.fromEntries(['Start', '', 'Stop'].flatMap((w) => [
  [`onNodeDrag${w}`, (_: any, n: any, ns: any[]) => note(`node drag ${w}`, [n, ...ns])],
  [`onSelectionDrag${w}`, (_: any, ns: any[]) => note(`selection drag ${w}`, ns)],
]));
let view: any;

export function App() {
  const [nodes, setNodes] = ((isBlood ? bf : rf) as any).useNodesState(initial);
  const [edges, setEdges] = ((isBlood ? bf : rf) as any).useEdgesState(edges0);
  const handlers = useMemo(() => ({
    onNodesChange: (cs: any) => {
      for (const c of cs.toArray()) if (c.type === 'position') log.push(['position', c.id, round(c.position.x), round(c.position.y), c.dragging]);
        else if (c.type === 'dimensions' && c.setAttributes) log.push(['size', c.id, round(c.dimensions.width), round(c.dimensions.height)]);
      setNodes((ns: any) => cs.applyTo(ns));
    },
    onEdgesChange: (cs: any) => setEdges((es: any) => cs.applyTo(es)),
    onConnect: (c: any) => { log.push(['connect', c.source, c.sourceHandle ?? null, c.target, c.targetHandle ?? null]); setEdges((es: any) => (isBlood ? bf : rf as any).addEdge(c, es)); },
    onConnectStart: (_: any, p: any) => log.push(['connect start', p.nodeId, p.handleId ?? null, p.handleType]),
    onConnectEnd: (_: any, s: any) => log.push(['connect end', s.isValid, s.toHandle?.nodeId ?? null, s.toHandle?.type ?? null]),
    onNodeClick: (_: any, n: any) => log.push(['node click', n.id]),
    onEdgeClick: (_: any, e: any) => log.push(['edge click', e.id]),
    onPaneClick: () => log.push(['pane click']),
    onInit: (i: any) => { view = i; },
    ...drags,
  }), []);
  Object.assign(window, {
    log, addNode: () => setNodes((ns: any) => [box('first', 300, 500), ...ns]), dropNode: (id: string) => setNodes((ns: any) => ns.filter((n: any) => n.id !== id)),
    state: () => ({
      nodes: Object.fromEntries(nodes.map((n: any) => [n.id, [round(n.position.x), round(n.position.y), n.selected ? 'selected' : '', n.dragging ? 'dragging' : '', n.width ?? n.measured?.width, n.height ?? n.measured?.height].join(' ')])),
      edges: edges.map((e: any) => `${e.id}${e.selected ? ' selected' : ''}`),
      view: Object.values(view?.getViewport() ?? {}).map((v: any) => Math.round(v * 1e3) / 1e3),
      z: Object.fromEntries([...document.querySelectorAll<HTMLElement>('.react-flow__node')].map((e) => [e.dataset.id, `${e.style.zIndex} ${e.style.transform}`]).sort()),
    }),
  });
  return <Root nodes={nodes} edges={edges} nodeTypes={nodeTypes} {...handlers} {...options} />;
}
