import type { DrawnEdge, Flow, Mounted } from './index';
import type { ResizeOptions } from './input';
import { anchorAt, domAttributes, edgeAttributes, setAttributes, svg } from './svg';

/**
 * Shows nodes without a framework. `render` fills the element when a node appears and again when the
 * node object changes. It may return a function that cleans up when the node leaves the screen.
 */
export function renderNodes(flow: Flow, render: (el: HTMLElement, node: Mounted) => void | (() => void)): () => void {
  const shown = new Map<string, { el: HTMLElement; item: Mounted; clean: void | (() => void) }>();
  const drop = (id: string) => {
    const s = shown.get(id)!;
    s.clean?.();
    flow.attach(id, null);
    s.el.remove();
    shown.delete(id);
  };
  const update = () => {
    const next = new Set(flow.getMounted().map((m) => m.node.id));
    for (const id of shown.keys()) if (!next.has(id)) drop(id);
    for (const item of flow.getMounted()) {
      const { node } = item;
      const known = shown.get(node.id);
      if (known?.item === item) continue;
      const el = known?.el ?? document.createElement('div');
      el.className = nodeClass(flow, item);
      el.dataset.id = node.id;
      el.dataset.testid = `rf__node-${node.id}`;
      if (known?.item.node !== node && (node.domAttributes || known?.item.node.domAttributes)) setAttributes(el, domAttributes(node.domAttributes));
      if (node.width !== undefined) el.style.width = `${node.width}px`;
      if (node.height !== undefined) el.style.height = `${node.height}px`;
      if (known?.item.node === node) {
        known.item = item;
        continue;
      }
      known?.clean?.();
      const clean = render(el, item);
      shown.set(node.id, { el, item, clean });
      if (known) continue;
      flow.nodesEl.append(el);
      flow.attach(node.id, el);
    }
  };
  const stop = flow.subscribeMounted(update);
  const { container } = flow;
  const click = (ev: MouseEvent) => flow.click(ev);
  const keydown = (ev: KeyboardEvent) => flow.keydown(ev);
  const doubleClick = (ev: MouseEvent) => flow.doubleClick(ev);
  const contextMenu = (ev: MouseEvent) => flow.contextMenu(ev);
  container.addEventListener('dblclick', doubleClick);
  container.addEventListener('contextmenu', contextMenu);
  container.addEventListener('click', click);
  container.addEventListener('keydown', keydown);
  update();
  return () => {
    stop();
    container.removeEventListener('click', click);
    container.removeEventListener('dblclick', doubleClick);
    container.removeEventListener('contextmenu', contextMenu);
    container.removeEventListener('keydown', keydown);
    for (const id of [...shown.keys()]) drop(id);
  };
}

/**
 * Draws the edges whose type is in the flow's `ownEdgeTypes`. `render` fills an SVG group, when the edge appears and
 * whenever it changes; `getBezierPath` and the like help with that. It may return a function that cleans up.
 */
export function renderEdges(flow: Flow, render: (g: SVGGElement, edge: DrawnEdge) => void | (() => void)): () => void {
  const shown = new Map<string, { root: SVGElement; group: SVGGElement; inner: SVGGElement; item?: DrawnEdge; clean?: void | (() => void) }>();
  const drop = (id: string) => {
    const s = shown.get(id)!;
    s.clean?.();
    s.root.remove();
    shown.delete(id);
  };
  const update = () => {
    const drawn = flow.getDrawnEdges();
    const next = new Set(drawn.map((d) => d.edge.id));
    for (const id of shown.keys()) if (!next.has(id)) drop(id);
    for (const item of drawn) {
      const { edge } = item;
      let s = shown.get(edge.id);
      if (s?.item === item) continue;
      if (!s) {
        s = { root: svg('svg'), group: svg('g') as SVGGElement, inner: svg('g') as SVGGElement };
        s.root.append(s.group);
        flow.ownEdgesEl.append(s.root);
        shown.set(edge.id, s);
      }
      s.clean?.();
      s.item = item;
      s.root.style.zIndex = String(item.z);
      setAttributes(s.group, edgeAttributes(edge, flow.rules));
      s.inner.replaceChildren();
      s.group.replaceChildren(s.inner);
      s.clean = item.reconnecting ? undefined : render(s.inner, item);
      const ends = flow.rules.reconnectable(edge);
      for (const end of ['source', 'target'] as const) {
        if (!ends || (ends !== true && ends !== end)) continue;
        const c = svg('circle', `react-flow__edgeupdater react-flow__edgeupdater-${end}`);
        const at = anchorAt(item, end, flow.rules.radius);
        setAttributes(c, { cx: String(at.x), cy: String(at.y), r: String(flow.rules.radius) });
        s.group.append(c);
      }
    }
  };
  const stop = flow.subscribeDrawnEdges(update);
  update();
  return () => {
    stop();
    for (const id of [...shown.keys()]) drop(id);
  };
}

export const RESIZE_LINES = ['top', 'right', 'bottom', 'left'] as const;
export const RESIZE_CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
/** Puts lines and corners on a node's element that resize the node. Returns a function that takes them away. */
export function createResizer(flow: Flow, node: HTMLElement, options: Omit<ResizeOptions, 'position'> = {}): () => void {
  const all = [...RESIZE_LINES, ...RESIZE_CORNERS].map((position) => {
    const el = document.createElement('div');
    const line = !position.includes('-');
    el.className = `react-flow__resize-control nodrag ${position.replace('-', ' ')} ${line ? 'line' : 'handle'}`;
    flow.resizers.set(el, { ...options, position });
    return { el, line };
  });
  const scale = () => { for (const { el, line } of all) if (!line) el.style.scale = String(Math.max(1 / flow.getViewport().zoom, 1)); };
  const stop = flow.subscribeViewport(scale);
  scale();
  node.append(...all.map((c) => c.el));
  return () => { stop(); for (const { el } of all) el.remove(); };
}

/** The classes of a node. `type` is another than its own where that is unknown. */
export function nodeClass(flow: Flow, { node, parent }: Mounted, type = node.type ?? 'default') {
  const draggable = flow.isDraggable(node);
  return ['react-flow__node', `react-flow__node-${type}`, draggable && `${flow.options.noPanClassName ?? 'nopan'} draggable`, node.className,
    node.selected && 'selected', parent && 'parent', flow.isSelectable(node) && 'selectable', node.dragging && 'dragging'].filter(Boolean).join(' ');
}

/** Creates a handle to put inside a node's element. */
export function createHandle(o: { type: 'source' | 'target'; position: 'left' | 'top' | 'right' | 'bottom'; id?: string; className?: string }): HTMLElement {
  const el = document.createElement('div');
  el.className = `react-flow__handle react-flow__handle-${o.position} nodrag nopan ${o.type} connectable connectablestart connectableend connectionindicator ${o.className ?? ''}`;
  el.dataset.handlepos = o.position;
  if (o.id) el.dataset.handleid = o.id;
  return el;
}
