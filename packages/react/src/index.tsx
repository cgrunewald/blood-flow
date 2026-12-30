import {
  addEdge, applyEdgeChanges, applyNodeChanges, type Connection, Flow, type FlowEdge, type FlowInstance, type FlowNode, type FlowOptions, type HandleType,
  DEVELOPMENT, LABELS, type Mounted, nodeClass, preload, type Side,
} from '@grunewaldlabs/blood-flow-core';
import {
  type ComponentType, type CSSProperties, type HTMLAttributes, memo, type ReactNode, type Ref, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo,
  useRef, useState, useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { Holder, HolderContext, NodeContext, isStill, none, NOTHING, useFlow } from './context';
import { createHandlers, type ReactHandlers, remember } from './events';
import { Still } from './still';
import { type ConnectionLineComponent, Edges, type EdgeTypes, OwnConnectionLine } from './edges';

export * from '@grunewaldlabs/blood-flow-core';
export { useFlow, useNodeId } from './context';
export { BaseEdge, type BaseEdgeProps, BezierEdge, type ConnectionLineComponent, type ConnectionLineProps, EdgeLabelRenderer, type EdgeProps, EdgeText, type EdgeTextProps, type EdgeTypes, SimpleBezierEdge, SmoothStepEdge, StepEdge, StraightEdge } from './edges';
export * from './extras';
export { experimental_useOnEdgesChangeMiddleware, experimental_useOnNodesChangeMiddleware, useConnectionStore, useEdgesStore, useEqualSelector, useNodesStore, useOptionsStore, useReactFlowStoreApi, useSelectionStore, useShallow, useViewportStore } from './store-hooks';
export type { ReactHandlers, ResizeDragEvent } from './events';
export type { PubSub } from './pub-sub';
export type { ReactFlowActions, ConnectionStore, EdgesStore, NodesStore, ReactFlowState, ReactFlowStoreApi, SelectionStore, StoreApi, ViewportStore } from './stores';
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

type RootProps = Omit<HTMLAttributes<HTMLDivElement>, keyof FlowOptions | 'onError' | 'style' | 'className' | 'children'>;
export interface BloodFlowProps extends Omit<FlowOptions, keyof ReactHandlers>, ReactHandlers, RootProps {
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
  useEffect(() => { if (flow && !node) flow.report('010'); }, [flow, node]);
  useLayoutEffect(() => { if (ref.current) flow?.handleOptions.set(ref.current, { isValidConnection, onConnect }); });
  const connectable = isConnectable ?? node?.connectable ?? true;
  const classes = ['react-flow__handle', `react-flow__handle-${position}`, 'nodrag', flow?.options.noPanClassName ?? 'nopan', className, type,
    connectable && 'connectable', connectable && isConnectableStart && 'connectionindicator', isConnectableStart && 'connectablestart', isConnectableEnd && 'connectableend'];
  return <div ref={ref} data-handleid={id} data-id={node && `${flow?.container?.id || '1'}-${node.id}-${id ?? null}-${type}`} data-nodeid={node?.id} data-handlepos={position} className={classes.filter(Boolean).join(' ')} {...rest} />;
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
  const given = node.type ?? 'default';
  const known = !!(types?.[given] ?? builtin[given]);
  const type = known ? given : 'default';
  const Type = types?.[type] ?? builtin[type];
  useEffect(() => { if (!known) flow.report('003', given); }, [flow, known, given]);
  const ref = useCallback((el: HTMLDivElement | null) => flow.attach(id, el), [flow, id]);
  const connectable = node.connectable ?? flow.options.nodesConnectable ?? true;
  const [context, setContext] = useState({ id, connectable });
  if (context.connectable !== connectable) setContext({ id, connectable });
  const focusable = node.focusable ?? flow.options.nodesFocusable ?? true;
  return (
    <div ref={ref} className={nodeClass(flow, item, type)} data-id={id} data-testid={`rf__node-${id}`} tabIndex={focusable ? 0 : undefined} role={node.ariaRole ?? (focusable ? 'group' : undefined)}
      aria-roledescription="node" aria-label={node.ariaLabel} aria-describedby={focusable ? `react-flow__node-desc-${flow.id}` : undefined} style={{ ...place, ...node.style, width: node.width ?? node.style?.width, height: node.height ?? node.style?.height }} {...node.domAttributes}>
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

/** Shows its children in the coordinates of the flow, over the nodes. */
export function ViewportPortal({ children }: { children?: ReactNode }) {
  const flow = useFlow();
  return flow && !isStill(flow) && createPortal(children, flow.portalEl);
}

/** What the flow starts with where `<BloodFlow>` itself doesn't say. Later changes have no effect. */
export interface ReactFlowProviderProps extends Pick<FlowOptions, 'fitView' | 'nodeOrigin' | 'nodeExtent' | 'zIndexMode'> {
  children?: ReactNode;
  initialNodes?: FlowNode[];
  initialEdges?: FlowEdge[];
  defaultNodes?: FlowNode[];
  defaultEdges?: FlowEdge[];
  initialWidth?: number;
  initialHeight?: number;
  initialFitViewOptions?: FlowOptions['fitViewOptions'];
  initialMinZoom?: number;
  initialMaxZoom?: number;
}

/** Lets components outside `<BloodFlow>` use its hooks. Holds one flow. */
export function ReactFlowProvider({ children, ...initial }: ReactFlowProviderProps) {
  const [holder] = useState(() => new Holder(initial));
  return <HolderContext value={useMemo(() => ({ holder, inside: false }), [holder])}>{children}</HolderContext>;
}

/** Events of the flow itself. Any other `on…` prop is a DOM event of the root element. */
const FLOW_EVENTS = /^on(Error|Nodes?|Edges?|Pane|Selection|Move|Connect|ClickConnect|Reconnect|Viewport|BeforeDelete|Delete)([A-Z]|$)/;
const DOM_PROPS = /^(on[A-Z]|aria-|data-|id$|role$|tabIndex$|title$|dir$|lang$)/;
const HIDDEN: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, overflow: 'hidden', clipPath: 'inset(50%)' };

export function BloodFlow({
  nodes, edges, defaultNodes: givenNodes, defaultEdges: givenEdges, nodeTypes, edgeTypes, connectionLineComponent, onInit, attributionPosition: _, proOptions: __, className = '', style, children, ref, onClick, onKeyDown, onDoubleClick, onContextMenu, ...props
}: BloodFlowProps) {
  const root = useRef<HTMLDivElement>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const outer = useContext(HolderContext);
  const [own] = useState(() => new Holder());
  const holder = outer && !outer.inside ? outer.holder : own;
  const inner = useMemo(() => ({ holder, inside: true }), [holder]);

  const { initial } = holder;
  const defaultNodes = givenNodes ?? initial.defaultNodes;
  const defaultEdges = givenEdges ?? initial.defaultEdges;
  const given = { ...props };
  for (const [name, value] of Object.entries(holder.options) as [keyof typeof given, any][]) if (given[name] === undefined) (given as any)[name] = value;
  // Without `nodes` and `edges` the flow keeps them itself.
  const [ownNodes, setOwnNodes] = useState(defaultNodes ?? initial.initialNodes ?? NOTHING as FlowNode[]);
  const [ownEdges, setOwnEdges] = useState(defaultEdges ?? initial.initialEdges ?? NOTHING as FlowEdge[]);
  const allNodes = nodes ?? ownNodes;
  const allEdges = edges ?? ownEdges;
  const names = edgeTypes && Object.keys(edgeTypes).join('\n');
  const ownEdgeTypes = useMemo(() => names?.split('\n'), [names]);
  const { onNodesChange, onEdgesChange, onConnect } = given;
  const handlers = useRef<ReactHandlers>(given);
  const [wrap] = useState(() => createHandlers(() => holder.flow, () => handlers.current));
  const options: FlowOptions = { ...given as FlowOptions, ...wrap(given), ownEdgeTypes, ownConnectionLine: !!connectionLineComponent };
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
    handlers.current = given;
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

  const types = useRef({ nodeTypes, edgeTypes });
  useEffect(() => {
    const was = types.current;
    types.current = { nodeTypes, edgeTypes };
    const differ = (a: Record<string, unknown> = {}, b: Record<string, unknown> = {}) => Object.keys({ ...a, ...b }).some((k) => a[k] !== b[k]);
    if (DEVELOPMENT && flow && (differ(was.nodeTypes, nodeTypes) || differ(was.edgeTypes, edgeTypes))) flow.report('002');
  }, [flow, nodeTypes, edgeTypes]);
  useEffect(() => { if (DEVELOPMENT && flow && getComputedStyle(flow.pane).position !== 'absolute') flow.report('013'); }, [flow]);

  const labels = { ...LABELS, ...given.ariaLabelConfig };
  const rest = Object.fromEntries(Object.entries(given).filter(([k]) => DOM_PROPS.test(k) && !FLOW_EVENTS.test(k)));
  // Clicks and keys arrive through React, so that `stopPropagation` inside a node works as usual.
  return (
    <div role="application" data-testid="rf__wrapper" {...rest} ref={root} className={['react-flow', given.forceColorMode, className].filter(Boolean).join(' ')} style={style} onClick={(ev) => { flow?.click(remember(ev)); if (!ev.isPropagationStopped()) onClick?.(ev); }} onKeyDown={(ev) => { flow?.keydown(ev.nativeEvent); onKeyDown?.(ev); }}
      onDoubleClick={(ev) => { flow?.doubleClick(remember(ev)); if (!ev.isPropagationStopped()) onDoubleClick?.(ev); }} onContextMenu={(ev) => { flow?.contextMenu(remember(ev)); if (!ev.isPropagationStopped()) onContextMenu?.(ev); }}>
      <HolderContext value={inner}>
        {still && <Still nodes={allNodes} edges={allEdges} options={options} edgeTypes={edgeTypes} Node={({ flow, item }) => (
          <NodeView flow={flow} item={item} types={nodeTypes} place={{ transform: `translate(${item.x}px,${item.y}px)`, zIndex: item.z, visibility: item.width && item.height ? undefined : 'hidden' }} />
        )} />}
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
export type * from './names';
// React Flow's names, so that switching can be a change of import.
export { BloodFlow as ReactFlow };
export type { FlowEdge as Edge, FlowNode as Node, BloodFlowProps as ReactFlowProps };
