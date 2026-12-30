/** Blood flow, literally: where the heart's five litres a minute go when you sit still. */
import { BaseEdge, BloodFlow, Handle, type NodeProps, useNodesState } from '@grunewaldlabs/blood-flow';
import type { CSSProperties } from 'react';

const LITRES = 5;
const organs: [string, string, number][] = [
  ['brain', 'Brain', 15], ['coronary', 'Heart muscle', 5], ['gut', 'Liver and gut', 25], ['kidneys', 'Kidneys', 20],
  ['muscle', 'Muscles', 20], ['skin', 'Skin', 5], ['rest', 'Bone and the rest', 10],
];
const ECG = 'M0 30H26l5-7 5 7h9l3 5 6-32 7 40 4-13h9q6-13 12 0h14';

const Heart = () => (
  <div className="heart">
    <Handle type="source" position="left" id="to-lungs" style={{ top: '26%' }} /><Handle type="target" position="right" id="from-lungs" style={{ top: '26%' }} />
    <Handle type="target" position="left" id="veins" style={{ top: '72%' }} /><Handle type="source" position="right" id="aorta" style={{ top: '72%' }} />
    <svg className="beat" viewBox="0 0 100 92" width="84"><path d="M50 90C18 64 4 46 4 27 4 13 14 4 26 4c10 0 19 6 24 16C55 10 64 4 74 4c12 0 22 9 22 23 0 19-14 37-46 63z" /></svg>
    <div><b>60</b><small>beats a minute</small>
      <svg className="ecg" viewBox="0 0 100 46" width="130"><path d={ECG} /><path className="now" pathLength={100} d={ECG} /></svg></div>
  </div>
);
const Lungs = () => (
  <div className="organ lungs"><Handle type="target" position="left" /><Handle type="source" position="right" /><b>Lungs</b><em>100%</em><small>blue in, red out</small></div>
);
const Organ = ({ data }: NodeProps<{ label: string; share: number }>) => (
  <div className="organ" style={{ '--share': `${data.share * 4}%` } as CSSProperties}>
    <Handle type="target" position="right" /><Handle type="source" position="left" />
    <b>{data.label}</b><em>{data.share}%</em><i /><small>{(LITRES * data.share / 100).toFixed(2)} L</small>
  </div>
);

/** A vessel as wide as what flows through it, with cells in it. They move by CSS, so React has nothing to do. */
function Vessel({ sourceX, sourceY, targetX, targetY, sourcePosition, data }: any) {
  const out = (sourcePosition === 'right' ? 1 : -1) * (70 + Math.abs(targetY - sourceY) * 0.72);
  const path = `M${sourceX} ${sourceY}C${sourceX + out} ${sourceY} ${targetX + out} ${targetY} ${targetX} ${targetY}`;
  const width = 3 + data.share * 0.42;
  const cells = Math.max(6, Math.round(Math.abs(targetY - sourceY) / 28));
  return (
    <g className={data.kind}>
      <BaseEdge path={path} style={{ strokeWidth: width + 5, opacity: 0.22 }} />
      <path d={path} fill="none" className="wall" strokeWidth={width} />
      {Array.from({ length: cells }, (_, i) => (
        <ellipse key={i} className="cell" rx={Math.min(5, 1.8 + width / 5)} ry={Math.min(3.4, 1.2 + width / 8)}
          style={{ offsetPath: `path("${path}")`, animationDuration: `${cells}s`, animationDelay: `${-i}s` }} />
      ))}
    </g>
  );
}
const nodeTypes = { heart: Heart, lungs: Lungs, organ: Organ };
const edgeTypes = { vessel: Vessel };
const start = [
  { id: 'lungs', type: 'lungs', position: { x: -125, y: -128 }, data: {} },
  { id: 'heart', type: 'heart', position: { x: -150, y: 0 }, data: {} },
  ...organs.map(([id, label, share], i) => ({ id, type: 'organ', position: { x: -125, y: 188 + i * 62 }, data: { label, share } })),
];
const vessel = (kind: string, share: number, source: string, target: string, handles: object) => ({ id: `${source}-${target}`, type: 'vessel', source, target, data: { kind, share }, ...handles });
const edges = [
  ...organs.flatMap(([id, , share]) => [vessel('artery', share, 'heart', id, { sourceHandle: 'aorta' }), vessel('vein', share, id, 'heart', { targetHandle: 'veins' })]).reverse(),
  vessel('vein', 30, 'heart', 'lungs', { sourceHandle: 'to-lungs' }), vessel('artery', 30, 'lungs', 'heart', { targetHandle: 'from-lungs' }),
];
export default function Body() {
  const [nodes, , onNodesChange] = useNodesState<any>(start);
  return <BloodFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange} fitView fitViewOptions={{ padding: '4%' }} forceColorMode="dark" />;
}
