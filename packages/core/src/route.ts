/** Draws an edge through the points that automatic layout found for it, so that it stays clear of other nodes. */
import type { Ends, PathResult, Side } from './paths';
import type { XY } from './types';

export interface Place { x: number; y: number; width: number; height: number }
/** What an edge passes on its way. */
export interface Route {
  /** None for an edge that leads back to the rank before: it only goes around its own two nodes. */
  points: XY[];
  /** Whether the diagram runs down or up, and not to a side. */
  upright: boolean;
  source: Place;
  target: Place;
}

const SIGN: Record<Side, number> = { left: -1, top: -1, right: 1, bottom: 1 };
const UPRIGHT: Record<Side, boolean> = { left: false, right: false, top: true, bottom: true };
/** How far an edge that leads back keeps from the node that it goes around. */
const CLEAR = 20;

const at = (p: XY) => `${p.x},${p.y}`;
const towards = (a: XY, b: XY, d: number): XY => {
  const k = d / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
};
/** Goes on from the first point to the last with round corners. */
function rounded(points: XY[], radius: number): string {
  let d = '';
  for (let i = 1; i < points.length; i++) {
    const [a, p, b] = [points[i - 1], points[i], points[i + 1]];
    const r = b ? Math.min(radius, Math.hypot(p.x - a.x, p.y - a.y) / 2, Math.hypot(b.x - p.x, b.y - p.y) / 2) : 0;
    d += b && r > 0 ? ` L${at(towards(p, a, r))} Q${at(p)} ${at(towards(p, b, r))}` : ` L${at(p)}`;
  }
  return d;
}

/** The ways of all edges after a layout. `places` are the boxes that it gave to nodes. */
export function routesOf(edges: { id: string; source: string; target: string }[], bends: Record<string, XY[]>, places: Map<string, Place>, direction = 'down'): Map<string, Route> {
  const routes = new Map<string, Route>();
  const upright = direction === 'down' || direction === 'up';
  for (const e of edges) {
    const [source, target] = [places.get(e.source), places.get(e.target)];
    if (!source || !target || e.source === e.target) continue;
    const [a, b] = direction === 'down' || direction === 'right' ? [target, source] : [source, target];
    const back = upright ? a.y + a.height <= b.y : a.x + a.width <= b.x;
    const points = bends[e.id] ?? (back ? [] : undefined);
    if (points) routes.set(e.id, { points, upright, source, target });
  }
  return routes;
}

/** One stretch of a way: a curve that leaves `a` and arrives at `b` along the given sides, like any edge does. */
export interface Piece { a: XY; sa: Side; b: XY; sb: Side }
const FLIP: Record<Side, Side> = { left: 'top', top: 'left', right: 'bottom', bottom: 'right' };

/** The way as corners, worked out for a diagram that runs down. One to the side is that with x and y swapped. */
function corners(e: Ends, route: Route) {
  const flip = (p: XY): XY => (route.upright ? p : { x: p.y, y: p.x });
  const box = (r: Place): Place => (route.upright ? r : { x: r.y, y: r.x, width: r.height, height: r.width });
  const [s, t] = [flip({ x: e.sourceX, y: e.sourceY }), flip({ x: e.targetX, y: e.targetY })];
  const via = route.points.map(flip);
  /** From a handle to where the way to `next` is free. More than the handle itself if that means going around the node. */
  const leave = (p: XY, side: Side | undefined, node: Place, next: XY): XY[] => {
    if (!side || UPRIGHT[side] !== route.upright || (next.y - p.y) * SIGN[side] >= 0) return [p];
    const x = next.x >= node.x + node.width / 2 ? node.x + node.width + CLEAR : node.x - CLEAR;
    const y = p.y + SIGN[side] * CLEAR;
    return [p, { x: p.x, y }, { x, y }, { x, y: SIGN[side] > 0 ? node.y : node.y + node.height }];
  };
  const start = leave(s, e.sourcePosition, box(route.source), via[0] ?? t);
  const end = leave(t, e.targetPosition, box(route.target), via.at(-1) ?? s).reverse();
  return { flip, start, end, middle: [start.at(-1)!, ...via, end[0]] };
}

/** The stretches of a curved or straight edge along its way. The GPU draws each as an edge of its own. */
export function routePieces(e: Ends, route: Route, straight = false): Piece[] {
  const { flip, start, end, middle } = corners(e, route);
  const out: Piece[] = [];
  const add = (a: XY, sa: Side, b: XY, sb: Side) => {
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 0.01) out.push(route.upright ? { a, sa, b, sb } : { a: flip(a), sa: FLIP[sa], b: flip(b), sb: FLIP[sb] });
  };
  const along = (a: XY, b: XY) => (b.y >= a.y ? add(a, 'bottom', b, 'top') : add(a, 'top', b, 'bottom'));
  /** Around a node: a half circle beyond the handle, and back past the node. */
  const around = ([p, , q, r]: XY[]): [XY, Side, XY, Side][] => {
    const out: Side = q.y > p.y ? 'bottom' : 'top';
    const half = { x: (p.x + q.x) / 2, y: q.y }, beside = { x: q.x, y: p.y };
    const [on, off]: Side[] = q.x > p.x ? ['right', 'left'] : ['left', 'right'];
    return [[p, out, half, off], [half, on, beside, out], [beside, out === 'top' ? 'bottom' : 'top', r, out]];
  };
  if (straight) {
    const all = [...start, ...middle.slice(1, -1), ...end];
    for (let i = 1; i < all.length; i++) along(all[i - 1], all[i]);
    return out;
  }
  if (start.length > 1) for (const x of around(start)) add(...x);
  for (let i = 1; i < middle.length; i++) along(middle[i - 1], middle[i]);
  if (end.length > 1) for (const [a, sa, b, sb] of around([...end].reverse()).reverse()) add(b, sb, a, sa);
  return out;
}
/** The control point of a piece at `p`, which leaves towards `side` and heads for `to`. */
const control = (p: XY, side: Side, to: XY): XY => (UPRIGHT[side] ? { x: p.x, y: (p.y + to.y) / 2 } : { x: (p.x + to.x) / 2, y: p.y });

/** How far `p` is from a piece, closely enough for a pointer. */
export function pieceDistance(p: XY, { a, sa, b, sb }: Piece, straight: boolean): number {
  const [c, d] = [control(a, sa, b), control(b, sb, a)];
  let best = Infinity;
  let from = a;
  const steps = straight ? 1 : 12;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const mix = (k: 'x' | 'y') => u * u * u * a[k] + 3 * u * u * t * c[k] + 3 * u * t * t * d[k] + t * t * t * b[k];
    const to = i === steps ? b : { x: mix('x'), y: mix('y') };
    const [vx, vy] = [to.x - from.x, to.y - from.y];
    const k = Math.min(1, Math.max(0, ((p.x - from.x) * vx + (p.y - from.y) * vy) / (vx * vx + vy * vy || 1)));
    best = Math.min(best, Math.hypot(p.x - from.x - k * vx, p.y - from.y - k * vy));
    from = to;
  }
  return best;
}

/** `type` is one of the built-in types: curves by default, and otherwise straight lines or steps. */
export function routePath(type: string | undefined, e: Ends, route: Route, radius = 5): PathResult {
  const { flip, start, end, middle } = corners(e, route);
  let d = `M${e.sourceX},${e.sourceY}`;
  if (type === 'step' || type === 'smoothstep') {
    const stepped = middle.flatMap((p, i) => {
      const next = middle[i + 1];
      if (!next || Math.abs(next.x - p.x) < 0.01) return [p];
      const y = (p.y + next.y) / 2;
      return [p, { x: p.x, y }, { x: next.x, y }];
    });
    d += rounded([...start.slice(0, -1), ...stepped, ...end.slice(1)].map(flip), type === 'step' ? 0 : radius);
  } else for (const { a, sa, b, sb } of routePieces(e, route, type === 'straight')) {
    d += type === 'straight' || (Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01) ? ` L${at(b)}` : ` C${at(control(a, sa, b))} ${at(control(b, sb, a))} ${at(b)}`;
  }
  // The layout keeps room for a label next to the source, before the first rank that the edge passes.
  const label = flip({ x: (middle[0].x + middle[1].x) / 2, y: (middle[0].y + middle[1].y) / 2 });
  return [d, label.x, label.y, Math.abs(label.x - e.sourceX), Math.abs(label.y - e.sourceY)];
}
