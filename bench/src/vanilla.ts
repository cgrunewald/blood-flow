/** A flow without React: the app keeps the lists and applies the changes itself. */
import { createHandle, Flow, type FlowEdge, type FlowNode, renderNodes } from '@grunewaldlabs/blood-flow-core';
import '@grunewaldlabs/blood-flow-core/style.css';

let nodes: FlowNode[] = ['a', 'b', 'c'].map((id, i) => ({ id, position: { x: 100 + i * 200, y: 100 + i * 60 }, data: { label: id } }));
let edges: FlowEdge[] = [{ id: 'ab', source: 'a', target: 'b' }];
let renders = 0;
const flow = await Flow.create(document.getElementById('root')!, {
  webgpu: false, // The test counts the edges' elements.
  onNodesChange: (changes) => flow.setNodes((nodes = changes.applyTo(nodes))),
  onEdgesChange: (changes) => flow.setEdges((edges = changes.applyTo(edges))),
  onConnect: (c) => flow.setEdges((edges = [...edges, { ...c, id: `${c.source}-${c.target}` }])),
});
renderNodes(flow, (el, { node }) => {
  renders++;
  el.replaceChildren(createHandle({ type: 'target', position: 'left' }), String(node.data.label), createHandle({ type: 'source', position: 'right' }));
  Object.assign(el.style, { padding: '12px 24px', background: '#fff', outline: '1px solid #888' });
});
flow.setNodes(nodes);
flow.setEdges(edges);
Object.assign(window, { flow, state: () => ({ nodes, edges, renders }) });
