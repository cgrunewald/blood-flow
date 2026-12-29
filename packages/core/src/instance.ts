/** The object that `useReactFlow` returns: reads the flow, and asks the host for changes through `onNodesChange` and `onEdgesChange`. */
import type { Flow } from './index';
import { isRect, type Rect, sizeOf, touches } from './graph';
import type { Bends, LayoutOptions } from './layout';
import { deferred, type Motion as Move } from './motion';
import type { EdgeChange, FitViewOptions, FlowEdge, FlowNode, InternalNode, NodeChange, NodeConnection, Viewport, XY } from './types';

type Payload<T> = T[] | ((items: T[]) => T[]);
type Patch<T> = Partial<T> | ((item: T) => Partial<T>);
type Ref = { id: string } | Rect;

export interface FlowInstance<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> {
  /** The flow behind this, with the rest of blood-flow's own interface. */
  flow: Flow;
  viewportInitialized: boolean;
  getNodes(): N[];
  getNode(id: string): N | undefined;
  getInternalNode(id: string): InternalNode<N> | undefined;
  getEdges(): E[];
  getEdge(id: string): E | undefined;
  setNodes(nodes: Payload<N>): void;
  setEdges(edges: Payload<E>): void;
  addNodes(nodes: N | N[]): void;
  addEdges(edges: E | E[]): void;
  updateNode(id: string, patch: Patch<N>, options?: { replace: boolean }): void;
  updateNodeData(id: string, patch: Partial<N['data']> | ((node: N) => Partial<N['data']>), options?: { replace: boolean }): void;
  updateEdge(id: string, patch: Patch<E>, options?: { replace: boolean }): void;
  updateEdgeData(id: string, patch: Record<string, any> | ((edge: E) => Record<string, any>), options?: { replace: boolean }): void;
  /** Moves a node into another, or out of all with `null`, without moving it on screen. */
  changeParent(nodeId: string, parentId: string | null): void;
  deleteElements(items: { nodes?: { id: string }[]; edges?: { id: string }[] }): Promise<{ deletedNodes: FlowNode[]; deletedEdges: FlowEdge[] }>;
  toObject(): { nodes: N[]; edges: E[]; viewport: Viewport };
  /** The nodes that touch a node or a box. With `partially` false, only those that lie inside it or around it. */
  getIntersectingNodes(node: Ref, partially?: boolean, nodes?: N[]): N[];
  isNodeIntersecting(node: Ref, area: Rect, partially?: boolean): boolean;
  getNodesBounds(nodes: (string | { id: string })[]): Rect;
  getNodeConnections(of: { nodeId: string; type?: 'source' | 'target'; handleId?: string | null }): NodeConnection[];
  /** Arranges all nodes. */
  layout(options?: LayoutOptions & Move): Promise<Bends>;
  fitView(options?: FitViewOptions): Promise<boolean>;
  fitBounds(bounds: Rect, options?: Move & { padding?: FitViewOptions['padding'] }): Promise<boolean>;
  zoomIn(options?: Move): Promise<boolean>;
  zoomOut(options?: Move): Promise<boolean>;
  zoomTo(zoom: number, options?: Move): Promise<boolean>;
  getZoom(): number;
  getViewport(): Viewport;
  setViewport(viewport: Partial<Viewport>, options?: Move): Promise<boolean>;
  setCenter(x: number, y: number, options?: Move & { zoom?: number }): Promise<boolean>;
  screenToFlowPosition(at: XY, options?: { snapToGrid?: boolean; snapGrid?: [number, number] }): XY;
  flowToScreenPosition(at: XY): XY;
}

/** What turns one list into another. */
function difference<T extends { id: string }>(before: T[], after: T[]) {
  const old = new Map(before.map((x) => [x.id, x]));
  const kept = new Set(after.map((x) => x.id));
  const changes: any[] = [];
  for (const item of after) {
    const was = old.get(item.id);
    if (was !== item) changes.push({ id: item.id, type: was ? 'replace' : 'add', item: { ...item } });
  }
  for (const id of old.keys()) if (!kept.has(id)) changes.push({ id, type: 'remove' });
  return changes;
}

/** Collects the changes of one task and reports them together, so that each sees the ones before it. */
function queue<T extends { id: string }>(read: () => T[], report: (changes: any[]) => void) {
  let waiting: Payload<T>[] = [];
  const flush = () => {
    if (!waiting.length) return;
    const items = waiting;
    waiting = [];
    const before = read();
    const changes = difference(before, items.reduce<T[]>((all, p) => (typeof p === 'function' ? p(all) : p), before));
    if (changes.length) report(changes);
  };
  return { flush, push(p: Payload<T>) { if (waiting.push(p) === 1) queueMicrotask(flush); } };
}

export function createInstance(flow: Flow): FlowInstance {
  const nodes = queue<FlowNode>(() => flow.getNodes(), (changes: NodeChange[]) => { flow.expectNodes(); flow.change({ nodes: changes, edges: [] }); });
  const edges = queue<FlowEdge>(() => flow.getEdges(), (changes: EdgeChange[]) => flow.change({ nodes: [], edges: changes }));
  const patch = <T extends { id: string }>(q: { push(p: Payload<T>): void }, id: string, p: Patch<T>, replace = false) => q.push((all) => all.map((x) => {
    if (x.id !== id) return x;
    const next = typeof p === 'function' ? p(x) : p;
    return replace ? (next as T) : { ...x, ...next };
  }));
  const data = <T extends { id: string; data?: any }>(q: { push(p: Payload<T>): void }, id: string, p: any, replace = false) => patch<T>(q, id, (x) => {
    const next = typeof p === 'function' ? p(x) : p;
    return { data: replace ? next : { ...x.data, ...next } } as Partial<T>;
  });
  const rect = (n: Ref): Rect | undefined => {
    if (isRect(n) && !('id' in n && 'position' in n)) return n;
    const node = n as FlowNode;
    if (!node.position || flow.getNode(node.id) === node) return flow.getRect(node.id);
    // A node as it was given, for example one being dragged in from elsewhere.
    const size = sizeOf(node);
    const [ox, oy] = node.origin ?? flow.options.nodeOrigin ?? [0, 0];
    const parent = node.parentId ? flow.getRect(node.parentId) : undefined;
    return { x: node.position.x - ox * size.width + (parent?.x ?? 0), y: node.position.y - oy * size.height + (parent?.y ?? 0), ...size };
  };
  return {
    flow,
    viewportInitialized: true,
    getNodes: () => flow.getNodes().map((n) => ({ ...n })),
    getNode: (id) => flow.getNode(id),
    getInternalNode: (id) => flow.getInternalNode(id),
    getEdges: () => flow.getEdges().map((e) => ({ ...e })),
    getEdge: (id) => flow.getEdge(id),
    setNodes: nodes.push,
    setEdges: edges.push,
    addNodes: (more) => nodes.push((all) => all.concat(more)),
    addEdges: (more) => edges.push((all) => all.concat(more)),
    updateNode: (id, p, o) => patch(nodes, id, p, o?.replace),
    updateNodeData: (id, p, o) => data(nodes, id, p, o?.replace),
    updateEdge: (id, p, o) => patch(edges, id, p, o?.replace),
    updateEdgeData: (id, p, o) => data(edges, id, p, o?.replace),
    changeParent: (id, parentId) => {
      const at = flow.getRect(id);
      const node = flow.getNode(id);
      const parent = parentId === null ? { x: 0, y: 0 } : flow.getRect(parentId);
      if (!at || !node || !parent || id === parentId) return;
      const [ox, oy] = node.origin ?? flow.options.nodeOrigin ?? [0, 0];
      patch<FlowNode>(nodes, id, { parentId: parentId ?? undefined, position: { x: at.x + ox * at.width - parent.x, y: at.y + oy * at.height - parent.y } });
    },
    deleteElements: (items) => flow.deleteElements(items),
    toObject: () => ({ nodes: flow.getNodes().map((n) => ({ ...n })), edges: flow.getEdges().map((e) => ({ ...e })), viewport: { ...flow.getViewport() } }),
    getIntersectingNodes: (n, partially = true, among) => {
      const area = rect(n);
      if (!area) return [];
      const self = 'id' in n ? n.id : undefined;
      return (among ?? flow.getNodes()).filter((x) => { const r = x.id !== self && rect(x); return r && touches(r, area, partially); });
    },
    isNodeIntersecting: (n, area, partially = true) => { const r = rect(n); return !!r && touches(r, area, partially); },
    getNodesBounds: (list) => flow.getNodesBounds(list.map((n) => (typeof n === 'string' ? n : n.id))),
    getNodeConnections: (of) => flow.getNodeConnections(of),
    layout: (o) => { nodes.flush(); edges.flush(); return flow.layout(o); },
    fitView: async (o) => {
      nodes.flush();
      const waiting = (flow.fitResolver ??= deferred<boolean>());
      await flow.settled();
      const ok = flow.fitView(o) && await flow.arrived;
      if (flow.fitResolver === waiting) flow.fitResolver = null;
      waiting.resolve(ok);
      return ok;
    },
    fitBounds: (b, o) => flow.fitBounds(b, o),
    zoomIn: (o) => flow.zoomIn(o),
    zoomOut: (o) => flow.zoomOut(o),
    zoomTo: (z, o) => flow.zoomTo(z, o),
    getZoom: () => flow.getViewport().zoom,
    getViewport: () => ({ ...flow.getViewport() }),
    setViewport: (v, o) => flow.setViewport({ ...flow.getViewport(), ...v }, o),
    setCenter: (x, y, o) => flow.setCenter(x, y, o),
    screenToFlowPosition: (at, o = {}) => {
      const p = flow.screenToFlowPosition(at);
      const [gx, gy] = o.snapGrid ?? flow.options.snapGrid ?? [15, 15];
      return o.snapToGrid ?? flow.options.snapToGrid ? { x: gx * Math.round(p.x / gx), y: gy * Math.round(p.y / gy) } : p;
    },
    flowToScreenPosition: (at) => flow.flowToScreenPosition(at),
  };
}
