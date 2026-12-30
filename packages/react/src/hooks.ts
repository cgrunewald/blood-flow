import { type ConnectionState, type FlowEdge, type FlowInstance, type FlowNode, isTyping, type InternalNode, type KeyCode, Keys, type NodeConnection, type NodeChangeset, type EdgeChangeset, type Selection, type Viewport } from '@grunewaldlabs/blood-flow-core';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { IDLE } from './stores';
import { none, NOTHING, ORIGIN, useBefore, useFlow, useHolder, useNodeId } from './context';

export const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if ((a instanceof Map && b instanceof Map) || (a instanceof Set && b instanceof Set)) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a.entries()) if (!b.has(k) || (b instanceof Map && !Object.is(v, b.get(k)))) return false;
    return true;
  }
  const [ka, kb] = [Object.keys(a), Object.keys(b)];
  return ka.length === kb.length && ka.every((k) => Object.is((a as any)[k], (b as any)[k]));
};
/** Reads something, and keeps the previous result for as long as the new one has the same contents. */
function useStable<T>(subscribe: ((fn: () => void) => () => void) | undefined, read: () => T, equal: (a: T, b: T) => boolean = same): T {
  const last = useRef<{ value: T } | null>(null);
  const get = () => {
    const value = read();
    if (last.current && equal(last.current.value, value)) return last.current.value;
    last.current = { value };
    return value;
  };
  return useSyncExternalStore(subscribe ?? none, get, get);
}

/** Reads and changes the flow from any component below `<BloodFlow>` or `<ReactFlowProvider>`. Always the same object. */
export const useReactFlow = <N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge>() => useHolder().instance as unknown as FlowInstance<N, E>;

/**
 * The viewport, or what `select` makes of it. With `select` the component renders again only when the result changes:
 * `useViewport((v) => v.zoom < 0.4)`.
 */
export function useViewport(): Viewport;
export function useViewport<T>(select: (viewport: Viewport) => T): T;
export function useViewport<T>(select?: (viewport: Viewport) => T): T | Viewport {
  const flow = useFlow();
  return useStable<T | Viewport>(flow?.subscribeViewport, () => { const v = flow?.getViewport() ?? ORIGIN; return select ? select(v) : v; });
}

export interface NoConnection { inProgress: false; isValid: null; from: null; fromHandle: null; fromPosition: null; fromNode: null; to: null; toHandle: null; toPosition: null; toNode: null; pointer: null }
/** The connection being made, with `inProgress` saying whether there is one, or what `select` makes of it. */
export function useConnection(): ConnectionState | NoConnection;
export function useConnection<T>(select: (connection: ConnectionState | NoConnection) => T): T;
export function useConnection<T>(select?: (connection: ConnectionState | NoConnection) => T) {
  const flow = useFlow();
  return useStable<unknown>(flow?.subscribeConnection, () => { const c = flow?.getConnection() ?? IDLE; return select ? select(c) : c; });
}

export function useNodes<N extends FlowNode = FlowNode>(): N[] {
  const flow = useFlow();
  const { nodes } = useBefore();
  return useSyncExternalStore(flow?.subscribeNodes ?? none, () => flow?.getNodes() ?? nodes, () => flow?.getNodes() ?? nodes) as N[];
}
export function useEdges<E extends FlowEdge = FlowEdge>(): E[] {
  const flow = useFlow();
  const { edges } = useBefore();
  return useSyncExternalStore(flow?.subscribeEdges ?? none, () => flow?.getEdges() ?? edges, () => flow?.getEdges() ?? edges) as E[];
}
export function useNode<N extends FlowNode = FlowNode>(id: string): N | undefined {
  const flow = useFlow();
  return useSyncExternalStore(flow?.subscribeNodes ?? none, () => flow?.getNode(id), () => flow?.getNode(id)) as N | undefined;
}
export function useEdge<E extends FlowEdge = FlowEdge>(id: string): E | undefined {
  const flow = useFlow();
  return useSyncExternalStore(flow?.subscribeEdges ?? none, () => flow?.getEdge(id), () => flow?.getEdge(id)) as E | undefined;
}
/** A node with its absolute position, size and handles. */
export function useInternalNode<N extends FlowNode = FlowNode>(id: string): InternalNode<N> | undefined {
  const flow = useFlow();
  return useSyncExternalStore(flow?.subscribeNodes ?? none, () => flow?.getInternalNode(id), () => flow?.getInternalNode(id)) as InternalNode<N> | undefined;
}
export function useInternalNodes<N extends FlowNode = FlowNode>(ids: readonly string[]): InternalNode<N>[] {
  const flow = useFlow();
  return useStable(flow?.subscribeNodes, () => ids.flatMap((id) => flow?.getInternalNode(id) ?? [])) as InternalNode<N>[];
}

type Data = { id: string; type?: string; data?: any };
const sameData = (a: Data[], b: Data[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.type === b[i].type && x.data === b[i].data);
const dataOf = (ids: string | string[], get: (id: string) => Data | undefined) => [ids].flat().flatMap((id) => { const x = get(id); return x ? [{ id, type: x.type, data: x.data }] : []; });
/** The data of some nodes. Renders again when that changes, but not when they move. */
export function useNodesData<N extends FlowNode = FlowNode>(id: string): Pick<N, 'id' | 'type' | 'data'> | null;
export function useNodesData<N extends FlowNode = FlowNode>(ids: string[]): Pick<N, 'id' | 'type' | 'data'>[];
export function useNodesData(ids: string | string[]): any {
  const flow = useFlow();
  const all = useStable(flow?.subscribeNodes, () => dataOf(ids, (id) => flow?.getNode(id)), sameData);
  return typeof ids === 'string' ? all[0] ?? null : all;
}
export function useEdgesData<E extends FlowEdge = FlowEdge>(id: string): Pick<E, 'id' | 'type' | 'data'> | null;
export function useEdgesData<E extends FlowEdge = FlowEdge>(ids: string[]): Pick<E, 'id' | 'type' | 'data'>[];
export function useEdgesData(ids: string | string[]): any {
  const flow = useFlow();
  const all = useStable(flow?.subscribeEdges, () => dataOf(ids, (id) => flow?.getEdge(id)), sameData);
  return typeof ids === 'string' ? all[0] ?? null : all;
}

export interface UseNodeConnectionsParams {
  id?: string;
  handleType?: 'source' | 'target';
  handleId?: string;
  onConnect?: (connections: NodeConnection[]) => void;
  onDisconnect?: (connections: NodeConnection[]) => void;
}
/** The connections of a node, by default the one around this component. */
export function useNodeConnections({ id, handleType, handleId, onConnect, onDisconnect }: UseNodeConnectionsParams = {}): NodeConnection[] {
  const flow = useFlow();
  const own = useNodeId();
  const nodeId = id ?? own;
  if (!nodeId) throw new Error('blood-flow: useNodeConnections needs an id outside of a node.');
  const now = useStable(flow?.subscribeEdges, () => flow?.getNodeConnections({ nodeId, type: handleType, handleId }) ?? (NOTHING as NodeConnection[]));
  const before = useRef<NodeConnection[] | null>(null);
  useEffect(() => {
    const was = before.current;
    before.current = now;
    if (!was || was === now) return;
    const gone = was.filter((c) => !now.includes(c));
    const come = now.filter((c) => !was.includes(c));
    if (gone.length) onDisconnect?.(gone);
    if (come.length) onConnect?.(come);
  }, [now, onConnect, onDisconnect]);
  return now;
}

/** Whether every node has been measured. False while there are none. */
export function useNodesInitialized(options?: { includeHiddenNodes?: boolean }): boolean {
  const flow = useFlow();
  return useSyncExternalStore(flow?.subscribeNodes ?? none, () => flow?.nodesInitialized(options) ?? false, () => flow?.nodesInitialized(options) ?? false);
}

/** Calls `onChange` with the selected nodes and edges whenever they change. Wrap it in `useCallback`. */
export function useOnSelectionChange({ onChange }: { onChange: (selection: Selection) => void }) {
  const flow = useFlow();
  useEffect(() => flow?.subscribeSelection(onChange), [flow, onChange]);
}
export function useOnViewportChange({ onStart, onChange, onEnd }: { onStart?: (v: Viewport) => void; onChange?: (v: Viewport) => void; onEnd?: (v: Viewport) => void }) {
  const flow = useFlow();
  useEffect(() => flow?.subscribeMove({ onStart, onChange, onEnd }), [flow, onStart, onChange, onEnd]);
}

/** Measures nodes again after their handles have changed without the node changing size. */
export function useUpdateNodeInternals(): (ids: string | string[]) => void {
  const holder = useHolder();
  return useCallback((ids) => { requestAnimationFrame(() => holder.flow?.updateNodeInternals([ids].flat())); }, [holder]);
}

/** Whether a key is down, a combination such as `Control+s`, or any of a list. */
export function useKeyPress(code: KeyCode | null = null, { target, actInsideInputWithModifier = true, preventDefault = true }: {
  target?: Window | Document | HTMLElement | ShadowRoot | null; actInsideInputWithModifier?: boolean; preventDefault?: boolean;
} = {}): boolean {
  const [pressed, setPressed] = useState(false);
  const wanted = JSON.stringify(code);
  useEffect(() => {
    if (code === null) return;
    const keys = new Keys();
    const on: EventTarget = target ?? document;
    const down = (e: Event) => {
      const ev = e as KeyboardEvent;
      const modified = ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey;
      if (isTyping(ev.composedPath()[0] ?? null) && !(modified && actInsideInputWithModifier)) return;
      keys.press(ev);
      if (!keys.match(code)) return;
      const button = /^(BUTTON|A)$/.test((ev.composedPath()[0] as Element | undefined)?.nodeName ?? '');
      if (preventDefault && (modified || !button)) ev.preventDefault();
      setPressed(true);
    };
    const up = (e: Event) => { const was = keys.match(code); keys.release(e as KeyboardEvent); if (was || !keys.match(code)) setPressed(false); };
    const clear = () => { keys.clear(); setPressed(false); };
    on.addEventListener('keydown', down);
    on.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    window.addEventListener('contextmenu', clear);
    return () => {
      on.removeEventListener('keydown', down);
      on.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      window.removeEventListener('contextmenu', clear);
    };
    // The code by its contents, since it is often a new array each time.
  }, [wanted, target, actInsideInputWithModifier, preventDefault]);
  return pressed;
}

export function useNodesState<N extends FlowNode>(initial: N[]) {
  const [nodes, setNodes] = useState(initial);
  const onNodesChange = useCallback((changes: Pick<NodeChangeset, 'applyTo'>) => setNodes((ns) => changes.applyTo(ns)), []);
  return [nodes, setNodes, onNodesChange] as const;
}
export function useEdgesState<E extends FlowEdge>(initial: E[]) {
  const [edges, setEdges] = useState(initial);
  const onEdgesChange = useCallback((changes: Pick<EdgeChangeset, 'applyTo'>) => setEdges((es) => changes.applyTo(es)), []);
  return [edges, setEdges, onEdgesChange] as const;
}
