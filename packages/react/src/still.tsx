/** The diagram as a server draws it. It stays on screen until the flow in the browser has drawn it again. */
import { knownType, type FlowEdge, type FlowNode, type FlowOptions, type Flow, type InternalNode, LABELS, type NodeConnection, type StillPicture, stillPicture } from '@grunewaldlabs/blood-flow-core';
import { type ComponentType, type ReactNode, useId } from 'react';
import { Holder, HolderContext, none } from './context';
import { EdgeView, type EdgeTypes } from './edges';

const onServer = typeof window === 'undefined';

/** What components inside nodes and edges can ask a flow while they are drawn on a server. */
function stillFlow(id: string, { nodes, placed, view, edges }: StillPicture, options: FlowOptions): Flow {
  const at = new Map(placed.map((p) => [p.node.id, p]));
  const internal = new Map<string, InternalNode>();
  const getInternalNode = (id: string) => {
    const p = at.get(id);
    if (!p || internal.has(id)) return internal.get(id);
    const { node, x, y, z, width, height } = p;
    const of = (type: 'source' | 'target') => node.handles?.filter((h) => h.type === type).map((h) => ({ ...h, id: h.id ?? null, nodeId: id, width: h.width ?? 0, height: h.height ?? 0 })) ?? null;
    internal.set(id, { ...node, measured: { width, height }, internals: { positionAbsolute: { x, y }, z, userNode: node, handleBounds: { source: of('source'), target: of('target') } } });
    return internal.get(id);
  };
  const getNodeConnections = ({ nodeId, type, handleId }: { nodeId: string; type?: 'source' | 'target' | null; handleId?: string | null }): NodeConnection[] => edges
    .filter((e) => (['source', 'target'] as const).some((end) => e[end] === nodeId && (!type || (type === end && (!handleId || e[`${end}Handle`] === handleId)))))
    .map((e) => ({ edgeId: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null }));
  const reads = {
    getNodes: () => nodes, getEdges: () => edges, getNode: (id: string) => nodes.find((n) => n.id === id), getEdge: (id: string) => edges.find((e) => e.id === id), getInternalNode, getNodeConnections,
    getViewport: () => view,
  };
  const selectable = (x: FlowNode | FlowEdge) => x.selectable ?? options.elementsSelectable ?? true;
  return {
    ...reads, still: true, id, options, instance: { ...reads, getZoom: () => view.zoom, toObject: () => ({ nodes, edges, viewport: view }) },
    width: options.width ?? 0, height: options.height ?? 0, labels: { ...LABELS, ...options.ariaLabelConfig }, announced: '', nodesVersion: 0,
    getConnection: () => null, getInteraction: () => null, getDrawnEdges: () => [], nodesInitialized: () => true, attach: () => {},
    subscribeNodes: none, subscribeEdges: none, subscribeViewport: none, subscribeConnection: none, subscribeOptions: none, subscribeInteraction: none,
    isDraggable: (n: FlowNode) => n.draggable ?? options.nodesDraggable ?? true, isSelectable: selectable,
    rules: { type: (e: FlowEdge) => knownType(e, options), noPan: options.noPanClassName ?? 'nopan', own: () => true, selectable, focusable: () => false, reconnectable: () => false, radius: 0, description: '' },
  } as unknown as Flow;
}

function Picture({ id, nodes, edges, options, edgeTypes, Node }: StillProps & { id: string }) {
  const picture = stillPicture(nodes, edges, options, `still${id}`);
  if (!picture) return null;
  const { placed, view: { x, y, zoom }, html, own } = picture;
  const flow = stillFlow(id, picture, options);
  const holder = new Holder();
  holder.flow = flow;
  return (
    <HolderContext value={{ holder, inside: true }}>
      <div className="react-flow__viewport xyflow__viewport react-flow__container" style={{ transform: `translate(${x}px,${y}px) scale(${zoom})` }}>
        <div className="react-flow__edges" dangerouslySetInnerHTML={{ __html: html }} />
        <div className="react-flow__edges">{own.map((d) => <EdgeView key={d.edge.id} flow={flow} drawn={d} types={edgeTypes ?? {}} />)}</div>
        <div className="react-flow__nodes">{placed.map((item) => <Node key={item.node.id} flow={flow} item={item} />)}</div>
      </div>
    </HolderContext>
  );
}

export interface StillProps { nodes: FlowNode[]; edges: FlowEdge[]; options: FlowOptions; edgeTypes?: EdgeTypes; Node: ComponentType<{ flow: Flow; item: StillPicture['placed'][number] }> }
export function Still(props: StillProps): ReactNode {
  const id = useId();
  const root = 'react-flow__renderer react-flow__still';
  // A browser can't draw this before it has loaded the core. Given as text, React leaves what the server sent as it is.
  return onServer ? <div className={root}><Picture {...props} id={id} /></div> : <div className={root} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />;
}
