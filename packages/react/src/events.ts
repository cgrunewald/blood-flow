/** Gives handlers React's events, although the flow listens for the browser's own. */
import type { Flow, FlowEdge, FlowNode, FlowOptions, HandleType } from '@grunewaldlabs/blood-flow-core';
import type { MouseEvent, PointerEvent, SyntheticEvent, WheelEvent } from 'react';

type OnNode = (event: MouseEvent, node: FlowNode) => void;
type OnEdge = (event: MouseEvent, edge: FlowEdge) => void;
type OnPane = (event: MouseEvent) => void;
/** The handlers that React Flow calls with React's events. The others get the browser's, as they do there. */
export interface ReactHandlers {
  onNodeClick?: OnNode; onNodeDoubleClick?: OnNode; onNodeMouseEnter?: OnNode; onNodeMouseMove?: OnNode; onNodeMouseLeave?: OnNode; onNodeContextMenu?: OnNode;
  onEdgeClick?: OnEdge; onEdgeDoubleClick?: OnEdge; onEdgeMouseEnter?: OnEdge; onEdgeMouseMove?: OnEdge; onEdgeMouseLeave?: OnEdge; onEdgeContextMenu?: OnEdge;
  onPaneClick?: OnPane; onPaneContextMenu?: OnPane; onPaneMouseEnter?: OnPane; onPaneMouseMove?: OnPane; onPaneMouseLeave?: OnPane;
  onPaneScroll?: (event: WheelEvent) => void;
  onSelectionContextMenu?: (event: MouseEvent, nodes: FlowNode[]) => void;
  onSelectionStart?: (event: PointerEvent) => void;
  onSelectionEnd?: (event: PointerEvent) => void;
  onReconnectStart?: (event: MouseEvent, edge: FlowEdge, handleType: HandleType) => void;
}
const NAMES = /^on((Node|Edge)(Click|DoubleClick|MouseEnter|MouseMove|MouseLeave|ContextMenu)|Pane(Click|ContextMenu|MouseEnter|MouseMove|MouseLeave|Scroll)|Selection(ContextMenu|Start|End)|ReconnectStart)$/;

/** React's own events for those of the browser that came through React. */
const seen = new WeakMap<Event, SyntheticEvent>();
export const remember = <E extends Event>(ev: SyntheticEvent<Element, E>): E => { seen.set(ev.nativeEvent, ev); return ev.nativeEvent; };

/** An event as React would give it. Stopping it also stops the one that React is passing on, if there is one. */
export function asReact<E extends SyntheticEvent>(native: Event, current: () => Element | null, type = native.type): E {
  const real = seen.get(native);
  const source: any = real ?? native;
  let stopped = false;
  const own: Record<string, unknown> = {
    nativeEvent: native, type, persist: () => {}, isPersistent: () => true,
    isDefaultPrevented: () => native.defaultPrevented,
    isPropagationStopped: () => stopped || !!real?.isPropagationStopped(),
    stopPropagation: () => { stopped = true; source.stopPropagation(); },
  };
  return new Proxy(source, {
    has: (_, key) => key in own || key === 'currentTarget' || key in source,
    get: (_, key) => {
      if (key === 'currentTarget') return current();
      if (typeof key === 'string' && Object.hasOwn(own, key)) return own[key];
      const value = source[key];
      return typeof value === 'function' ? value.bind(source) : value;
    },
  });
}

const TYPES: Record<string, string> = { MouseEnter: 'mouseenter', MouseMove: 'mousemove', MouseLeave: 'mouseleave' };
const named = (root: Element, id: string) => root.querySelector(`[data-id="${CSS.escape(id)}"]`);

/** Handlers for the flow that call the app's with React's events. They stay the same when the app passes new ones. */
export function createHandlers(flow: () => Flow | null, given: () => ReactHandlers) {
  const made: Record<string, (native: Event, ...rest: any[]) => void> = {};
  const make = (name: string) => {
    const type = TYPES[/Mouse(Enter|Move|Leave)$/.exec(name)?.[0] ?? ''];
    return (native: Event, ...rest: any[]) => {
      const current = () => {
        const f = flow();
        if (!f) return null;
        if (name.startsWith('onNode')) return named(f.nodesEl, rest[0].id);
        // An edge on the GPU has no element: what was hit is the pane.
        if (name.startsWith('onEdge') || name.startsWith('onReconnect')) return named(f.ownEdgesEl, rest[0].id) ?? named(f.svgEdges.root, rest[0].id) ?? f.pane;
        return name === 'onSelectionContextMenu' ? (native.target as Element) : f.pane;
      };
      (given() as any)[name]?.(asReact(native, current, type), ...rest);
    };
  };
  return (props: Record<string, unknown>): Partial<FlowOptions> =>
    Object.fromEntries(Object.keys(props).filter((name) => props[name] && NAMES.test(name)).map((name) => [name, (made[name] ??= make(name))]));
}

/** What resizing reports: an event of d3's, as in React Flow, with the browser's as `sourceEvent`. Places are in pixels from the corner of the node. */
export interface ResizeDragEvent {
  type: 'start' | 'drag' | 'end';
  sourceEvent: globalThis.PointerEvent;
  target: Element | null;
  subject: { x: number; y: number };
  x: number;
  y: number;
  dx: number;
  dy: number;
  identifier: string | number;
  active: number;
}
/** Turns the pointer events of one resizing after another into d3's. */
export function createDragEvents(control: () => HTMLElement | null) {
  let was = { x: 0, y: 0 };
  let subject = was;
  let last: ResizeDragEvent | undefined;
  return (type: ResizeDragEvent['type'], ev: globalThis.PointerEvent): ResizeDragEvent => {
    // Two handlers can hear of one movement.
    if (last?.sourceEvent === ev && last.type === type) return last;
    const node = control()?.parentElement;
    const r = node?.getBoundingClientRect();
    const at = { x: ev.clientX - (r?.left ?? 0) - (node?.clientLeft ?? 0), y: ev.clientY - (r?.top ?? 0) - (node?.clientTop ?? 0) };
    if (type === 'start') was = subject = at;
    last = { type, sourceEvent: ev, target: control(), subject, ...at, dx: at.x - was.x, dy: at.y - was.y, identifier: ev.pointerType === 'touch' ? ev.pointerId : 'mouse', active: type === 'drag' ? 1 : 0 };
    was = at;
    return last;
  };
}
