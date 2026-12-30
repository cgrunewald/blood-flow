/** The page of `conformance/server.mjs`: made on a server by `render`, then taken over in a browser by `hydrate`. */
import { BaseEdge, BloodFlow, Controls, EdgeLabelRenderer, getBezierPath, getRoutedPath, useInternalNode, useNodes, Handle, MiniMap, ready, useNodesState, useNodesStore, useOptionsStore, useReactFlow } from '@grunewaldlabs/blood-flow';
import { useState } from 'react';

const starts: string[] = [];
const Card = ({ id, data }: any) => {
  const [n, setN] = useState(0);
  return <div style={{ width: '100%', height: '100%', background: '#fff' }}><Handle type="target" position="left" /><button onClick={() => setN(n + 1)}>{data.label}: {n}</button><Handle type="source" position="right" id={`${id}-out`} /></div>;
};
const Own = (p: any) => <BaseEdge path={p.route ? getRoutedPath('smoothstep', p, p.route)[0] : getBezierPath(p)[0]} markerEnd={p.markerEnd} />;
/** Runs from middle to middle, which it asks the flow for, and has its label outside of the drawing. */
const Floating = ({ id, source, target }: any) => {
  const [a, b] = [useInternalNode(source), useInternalNode(target)];
  const least = useOptionsStore((s) => s.minZoom), inStore = useNodesStore((s) => s.nodes.length);
  const count = useNodes().length;
  if (!a || !b) return null;
  const [p, q] = [a, b].map((n) => ({ x: n.internals.positionAbsolute.x + n.measured.width! / 2, y: n.internals.positionAbsolute.y + n.measured.height! / 2 }));
  return <><BaseEdge path={`M${p.x},${p.y} L${q.x},${q.y}`} /><EdgeLabelRenderer><b className="tag" data-of={id} data-store={`${inStore} ${least}`} style={{ position: 'absolute', transform: `translate(-50%, -50%) translate(${(p.x + q.x) / 2}px,${(p.y + q.y) / 2}px)` }}>{count} nodes</b></EdgeLabelRenderer></>;
};
const nodeTypes = { card: Card }, edgeTypes = { own: Own, floating: Floating };
const at = (type: 'source' | 'target', width: number, id?: string) => ({ type, id, position: type === 'source' ? 'right' as const : 'left' as const, x: type === 'source' ? width - 2.5 : -2.5, y: 27.5, width: 5, height: 5 });
const card = (id: string, x: number, y: number, more = {}) => ({ id, type: 'card', position: { x, y }, width: 150, height: 60, data: { label: `<${id}> & co` }, handles: [at('target', 150), at('source', 150, `${id}-out`)], ...more });
const nodes0 = [
  card('a', 20, 30), card('b', 300, 120, { selected: true }),
  { id: 'g', type: 'group', position: { x: 560, y: 40 }, width: 300, height: 260, data: {} }, card('c', 40, 60, { parentId: 'g', extent: 'parent' }), card('d', 400, 400, { parentId: 'g', extent: 'parent' }),
  card('off', 0, 0, { hidden: true }), card('mid', 300, 330, { origin: [0.5, 0.5] }),
];
const edges0 = [
  { id: 'ab', source: 'a', target: 'b', markerEnd: { type: 'arrowclosed' as const }, style: { strokeWidth: 2, stroke: '#c33' } }, { id: 'bc', source: 'b', target: 'c', type: 'smoothstep', label: 'to "c"' },
  { id: 'bd', source: 'b', target: 'd', type: 'step', animated: true }, { id: 'am', source: 'a', target: 'mid', type: 'straight', zIndex: 4 }, { id: 'aoff', source: 'a', target: 'off' }, { id: 'mc', source: 'mid', target: 'c', type: 'own', markerEnd: { type: 'arrow' as const } },
  { id: 'gm', source: 'a', target: 'd', type: 'floating' },
];
const Inside = () => { Object.assign(globalThis, { it: useReactFlow() }); return null; };
/** The same without places, for automatic layout: `ad` has to go around, and `da` leads back. */
const loose = [{ id: 'g', type: 'group', position: { x: 0, y: 0 }, data: {} }, ...['a', 'b', 'c', 'd'].map((id) => card(id, 0, 0, id === 'b' || id === 'c' ? { parentId: 'g' } : {}))];
const looseEdges = [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd', 'own'], ['d', 'a', 'smoothstep'], ['a', 'c'], ['b', 'd', 'floating']].map(([source, target, type]) => ({ id: source + target, source, target, type }));
export function Page({ auto = false }: { auto?: boolean }) {
  const [nodes, , onNodesChange] = useNodesState<any>(auto ? loose : nodes0);
  return (
    <div style={{ width: 900, height: 600 }}>
      <BloodFlow nodes={nodes} edges={auto ? looseEdges : edges0} autoLayout={auto ? { direction: 'right' } : undefined} onNodesChange={onNodesChange} nodeTypes={nodeTypes} edgeTypes={edgeTypes} webgpu={false} fitView width={900} height={600} minZoom={0.1} onInit={() => starts.push('init')}>
        <Controls /><MiniMap /><Inside />
      </BloodFlow>
    </div>
  );
}
export { ready, starts };
