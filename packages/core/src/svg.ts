/** Draws the edges that the GPU doesn't: every edge without WebGPU, and stepped, dashed or labelled ones with it. */
import { bezierPath, type Ends, type PathResult, type Side, smoothStepPath, straightPath } from './paths';
import type { EdgeMarker, FlowEdge } from './types';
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

export const MARKER_COLOR = '#b1b1b7';
let flows = 0;

/** Applies a React style object. It uses the names of `CSSStyleDeclaration`; bare numbers are pixels where that matters. */
function dress(el: SVGElement, style: Record<string, any> = {}) {
  for (const [name, value] of Object.entries(style)) (el.style as any)[name] = typeof value === 'number' && PIXELS.has(name) ? `${value}px` : String(value);
}
const PIXELS = new Set(['fontSize', 'letterSpacing', 'wordSpacing']);

interface Item { svg: SVGSVGElement; group: SVGGElement; path: SVGPathElement; hit: SVGPathElement; label?: { el: SVGGElement; width: number; height: number }; edge?: FlowEdge; key: string }

export class SvgEdges {
  /** Each edge has its own svg element, so that it can be stacked between nodes. */
  readonly root = Object.assign(document.createElement('div'), { className: 'react-flow__edges' });
  private items = new Map<string, Item>();
  private markers = new Map<string, SVGMarkerElement>();
  private defs = svg('defs');
  private flow = ++flows;
  markerColor = MARKER_COLOR;

  constructor() {
    const holder = svg('svg', 'react-flow__marker');
    holder.setAttribute('aria-hidden', 'true');
    holder.append(this.defs);
    this.root.append(holder);
  }

  get empty() { return this.items.size === 0; }

  /** Shows exactly these edges. `ends` returns null for an edge that can't be drawn. */
  update(e: Exports, s: Scratch, edges: FlowEdge[], ends: (i: number) => (Ends & { z: number }) | null) {
    const seen = new Set<string>();
    edges.forEach((edge, i) => {
      const at = ends(i);
      if (!at) return;
      seen.add(edge.id);
      let item = this.items.get(edge.id);
      if (!item) {
        item = { svg: svg('svg'), group: svg('g'), path: svg('path', 'react-flow__edge-path'), hit: svg('path', 'react-flow__edge-interaction'), key: '' };
        item.group.dataset.id = edge.id;
        item.group.append(item.path, item.hit);
        item.svg.append(item.group);
        this.root.append(item.svg);
        this.items.set(edge.id, item);
      }
      if (item.edge !== edge) this.restyle(item, edge);
      const key = `${edge.type} ${Object.values(at).join()}`;
      if (key === item.key) return;
      item.key = key;
      const [d, x, y] = edgePath(e, s, edge.type, at);
      item.svg.style.zIndex = String(at.z);
      item.path.setAttribute('d', d);
      item.hit.setAttribute('d', d);
      const l = item.label;
      l?.el.setAttribute('transform', `translate(${x - l.width / 2} ${y - l.height / 2})`);
    });
    for (const [id, item] of this.items) {
      if (seen.has(id)) continue;
      item.svg.remove();
      this.items.delete(id);
    }
  }

  /** Returns a reference to the marker, making it first if this flow has none like it. */
  private marker(m: EdgeMarker | string): string {
    if (typeof m === 'string') return `url('#${m}')`;
    const color = m.color ?? this.markerColor;
    const key = JSON.stringify([m.type, color, m.width, m.height, m.markerUnits, m.orient, m.strokeWidth]);
    let el = this.markers.get(key);
    if (!el) {
      el = svg('marker', 'react-flow__arrowhead');
      el.id = `blood-flow-${this.flow}-${this.markers.size}`;
      const attributes = { markerWidth: m.width ?? 12.5, markerHeight: m.height ?? 12.5, viewBox: '-10 -10 20 20', markerUnits: m.markerUnits ?? 'strokeWidth', orient: m.orient ?? 'auto-start-reverse', refX: 0, refY: 0 };
      for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
      const line = svg('polyline', m.type);
      const closed = m.type === 'arrowclosed';
      for (const [name, value] of Object.entries({ 'stroke-linecap': 'round', 'stroke-linejoin': 'round', points: `-5,-4 0,0 -5,4${closed ? ' -5,-4' : ''}` })) line.setAttribute(name, value);
      Object.assign(line.style, { stroke: color, fill: closed ? color : 'none', strokeWidth: String(m.strokeWidth ?? 1) });
      el.append(line);
      this.defs.append(el);
      this.markers.set(key, el);
    }
    return `url('#${el.id}')`;
  }

  private restyle(item: Item, edge: FlowEdge) {
    item.edge = edge;
    item.key = '';
    item.group.setAttribute('class', `react-flow__edge ${edge.className ?? ''}${edge.animated ? ' animated' : ''}${edge.selected ? ' selected' : ''}${edge.selectable === false ? '' : ' selectable'}`);
    item.path.removeAttribute('style');
    dress(item.path, edge.style);
    for (const name of ['markerStart', 'markerEnd'] as const) {
      const attribute = name === 'markerStart' ? 'marker-start' : 'marker-end';
      if (edge[name]) item.path.setAttribute(attribute, this.marker(edge[name]));
      else item.path.removeAttribute(attribute);
    }
    item.label?.el.remove();
    item.label = undefined;
    if (!edge.label) return;
    const el = svg('g', 'react-flow__edge-textwrapper');
    const text = svg('text', 'react-flow__edge-text');
    text.setAttribute('dy', '0.3em');
    text.textContent = String(edge.label);
    dress(text, edge.labelStyle);
    el.append(text);
    item.group.append(el);
    const { width, height } = text.getBBox();
    text.setAttribute('y', String(height / 2));
    item.label = { el, width, height };
    if (edge.labelShowBg === false) return;
    const box = svg('rect', 'react-flow__edge-textbg');
    const [px, py] = edge.labelBgPadding ?? [2, 4];
    const round = edge.labelBgBorderRadius ?? 2;
    for (const [name, value] of Object.entries({ x: -px, y: -py, width: width + 2 * px, height: height + 2 * py, rx: round, ry: round })) box.setAttribute(name, String(value));
    dress(box, edge.labelBgStyle);
    el.prepend(box);
  }
}
