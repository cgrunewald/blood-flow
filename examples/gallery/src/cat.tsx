/** A state machine with labels and loops: a cat. Click a state to put the cat in it. */
import { BaseEdge, BloodFlow, EdgeLabelRenderer, getBezierPath, Handle, useNodesState } from '@grunewaldlabs/blood-flow';
import { useState } from 'react';

const states: [id: string, face: string, x: number, y: number, hue: string][] = [
  ['Asleep', '😴', 0, 190, '#b8c9f2'], ['Hungry', '😾', 330, 0, '#ffc9a3'], ['Eating', '😋', 700, 40, '#ffe08a'],
  ['Zoomies', '🙀', 760, 250, '#ff9d9d'], ['On the keyboard', '😼', 330, 430, '#bfe5b5'],
];
const moves: [from: string, out: string, to: string, into: string, label: string][] = [
  ['Asleep', 'top', 'Hungry', 'left', '4:59 am'], ['Hungry', 'right', 'Eating', 'left', 'human gives in'], ['Eating', 'bottom', 'Zoomies', 'top', 'full'],
  ['Zoomies', 'bottom', 'On the keyboard', 'right', 'someone has a deadline'], ['On the keyboard', 'left', 'Asleep', 'bottom', 'warm enough'],
  ['Hungry', 'bottom', 'On the keyboard', 'top', 'ignored'], ['Eating', 'top', 'Eating', 'right', 'second bowl'], ['Asleep', 'left', 'Asleep', 'top', 'nothing happens'],
];
const sides = ['top', 'right', 'bottom', 'left'] as const;
const State = ({ data, id }: any) => (
  <div className={`state ${data.on ? 'on' : ''}`} style={{ '--hue': data.hue } as any}>
    {sides.map((s) => <Handle key={s} id={s} type="source" position={s} />)}{sides.map((s) => <Handle key={s} id={s} type="target" position={s} />)}
    <i>{data.face}</i>{id}
  </div>
);
const Move = (p: any) => {
  const loop = p.source === p.target;
  const left = p.sourcePosition === 'left';
  // A loop leaves one side of its node and comes back in on the next one.
  const [x1, y1, x2, y2] = [p.sourceX, p.sourceY, p.targetX, p.targetY];
  const [path, x, y] = !loop ? getBezierPath({ ...p, curvature: 0.35 })
    : left ? [`M${x1} ${y1}C${x1 - 90} ${y1} ${x2 - 10} ${y2 - 110} ${x2} ${y2}`, x1 + 4, y2 - 52] as const : [`M${x1} ${y1}C${x1 + 10} ${y1 - 110} ${x2 + 100} ${y2} ${x2} ${y2}`, x2 + 6, y1 - 46] as const;
  return (
    <><BaseEdge path={path} markerEnd={p.markerEnd} style={p.style} />
      <EdgeLabelRenderer><span className={`says ${p.data.on ? 'on' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>{p.label}</span></EdgeLabelRenderer></>
  );
};
const nodeTypes = { state: State }, edgeTypes = { move: Move };
export default function Cat() {
  const [nodes, , onNodesChange] = useNodesState<any>(states.map(([id, face, x, y, hue]) => ({ id, type: 'state', position: { x, y }, data: { face, hue } })));
  const [now, setNow] = useState('Zoomies');
  return (
    <BloodFlow nodes={nodes.map((n: any) => ({ ...n, data: { ...n.data, on: n.id === now } }))} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange} onNodeClick={(_, n) => setNow(n.id)} fitView fitViewOptions={{ padding: { x: '9%', top: '13%', bottom: '7%' } }}
      edges={moves.map(([source, sourceHandle, target, targetHandle, label]) => { const on = source === now; return { id: `${source}-${target}`, type: 'move', source, sourceHandle, target, targetHandle, label, data: { on }, animated: on, style: { stroke: on ? '#d92d20' : '#3b332b', strokeWidth: on ? 3 : 2 }, markerEnd: { type: 'arrowclosed' as const, color: on ? '#d92d20' : '#3b332b', width: 12, height: 12 } }; })} />
  );
}
