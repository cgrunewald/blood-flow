/** Draws the edges that the GPU doesn't: every edge without WebGPU, and stepped, dashed or labelled ones with it. */
import { bezierPath, type Ends, type PathResult, type Side, smoothStepPath, straightPath } from './paths';
import type { FlowEdge } from './types';
import type { Exports, Scratch } from './wasm';

const NS = 'http://www.w3.org/2000/svg';
export const SIDES: Side[] = ['left', 'top', 'right', 'bottom'];

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, className = ''): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  if (className) el.setAttribute('class', className);
  return el;
}

export function edgePath(e: Exports, s: Scratch, type: string | undefined, ends: Ends): PathResult {
  if (type === 'straight') return straightPath(e, s, ends);
  if (type === 'step') return smoothStepPath(e, s, { ...ends, borderRadius: 0 });
  if (type === 'smoothstep') return smoothStepPath(e, s, ends);
  return bezierPath(e, s, ends);
}

interface Item { group: SVGGElement; path: SVGPathElement; text?: SVGTextElement; edge?: FlowEdge; key: string }

export class SvgEdges {
  readonly root = svg('svg', 'react-flow__edges');
  private items = new Map<string, Item>();

  /** Shows exactly these edges. `ends` returns null for an edge that can't be drawn. */
  update(e: Exports, s: Scratch, edges: FlowEdge[], ends: (i: number) => Ends | null) {
    const seen = new Set<string>();
    edges.forEach((edge, i) => {
      const at = ends(i);
      if (!at) return;
      seen.add(edge.id);
      let item = this.items.get(edge.id);
      if (!item) {
        item = { group: svg('g'), path: svg('path', 'react-flow__edge-path'), key: '' };
        item.group.dataset.id = edge.id;
        item.group.append(item.path);
        this.root.append(item.group);
        this.items.set(edge.id, item);
      }
      if (item.edge !== edge) this.restyle(item, edge);
      const key = `${edge.type} ${Object.values(at).join()}`;
      if (key === item.key) return;
      item.key = key;
      const [d, x, y] = edgePath(e, s, edge.type, at);
      item.path.setAttribute('d', d);
      item.text?.setAttribute('x', String(x));
      item.text?.setAttribute('y', String(y));
    });
    for (const [id, item] of this.items) {
      if (seen.has(id)) continue;
      item.group.remove();
      this.items.delete(id);
    }
  }

  private restyle(item: Item, edge: FlowEdge) {
    item.edge = edge;
    item.key = '';
    item.group.setAttribute('class', `react-flow__edge ${edge.className ?? ''}${edge.animated ? ' animated' : ''}${edge.selected ? ' selected' : ''}`);
    item.path.removeAttribute('style');
    // React's style objects and `CSSStyleDeclaration` use the same names. Bare numbers are fine for strokes.
    for (const [name, value] of Object.entries(edge.style ?? {})) (item.path.style as any)[name] = String(value);
    item.text?.remove();
    item.text = undefined;
    if (edge.label === undefined) return;
    item.text = svg('text', 'react-flow__edge-text');
    item.text.textContent = String(edge.label);
    item.group.append(item.text);
  }
}
