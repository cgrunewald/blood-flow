import {
  addEdge, applyEdgeChanges, applyNodeChanges, type Connection, Flow, type FlowEdge, type FlowInstance, type FlowNode, type FlowOptions, type HandleType,
  firstView, LABELS, type Mounted, nodeClass, placeNodes, preload, type Side, stillEdges,
} from '@blood-flow/core';
import {
  type ComponentType, type CSSProperties, type HTMLAttributes, memo, type ReactNode, type Ref, useCallback, useContext, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo,
  useRef, useState, useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { Holder, HolderContext, NodeContext, none, NOTHING, useFlow } from './context';
import { type ConnectionLineComponent, Edges, type EdgeTypes, OwnConnectionLine } from './edges';

export * from '@blood-flow/core';
export { useFlow, useNodeId } from './context';
export { BaseEdge, type BaseEdgeProps, BezierEdge, type ConnectionLineComponent, type ConnectionLineProps, EdgeLabelRenderer, type EdgeProps, EdgeText, type EdgeTextProps, type EdgeTypes, SimpleBezierEdge, SmoothStepEdge, StepEdge, StraightEdge } from './edges';
export * from './extras';
export { experimental_useOnEdgesChangeMiddleware, experimental_useOnNodesChangeMiddleware, useConnectionStore, useEdgesStore, useEqualSelector, useNodesStore, useOptionsStore, useReactFlowStoreApi, useSelectionStore, useShallow, useViewportStore } from './store-hooks';
export type { ConnectionStore, EdgesStore, NodesStore, ReactFlowState, ReactFlowStoreApi, SelectionStore, StoreApi, ViewportStore } from './stores';
export { useConnection, useEdge, useEdges, useEdgesData, useEdgesState, useInternalNode, useInternalNodes, useKeyPress, useNode, useNodeConnections, type UseNodeConnectionsParams, useNodes, useNodesData, useNodesInitialized, useNodesState, type NoConnection, useOnSelectionChange, useOnViewportChange, useReactFlow, useUpdateNodeInternals, useViewport } from './hooks';
if (typeof window !== 'undefined') preload();

/** Props of a node component. Takes the type of the node, or of its data. */
export interface NodeProps<T = any> {
  id: string;
  data: T extends { position: unknown; data: infer D } ? D : T;
  type: string;
  selected: boolean;
  dragging: boolean;
  draggable: boolean;
  selectable: boolean;
  deletable: boolean;
  isConnectable: boolean;
  zIndex: number;
  parentId?: string;
  dragHandle?: string;
  sourcePosition?: Side;
  targetPosition?: Side;
  positionAbsoluteX: number;
  positionAbsoluteY: number;
  width: number;
  height: number;
}
export type NodeTypes = Record<string, ComponentType<any>>;

type RootProps = Omit<HTMLAttributes<HTMLDivElement>, keyof FlowOptions | 'style' | 'className' | 'children'>;
export interface BloodFlowProps extends FlowOptions, RootProps {
  nodes?: FlowNode[];
  edges?: FlowEdge[];
  nodeTypes?: NodeTypes;
  /** Used instead of `nodes` and `edges` when the flow should keep its own state. */
  defaultNodes?: FlowNode[];
  defaultEdges?: FlowEdge[];
  edgeTypes?: EdgeTypes;
  connectionLineComponent?: ConnectionLineComponent;
  onInit?: (instance: FlowInstance) => void;
  /** Taken so that switching needs no edits. There is no attribution to place or to hide. */
  attributionPosition?: string;
  proOptions?: { hideAttribution?: boolean; account?: string };
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  ref?: Ref<Flow | null>;
}

export interface HandleProps extends Omit<HTMLAttributes<HTMLDivElement>, 'id'> {
  type?: HandleType;
  position?: Side;
  id?: string;
  isConnectable?: boolean;
  isConnectableStart?: boolean;
  isConnectableEnd?: boolean;
  isValidConnection?: FlowOptions['isValidConnection'];
  onConnect?: (connection: Connection) => void;
}

export const Handle = memo(function Handle({
  type = 'source', position = 'top', id, isConnectable, isConnectableStart = true, isConnectableEnd = true, isValidConnection, onConnect, className, ...rest
}: HandleProps) {
  const flow = useFlow();
  const node = useContext(NodeContext);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (ref.current) flow?.handleOptions.set(ref.current, { isValidConnection, onConnect }); });
  const classes = ['react-flow__handle', `react-flow__handle-${position}`, 'nodrag nopan', className, type,
    (isConnectable ?? node?.connectable ?? true) && 'connectable', isConnectableStart && 'connectablestart', isConnectableEnd && 'connectableend'];
  return <div ref={ref} data-handleid={id} data-nodeid={node?.id} data-handlepos={position} className={classes.filter(Boolean).join(' ')} {...rest} />;
});

function DefaultNode({ data, sourcePosition = 'bottom', targetPosition = 'top', type }: NodeProps) {
  return (
    <>
      {type !== 'input' && <Handle type="target" position={targetPosition} />}
      {data?.label}
      {type !== 'output' && <Handle type="source" position={sourcePosition} />}
    </>
  );
}
const builtin: NodeTypes = { default: DefaultNode, input: DefaultNode, output: DefaultNode, group: () => null };

const NodeView = memo(function NodeView({ flow, item, types, place }: { flow: Flow; item: Mounted; types?: NodeTypes; place?: CSSProperties }) {
  const { node } = item;
  const { id } = node;
  const type = node.type ?? 'default';
  const Type = types?.[type] ?? builtin[type] ?? types?.default ?? DefaultNode;
  const ref = useCallback((el: HTMLDivElement | null) => flow.attach(id, el), [flow, id]);
  const connectable = node.connectable ?? flow.options.nodesConnectable ?? true;
  const [context, setContext] = useState({ id, connectable });
  if (context.connectable !== connectable) setContext({ id, connectable });
  const focusable = node.focusable ?? flow.options.nodesFocusable ?? true;
  return (
    <div ref={ref} className={nodeClass(flow, item)} data-id={id} tabIndex={focusable ? 0 : undefined} role={focusable ? 'group' : undefined}
      aria-roledescription="node" aria-label={node.ariaLabel} aria-describedby={focusable ? `react-flow__node-desc-${flow.id}` : undefined} style={{ ...place, ...node.style, width: node.width ?? node.style?.width, height: node.height ?? node.style?.height }}>
      <NodeContext value={context}>
        <Type id={id} data={node.data} type={type} selected={node.selected ?? false} dragging={node.dragging ?? false}
          draggable={flow.isDraggable(node)} selectable={flow.isSelectable(node)} deletable={node.deletable ?? true} isConnectable={connectable}
          zIndex={item.z} parentId={node.parentId} dragHandle={node.dragHandle} sourcePosition={node.sourcePosition} targetPosition={node.targetPosition}
          positionAbsoluteX={item.x} positionAbsoluteY={item.y} width={item.width} height={item.height} />
      </NodeContext>
    </div>
  );
});

const Nodes = memo(function Nodes({ flow, types }: { flow: Flow; types?: NodeTypes }) {
  const mounted = useSyncExternalStore(flow.subscribeMounted, flow.getMounted);
  // A single portal: React adds its event listeners once, not once per node.
  return createPortal(mounted.map((item) => <NodeView key={item.node.id} flow={flow} item={item} types={types} />), flow.nodesEl);
});

/** The diagram as a server draws it, which stays on screen until the flow has drawn it again. */
function Still({ nodes, edges, options, types }: { nodes: FlowNode[]; edges: FlowEdge[]; options: FlowOptions; types?: NodeTypes }) {
  const id = useId();
  const placed = placeNodes(nodes, options);
  const { x, y, zoom } = firstView(placed, options);
  const flow = {
    id, options, attach: () => {},
    isDraggable: (n: FlowNode) => n.draggable ?? options.nodesDraggable ?? true, isSelectable: (n: FlowNode) => n.selectable ?? options.elementsSelectable ?? true,
  } as unknown as Flow;
  // The browser hasn't loaded the core yet, so it can't work out the view and the edges again. It keeps the server's.
  return (
    <div className="react-flow__renderer react-flow__still">
      <div className="react-flow__viewport" style={{ transform: `translate(${x}px,${y}px) scale(${zoom})` }} suppressHydrationWarning>
        <div className="react-flow__edges" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: stillEdges(placed, edges, options, `still${id}`) }} />
        <div className="react-flow__nodes">
          {placed.map((item) => (
            <NodeView key={item.node.id} flow={flow} item={item} types={types}
              place={{ transform: `translate(${item.x}px,${item.y}px)`, zIndex: item.z, visibility: item.width && item.height ? undefined : 'hidden' }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shows its children in the coordinates of the flow, over the nodes. */
export function ViewportPortal({ children }: { children?: ReactNode }) {
  const flow = useFlow();
  return flow && createPortal(children, flow.portalEl);
}

/** Lets components outside `<BloodFlow>` use its hooks. Holds one flow. */
export function ReactFlowProvider({ children }: { children?: ReactNode; [initial: string]: unknown }) {
  const [holder] = useState(() => new Holder());
  return <HolderContext value={useMemo(() => ({ holder, inside: false }), [holder])}>{children}</HolderContext>;
}

/** Events of the flow itself. Any other `on…` prop is a DOM event of the root element. */
const FLOW_EVENTS = /^on(Nodes?|Edges?|Pane|Selection|Move|Connect|ClickConnect|Reconnect|Viewport|BeforeDelete|Delete)([A-Z]|$)/;
const DOM_PROPS = /^(on[A-Z]|aria-|data-|id$|role$|tabIndex$|title$|dir$|lang$)/;
const HIDDEN: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, overflow: 'hidden', clipPath: 'inset(50%)' };

export function BloodFlow({
  nodes, edges, defaultNodes, defaultEdges, nodeTypes, edgeTypes, connectionLineComponent, onInit, attributionPosition: _, proOptions: __, className = '', style, children, ref, onClick, onKeyDown, onDoubleClick, onContextMenu, ...given
}: BloodFlowProps) {
  const root = useRef<HTMLDivElement>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const outer = useContext(HolderContext);
  const [own] = useState(() => new Holder());
  const holder = outer && !outer.inside ? outer.holder : own;
  const inner = useMemo(() => ({ holder, inside: true }), [holder]);

  // Without `nodes` and `edges` the flow keeps them itself.
  const [ownNodes, setOwnNodes] = useState(defaultNodes ?? NOTHING as FlowNode[]);
  const [ownEdges, setOwnEdges] = useState(defaultEdges ?? NOTHING as FlowEdge[]);
  const allNodes = nodes ?? ownNodes;
  const allEdges = edges ?? ownEdges;
  const names = edgeTypes && Object.keys(edgeTypes).join('\n');
  const ownEdgeTypes = useMemo(() => names?.split('\n'), [names]);
  const { onNodesChange, onEdgesChange, onConnect } = given;
  const options: FlowOptions = { ...given, ownEdgeTypes, ownConnectionLine: !!connectionLineComponent };
  if (!nodes && defaultNodes) options.onNodesChange = (c) => { setOwnNodes((all) => applyNodeChanges(c, all)); onNodesChange?.(c); };
  if (!edges && defaultEdges) {
    options.onEdgesChange = (c) => { setOwnEdges((all) => applyEdgeChanges(c, all)); onEdgesChange?.(c); };
    options.onConnect = (c) => { flow?.instance.setEdges((all) => addEdge(c, all)); onConnect?.(c); };
  }
  holder.keeps = { nodes: !nodes && !!defaultNodes, edges: !edges && !!defaultEdges };
  const latest = useRef({ options, onInit });
  // True on a server, and in a browser that takes over a page from one.
  const [still, setStill] = useState(useSyncExternalStore(none, () => false, () => true));
  useEffect(() => { if (still && flow) void flow.settled().then(() => setStill(false)); }, [flow, still]);

  useEffect(() => {
    let live = true;
    let made: Flow | undefined;
    void Flow.create(root.current!, latest.current.options).then((f) => {
      if (!live) return f.destroy();
      made = f;
      holder.set(f);
      setFlow(f);
    });
    return () => {
      live = false;
      if (made && holder.flow === made) holder.set(null);
      setFlow(null);
      made?.destroy();
    };
  }, [holder]);

  useImperativeHandle<Flow | null, Flow | null>(ref, () => flow, [flow]);
  useLayoutEffect(() => {
    latest.current = { options, onInit };
    flow?.setOptions(options);
  });
  useLayoutEffect(() => { flow?.setNodes(allNodes); }, [flow, allNodes]);
  useLayoutEffect(() => { flow?.setEdges(allEdges); }, [flow, allEdges]);
  // After nodes and edges have arrived.
  useEffect(() => {
    if (!flow) return;
    holder.start(flow);
    latest.current.onInit?.(flow.instance);
  }, [flow, holder]);

  const labels = { ...LABELS, ...given.ariaLabelConfig };
  const rest = Object.fromEntries(Object.entries(given).filter(([k]) => DOM_PROPS.test(k) && !FLOW_EVENTS.test(k)));
  // Clicks and keys arrive through React, so that `stopPropagation` inside a node works as usual.
  return (
    <div role="application" {...rest} ref={root} className={['react-flow', given.forceColorMode, className].filter(Boolean).join(' ')} style={style} onClick={(ev) => { flow?.click(ev.nativeEvent); onClick?.(ev); }} onKeyDown={(ev) => { flow?.keydown(ev.nativeEvent); onKeyDown?.(ev); }}
      onDoubleClick={(ev) => { flow?.doubleClick(ev.nativeEvent); onDoubleClick?.(ev); }} onContextMenu={(ev) => { flow?.contextMenu(ev.nativeEvent); onContextMenu?.(ev); }}>
      <HolderContext value={inner}>
        {still && !given.autoLayout && <Still nodes={allNodes} edges={allEdges} options={options} types={nodeTypes} />}
        {flow && <Nodes flow={flow} types={nodeTypes} />}
        {flow && edgeTypes && <Edges flow={flow} types={edgeTypes} />}
        {flow && connectionLineComponent && <OwnConnectionLine flow={flow} Line={connectionLineComponent} style={given.connectionLineStyle} />}
        {children}
        {flow && (
          <>
            <div id={`react-flow__node-desc-${flow.id}`} style={HIDDEN}>{labels[given.disableKeyboardA11y ? 'node.a11yDescription.keyboardDisabled' : 'node.a11yDescription.default']}</div>
            <div id={`react-flow__edge-desc-${flow.id}`} style={HIDDEN}>{labels['edge.a11yDescription.default']}</div>
          </>
        )}
      </HolderContext>
    </div>
  );
}
// React Flow's names, so that switching can be a change of import.
export { BloodFlow as ReactFlow };
export type { FlowEdge as Edge, FlowNode as Node, BloodFlowProps as ReactFlowProps };
