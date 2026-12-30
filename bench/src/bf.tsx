import { BloodFlow, Handle, type NodeProps, useEdgesState, useNodesState } from '@grunewaldlabs/blood-flow';
import '@grunewaldlabs/blood-flow-core/style.css';
import { memo, useMemo } from 'react';
import { makeGraph } from './graph';

const Card = memo(({ data }: NodeProps) => (
  <div className="card"><Handle type="target" position="top" />{String(data.label)}<Handle type="source" position="bottom" /></div>
));
const nodeTypes = { card: Card };

export function App({ n, zoom }: { n: number; zoom: number; visible: boolean }) {
  const g = useMemo(() => makeGraph(n), [n]);
  const [nodes, , onNodesChange] = useNodesState(g.nodes);
  const [edges, , onEdgesChange] = useEdgesState(g.edges);
  return <BloodFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes}
    minZoom={0.05} defaultViewport={{ x: 0, y: 0, zoom }} />;
}
