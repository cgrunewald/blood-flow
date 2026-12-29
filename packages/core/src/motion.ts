import type { Viewport } from './types';

/** How the view gets from one place to another. */
export interface Motion {
  /** In milliseconds. Without it the view jumps. */
  duration?: number;
  /** Turns the share of the time that has passed into the share of the way. */
  ease?: (t: number) => number;
  /** `smooth` zooms out on a long way, so that the diagram stays in sight. `linear` doesn't. */
  interpolate?: 'smooth' | 'linear';
}

type Look = [x: number, y: number, width: number];
const mix = (a: Look, b: Look) => (t: number) => a.map((v, i) => v * (1 - t) + b[i] * t) as Look;
/** The path of Van Wijk and Nuij, "Smooth and efficient zooming and panning", which d3 and with it React Flow use. */
function smooth(a: Look, b: Look): (t: number) => Look {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d2 = dx * dx + dy * dy;
  const at = (k: number, w: number): Look => [a[0] + k * dx, a[1] + k * dy, w];
  if (d2 < 1e-12) {
    const s = Math.log(b[2] / a[2]) / Math.SQRT2;
    return (t) => at(t, a[2] * Math.exp(Math.SQRT2 * t * s));
  }
  const d = Math.sqrt(d2);
  const b0 = (b[2] ** 2 - a[2] ** 2 + 4 * d2) / (4 * a[2] * d);
  const b1 = (b[2] ** 2 - a[2] ** 2 - 4 * d2) / (4 * b[2] * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const s = (Math.log(Math.sqrt(b1 * b1 + 1) - b1) - r0) / Math.SQRT2;
  return (t) => {
    const r = Math.SQRT2 * t * s + r0;
    return at((a[2] / (2 * d)) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0)), (a[2] * Math.cosh(r0)) / Math.cosh(r));
  };
}

/** The views between two, for shares of the way from 0 to 1. */
export function between(from: Viewport, to: Viewport, width: number, height: number, how: Motion['interpolate'] = 'smooth'): (t: number) => Viewport {
  const [cx, cy, size] = [width / 2, height / 2, Math.max(width, height)];
  const look = (v: Viewport): Look => [(cx - v.x) / v.zoom, (cy - v.y) / v.zoom, size / v.zoom];
  const path = (how === 'linear' ? mix : smooth)(look(from), look(to));
  return (t) => {
    if (t === 1) return to;
    const [x, y, w] = path(t);
    const zoom = size / w;
    return { x: cx - x * zoom, y: cy - y * zoom, zoom };
  };
}
export const cubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** A promise that something else keeps. */
export interface Deferred<T> { promise: Promise<T>; resolve(value: T): void; reject(reason?: unknown): void }
export function deferred<T>(): Deferred<T> {
  const d = {} as Deferred<T>;
  d.promise = new Promise((resolve, reject) => { d.resolve = resolve; d.reject = reject; });
  return d;
}
