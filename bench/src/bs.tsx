import { applyPositionChanges, BloodFlow, type NodeProps, type PositionChange } from '@blood-state/react';
import { memo, useCallback, useMemo, useState } from 'react';
import { makeGraph } from './graph';

const Card = memo(({ data }: NodeProps) => (
  <div className="card"><div className="h" style={{ top: 0 }} />{String(data.label)}<div className="h" style={{ top: '100%' }} /></div>
));
const nodeTypes = { card: Card };

export function App({ n, zoom }: { n: number; zoom: number; visible: boolean }) {
  const g = useMemo(() => makeGraph(n), [n]);
  const [nodes, setNodes] = useState(g.nodes);
  const onNodesChange = useCallback((c: PositionChange[]) => setNodes((ns) => applyPositionChanges(c, ns)), []);
  return <BloodFlow nodes={nodes} edges={g.edges} onNodesChange={onNodesChange} nodeTypes={nodeTypes}
    minZoom={0.05} defaultViewport={{ x: 0, y: 0, zoom }} />;
}
