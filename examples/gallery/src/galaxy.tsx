/** 10,000 nodes, each a React component, and 10,000 edges, drawn by WebGPU. */
import { BloodFlow, Handle, useNodesState } from '@blood-flow/react';
import { memo } from 'react';

const COUNT = 10_000, ARMS = 4;
const random = (i: number, k: number) => { const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h); };
const nodes = Array.from({ length: COUNT }, (_, i) => {
  const far = Math.sqrt(i / COUNT), arm = i % ARMS;
  const spread = (random(i, 1) + random(i, 2) + random(i, 3) - 1.5) * (0.75 - far * 0.25);
  const angle = (arm / ARMS) * Math.PI * 2 + far * 6.2 + spread, r = 260 + far * 9000;
  const hue = far < 0.25 ? 45 - far * 80 : 385 - far * 165;
  return { id: `${i}`, type: 'star', position: { x: Math.cos(angle) * r * 1.35, y: Math.sin(angle) * r * 0.82 }, width: 92, height: 40, data: { label: `Star ${(i + 1).toLocaleString('en')}`, colour: `hsl(${hue} 95% ${74 - far * 16}%)` } };
});
const edges = Array.from({ length: COUNT - ARMS }, (_, i) => ({ id: `e${i}`, source: `${i}`, target: `${i + ARMS}`, type: 'straight', style: { stroke: i % 3 ? '#5a4a8c' : '#a04a78', strokeWidth: 2 } }));
const Star = memo(({ data }: any) => <div className="star" style={{ background: data.colour }}><Handle type="target" position="left" />{data.label}<Handle type="source" position="right" /></div>);
const nodeTypes = { star: Star };
export default function Galaxy() {
  const [now, , onNodesChange] = useNodesState<any>(nodes);
  return <BloodFlow nodes={now} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} forceColorMode="dark" minZoom={0.02} defaultViewport={{ x: 600, y: 350, zoom: 1 }} onInit={(flow) => Object.assign(window, { flow })} />;
}
