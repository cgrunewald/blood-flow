import type { Flow, Mounted } from './index';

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
  container.addEventListener('click', click);
  container.addEventListener('keydown', keydown);
  update();
  return () => {
    stop();
    container.removeEventListener('click', click);
    container.removeEventListener('keydown', keydown);
    for (const id of [...shown.keys()]) drop(id);
  };
}

export function nodeClass(flow: Flow, { node }: Mounted) {
  const draggable = flow.isDraggable(node);
  return ['react-flow__node', `react-flow__node-${node.type ?? 'default'}`, draggable && 'nopan draggable', node.className,
    node.selected && 'selected', flow.isSelectable(node) && 'selectable', node.dragging && 'dragging'].filter(Boolean).join(' ');
}

/** Creates a handle to put inside a node's element. */
export function createHandle(o: { type: 'source' | 'target'; position: 'left' | 'top' | 'right' | 'bottom'; id?: string; className?: string }): HTMLElement {
  const el = document.createElement('div');
  el.className = `react-flow__handle react-flow__handle-${o.position} nodrag nopan ${o.type} connectable connectablestart connectableend ${o.className ?? ''}`;
  el.dataset.handlepos = o.position;
  if (o.id) el.dataset.handleid = o.id;
  return el;
}
