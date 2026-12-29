/** The page of `conformance/server.mjs`: made on a server by `render`, then taken over in a browser by `hydrate`. */
import { BaseEdge, BloodFlow, Controls, getBezierPath, Handle, MiniMap, ready, useNodesState, useReactFlow } from '@blood-flow/react';
import { useState } from 'react';

const starts: string[] = [];
const Card = ({ id, data }: any) => {
  const [n, setN] = useState(0);
  return <div style={{ width: '100%', height: '100%', background: '#fff' }}><Handle type="target" position="left" /><button onClick={() => setN(n + 1)}>{data.label}: {n}</button><Handle type="source" position="right" id={`${id}-out`} /></div>;
};
const Own = (p: any) => <BaseEdge path={getBezierPath(p)[0]} />;
const nodeTypes = { card: Card }, edgeTypes = { own: Own };
const at = (type: 'source' | 'target', width: number, id?: string) => ({ type, id, position: type === 'source' ? 'right' as const : 'left' as const, x: type === 'source' ? width - 2.5 : -2.5, y: 27.5, width: 5, height: 5 });
const card = (id: string, x: number, y: number, more = {}) => ({ id, type: 'card', position: { x, y }, width: 150, height: 60, data: { label: `<${id}> & co` }, handles: [at('target', 150), at('source', 150, `${id}-out`)], ...more });
const nodes0 = [
  card('a', 20, 30), card('b', 300, 120, { selected: true }),
  { id: 'g', type: 'group', position: { x: 560, y: 40 }, width: 300, height: 260, data: {} }, card('c', 40, 60, { parentId: 'g', extent: 'parent' }), card('d', 400, 400, { parentId: 'g', extent: 'parent' }),
  card('off', 0, 0, { hidden: true }), card('mid', 300, 330, { origin: [0.5, 0.5] }),
];
const edges0 = [
  { id: 'ab', source: 'a', target: 'b', markerEnd: { type: 'arrowclosed' as const }, style: { strokeWidth: 2, stroke: '#c33' } }, { id: 'bc', source: 'b', target: 'c', type: 'smoothstep', label: 'to "c"' },
  { id: 'bd', source: 'b', target: 'd', type: 'step', animated: true }, { id: 'am', source: 'a', target: 'mid', type: 'straight', zIndex: 4 }, { id: 'aoff', source: 'a', target: 'off' }, { id: 'mc', source: 'mid', target: 'c', type: 'own' },
];
const Inside = () => { Object.assign(globalThis, { it: useReactFlow() }); return null; };
export function Page() {
  const [nodes, , onNodesChange] = useNodesState(nodes0);
  return (
    <div style={{ width: 900, height: 600 }}>
      <BloodFlow nodes={nodes} edges={edges0} onNodesChange={onNodesChange} nodeTypes={nodeTypes} edgeTypes={edgeTypes} webgpu={false} fitView width={900} height={600} minZoom={0.1} onInit={() => starts.push('init')}>
        <Controls /><MiniMap /><Inside />
      </BloodFlow>
    </div>
  );
}
export { ready, starts };
