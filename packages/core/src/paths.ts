/** Edge path text in React Flow's exact format, from numbers computed by the Blood core. */
import type { Exports, Scratch } from './wasm';

export type Side = 'left' | 'top' | 'right' | 'bottom';
export type PathResult = [path: string, labelX: number, labelY: number, offsetX: number, offsetY: number];
export interface Ends { sourceX: number; sourceY: number; targetX: number; targetY: number; sourcePosition?: Side; targetPosition?: Side }
const CODE: Record<Side, number> = { left: 0, top: 1, right: 2, bottom: 3 };

export function bezierPath(e: Exports, s: Scratch, p: Ends & { curvature?: number }): PathResult {
  const { sourceX: ax, sourceY: ay, targetX: bx, targetY: by } = p;
  s.reserve(64);
  e.bf_bezier(ax, ay, CODE[p.sourcePosition ?? 'bottom'], bx, by, CODE[p.targetPosition ?? 'top'], p.curvature ?? 0.25, s.ptr, 8);
  const o = s.f64(8);
  return [`M${ax},${ay} C${o[4]},${o[5]} ${o[6]},${o[7]} ${bx},${by}`, o[0], o[1], o[2], o[3]];
}

export function straightPath(e: Exports, s: Scratch, { sourceX: ax, sourceY: ay, targetX: bx, targetY: by }: Ends): PathResult {
  s.reserve(32);
  e.bf_edge_center(ax, ay, bx, by, s.ptr, 4);
  const o = s.f64(4);
  return [`M ${ax},${ay}L ${bx},${by}`, o[0], o[1], o[2], o[3]];
}

export interface SmoothStepParams extends Ends { borderRadius?: number; centerX?: number; centerY?: number; offset?: number; stepPosition?: number }

export function smoothStepPath(e: Exports, s: Scratch, p: SmoothStepParams): PathResult {
  const { sourceX: ax, sourceY: ay, targetX: bx, targetY: by, centerX, centerY } = p;
  s.reserve(256);
  const flags = (centerX == null ? 0 : 1) | (centerY == null ? 0 : 2);
  const n = e.bf_smooth_step(ax, ay, CODE[p.sourcePosition ?? 'bottom'], bx, by, CODE[p.targetPosition ?? 'top'],
    p.borderRadius ?? 5, p.offset ?? 20, p.stepPosition ?? 0.5, flags, centerX ?? 0, centerY ?? 0, s.ptr, 32) >>> 0;
  const o = s.f64(32);
  let path = `M${ax} ${ay}`;
  for (let i = 0; i < n; i++) {
    const [bend, x1, y1, x, y, x2, y2] = o.subarray(4 + i * 7, 11 + i * 7);
    path += bend ? `L ${x1},${y1}Q ${x},${y} ${x2},${y2}` : `L${x} ${y}`;
  }
  return [`${path}L${bx} ${by}`, o[0], o[1], o[2], o[3]];
}
