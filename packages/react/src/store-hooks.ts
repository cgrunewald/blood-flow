/** Hooks that read the stores. `useViewport`, `useNodes` and the like are easier to use and cover most needs. */
import type { ChangeMiddleware, EdgeChange, FlowEdge, FlowNode, NodeChange } from '@grunewaldlabs/blood-flow-core';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFlow, useHolder } from './context';
import { same } from './hooks';
import type { ConnectionStore, EdgesStore, NodesStore, ReactFlowState, ReactFlowStoreApi, SelectionStore, StoreApi, ViewportStore } from './stores';

/** The stores themselves, for reading and writing outside of rendering. */
export const useReactFlowStoreApi = (): ReactFlowStoreApi => useHolder().stores;

function useStore<T, S>(api: StoreApi<T>, select?: (state: T) => S): T | S {
  // Asks `select` once per state, so that it may return a new object each time.
  const get = useMemo(() => {
    let of: { state: T; value: T | S } | undefined;
    return () => { const state = api.getState(); if (of?.state !== state) of = { state, value: select ? select(state) : state }; return of.value; };
  }, [api, select]);
  return useSyncExternalStore(api.subscribe, get, get);
}
export interface UseStore<T> { (): T; <S>(select: (state: T) => S): S }
const reader = <T>(of: (stores: ReactFlowStoreApi) => StoreApi<T>) => ((select?: (state: T) => unknown) => useStore(of(useReactFlowStoreApi()), select)) as UseStore<T>;
/** The options, with their defaults, and React Flow's actions. */
export const useOptionsStore = reader<ReactFlowState>((s) => s.optionsStore);
export const useViewportStore = reader<ViewportStore>((s) => s.viewportStore);
export const useConnectionStore = reader<ConnectionStore>((s) => s.connectionStore);
export const useNodesStore = reader<NodesStore>((s) => s.nodesStore);
export const useEdgesStore = reader<EdgesStore>((s) => s.edgesStore);
export const useSelectionStore = reader<SelectionStore>((s) => s.selectionStore);

/** Wraps a selector so that it returns its previous result for as long as the new one has the same contents. */
export const useShallow = <S, U>(select: (state: S) => U) => useEqualSelector(select, same);
export function useEqualSelector<S, U>(select: (state: S) => U, isEqual: (a: U, b: U) => boolean): (state: S) => U {
  const last = useRef<{ value: U } | null>(null);
  return (state) => {
    const value = select(state);
    if (!last.current || !isEqual(last.current.value, value)) last.current = { value };
    return last.current.value;
  };
}

/** Changes the changes that come from dragging, arrow keys and code before `onNodesChange` hears of them. Wrap `fn` in `useCallback`. */
export function experimental_useOnNodesChangeMiddleware<N extends FlowNode = FlowNode>(fn: ChangeMiddleware<NodeChange<N>>) {
  const flow = useFlow();
  const [key] = useState(() => Symbol());
  useEffect(() => { flow?.nodeMiddleware.set(key, fn as unknown as ChangeMiddleware<NodeChange>); return () => void flow?.nodeMiddleware.delete(key); }, [flow, fn, key]);
}
export function experimental_useOnEdgesChangeMiddleware<E extends FlowEdge = FlowEdge>(fn: ChangeMiddleware<EdgeChange<E>>) {
  const flow = useFlow();
  const [key] = useState(() => Symbol());
  useEffect(() => { flow?.edgeMiddleware.set(key, fn as unknown as ChangeMiddleware<EdgeChange>); return () => void flow?.edgeMiddleware.delete(key); }, [flow, fn, key]);
}
