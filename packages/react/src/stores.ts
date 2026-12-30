/**
 * React Flow's six stores, for code that reads them. Each is a view of the flow: a state is made when somebody asks for
 * it and stays the same object until something in it changes, so a flow whose stores nobody uses pays nothing.
 */
import type {
  ConnectionState, EdgeChange, Extent, Flow, FlowEdge, FlowNode, FlowOptions, HandleType, Interaction, InternalNode, Labels, NodeChange, NodeConnection, OnError, Selection, Viewport, ChangeMiddleware, Deferred, Motion as Move,
} from '@grunewaldlabs/blood-flow-core';
import { LABELS, warn } from '@grunewaldlabs/blood-flow-core';
import type { Holder } from './context';
import type { NoConnection } from './hooks';
import { PubSub } from './pub-sub';

/** The part of a Zustand store that reading and writing need. */
export interface StoreApi<T> {
  getState(): T;
  getInitialState(): T;
  setState(partial: Partial<T> | ((state: T) => Partial<T>)): void;
  subscribe(fn: (state: T, previous: T) => void): () => void;
}
type NodeLookup<N extends FlowNode = FlowNode> = Map<string, InternalNode<N>>;
export interface ViewportStore { transform: [x: number, y: number, zoom: number]; width: number; height: number; paneDragging: boolean }
export interface ConnectionStore { connection: ConnectionState | NoConnection; connectionClickStartHandle: Interaction['connectionClickStartHandle'] }
export interface NodesStore<N extends FlowNode = FlowNode> { nodes: N[]; nodeLookup: NodeLookup<N>; parentLookup: Map<string, NodeLookup<N>>; nodesInitialized: boolean }
export interface EdgesStore<E extends FlowEdge = FlowEdge> { edges: E[]; edgeLookup: Map<string, E>; connectionLookup: Map<string, Map<string, NodeConnection>> }
export interface SelectionStore { userSelectionRect: Interaction['userSelectionRect'] }

export interface ReactFlowActions {
  setNodes(nodes: FlowNode[]): void;
  setEdges(edges: FlowEdge[]): void;
  setDefaultNodesAndEdges(nodes?: FlowNode[], edges?: FlowEdge[]): void;
  updateNodeInternals(updates: Map<string, unknown>): void;
  updateNodePositions(items: Map<string, { position: { x: number; y: number } }>, dragging?: boolean): void;
  emitNodeChanges(changes: NodeChange[]): void;
  emitEdgeChanges(changes: EdgeChange[]): void;
  addSelectedNodes(ids: string[]): void;
  addSelectedEdges(ids: string[]): void;
  unselectNodesAndEdges(only?: { nodes?: FlowNode[]; edges?: FlowEdge[] }): void;
  resetSelectedElements(): void;
  setMinZoom(zoom: number): void;
  setMaxZoom(zoom: number): void;
  setTranslateExtent(extent: Extent): void;
  setNodeExtent(extent: Extent): void;
  cancelConnection(): void;
  updateConnection(connection: ConnectionState | NoConnection): void;
  updateConnectionClickStart(handle: Interaction['connectionClickStartHandle']): void;
  panBy(delta: { x: number; y: number }): Promise<boolean>;
  setCenter(x: number, y: number, options?: Move & { zoom?: number }): Promise<boolean>;
  reset(): void;
}
export type ReactFlowState = FlowOptions & typeof DEFAULTS & ReactFlowActions & Pick<Interaction, 'nodesSelectionActive' | 'userSelectionActive' | 'multiSelectionActive'> & {
  rfId: string; domNode: HTMLElement | null; ariaLiveMessage: string; ariaLabelConfig: Labels; hasDefaultNodes: boolean; hasDefaultEdges: boolean;
  panZoom: PanZoom | null; pubSub: PubSub; onError: OnError;
  fitViewQueued: boolean; fitViewResolver: Deferred<boolean> | null;
  onViewportChangeStart?: (v: Viewport) => void; onViewportChangeEnd?: (v: Viewport) => void; onSelectionChangeHandlers: ((s: Selection) => void)[];
  onNodesChangeMiddlewareMap: Map<unknown, ChangeMiddleware<NodeChange>>; onEdgesChangeMiddlewareMap: Map<unknown, ChangeMiddleware<EdgeChange>>;
};
export interface PanZoom {
  getViewport(): Viewport;
  setViewport(v: Viewport, options?: Move): Promise<boolean>;
  scaleTo(zoom: number, options?: Move): Promise<boolean>;
  scaleBy(factor: number, options?: Move): Promise<boolean>;
}
export interface ReactFlowStoreApi {
  optionsStore: StoreApi<ReactFlowState>;
  viewportStore: StoreApi<ViewportStore>;
  connectionStore: StoreApi<ConnectionStore>;
  nodesStore: StoreApi<NodesStore>;
  edgesStore: StoreApi<EdgesStore>;
  selectionStore: StoreApi<SelectionStore>;
}

/** Options without a default that can be set. */
const OPTIONAL = new Set(['fitViewOptions', 'defaultEdgeOptions', 'isValidConnection']);
const EVERYWHERE: Extent = [[-Infinity, -Infinity], [Infinity, Infinity]];
const DEFAULTS = {
  minZoom: 0.5, maxZoom: 2, translateExtent: EVERYWHERE, nodeExtent: EVERYWHERE, nodeOrigin: [0, 0] as [number, number], connectionMode: 'strict' as 'strict' | 'loose',
  noPanClassName: 'nopan', nodeDragThreshold: 1, connectionDragThreshold: 1, snapGrid: [15, 15] as [number, number], snapToGrid: false,
  nodesDraggable: true, nodesConnectable: true, nodesFocusable: true, edgesFocusable: true, edgesReconnectable: true, elementsSelectable: true,
  elevateNodesOnSelect: true, elevateEdgesOnSelect: true, selectNodesOnDrag: true, connectOnClick: true, autoPanOnConnect: true, autoPanOnNodeDrag: true,
  autoPanOnNodeFocus: true, autoPanSpeed: 15, connectionRadius: 20, debug: false, zIndexMode: 'basic' as 'basic' | 'auto' | 'manual',
};
export const IDLE: NoConnection = { inProgress: false, isValid: null, from: null, fromHandle: null, fromPosition: null, fromNode: null, to: null, toHandle: null, toPosition: null, toNode: null, pointer: null };
const STILL: Interaction = { paneDragging: false, userSelectionActive: false, nodesSelectionActive: false, multiSelectionActive: false, userSelectionRect: null, connectionClickStartHandle: null };

/** Adds a property that is worked out when it is first read. */
function lazy<T extends object, K extends string, V>(o: T, key: K, make: () => V): T & Record<K, V> {
  return Object.defineProperty(o, key, { enumerable: true, configurable: true, get() { const value = make(); Object.defineProperty(o, key, { enumerable: true, value }); return value; } }) as T & Record<K, V>;
}

export function createStores(holder: Holder): ReactFlowStoreApi {
  const now = () => holder.flow;
  const interaction = () => now()?.getInteraction() ?? STILL;
  /** `parts` are what a state is made of: as long as they are the same, so is the state. */
  function store<T extends object>(parts: () => unknown[], make: () => T, listen: (flow: Flow, fn: () => void) => (() => void)[], write: (flow: Flow, p: Partial<T>) => void): StoreApi<T> {
    let of: unknown[] | undefined;
    let state: T;
    const getState = () => {
      const next = parts();
      if (!of || next.some((p, i) => !Object.is(p, of![i]))) { of = next; state = make(); }
      return state;
    };
    const first = getState();
    return {
      getState,
      getInitialState: () => first,
      setState: (p) => {
        const run = (flow: Flow) => write(flow, typeof p === 'function' ? p(getState()) : p);
        const flow = now();
        if (flow) run(flow); else void holder.whenReady(run);
      },
      subscribe: (fn) => {
        let was = getState();
        const check = () => { const is = getState(); if (is === was) return; const before = was; was = is; fn(is, before); };
        let stops: (() => void)[] = [];
        const follow = () => { for (const stop of stops) stop(); const flow = now(); stops = flow ? listen(flow, check) : []; };
        follow();
        const off = holder.subscribe(() => { follow(); check(); });
        return () => { off(); for (const stop of stops) stop(); };
      },
    };
  }

  const select = <T extends { id: string; selected?: boolean }>(all: T[], ids: Set<string>) =>
    all.filter((x) => !!x.selected !== ids.has(x.id)).map((x) => ({ id: x.id, type: 'select' as const, selected: ids.has(x.id) }));
  const on = <A extends unknown[]>(fn: (flow: Flow, ...a: A) => void) => (...a: A) => { const flow = now(); if (flow) fn(flow, ...a); else void holder.whenReady((f) => fn(f, ...a)); };
  const move = async (go: (flow: Flow) => Promise<boolean>) => { const flow = now(); return flow ? go(flow) : false; };
  const emitNodeChanges = on((f, nodes: NodeChange[]) => { if (nodes.length) f.emit({ nodes, edges: [] }); });
  const emitEdgeChanges = on((f, edges: EdgeChange[]) => { if (edges.length) f.emit({ nodes: [], edges }); });
  const unselectNodesAndEdges = on((f, { nodes = f.getNodes(), edges = f.getEdges() }: { nodes?: FlowNode[]; edges?: FlowEdge[] } = {}) => {
    emitNodeChanges(select(nodes, new Set()));
    emitEdgeChanges(select(edges, new Set()));
  });
  const pubSub = new PubSub(holder);
  const actions: ReactFlowActions = {
    setNodes: on((f, nodes) => f.setNodes(nodes)),
    setEdges: on((f, edges) => f.setEdges(edges)),
    setDefaultNodesAndEdges: on((f, nodes, edges) => { if (nodes) f.setNodes(nodes); if (edges) f.setEdges(edges); }),
    updateNodeInternals: on((f, updates) => f.updateNodeInternals([...updates.keys()])),
    updateNodePositions: on((f, items, dragging = false) => f.change({ nodes: [...items].map(([id, { position }]) => ({ id, type: 'position', position, dragging })), edges: [] })),
    emitNodeChanges, emitEdgeChanges, unselectNodesAndEdges,
    addSelectedNodes: on((f, ids) => {
      if (interaction().multiSelectionActive) return emitNodeChanges(ids.map((id) => ({ id, type: 'select', selected: true })));
      emitNodeChanges(select(f.getNodes(), new Set(ids)));
      emitEdgeChanges(select(f.getEdges(), new Set()));
    }),
    addSelectedEdges: on((f, ids) => {
      if (interaction().multiSelectionActive) return emitEdgeChanges(ids.map((id) => ({ id, type: 'select', selected: true })));
      emitEdgeChanges(select(f.getEdges(), new Set(ids)));
      emitNodeChanges(select(f.getNodes(), new Set()));
    }),
    resetSelectedElements: on((f) => { if (f.options.elementsSelectable !== false) unselectNodesAndEdges(); }),
    setMinZoom: on((f, minZoom) => f.override({ minZoom })),
    setMaxZoom: on((f, maxZoom) => f.override({ maxZoom })),
    setTranslateExtent: on((f, translateExtent) => f.override({ translateExtent })),
    setNodeExtent: on((f, nodeExtent) => f.override({ nodeExtent })),
    cancelConnection: on((f) => f.cancelConnection()),
    updateConnection: on((f, c) => f.showConnection(c.inProgress ? c : null)),
    updateConnectionClickStart: on((f, handle) => (handle ? f.startClickConnection(handle) : f.cancelClickConnection())),
    panBy: ({ x, y }) => move((f) => { const v = f.getViewport(); return f.setViewport({ x: v.x + x, y: v.y + y, zoom: v.zoom }); }),
    setCenter: (x, y, o) => move((f) => f.setCenter(x, y, o)),
    reset: on((f) => { f.setNodes([]); f.setEdges([]); void f.setViewport({ x: 0, y: 0, zoom: 1 }); f.cancelConnection(); f.cancelClickConnection(); pubSub.reset(); }),
  };
  /** The listeners that were set as `onViewportChangeStart` and `onViewportChangeEnd`. */
  const moves: { onStart?: (v: Viewport) => void; onEnd?: (v: Viewport) => void } = {};
  let follows: Flow | undefined;
  /** What was set that isn't an option of ours. */
  let extra: Record<string, unknown> = {};
  const panZoomOf = (f: Flow): PanZoom => ({
    getViewport: f.getViewport, setViewport: (v, o) => move(() => f.setViewport(v, o)), scaleTo: (z, o) => move(() => f.zoomTo(z, o)), scaleBy: (k, o) => move(() => f.zoomTo(f.getViewport().zoom * k, o)),
  });

  return {
    optionsStore: store<ReactFlowState>(() => { const i = interaction(); return [now(), now()?.options, i.nodesSelectionActive, i.userSelectionActive, i.multiSelectionActive, extra, now()?.announced, now()?.fitQueued, now()?.fitResolver, now()?.selectionHandlers, now()?.moveHandler?.('onStart'), now()?.moveHandler?.('onEnd')]; }, () => {
      const [f, i] = [now(), interaction()];
      const given = Object.fromEntries(Object.entries(f?.options ?? {}).filter(([, v]) => v !== undefined));
      return {
        ...DEFAULTS, onError: warn, ...given,
        fitViewQueued: f?.fitQueued ?? !!holder.options.fitView, fitViewResolver: f?.fitResolver ?? null, onSelectionChangeHandlers: f?.selectionHandlers ?? [],
        onViewportChangeStart: f?.moveHandler?.('onStart'), onViewportChangeEnd: f?.moveHandler?.('onEnd'), onNodesChangeMiddlewareMap: f?.nodeMiddleware ?? new Map(), onEdgesChangeMiddlewareMap: f?.edgeMiddleware ?? new Map(),
        ...actions, pubSub, rfId: f?.container?.id || '1', domNode: f?.container ?? null, panZoom: f && panZoomOf(f), ariaLiveMessage: f?.announced ?? '', ariaLabelConfig: f?.labels ?? LABELS,
        hasDefaultNodes: holder.keeps.nodes, hasDefaultEdges: holder.keeps.edges,
        nodesSelectionActive: i.nodesSelectionActive, userSelectionActive: i.userSelectionActive, multiSelectionActive: i.multiSelectionActive, ...extra,
      } as ReactFlowState;
    }, (f, fn) => [f.subscribeOptions(fn), f.subscribeInteraction(fn)], (f, { nodesSelectionActive, ariaLiveMessage, fitViewResolver, fitViewQueued, onSelectionChangeHandlers, onNodesChangeMiddlewareMap, onEdgesChangeMiddlewareMap, ...all }) => {
      const { onViewportChangeStart, onViewportChangeEnd, ...p } = all;
      if (fitViewResolver !== undefined) f.fitResolver = fitViewResolver;
      if (onSelectionChangeHandlers) f.selectionHandlers = onSelectionChangeHandlers;
      for (const [mine, theirs] of [[f.nodeMiddleware, onNodesChangeMiddlewareMap], [f.edgeMiddleware, onEdgesChangeMiddlewareMap]] as [Map<unknown, unknown>, Map<unknown, unknown> | undefined][]) {
        if (!theirs || theirs === mine) continue;
        mine.clear();
        for (const [key, fn] of theirs) mine.set(key, fn);
      }
      if ('onViewportChangeStart' in all || 'onViewportChangeEnd' in all) {
        if ('onViewportChangeStart' in all) moves.onStart = onViewportChangeStart;
        if ('onViewportChangeEnd' in all) moves.onEnd = onViewportChangeEnd;
        if (follows !== f) { follows = f; f.subscribeMove(moves); }
      }
      if (nodesSelectionActive !== undefined) f.showSelection(nodesSelectionActive);
      if (ariaLiveMessage !== undefined) f.announce(ariaLiveMessage);
      const known = Object.fromEntries(Object.entries(p).filter(([k]) => !(k in actions) && (k in DEFAULTS || k in f.options || OPTIONAL.has(k) || /^on[A-Z]/.test(k))));
      const rest = Object.fromEntries(Object.entries(p).filter(([k]) => !(k in known)));
      if (Object.keys(rest).length) extra = { ...extra, ...rest };
      // With the options that it was set together with.
      if (fitViewQueued !== undefined) queueMicrotask(() => { f.fitQueued = fitViewQueued; });
      // Also tells the listeners about `extra`.
      f.override(known);
      if (!Object.keys(known).length && Object.keys(rest).length) f.announce(f.announced);
    }),
    viewportStore: store<ViewportStore>(() => [now()?.getViewport(), now()?.width, now()?.height, interaction().paneDragging], () => {
      const f = now();
      const { x, y, zoom } = f?.getViewport() ?? { x: 0, y: 0, zoom: 1 };
      return { transform: [x, y, zoom], width: f?.width ?? 0, height: f?.height ?? 0, paneDragging: interaction().paneDragging };
    }, (f, fn) => [f.subscribeViewport(fn), f.subscribeInteraction(fn)], (f, { transform }) => { if (transform) void f.setViewport({ x: transform[0], y: transform[1], zoom: transform[2] }); }),
    connectionStore: store<ConnectionStore>(() => [now()?.getConnection(), interaction().connectionClickStartHandle],
      () => ({ connection: now()?.getConnection() ?? IDLE, connectionClickStartHandle: interaction().connectionClickStartHandle }),
      (f, fn) => [f.subscribeConnection(fn), f.subscribeInteraction(fn)], (f, p) => {
        if (p.connection) f.showConnection(p.connection.inProgress ? p.connection : null, { inFlow: true });
        if (p.connectionClickStartHandle !== undefined) actions.updateConnectionClickStart(p.connectionClickStartHandle);
      }),
    nodesStore: store<NodesStore>(() => [now(), now()?.getNodes() ?? holder.nodes, now()?.nodesVersion], () => {
      const f = now();
      const nodes = f?.getNodes() ?? holder.nodes;
      const state = { nodes, nodesInitialized: f?.nodesInitialized() ?? false } as NodesStore;
      lazy(state, 'nodeLookup', () => new Map(nodes.flatMap((n) => { const x = f?.getInternalNode(n.id); return x ? [[n.id, x]] : []; })));
      return lazy(state, 'parentLookup', () => {
        const all = new Map<string, NodeLookup>();
        for (const n of state.nodeLookup.values()) if (n.parentId && state.nodeLookup.has(n.parentId)) (all.get(n.parentId) ?? all.set(n.parentId, new Map()).get(n.parentId)!).set(n.id, n);
        return all;
      });
    }, (f, fn) => [f.subscribeNodes(fn)], (f, { nodes }) => { if (nodes) f.setNodes(nodes); }),
    edgesStore: store<EdgesStore>(() => [now(), now()?.getEdges() ?? holder.edges], () => {
      const edges = now()?.getEdges() ?? holder.edges;
      const state = { edges } as EdgesStore;
      lazy(state, 'edgeLookup', () => new Map(edges.map((e) => [e.id, e])));
      return lazy(state, 'connectionLookup', () => {
        const all: EdgesStore['connectionLookup'] = new Map();
        for (const e of edges) {
          const [s, t] = [e.sourceHandle ?? null, e.targetHandle ?? null];
          const c: NodeConnection = { edgeId: e.id, source: e.source, target: e.target, sourceHandle: s, targetHandle: t };
          const add = (node: string, type: HandleType, handle: string | null, key: string) => {
            for (const k of [node, `${node}-${type}`, ...(handle ? [`${node}-${type}-${handle}`] : [])]) (all.get(k) ?? all.set(k, new Map()).get(k)!).set(key, c);
          };
          add(e.source, 'source', s, `${e.target}-${t}--${e.source}-${s}`);
          add(e.target, 'target', t, `${e.source}-${s}--${e.target}-${t}`);
        }
        return all;
      });
    }, (f, fn) => [f.subscribeEdges(fn)], (f, { edges }) => { if (edges) f.setEdges(edges); }),
    selectionStore: store<SelectionStore>(() => [interaction().userSelectionRect], () => ({ userSelectionRect: interaction().userSelectionRect }), (f, fn) => [f.subscribeInteraction(fn)], () => {}),
  };
}
