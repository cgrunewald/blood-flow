import { Flow, type FlowInstance, type InternalNode, type Viewport } from '@grunewaldlabs/blood-flow-core';
import type { FlowEdge, FlowNode, FlowOptions } from '@grunewaldlabs/blood-flow-core';
import type { ReactFlowProviderProps } from './index';
import { createStores, type ReactFlowStoreApi } from './stores';
import { createContext, useContext, useSyncExternalStore } from 'react';

export const NOTHING: never[] = [];
export const ORIGIN: Viewport = { x: 0, y: 0, zoom: 1 };
export const none = () => () => {};

/** Holds a flow for the components around it. The flow arrives once the core has loaded. */
export class Holder {
  flow: Flow | null = null;
  private listeners = new Set<() => void>();
  private waiting: ((flow: Flow) => void)[] = [];
  readonly instance = createDeferred(this);
  /** What `initial` says about the flow's options. */
  readonly options: Partial<FlowOptions>;
  constructor(readonly initial: ReactFlowProviderProps = {}) {
    const { fitView, nodeOrigin, nodeExtent, zIndexMode, initialWidth: width, initialHeight: height, initialFitViewOptions: fitViewOptions, initialMinZoom: minZoom, initialMaxZoom: maxZoom } = initial;
    this.options = Object.fromEntries(Object.entries({ fitView, nodeOrigin, nodeExtent, zIndexMode, width, height, fitViewOptions, minZoom, maxZoom }).filter(([, v]) => v !== undefined));
    this.nodes = initial.initialNodes ?? initial.defaultNodes ?? NOTHING;
    this.edges = initial.initialEdges ?? initial.defaultEdges ?? NOTHING;
  }
  /** What there is before the flow. */
  readonly nodes: FlowNode[];
  readonly edges: FlowEdge[];
  /** Whether the flow keeps its own nodes and edges. */
  keeps = { nodes: false, edges: false };
  private made?: ReactFlowStoreApi;
  get stores() { return (this.made ??= createStores(this)); }

  get = () => this.flow;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => void this.listeners.delete(fn); };
  set(flow: Flow | null) {
    this.flow = flow;
    for (const fn of this.listeners) fn();
  }
  /** Runs what was asked for before there was a flow. */
  start(flow: Flow) { for (const fn of this.waiting.splice(0)) fn(flow); }
  whenReady<T>(fn: (flow: Flow) => T | Promise<T>): Promise<T> {
    return new Promise((done) => this.waiting.push((flow) => done(fn(flow))));
  }
}

/** What questions are answered with while there is no flow yet. Everything else waits for it. */
const early = (holder: Holder): Partial<Record<keyof FlowInstance, (...args: any[]) => unknown>> => ({
  getNodes: () => holder.nodes.map((n) => ({ ...n })), getEdges: () => holder.edges.map((e) => ({ ...e })), getNode: (id) => holder.nodes.find((n) => n.id === id), getEdge: (id) => holder.edges.find((e) => e.id === id), getInternalNode: () => undefined as InternalNode | undefined,
  getNodeConnections: () => [], getIntersectingNodes: () => [], isNodeIntersecting: () => false, getNodesBounds: () => ({ x: 0, y: 0, width: 0, height: 0 }),
  getViewport: () => ({ ...ORIGIN }), getZoom: () => 1, toObject: () => ({ nodes: [...holder.nodes], edges: [...holder.edges], viewport: { ...ORIGIN } }),
  screenToFlowPosition: (at) => at, flowToScreenPosition: (at) => at,
});

/** The instance that `useReactFlow` returns: always the same object, also before the flow is there and after it is replaced. */
function createDeferred(holder: Holder): FlowInstance {
  const made: Record<string, unknown> = {};
  const before = early(holder);
  return new Proxy({} as FlowInstance, {
    get(_, key: string) {
      if (key === 'flow') return holder.flow;
      if (key === 'viewportInitialized') return !!holder.flow;
      if (key === 'then' || typeof key === 'symbol') return undefined;
      return (made[key] ??= (...args: unknown[]) => {
        const call = (flow: Flow) => (flow.instance as any)[key](...args);
        const answer = before[key as keyof FlowInstance];
        if (holder.flow && (!isStill(holder.flow) || key in holder.flow.instance)) return call(holder.flow);
        return answer ? answer(...args) : holder.whenReady(call);
      });
    },
  });
}

/** `inside` is true below a flow, where another flow needs a holder of its own. */
export const HolderContext = createContext<{ holder: Holder; inside: boolean } | null>(null);
export const NodeContext = createContext<{ id: string; connectable: boolean } | null>(null);

export function useHolder(): Holder {
  const context = useContext(HolderContext);
  if (!context) throw new Error('blood-flow: this hook needs a <BloodFlow> or a <ReactFlowProvider> around the component.');
  return context.holder;
}
/** Whether this only stands in for a flow while a server draws. It has no elements. */
export const isStill = (flow: Flow | null) => !!(flow as { still?: boolean } | null)?.still;
/** The flow around this component, or `null` until it has loaded. */
export function useFlow(): Flow | null {
  const holder = useContext(HolderContext)?.holder;
  return useSyncExternalStore(holder?.subscribe ?? none, holder?.get ?? (() => null), () => (holder && isStill(holder.flow) ? holder.flow : null));
}
/** The nodes and edges that a provider was given, for as long as there is no flow. */
export function useBefore() { const holder = useContext(HolderContext)?.holder; return { nodes: holder?.nodes ?? NOTHING, edges: holder?.edges ?? NOTHING }; }
export const useNodeId = () => useContext(NodeContext)?.id ?? null;
