/** Functions on lists of nodes and edges, and on paths. Names and results are React Flow's. */
import { MESSAGES, type OnError, warn } from './errors';
import { bezierPath, type Ends, type PathResult, type Side, smoothStepPath, type SmoothStepParams, straightPath } from './paths';
import type { Connection, FitViewOptions, FlowEdge, FlowNode, InternalNode, Viewport, XY } from './types';
import { core } from './wasm';

export const Position = { Left: 'left', Top: 'top', Right: 'right', Bottom: 'bottom' } as const;
export type Position = Side;
export const MarkerType = { Arrow: 'arrow', ArrowClosed: 'arrowclosed' } as const;
export type MarkerType = 'arrow' | 'arrowclosed';
export const ConnectionLineType = { Bezier: 'default', Straight: 'straight', Step: 'step', SmoothStep: 'smoothstep', SimpleBezier: 'simplebezier' } as const;
export type ConnectionLineType = (typeof ConnectionLineType)[keyof typeof ConnectionLineType];
export const ConnectionMode = { Strict: 'strict', Loose: 'loose' } as const;
export type ConnectionMode = 'strict' | 'loose';
export const SelectionMode = { Partial: 'partial', Full: 'full' } as const;
export type SelectionMode = 'partial' | 'full';
export const PanOnScrollMode = { Free: 'free', Vertical: 'vertical', Horizontal: 'horizontal' } as const;
export type PanOnScrollMode = 'free' | 'vertical' | 'horizontal';

export interface Rect extends XY { width: number; height: number }

export const getBezierPath = (p: Ends & { curvature?: number }): PathResult => bezierPath(...core(), p);
export const getStraightPath = (p: Ends): PathResult => straightPath(...core(), p);
export const getSmoothStepPath = (p: SmoothStepParams): PathResult => smoothStepPath(...core(), p);

export function getSimpleBezierPath({ sourceX: ax, sourceY: ay, sourcePosition = 'bottom', targetX: bx, targetY: by, targetPosition = 'top' }: Ends): PathResult {
  const control = (side: Side, x1: number, y1: number, x2: number, y2: number) => (side === 'left' || side === 'right' ? [0.5 * (x1 + x2), y1] : [x1, 0.5 * (y1 + y2)]);
  const [sx, sy] = control(sourcePosition, ax, ay, bx, by);
  const [tx, ty] = control(targetPosition, bx, by, ax, ay);
  const x = ax * 0.125 + sx * 0.375 + tx * 0.375 + bx * 0.125;
  const y = ay * 0.125 + sy * 0.375 + ty * 0.375 + by * 0.125;
  return [`M${ax},${ay} C${sx},${sy} ${tx},${ty} ${bx},${by}`, x, y, Math.abs(x - ax), Math.abs(y - ay)];
}

export type GetEdgeId = (edge: Connection | FlowEdge) => string;
export interface AddEdgeOptions { /** Makes the id of an edge that has none. */ getEdgeId?: GetEdgeId; onError?: OnError }
export interface ReconnectEdgeOptions extends AddEdgeOptions { shouldReplaceId?: boolean }
const edgeId: GetEdgeId = (c) => `xy-edge__${c.source}${c.sourceHandle || ''}-${c.target}${c.targetHandle || ''}`;

/** Adds an edge for a connection, unless the same one exists. */
export function addEdge<E extends FlowEdge>(connection: Connection | E, edges: E[], { getEdgeId = edgeId, onError = warn }: AddEdgeOptions = {}): E[] {
  const c = connection as FlowEdge;
  if (!c.source || !c.target) { onError('006', MESSAGES['006']()); return edges; }
  const same = (e: FlowEdge) => e.source === c.source && e.target === c.target
    && (e.sourceHandle || null) === (c.sourceHandle || null) && (e.targetHandle || null) === (c.targetHandle || null);
  if (edges.some(same)) return edges;
  const edge = { ...c, id: c.id ?? getEdgeId(c) } as E;
  if (edge.sourceHandle === null) delete edge.sourceHandle;
  if (edge.targetHandle === null) delete edge.targetHandle;
  return [...edges, edge];
}

/** Moves an edge to a new connection. It gets a new id unless `shouldReplaceId` is false. */
export function reconnectEdge<E extends FlowEdge>(old: E, c: Connection, edges: E[], { shouldReplaceId = true, getEdgeId = edgeId, onError = warn }: ReconnectEdgeOptions = {}): E[] {
  if (!c.source || !c.target) { onError('006', MESSAGES['006']()); return edges; }
  if (!edges.some((e) => e.id === old.id)) { onError('007', MESSAGES['007'](old.id)); return edges; }
  const { source, target, sourceHandle, targetHandle } = c;
  return [...edges.filter((e) => e.id !== old.id), { ...old, id: shouldReplaceId ? getEdgeId(c) : old.id, source, target, sourceHandle, targetHandle }];
}

export function getOutgoers<N extends FlowNode>(node: { id: string }, nodes: N[], edges: FlowEdge[]): N[] {
  const ids = new Set(edges.filter((e) => e.source === node.id).map((e) => e.target));
  return nodes.filter((n) => ids.has(n.id));
}
export function getIncomers<N extends FlowNode>(node: { id: string }, nodes: N[], edges: FlowEdge[]): N[] {
  const ids = new Set(edges.filter((e) => e.target === node.id).map((e) => e.source));
  return nodes.filter((n) => ids.has(n.id));
}
export function getConnectedEdges<E extends FlowEdge>(nodes: { id: string }[], edges: E[]): E[] {
  const ids = new Set(nodes.map((n) => n.id));
  return edges.filter((e) => ids.has(e.source) || ids.has(e.target));
}

export const sizeOf = (n: FlowNode) => ({ width: n.measured?.width ?? n.width ?? n.initialWidth ?? 0, height: n.measured?.height ?? n.height ?? n.initialHeight ?? 0 });

export function boundsOf(rects: Iterable<Rect>): Rect {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rects) {
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width); y1 = Math.max(y1, r.y + r.height);
  }
  return x0 > x1 ? { x: 0, y: 0, width: 0, height: 0 } : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The box around some nodes. Positions are taken as they are, so give nodes that have no parent, or use the one in `useReactFlow`. */
/** The box around some nodes. Give a `nodeLookup` for ids and for nodes inside others: a node alone doesn't know where its parent is. */
export function getNodesBounds(nodes: (FlowNode | InternalNode | string)[], { nodeOrigin = [0, 0], nodeLookup }: { nodeOrigin?: [number, number]; nodeLookup?: Map<string, InternalNode> } = {}): Rect {
  return boundsOf(nodes.flatMap((of) => {
    const n = nodeLookup?.get(typeof of === 'string' ? of : of.id) ?? of;
    if (typeof n === 'string') return [];
    const size = sizeOf(n);
    if ('internals' in n) return { ...(n as InternalNode).internals.positionAbsolute, ...size };
    const [ox, oy] = n.origin ?? nodeOrigin;
    return { x: n.position.x - ox * size.width, y: n.position.y - oy * size.height, ...size };
  }));
}

export const pixels = (v: number | string, size: number) => Math.floor(typeof v === 'number' ? v : v.endsWith('%') ? size * parseFloat(v) * 0.01 : parseFloat(v)) || 0;

/** The view that shows a box. */
export function getViewportForBounds(b: Rect, width: number, height: number, minZoom: number, maxZoom: number, padding: NonNullable<FitViewOptions['padding']> = '5%'): Viewport {
  const side = typeof padding === 'object' ? padding : { x: padding, y: padding };
  const [top, bottom] = [side.top, side.bottom].map((v) => pixels(v ?? side.y ?? 0, height));
  const [left, right] = [side.left, side.right].map((v) => pixels(v ?? side.x ?? 0, width));
  const [e, s] = core();
  s.reserve(24);
  e.bf_fit(b.x, b.y, b.width, b.height, width, height, minZoom, maxZoom, top, right, bottom, left, s.ptr, 3);
  const [x, y, zoom] = s.f64(3);
  return { x, y, zoom };
}

export const overlap = (a: Rect, b: Rect) => Math.ceil(Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)));
export const isRect = (v: any): v is Rect => typeof v?.x === 'number' && typeof v.y === 'number' && typeof v.width === 'number' && typeof v.height === 'number';
/** Whether two boxes touch, or with `partially` false, whether one lies in the other. */
export const touches = (a: Rect, b: Rect, partially: boolean) => {
  const area = overlap(a, b);
  const covers = (r: Rect) => r.width * r.height > 0 && area >= r.width * r.height;
  return (partially && area > 0) || covers(a) || covers(b);
};

/** Whether something is an edge, or a node, going by its fields. */
export const isEdge = (x: any): x is FlowEdge => !!x && typeof x === 'object' && 'id' in x && 'source' in x && 'target' in x;
export const isNode = (x: any): x is FlowNode => !!x && typeof x === 'object' && 'id' in x && 'position' in x && !('source' in x) && !('target' in x);

type Line = { sourceX: number; sourceY: number; targetX: number; targetY: number };
/** The middle of a straight edge, and how far it is from the source. */
export function getEdgeCenter({ sourceX, sourceY, targetX, targetY }: Line): [number, number, number, number] {
  const [dx, dy] = [Math.abs(targetX - sourceX) / 2, Math.abs(targetY - sourceY) / 2];
  return [targetX < sourceX ? targetX + dx : targetX - dx, targetY < sourceY ? targetY + dy : targetY - dy, dx, dy];
}
/** The middle of a curve with these control points, and how far it is from the source. */
export function getBezierEdgeCenter(p: Line & { sourceControlX: number; sourceControlY: number; targetControlX: number; targetControlY: number }): [number, number, number, number] {
  const x = p.sourceX * 0.125 + p.sourceControlX * 0.375 + p.targetControlX * 0.375 + p.targetX * 0.125;
  const y = p.sourceY * 0.125 + p.sourceControlY * 0.375 + p.targetControlY * 0.375 + p.targetY * 0.125;
  return [x, y, Math.abs(x - p.sourceX), Math.abs(y - p.sourceY)];
}
