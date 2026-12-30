/** Automatic layout in a real page. The diagram is in the address, after the `#`. */
import { addEdge, BloodFlow, Handle, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow } from '@grunewaldlabs/blood-flow';
import '@grunewaldlabs/blood-flow-core/style.css';

const q = new URLSearchParams(location.search);
const given: any = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const own = q.get('own') === '1';
const Box = ({ data, sourcePosition = 'bottom', targetPosition = 'top' }: any) => (
  <div style={{ padding: data.pad ?? 8, background: '#fff', border: '1px solid #789', borderRadius: 4, width: data.width, height: data.height, boxSizing: 'border-box' }}>
    <Handle type="target" position={targetPosition} />{data.label}<Handle type="source" position={sourcePosition} />
  </div>
);
const Group = ({ data }: any) => <div style={{ width: '100%', height: '100%', border: '1px solid #9ab', borderRadius: 6, background: '#6a8caf14', padding: 4, boxSizing: 'border-box' }}>{data.label}</div>;
const nodeTypes = { box: Box, group: Group };

function Tools() {
  const it = useReactFlow();
  Object.assign(window, { it });
  return null;
}
export function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState(given.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(given.edges);
  Object.assign(window, { setNodes, setEdges });
  return (
    <ReactFlowProvider>
      <Tools />
      <BloodFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={(c) => setEdges((es) => addEdge(c, es))}
        autoLayout={own ? undefined : { direction: (q.get('direction') ?? 'down') as any }} defaultEdgeOptions={{ type: q.get('type') ?? undefined, markerEnd: { type: 'arrowclosed' } }} fitView minZoom={0.02} onlyRenderVisibleElements={q.get('all') === '0' ? undefined : false} webgpu={q.get('gpu') === '1'} />
    </ReactFlowProvider>
  );
}
