import '@grunewaldlabs/blood-flow-core/style.css';
import { BloodFlow, Handle as BfHandle } from '@grunewaldlabs/blood-flow';
import { Handle, Position, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
const at = (id: string, y: number) => ({ id, type: 'box', width: 40, height: 40, position: { x: 600, y }, data: {} });
const nodes = [at('a', 100), at('b', 500)];
const edges = [{ id: 'e', source: 'a', target: 'b' }];
const Red = () => <div style={{ width: 40, height: 40, background: '#f00' }} />;
const RedRf = () => <><Red /><Handle type="target" position={Position.Top} style={{ opacity: 0 }} /><Handle type="source" position={Position.Bottom} style={{ opacity: 0 }} /></>;
const RedBf = () => <><Red /><BfHandle type="target" position="top" style={{ opacity: 0 }} /><BfHandle type="source" position="bottom" style={{ opacity: 0 }} /></>;
/** Two red DOM nodes joined by a vertical blue edge, for measuring how far they drift apart. */
export const App = ({ lib }: { lib: string }) => lib === 'bf'
  ? <BloodFlow nodes={nodes} edges={edges} nodeTypes={{ box: RedBf }} edgeColor="#00f" edgeWidth={10} />
  : <ReactFlow nodes={nodes} edges={edges.map((e) => ({ ...e, style: { stroke: '#00f', strokeWidth: 10 } }))} nodeTypes={{ box: RedRf }} />;
