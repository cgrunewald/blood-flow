import {
  type Connection, type ConnectionState, type EdgeChangeset, Flow, type FlowEdge, type FlowNode, type FlowOptions, type HandleType,
  type Mounted, type NodeChangeset, nodeClass, preload, type Side, type Viewport,
} from '@blood-flow/core';
import {
  type ComponentType, createContext, type CSSProperties, type HTMLAttributes, memo, type ReactNode, type Ref, useCallback, useContext,
  useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';

export * from '@blood-flow/core';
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

type RootProps = Omit<HTMLAttributes<HTMLDivElement>, keyof FlowOptions | 'onClick' | 'onKeyDown' | 'style' | 'className' | 'children'>;
export interface BloodFlowProps extends FlowOptions, RootProps {
  nodes?: FlowNode[];
  edges?: FlowEdge[];
  nodeTypes?: NodeTypes;
  onInit?: (flow: Flow) => void;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  ref?: Ref<Flow | null>;
}

const FlowContext = createContext<Flow | null>(null);
const NodeContext = createContext<{ id: string; connectable: boolean } | null>(null);
const none = () => () => {};

/** The flow around this component, or `null` until it has loaded. */
export const useFlow = () => useContext(FlowContext);
export const useNodeId = () => useContext(NodeContext)?.id ?? null;
/**
 * The viewport, or what `select` makes of it. With `select` the component renders again only when the result changes:
 * `useViewport((v) => v.zoom < 0.4)`. Return a plain value from it, not a new object.
 */
export function useViewport(): Viewport;
export function useViewport<T>(select: (viewport: Viewport) => T): T;
export function useViewport<T>(select?: (viewport: Viewport) => T): T | Viewport {
  const flow = useFlow();
  const read = () => { const v = flow?.getViewport() ?? ORIGIN; return select ? select(v) : v; };
  return useSyncExternalStore(flow?.subscribeViewport ?? none, read, () => (select ? select(ORIGIN) : ORIGIN));
}
/** The connection being dragged, or `null`. */
export function useConnection(): ConnectionState | null {
  const flow = useFlow();
  return useSyncExternalStore(flow?.subscribeConnection ?? none, () => flow?.getConnection() ?? null, () => null);
}
const ORIGIN: Viewport = { x: 0, y: 0, zoom: 1 };

export function useNodesState<N extends FlowNode>(initial: N[]) {
  const [nodes, setNodes] = useState(initial);
  const onNodesChange = useCallback((changes: { applyTo<E extends FlowNode>(e: E[]): E[] }) => setNodes((ns) => changes.applyTo(ns)), []);
  return [nodes, setNodes, onNodesChange] as const;
}
export function useEdgesState<E extends FlowEdge>(initial: E[]) {
  const [edges, setEdges] = useState(initial);
  const onEdgesChange = useCallback((changes: { applyTo<T extends FlowEdge>(e: T[]): T[] }) => setEdges((es) => changes.applyTo(es)), []);
  return [edges, setEdges, onEdgesChange] as const;
}

/** Adds an edge for a connection, unless the same one exists. */
export function addEdge<E extends FlowEdge>(connection: Connection | E, edges: E[]): E[] {
  const c = connection as FlowEdge;
  if (!c.source || !c.target) return edges;
  const same = (e: FlowEdge) => e.source === c.source && e.target === c.target
    && (e.sourceHandle || null) === (c.sourceHandle || null) && (e.targetHandle || null) === (c.targetHandle || null);
  if (edges.some(same)) return edges;
  const id = c.id ?? `xy-edge__${c.source}${c.sourceHandle || ''}-${c.target}${c.targetHandle || ''}`;
  return [...edges, { ...c, id } as E];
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

const NodeView = memo(function NodeView({ flow, item, types }: { flow: Flow; item: Mounted; types?: NodeTypes }) {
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
      aria-roledescription="node" aria-label={node.ariaLabel} style={{ ...node.style, width: node.width ?? node.style?.width, height: node.height ?? node.style?.height }}>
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
  return flow && createPortal(children, flow.portalEl);
}

/** Events of the flow itself. Any other `on…` prop is a DOM event of the root element. */
const FLOW_EVENTS = /^on(Nodes?|Edges?|Pane|Selection|Move|Connect|Viewport|BeforeDelete|Delete)/;
const NOTHING: never[] = [];

export function BloodFlow({ nodes = NOTHING, edges = NOTHING, nodeTypes, onInit, className = '', style, children, ref, ...options }: BloodFlowProps) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef({ options, onInit });
  const [flow, setFlow] = useState<Flow | null>(null);

  useEffect(() => {
    let live = true;
    let made: Flow | undefined;
    void Flow.create(root.current!, latest.current.options).then((f) => {
      if (!live) return f.destroy();
      made = f;
      setFlow(f);
      latest.current.onInit?.(f);
    });
    return () => {
      live = false;
      setFlow(null);
      made?.destroy();
    };
  }, []);

  useImperativeHandle<Flow | null, Flow | null>(ref, () => flow, [flow]);
  useLayoutEffect(() => {
    latest.current = { options, onInit };
    flow?.setOptions(options);
  });
  useLayoutEffect(() => { flow?.setNodes(nodes); }, [flow, nodes]);
  useLayoutEffect(() => { flow?.setEdges(edges); }, [flow, edges]);

  const rest = Object.fromEntries(Object.entries(options).filter(([k]) => /^(on[A-Z]|aria-|data-|id$|role$|tabIndex$|title$)/.test(k) && !FLOW_EVENTS.test(k)));
  // Clicks and keys arrive through React, so that `stopPropagation` inside a node works as usual.
  return (
    <div {...rest} ref={root} className={`react-flow ${className}`} style={style} onClick={(ev) => flow?.click(ev.nativeEvent)} onKeyDown={(ev) => flow?.keydown(ev.nativeEvent)}>
      <FlowContext value={flow}>
        {flow && <Nodes flow={flow} types={nodeTypes} />}
        {children}
      </FlowContext>
    </div>
  );
}
export type { EdgeChangeset, NodeChangeset };
// React Flow's names, so that switching can be a change of import.
export { BloodFlow as ReactFlow };
export type { FlowEdge as Edge, FlowNode as Node, BloodFlowProps as ReactFlowProps };
