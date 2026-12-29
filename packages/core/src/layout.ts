/** Automatic layout. The Blood core does the work; this hands it nodes and edges and reads the result. */
import type { Side } from './paths';
import type { Place } from './route';
import type { FlowEdge, FlowNode, NodeChange, XY } from './types';
import type { Exports, Scratch } from './wasm';

export type LayoutDirection = 'down' | 'right' | 'up' | 'left';
export interface LayoutOptions {
  /** Where edges lead. Defaults to `down`. */
  direction?: LayoutDirection;
  /** Between neighbours. Defaults to 40. */
  gap?: number;
  /** Between one rank and the next. Defaults to 60. */
  rankGap?: number;
  /** Inside a group, on every side. Defaults to 24. */
  padding?: number;
  /** More room at the top of a group, for its title. Defaults to 24. */
  titleHeight?: number;
  /** Room for an edge's label. By default it is estimated from the text. */
  labelSize?: (edge: FlowEdge) => { width: number; height: number };
  /** Whether nodes get a `sourcePosition` and `targetPosition` that suit the direction. Defaults to true. */
  handles?: boolean;
}

/** Points that an edge has to pass on its way to stay clear of nodes. Edges without an entry can go straight. */
export type Bends = Record<string, XY[]>;

const NONE = 0xffffffff;
const DIRECTIONS: LayoutDirection[] = ['down', 'right', 'up', 'left'];
const ENDS: Record<LayoutDirection, [source: Side, target: Side]> = { down: ['bottom', 'top'], right: ['right', 'left'], up: ['top', 'bottom'], left: ['left', 'right'] };
const labelSize = (e: FlowEdge) => (e.label === undefined || e.label === '' ? { width: 0, height: 0 } : { width: String(e.label).length * 6 + 8, height: 20 });

export function arrange(e: Exports, s: Scratch, all: FlowNode[], edges: FlowEdge[], sizeOf: (n: FlowNode) => { width: number; height: number },
  o: LayoutOptions = {}, nodeOrigin: [number, number] = [0, 0]): { changes: NodeChange[]; bends: Bends; places: Map<string, Place> } {
  const byId = new Map(all.map((n) => [n.id, n]));
  const shown = (n: FlowNode | undefined): boolean => {
    // As deep as there are nodes at most, so that a loop of parents ends.
    for (let i = 0; n && i <= all.length; i++) {
      if (n.hidden) return false;
      n = n.parentId ? byId.get(n.parentId) : undefined;
    }
    return !n;
  };
  const nodes = all.filter(shown);
  const slot = new Map(nodes.map((n, i) => [n.id, i]));
  const links = edges.filter((x) => !x.hidden && slot.has(x.source) && slot.has(x.target));
  const label = o.labelSize ?? labelSize;
  const n = nodes.length;
  const places = new Map<string, Place>();
  if (!n) return { changes: [], bends: {}, places };
  const groups = new Set(nodes.map((x) => (x.parentId && slot.has(x.parentId) ? x.parentId : '')));
  const direction = o.direction ?? 'down';

  // Nodes, edges, settings, then the result.
  const head = n * 3 + links.length * 4 + 5;
  for (let room = n * 4 + 24 * (links.length + 1); ; room *= 4) {
    const at = s.f64(head + room);
    nodes.forEach((x, i) => { const { width, height } = sizeOf(x); at.set([width, height, x.parentId ? slot.get(x.parentId) ?? NONE : NONE], i * 3); });
    links.forEach((x, i) => { const { width, height } = label(x); at.set([slot.get(x.source)!, slot.get(x.target)!, width, height], n * 3 + i * 4); });
    at.set([DIRECTIONS.indexOf(direction), o.gap ?? 40, o.rankGap ?? 60, o.padding ?? 24, o.titleHeight ?? 24], head - 5);
    const count = e.bf_layout(s.ptr, n * 3, s.ptr + n * 24, links.length * 4, s.ptr + (head - 5) * 8, 5, s.ptr + head * 8, room) >>> 0;
    if (count === NONE) continue;
    const out = s.f64(head + room).subarray(head);
    const changes: NodeChange[] = [];
    const round = (v: number) => Math.round(v * 100) / 100;
    nodes.forEach((x, i) => {
      const [ax, ay, w, h] = out.subarray(i * 4, i * 4 + 4);
      const parent = x.parentId ? slot.get(x.parentId) : undefined;
      places.set(x.id, { x: ax, y: ay, width: w, height: h });
      const [ox, oy] = x.origin ?? nodeOrigin;
      const position = { x: round(ax + ox * w - (parent === undefined ? 0 : out[parent * 4])), y: round(ay + oy * h - (parent === undefined ? 0 : out[parent * 4 + 1])) };
      if (groups.has(x.id)) {
        const was = sizeOf(x);
        const dimensions = { width: round(w), height: round(h) };
        if (was.width !== dimensions.width || was.height !== dimensions.height) changes.push({ id: x.id, type: 'dimensions', setAttributes: true, dimensions });
      }
      if (position.x !== x.position.x || position.y !== x.position.y) changes.push({ id: x.id, type: 'position', position });
      const [sourcePosition, targetPosition] = ENDS[direction];
      if (o.handles !== false && !groups.has(x.id) && ((x.sourcePosition ?? 'bottom') !== sourcePosition || (x.targetPosition ?? 'top') !== targetPosition)) {
        changes.push({ id: x.id, type: 'update', item: { sourcePosition, targetPosition } });
      }
    });
    const bends: Bends = {};
    for (let k = 0; k < count; k++) {
      const [edge, x, y] = out.subarray(n * 4 + k * 3, n * 4 + k * 3 + 3);
      (bends[links[edge].id] ??= []).push({ x, y });
    }
    return { changes, bends, places };
  }
}
