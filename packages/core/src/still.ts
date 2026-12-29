/**
 * A diagram as it stands, without a document: for a page that is made on a server. Without the core there are only nodes,
 * where they were put.
 */
import { getViewportForBounds, boundsOf } from './graph';
import { NodeChangeset } from './changes';
import type { Mounted } from './index';
import { arrange } from './layout';
import { type Route, routePath, routesOf } from './route';
import { knownType, edgeAttributes, edgePath, type EdgeRules, MARKER_COLOR } from './svg';
import type { Ends, Side } from './paths';
import type { DrawnEdge, EdgeMarker, FlowEdge, FlowNode, FlowOptions, Viewport, XY } from './types';
import { coreIfLoaded } from './wasm';

const SELECTED_Z = 1000;

/** Every node that isn't hidden, with its absolute place. */
function placeNodes(nodes: FlowNode[], o: FlowOptions = {}): Mounted[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const placed = new Map<string, Mounted | null>();
  const manual = o.zIndexMode === 'manual';
  const parents = new Set(nodes.map((n) => n.parentId));
  const place = (n: FlowNode, depth: number): Mounted | null => {
    const was = placed.get(n.id);
    if (was !== undefined) return was;
    const above = n.parentId ? byId.get(n.parentId) : undefined;
    const parent = above && depth <= nodes.length ? place(above, depth + 1) : undefined;
    if (n.hidden || parent === null) { placed.set(n.id, null); return null; }
    const width = n.measured?.width ?? n.width ?? n.initialWidth ?? 0, height = n.measured?.height ?? n.height ?? n.initialHeight ?? 0;
    const [ox, oy] = n.origin ?? o.nodeOrigin ?? [0, 0];
    const within = (p: XY, x0: number, y0: number, x1: number, y1: number): XY => ({ x: Math.max(x0, Math.min(p.x, x1 - width)), y: Math.max(y0, Math.min(p.y, y1 - height)) });
    let p: XY = { x: n.position.x - ox * width, y: n.position.y - oy * height };
    if (Array.isArray(n.extent)) p = within(p, ...n.extent[0], ...n.extent[1]);
    if (parent) p = { x: p.x + parent.x, y: p.y + parent.y };
    if (o.nodeExtent && !(Array.isArray(n.extent) && !parent)) p = within(p, ...o.nodeExtent[0], ...o.nodeExtent[1]);
    if (parent && n.extent === 'parent') p = within(p, parent.x, parent.y, parent.x + parent.width, parent.y + parent.height);
    const own = (n.zIndex ?? 0) + (n.selected && !manual && o.elevateNodesOnSelect !== false ? SELECTED_Z : 0);
    const item = { node: n, x: p.x, y: p.y, z: parent && parent.z >= own ? parent.z + 1 : own, width, height, parent: parents.has(n.id) };
    placed.set(n.id, item);
    return item;
  };
  return nodes.map((n) => place(n, 0)).filter((x) => x !== null);
}

/** The view a flow opens with. Fitting needs the core, and `width` and `height` in the options. */
function firstView(placed: Mounted[], o: FlowOptions): Viewport {
  const given = o.viewport ?? o.defaultViewport ?? { x: 0, y: 0, zoom: 1 };
  if (o.viewport || !o.fitView || !o.width || !o.height || !coreIfLoaded()) return given;
  const only = o.fitViewOptions?.nodes && new Set(o.fitViewOptions.nodes.map((n) => n.id));
  const some = placed.filter((p) => p.width && p.height && (!only || only.has(p.node.id)));
  const f = o.fitViewOptions;
  return some.length ? getViewportForBounds(boundsOf(some), o.width, o.height, f?.minZoom ?? o.minZoom ?? 0.5, f?.maxZoom ?? o.maxZoom ?? 2, f?.padding) : given;
}

const MIDDLE: Record<Side, [number, number]> = { left: [0, 0.5], top: [0.5, 0], right: [1, 0.5], bottom: [0.5, 1] };
/** Where an edge joins a node: at the handle that the node names, or else in the middle of that side. */
function joint({ node, x, y, width, height }: Mounted, type: 'source' | 'target', id?: string | null): [XY, Side] {
  const all = node.handles?.filter((h) => h.type === type) ?? [];
  const h = id ? all.find((k) => k.id === id) : all[0];
  const side = h?.position ?? (type === 'source' ? node.sourcePosition ?? 'bottom' : node.targetPosition ?? 'top');
  const [fx, fy] = MIDDLE[side];
  return [h ? { x: x + h.x + fx * (h.width ?? 0), y: y + h.y + fy * (h.height ?? 0) } : { x: x + fx * width, y: y + fy * height }, side];
}

const escape = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const BARE = /^(opacity|zIndex|fontWeight|lineHeight|strokeWidth|strokeOpacity|fillOpacity|strokeDashoffset|strokeMiterlimit)$/;
const css = (style: Record<string, any> = {}) => Object.entries(style).filter(([, v]) => v !== undefined && v !== null)
  .map(([k, v]) => `${k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${typeof v === 'number' && !BARE.test(k) ? `${v}px` : v}`).join(';');
const tag = (name: string, attributes: Record<string, unknown>, inside = '') => `<${name}${Object.entries(attributes).map(([k, v]) => (v === undefined || v === '' || typeof v === 'function' ? '' : ` ${k}="${escape(v)}"`)).join('')}>${inside}</${name}>`;

/** Edges as SVG text, and those that the host draws itself. Neither while the core hasn't loaded. */
function stillEdges(placed: Mounted[], edges: FlowEdge[], o: FlowOptions, id: string, routes?: Map<string, Route>): { html: string; own: DrawnEdge[] } {
  const core = coreIfLoaded();
  const own: DrawnEdge[] = [];
  if (!core) return { html: '', own };
  const at = new Map(placed.map((p) => [p.node.id, p]));
  const markers = new Map<string, string>();
  const marker = (m: EdgeMarker | string | undefined) => {
    if (!m) return undefined;
    if (typeof m === 'string') return `url('#${m}')`;
    const color = m.color ?? o.defaultMarkerColor ?? MARKER_COLOR;
    const name = `${id}-${m.type}-${color}-${m.width ?? ''}-${m.height ?? ''}-${m.strokeWidth ?? ''}-${m.orient ?? ''}-${m.markerUnits ?? ''}`.replace(/[^\w-]/g, '_');
    const closed = m.type === 'arrowclosed';
    if (!markers.has(name)) markers.set(name, tag('marker', { id: name, class: 'react-flow__arrowhead', markerWidth: m.width ?? 12.5, markerHeight: m.height ?? 12.5, viewBox: '-10 -10 20 20', markerUnits: m.markerUnits ?? 'strokeWidth', orient: m.orient ?? 'auto-start-reverse', refX: 0, refY: 0 },
      tag('polyline', { style: css({ stroke: color, fill: closed ? color : 'none', strokeWidth: m.strokeWidth ?? 1 }), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', points: `-5,-4 0,0 -5,4${closed ? ' -5,-4' : ''}` })));
    return `url('#${name}')`;
  };
  const rules: EdgeRules = { own: () => false, type: (e) => knownType(e, o), noPan: o.noPanClassName ?? 'nopan', selectable: (e) => e.selectable ?? o.elementsSelectable ?? true, focusable: () => false, reconnectable: () => false, radius: 0, description: '' };
  const manual = o.zIndexMode === 'manual';
  const lift = manual || o.elevateEdgesOnSelect === false ? 0 : 1;
  const drawn = edges.map((e) => {
    const [s, t] = [at.get(e.source), at.get(e.target)];
    if (e.hidden || !s || !t || !s.width || !t.width) return '';
    const [[a, sourcePosition], [b, targetPosition]] = [joint(s, 'source', e.sourceHandle), joint(t, 'target', e.targetHandle)];
    const ends: Ends = { sourceX: a.x, sourceY: a.y, sourcePosition, targetX: b.x, targetY: b.y, targetPosition };
    const nodeZ = Math.max(...[s, t].map((n) => (n.node.parentId || (lift && n.node.selected) ? n.z : 0)));
    const z = (e.zIndex ?? 0) + (manual ? 0 : nodeZ + (lift && e.selected ? SELECTED_Z : 0));
    const route = routes?.get(e.id);
    const [markerStart, markerEnd] = [marker(e.markerStart), marker(e.markerEnd)];
    if (o.ownEdgeTypes?.includes(knownType(e, o))) { own.push({ edge: e, ...ends, z, route, markerStart, markerEnd, reconnecting: false } as DrawnEdge); return ''; }
    const [d, x, y] = route ? routePath(e.type, ends, route, e.pathOptions?.borderRadius) : edgePath(core[0], core[1], e.type, ends, e.pathOptions);
    const path = tag('path', { class: 'react-flow__edge-path', d, style: css(e.style), 'marker-start': markerStart, 'marker-end': markerEnd });
    let label = '';
    if (e.label !== undefined && e.label !== '') {
      // Text can't be measured here, so the box behind it is a guess.
      const w = String(e.label).length * 6 + 2 * (e.labelBgPadding?.[0] ?? 2), h = 12 + 2 * (e.labelBgPadding?.[1] ?? 4), r = e.labelBgBorderRadius ?? 2;
      label = tag('g', { class: 'react-flow__edge-textwrapper', transform: `translate(${x} ${y})` },
        (e.labelShowBg === false ? '' : tag('rect', { class: 'react-flow__edge-textbg', x: -w / 2, y: -h / 2, width: w, height: h, rx: r, ry: r, style: css(e.labelBgStyle) }))
        + tag('text', { class: 'react-flow__edge-text', 'text-anchor': 'middle', dy: '0.3em', style: css(e.labelStyle) }, escape(e.label)));
    }
    return tag('svg', { style: `z-index:${z}` }, tag('g', edgeAttributes(e, rules), path + label));
  }).join('');
  const html = tag('svg', { class: 'react-flow__marker', 'aria-hidden': 'true' }, tag('defs', {}, [...markers.values()].join(''))) + drawn;
  return { html, own };
}

export interface StillPicture { nodes: FlowNode[]; placed: Mounted[]; edges: FlowEdge[]; view: Viewport; html: string; own: DrawnEdge[] }
/** The whole picture. Nothing if it has to be arranged first and that can't be done here. */
export function stillPicture(nodes: FlowNode[], given: FlowEdge[], o: FlowOptions, id: string): StillPicture | undefined {
  const edges = o.defaultEdgeOptions ? given.map((e) => ({ ...o.defaultEdgeOptions, ...e })) : given;
  let routes: Map<string, Route> | undefined;
  if (o.autoLayout) {
    const core = coreIfLoaded();
    const groups = new Set(nodes.map((n) => n.parentId));
    const sizeOf = (n: FlowNode) => ({ width: n.measured?.width ?? n.width ?? n.initialWidth ?? 0, height: n.measured?.height ?? n.height ?? n.initialHeight ?? 0 });
    // Sizes that only a browser can find out decide where everything goes.
    if (!core || nodes.some((n) => { const { width, height } = sizeOf(n); return !n.hidden && !groups.has(n.id) && (!width || !height); })) return undefined;
    const settings = o.autoLayout === true ? {} : o.autoLayout;
    const { changes, bends, places } = arrange(core[0], core[1], nodes, edges, sizeOf, settings, o.nodeOrigin);
    nodes = new NodeChangeset(changes).applyTo(nodes);
    routes = routesOf(edges, bends, places, settings.direction);
  }
  const placed = placeNodes(nodes, o);
  return { nodes, placed, edges, view: firstView(placed, o), ...stillEdges(placed, edges, o, id, routes) };
}
