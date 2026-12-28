import { Handle, type NodeProps, Position, ReactFlow, useEdgesState, useNodesState } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { memo, useMemo } from 'react';
import { makeGraph } from './graph';

const Card = memo(({ data }: NodeProps) => (
  <div className="card"><Handle type="target" position={Position.Top} />{String(data.label)}<Handle type="source" position={Position.Bottom} /></div>
));
const nodeTypes = { card: Card };

export function App({ n, zoom, visible }: { n: number; zoom: number; visible: boolean }) {
  const g = useMemo(() => makeGraph(n), [n]);
  const [nodes, , onNodesChange] = useNodesState(g.nodes);
  const [edges, , onEdgesChange] = useEdgesState(g.edges);
  return <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes}
    minZoom={0.05} defaultViewport={{ x: 0, y: 0, zoom }} onlyRenderVisibleElements={visible} />;
}
