import { Flow, type FlowEdge, type FlowNode, type FlowOptions, type PositionChange, type Viewport } from '@blood-state/core';
import { type ComponentType, memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

export type { FlowEdge, FlowNode, PositionChange, Viewport };
export interface NodeProps<D = any> { id: string; data: D; positionAbsoluteX: number; positionAbsoluteY: number }

export interface BloodFlowProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  nodeTypes: Record<string, ComponentType<NodeProps>>;
  onNodesChange?: (changes: PositionChange[]) => void;
  defaultViewport?: Viewport;
  minZoom?: number;
  maxZoom?: number;
  edgeColor?: FlowOptions['edgeColor'];
  edgeWidth?: number;
  onInit?: (flow: Flow) => void;
}

const NodeView = memo(function NodeView({ flow, slot, node, Type }: { flow: Flow; slot: number; node: FlowNode; Type: ComponentType<NodeProps> }) {
  const ref = useCallback((el: HTMLDivElement | null) => flow.attach(slot, el), [flow, slot]);
  return (
    <div ref={ref} className="react-flow__node" data-id={node.id}
      style={{ position: 'absolute', top: 0, left: 0, width: node.width, height: node.height, pointerEvents: 'all' }}>
      <Type id={node.id} data={node.data} positionAbsoluteX={node.position.x} positionAbsoluteY={node.position.y} />
    </div>
  );
});

function Nodes({ flow, nodes, nodeTypes }: { flow: Flow; nodes: FlowNode[]; nodeTypes: BloodFlowProps['nodeTypes'] }) {
  const mounted = useSyncExternalStore(flow.subscribeMounted, flow.getMounted);
  // A single portal: React adds its event listeners once, not once per node.
  return createPortal(
    mounted.map((slot) => {
      const node = nodes[slot];
      return node && <NodeView key={node.id} flow={flow} slot={slot} node={node} Type={nodeTypes[node.type ?? 'default']} />;
    }),
    flow.nodesEl,
  );
}

export function BloodFlow(props: BloodFlowProps) {
  const { nodes, edges, onNodesChange } = props;
  const root = useRef<HTMLDivElement>(null);
  const initial = useRef(props);
  const [flow, setFlow] = useState<Flow | null>(null);

  useEffect(() => {
    let live = true;
    let made: Flow | undefined;
    const p = initial.current;
    void Flow.create(root.current!, { viewport: p.defaultViewport, minZoom: p.minZoom, maxZoom: p.maxZoom, edgeColor: p.edgeColor, edgeWidth: p.edgeWidth }).then((f) => {
      if (!live) return f.destroy();
      made = f;
      setFlow(f);
      p.onInit?.(f);
    });
    return () => {
      live = false;
      setFlow(null);
      made?.destroy();
    };
  }, []);

  useLayoutEffect(() => { if (flow) flow.onNodesChange = onNodesChange; }, [flow, onNodesChange]);
  useLayoutEffect(() => { flow?.setNodes(nodes); }, [flow, nodes]);
  useLayoutEffect(() => { flow?.setEdges(edges); }, [flow, edges]);

  return (
    <div ref={root} className="react-flow" style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'none' }}>
      {flow && <Nodes flow={flow} nodes={nodes} nodeTypes={props.nodeTypes} />}
    </div>
  );
}

/** Applies position changes to a controlled node list, keeping unchanged objects. */
export function applyPositionChanges<N extends FlowNode>(changes: PositionChange[], nodes: N[]): N[] {
  const byId = new Map(changes.map((c) => [c.id, c]));
  return nodes.map((n) => {
    const c = byId.get(n.id);
    return c ? { ...n, position: c.position } : n;
  });
}
