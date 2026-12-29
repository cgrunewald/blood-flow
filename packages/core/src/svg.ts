/** Draws the edges that the GPU doesn't: every edge without WebGPU, and stepped, dashed or labelled ones with it. */
import { bezierPath, type Ends, type PathResult, type Side, smoothStepPath, straightPath } from './paths';
import { getSimpleBezierPath } from './graph';
import { type Route, routePath } from './route';
import type { DrawnEdge, EdgeMarker, FlowEdge } from './types';
import type { Exports, Scratch } from './wasm';

const NS = 'http://www.w3.org/2000/svg';
export const SIDES: Side[] = ['left', 'top', 'right', 'bottom'];

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, className = ''): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  if (className) el.setAttribute('class', className);
  return el;
}

export function edgePath(e: Exports, s: Scratch, type: string | undefined, ends: Ends & { route?: Route }, o?: FlowEdge['pathOptions']): PathResult {
  if (ends.route) return routePath(type, ends, ends.route, o?.borderRadius);
  if (type === 'straight') return straightPath(e, s, ends);
  if (type === 'step') return smoothStepPath(e, s, { ...ends, ...o, borderRadius: 0 });
  if (type === 'smoothstep') return smoothStepPath(e, s, { ...ends, ...o });
  if (type === 'simplebezier') return getSimpleBezierPath(ends);
  return bezierPath(e, s, { ...ends, curvature: o?.curvature });
}

export const MARKER_COLOR = '#b1b1b7';
let flows = 0;

/** Applies a React style object. It uses the names of `CSSStyleDeclaration`; bare numbers are pixels where that matters. */
export function dress(el: SVGElement, style: Record<string, any> = {}) {
  for (const [name, value] of Object.entries(style)) (el.style as any)[name] = typeof value === 'number' && PIXELS.has(name) ? `${value}px` : String(value);
}
const PIXELS = new Set(['fontSize', 'letterSpacing', 'wordSpacing']);

const BUILTIN = new Set(['default', 'straight', 'step', 'smoothstep', 'simplebezier']);
/** The type of an edge, or `default` for one that nobody knows. */
export const knownType = (e: FlowEdge, o: { ownEdgeTypes?: string[] }) => { const type = e.type ?? 'default'; return BUILTIN.has(type) || o.ownEdgeTypes?.includes(type) ? type : 'default'; };
/** What the flow's options make of an edge. */
export interface EdgeRules {
  own(e: FlowEdge): boolean;
  /** Its type, or `default` for one that nobody knows. */
  type(e: FlowEdge): string;
  noPan: string;
  selectable(e: FlowEdge): boolean;
  focusable(e: FlowEdge): boolean;
  reconnectable(e: FlowEdge): boolean | 'source' | 'target';
  radius: number;
  description: string;
}
export const edgeLabel = (e: FlowEdge) => (e.ariaLabel === null ? undefined : e.ariaLabel || `Edge from ${e.source} to ${e.target}`);
export const edgeClass = (e: FlowEdge, rules: EdgeRules) => ['react-flow__edge', `react-flow__edge-${rules.type(e)}`, rules.noPan, e.className, e.animated && 'animated', e.selected && 'selected', rules.selectable(e) && 'selectable'].filter(Boolean).join(' ');
/** Where an end can be grabbed: beyond the handle, on the edge's side. */
export const anchorAt = (at: Ends, end: 'source' | 'target', r: number) => {
  const [x, y, side] = end === 'source' ? [at.sourceX, at.sourceY, at.sourcePosition] : [at.targetX, at.targetY, at.targetPosition];
  return { x: side === 'left' ? x - r : side === 'right' ? x + r : x, y: side === 'top' ? y - r : side === 'bottom' ? y + r : y };
};

/** The attributes of an edge's group. */
export function edgeAttributes(e: FlowEdge, rules: EdgeRules): Record<string, any> {
  const focusable = rules.focusable(e);
  return {
    class: edgeClass(e, rules), 'data-id': e.id, 'data-testid': `rf__edge-${e.id}`, tabindex: focusable ? '0' : undefined, role: e.ariaRole ?? (focusable ? 'group' : 'img'),
    'aria-roledescription': 'edge', 'aria-label': edgeLabel(e), 'aria-describedby': focusable ? rules.description : undefined, ...domAttributes(e.domAttributes),
  };
}
const NATIVE: Record<string, string> = { ondoubleclick: 'ondblclick', classname: 'class' };
/** React's names for attributes and handlers, turned into the ones that elements have. */
export const domAttributes = (given: Record<string, any> = {}) => Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined && v !== null && v !== false)
  .map(([k, v]) => { const name = k.toLowerCase(); return [NATIVE[name] ?? name, v]; }));
const handled = new WeakMap<Element, Set<string>>();
/** Replaces all attributes that were set this way before. A function becomes a handler. */
export function setAttributes(el: Element, attributes: Record<string, any>) {
  const now = new Set(Object.keys(attributes));
  for (const name of handled.get(el) ?? []) if (!now.has(name)) { if (name.startsWith('on')) (el as any)[name] = null; el.removeAttribute(name); }
  handled.set(el, now);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') (el as any)[name] = value;
    else if (value === undefined) el.removeAttribute(name);
    else el.setAttribute(name, value);
  }
}

interface Item { anchors?: { source?: SVGCircleElement; target?: SVGCircleElement }; svg: SVGSVGElement; group: SVGGElement; path: SVGPathElement; hit: SVGPathElement; label?: { el: SVGGElement; width: number; height: number }; edge?: FlowEdge; key: string; route?: Route }

export class SvgEdges {
  /** Each edge has its own svg element, so that it can be stacked between nodes. */
  readonly root = Object.assign(document.createElement('div'), { className: 'react-flow__edges' });
  private items = new Map<string, Item>();
  private markers = new Map<string, SVGMarkerElement>();
  private defs = svg('defs');
  private flow = ++flows;
  markerColor = MARKER_COLOR;
  /** Edges that the host draws. */
  drawn: readonly DrawnEdge[] = [];
  onDrawn?: () => void;
  /** The edge whose end is being dragged. */
  reconnecting?: string;

  constructor(private rules: EdgeRules) {
    const holder = svg('svg', 'react-flow__marker');
    holder.setAttribute('aria-hidden', 'true');
    holder.append(this.defs);
    this.root.append(holder);
  }

  get empty() { return this.items.size === 0 && this.drawn.length === 0; }
  /** Applies the options again to every edge. */
  forget() { for (const item of this.items.values()) item.edge = undefined; }
  group(id: string) { return this.items.get(id)?.group; }

  /** Shows exactly these edges. `ends` returns null for an edge that can't be drawn. */
  update(e: Exports, s: Scratch, edges: FlowEdge[], ends: (i: number) => (Ends & { z: number; route?: Route }) | null) {
    const seen = new Set<string>();
    const own: DrawnEdge[] = [];
    const before = new Map(this.drawn.map((d) => [d.edge.id, d]));
    let previous: Element = this.root.firstElementChild!;
    edges.forEach((edge, i) => {
      const at = ends(i);
      if (!at) return;
      if (this.rules.own(edge)) {
        const next = { edge, ...at, markerStart: edge.markerStart && this.marker(edge.markerStart), markerEnd: edge.markerEnd && this.marker(edge.markerEnd), reconnecting: edge.id === this.reconnecting } as DrawnEdge;
        const was = before.get(edge.id);
        own.push(was && (Object.keys(next) as (keyof DrawnEdge)[]).every((k) => was[k] === next[k]) ? was : next);
        return;
      }
      seen.add(edge.id);
      let item = this.items.get(edge.id);
      if (!item) {
        item = { svg: svg('svg'), group: svg('g'), path: svg('path', 'react-flow__edge-path'), hit: svg('path', 'react-flow__edge-interaction'), key: '' };
        item.group.dataset.id = edge.id;
        item.group.append(item.path, item.hit);
        item.svg.append(item.group);
        // In the order of the list, which is also the order of the Tab key.
        previous.after(item.svg);
        this.items.set(edge.id, item);
      }
      previous = item.svg;
      if (item.edge !== edge) this.restyle(item, edge);
      const key = `${edge.type} ${Object.values(at).join()}`;
      if (key === item.key && at.route === item.route) return;
      item.key = key;
      item.route = at.route;
      const [d, x, y] = edgePath(e, s, edge.type, at, edge.pathOptions);
      item.svg.style.zIndex = String(at.z);
      item.path.setAttribute('d', d);
      item.hit.setAttribute('d', d);
      const l = item.label;
      l?.el.setAttribute('transform', `translate(${x - l.width / 2} ${y - l.height / 2})`);
      for (const end of ['source', 'target'] as const) {
        const c = anchorAt(at, end, this.rules.radius);
        item.anchors?.[end]?.setAttribute('cx', String(c.x));
        item.anchors?.[end]?.setAttribute('cy', String(c.y));
      }
    });
    for (const [id, item] of this.items) {
      if (seen.has(id)) continue;
      item.svg.remove();
      this.items.delete(id);
    }
    if (own.length === this.drawn.length && own.every((d, i) => d === this.drawn[i])) return;
    this.drawn = own;
    this.onDrawn?.();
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
    const { rules } = this;
    setAttributes(item.group, edgeAttributes(edge, rules));
    item.group.classList.toggle('reconnecting', edge.id === this.reconnecting);
    item.hit.style.display = edge.interactionWidth === 0 ? 'none' : '';
    item.hit.style.strokeWidth = edge.interactionWidth === undefined ? '' : `${edge.interactionWidth}px`;
    item.path.removeAttribute('style');
    dress(item.path, edge.style);
    for (const name of ['markerStart', 'markerEnd'] as const) {
      const attribute = name === 'markerStart' ? 'marker-start' : 'marker-end';
      if (edge[name]) item.path.setAttribute(attribute, this.marker(edge[name]));
      else item.path.removeAttribute(attribute);
    }
    item.label?.el.remove();
    item.label = undefined;
    this.anchor(item, rules.reconnectable(edge));
    if (!edge.label) return;
    const el = svg('g', 'react-flow__edge-textwrapper');
    const text = svg('text', 'react-flow__edge-text');
    text.setAttribute('dy', '0.3em');
    text.textContent = String(edge.label);
    dress(text, edge.labelStyle);
    el.append(text);
    if (item.anchors) item.hit.after(el);
    else item.group.append(el);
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

  private anchor(item: Item, ends: boolean | 'source' | 'target') {
    for (const c of Object.values(item.anchors ?? {})) c.remove();
    item.anchors = undefined;
    if (!ends) return;
    item.anchors = {};
    for (const end of ['source', 'target'] as const) {
      if (ends !== true && ends !== end) continue;
      const c = svg('circle', `react-flow__edgeupdater react-flow__edgeupdater-${end}`);
      c.setAttribute('r', String(this.rules.radius));
      item.anchors[end] = c;
      item.group.append(c);
    }
  }
}
