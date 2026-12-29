/** What goes around a diagram: background, minimap and zoom buttons. Works without a framework. Class names and CSS variables are React Flow's. */
import type { Flow } from './index';
import { boundsOf, type Rect } from './graph';
import { isMac } from './keys';
import type { Side } from './paths';
import { svg } from './svg';
import type { FitViewOptions, FlowNode, Viewport, XY } from './types';
import { LABELS } from './types';

export type PanelPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right' | 'center-left' | 'center-right';
export const panelClass = (position: PanelPosition = 'top-left', ...more: (string | undefined)[]) => ['react-flow__panel', ...more, ...position.split('-')].filter(Boolean).join(' ');

export const BackgroundVariant = { Lines: 'lines', Dots: 'dots', Cross: 'cross' } as const;
export type BackgroundVariant = 'lines' | 'dots' | 'cross';
export const ResizeControlVariant = { Line: 'line', Handle: 'handle' } as const;
export type ResizeControlVariant = 'line' | 'handle';

const setVar = (el: HTMLElement, name: string, value: unknown) => (value === undefined ? el.style.removeProperty(name) : el.style.setProperty(name, String(value)));
const mod = (a: number, n: number) => ((a % n) + n) % n;

// ── Background ────────────────────────────────────────────────────────────────────────────────

export interface BackgroundOptions {
  /** Tells several backgrounds apart. */
  id?: string;
  variant?: BackgroundVariant;
  gap?: number | [number, number];
  size?: number;
  lineWidth?: number;
  offset?: number | [number, number];
  color?: string;
  bgColor?: string;
  className?: string;
  patternClassName?: string;
}

/** Draws dots, lines or crosses that move with the diagram. Panning only shifts the finished picture. */
export function createBackground(flow: Flow, options: BackgroundOptions = {}) {
  const el = document.createElement('div');
  el.dataset.testid = 'rf__background';
  const root = svg('svg');
  const pattern = svg('pattern');
  const area = svg('rect');
  let o = options;
  let zoom = NaN;
  let mark: SVGElement;
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  area.setAttribute('width', '100%');
  area.setAttribute('height', '100%');
  root.append(pattern, area);
  el.append(root);

  const pair = (v: number | [number, number]) => (Array.isArray(v) ? v : [v, v]);
  const place = () => {
    const v = flow.getViewport();
    const variant = o.variant ?? 'dots';
    const [gx, gy] = pair(o.gap ?? 20).map((g) => g * v.zoom || 1);
    const size = (o.size || (variant === 'cross' ? 6 : 1)) * v.zoom;
    const [w, h] = variant === 'cross' ? [size, size] : [gx, gy];
    if (v.zoom !== zoom) {
      zoom = v.zoom;
      pattern.setAttribute('width', String(gx));
      pattern.setAttribute('height', String(gy));
      if (variant === 'dots') for (const k of ['cx', 'cy', 'r']) mark.setAttribute(k, String(size / 2));
      else mark.setAttribute('d', `M${w / 2} 0 V${h} M0 ${h / 2} H${w}`);
      // One tile larger than the pane on every side.
      root.style.cssText = `left:${-gx}px;top:${-gy}px;width:calc(100% + ${2 * gx}px);height:calc(100% + ${2 * gy}px)`;
    }
    const [ox, oy] = pair(o.offset ?? 0);
    root.style.transform = `translate(${mod(v.x - ox * v.zoom - w / 2, gx)}px,${mod(v.y - oy * v.zoom - h / 2, gy)}px)`;
  };
  const update = (next: BackgroundOptions) => {
    o = next;
    const variant = o.variant ?? 'dots';
    el.className = `react-flow__background ${o.className ?? ''}`;
    setVar(el, '--xy-background-color-props', o.bgColor);
    setVar(el, '--xy-background-pattern-color-props', o.color);
    pattern.id = `pattern-${flow.id}${o.id ?? ''}`;
    area.setAttribute('fill', `url(#${pattern.id})`);
    mark = svg(variant === 'dots' ? 'circle' : 'path', `react-flow__background-pattern ${variant} ${o.patternClassName ?? ''}`);
    if (variant !== 'dots') mark.setAttribute('stroke-width', String(o.lineWidth ?? 1));
    pattern.replaceChildren(mark);
    zoom = NaN;
    place();
  };
  update(options);
  const stop = flow.subscribeViewport(place);
  return { el, update, destroy: () => { stop(); el.remove(); } };
}

// ── Minimap ───────────────────────────────────────────────────────────────────────────────────

type PerNode<T> = T | ((node: FlowNode) => T);
export interface MiniMapOptions {
  position?: PanelPosition;
  width?: number;
  height?: number;
  className?: string;
  nodeColor?: PerNode<string>;
  nodeStrokeColor?: PerNode<string>;
  nodeClassName?: PerNode<string>;
  nodeBorderRadius?: number;
  nodeStrokeWidth?: number;
  bgColor?: string;
  maskColor?: string;
  maskStrokeColor?: string;
  maskStrokeWidth?: number;
  /** Room around the diagram. */
  offsetScale?: number;
  /** Dragging on the map pans, and the wheel zooms. Both off by default. */
  pannable?: boolean;
  zoomable?: boolean;
  inversePan?: boolean;
  zoomStep?: number;
  ariaLabel?: string | null;
  onClick?: (event: MouseEvent, at: XY) => void;
  onNodeClick?: (event: MouseEvent, node: FlowNode) => void;
  /** Leaves the nodes to the host, which draws them into `nodesEl`. */
  ownNodes?: boolean;
}

/** An overview of the whole diagram. Nodes are painted on a canvas, so that thousands of them cost little. */
export function createMiniMap(flow: Flow, options: MiniMapOptions = {}, host?: HTMLElement) {
  const el = host ?? document.createElement('div');
  const canvas = document.createElement('canvas');
  const root = svg('svg', 'react-flow__minimap-svg') as SVGSVGElement;
  const title = svg('title');
  const probe = svg('rect');
  const nodesEl = svg('g');
  const mask = svg('path', 'react-flow__minimap-mask');
  probe.style.visibility = 'hidden';
  mask.setAttribute('fill-rule', 'evenodd');
  mask.setAttribute('pointer-events', 'none');
  root.setAttribute('role', 'img');
  root.append(title, probe, nodesEl, mask);
  el.append(canvas, root);
  let o = options;
  let scale = 1;
  // The map keeps its proportions, so there can be room left on two sides.
  let fit = { k: 1, x: 0, y: 0 };
  let box: Rect = { x: 0, y: 0, width: 1, height: 1 };
  let painted = '';
  let stale = true;
  let raf = 0;

  const looks = new Map<string, { fill: string; stroke: string; width: number }>();
  /** What the stylesheet says about nodes with these classes. */
  const look = (classes: string) => {
    let l = looks.get(classes);
    if (!l) {
      probe.setAttribute('class', `react-flow__minimap-node ${classes}`);
      const css = getComputedStyle(probe);
      looks.set(classes, (l = { fill: css.fill, stroke: css.stroke, width: parseFloat(css.strokeWidth) || 0 }));
    }
    return l;
  };
  const of = <T>(v: PerNode<T> | undefined, n: FlowNode) => (typeof v === 'function' ? (v as (n: FlowNode) => T)(n) : v);

  const paint = (w: number, h: number) => {
    const ratio = devicePixelRatio || 1;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const c = canvas.getContext('2d');
    if (!c || o.ownNodes) return;
    const k = fit.k * ratio;
    c.setTransform(k, 0, 0, k, fit.x * ratio, fit.y * ratio);
    looks.clear();
    const radius = o.nodeBorderRadius ?? 5;
    flow.eachNode((n, x, y, width, height) => {
      const l = look(`${n.selected ? 'selected ' : ''}${of(o.nodeClassName, n) ?? ''}`);
      c.beginPath();
      // Corners smaller than a pixel aren't worth their time.
      if (radius * k > 1) c.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
      else c.rect(x, y, width, height);
      c.fillStyle = of(o.nodeColor, n) ?? n.style?.background ?? n.style?.backgroundColor ?? l.fill;
      c.fill();
      const stroke = of(o.nodeStrokeColor, n) ?? l.stroke;
      if (!l.width || stroke === 'none' || stroke === 'transparent' || stroke === 'rgba(0, 0, 0, 0)') return;
      c.strokeStyle = stroke;
      c.lineWidth = l.width;
      c.stroke();
    });
  };
  const draw = () => {
    raf = 0;
    const v = flow.getViewport();
    const view = { x: -v.x / v.zoom, y: -v.y / v.zoom, width: flow.width / v.zoom, height: flow.height / v.zoom };
    const all = flow.getNodes().some((n) => !n.hidden) ? boundsOf([flow.getNodesBounds(), view]) : view;
    const [w, h] = [o.width ?? 200, o.height ?? 150];
    scale = Math.max(all.width / w, all.height / h) || 1;
    const margin = (o.offsetScale ?? 5) * scale;
    box = { x: all.x - (scale * w - all.width) / 2 - margin, y: all.y - (scale * h - all.height) / 2 - margin, width: scale * w + 2 * margin, height: scale * h + 2 * margin };
    const k = Math.min(w / box.width, h / box.height);
    fit = { k, x: (w - box.width * k) / 2 - box.x * k, y: (h - box.height * k) / 2 - box.y * k };
    root.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    if (o.maskStrokeWidth !== undefined) setVar(el, '--xy-minimap-mask-stroke-width-props', o.maskStrokeWidth * scale);
    mask.setAttribute('d', `M${box.x - margin},${box.y - margin}h${box.width + 2 * margin}v${box.height + 2 * margin}h${-box.width - 2 * margin}z M${view.x},${view.y}h${view.width}v${view.height}h${-view.width}z`);
    // Panning inside the diagram's bounds leaves the nodes where they are on the map.
    const key = `${box.x} ${box.y} ${box.width} ${box.height}`;
    if (stale || key !== painted) paint(w, h);
    painted = key;
    stale = false;
  };
  const later = () => { raf ||= requestAnimationFrame(draw); };
  const changed = () => { stale = true; later(); };

  const update = (next: MiniMapOptions) => {
    o = next;
    const [w, h] = [o.width ?? 200, o.height ?? 150];
    el.className = panelClass(o.position ?? 'bottom-right', 'react-flow__minimap', o.className);
    el.dataset.testid ??= 'rf__minimap';
    for (const [name, value] of Object.entries({
      'background-color': o.bgColor, 'mask-background-color': o.maskColor, 'mask-stroke-color': o.maskStrokeColor,
      'node-background-color': typeof o.nodeColor === 'string' ? o.nodeColor : undefined,
      'node-stroke-color': typeof o.nodeStrokeColor === 'string' ? o.nodeStrokeColor : undefined, 'node-stroke-width': o.nodeStrokeWidth,
    })) setVar(el, `--xy-minimap-${name}-props`, value);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    root.setAttribute('width', String(w));
    root.setAttribute('height', String(h));
    title.id = `react-flow__minimap-desc-${flow.id}`;
    title.textContent = o.ariaLabel === undefined ? flow.labels['minimap.ariaLabel'] : o.ariaLabel;
    root.setAttribute('aria-labelledby', title.id);
    changed();
  };

  const at = (ev: MouseEvent): XY => {
    const r = root.getBoundingClientRect();
    return { x: (ev.clientX - r.left - fit.x) / fit.k, y: (ev.clientY - r.top - fit.y) / fit.k };
  };
  let dragged = false;
  root.addEventListener('click', (ev) => {
    // The page hears of no click after a drag.
    if (dragged) return ev.stopImmediatePropagation();
    const p = at(ev);
    let on: FlowNode | undefined;
    if (o.onNodeClick) flow.eachNode((n, x, y, w, h) => { if (p.x >= x && p.y >= y && p.x <= x + w && p.y <= y + h) on = n; });
    if (on) o.onNodeClick!(ev, on);
    o.onClick?.(ev, p);
  });
  root.addEventListener('pointerdown', (ev) => {
    dragged = false;
    if (!o.pannable || ev.button !== 0) return;
    let last = ev;
    root.setPointerCapture(ev.pointerId);
    const move = (e: PointerEvent) => {
      dragged ||= Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) > 1;
      const { x, y, zoom } = flow.getViewport();
      const k = scale * Math.max(zoom, Math.log(zoom)) * (o.inversePan ? -1 : 1);
      void flow.setViewport({ x: x - (e.clientX - last.clientX) * k, y: y - (e.clientY - last.clientY) * k, zoom });
      last = e;
    };
    const stop = () => {
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', stop);
      root.removeEventListener('pointercancel', stop);
    };
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', stop);
    root.addEventListener('pointercancel', stop);
  });
  root.addEventListener('wheel', (ev) => {
    if (!o.zoomable) return;
    ev.preventDefault();
    const delta = -ev.deltaY * (ev.deltaMode === 1 ? 0.05 : ev.deltaMode ? 1 : 0.002) * (o.zoomStep ?? 1) * (ev.ctrlKey && isMac() ? 10 : 1);
    void flow.zoomTo(flow.getViewport().zoom * 2 ** delta);
  }, { passive: false });

  update(options);
  const stops = [flow.subscribeViewport(later), flow.subscribeNodes(changed)];
  return { el, nodesEl, update, destroy: () => { cancelAnimationFrame(raf); for (const stop of stops) stop(); if (host) { canvas.remove(); root.remove(); } else el.remove(); } };
}

// ── Zoom buttons ──────────────────────────────────────────────────────────────────────────────

/** What a button of the controls is called. */
export const controlLabel = (flow: Flow | null, name: 'zoomIn' | 'zoomOut' | 'fitView' | 'interactive') => (flow?.labels ?? LABELS)[`controls.${name}.ariaLabel`];

/** The icons on the buttons, from React Flow (MIT): view box and path. */
export const ICONS = {
  zoomIn: ['0 0 32 32', 'M32 18.133H18.133V32h-4.266V18.133H0v-4.266h13.867V0h4.266v13.867H32z'],
  zoomOut: ['0 0 32 5', 'M0 0h32v4.2H0z'],
  fitView: ['0 0 32 30', 'M3.692 4.63c0-.53.4-.938.939-.938h5.215V0H4.708C2.13 0 0 2.054 0 4.63v5.216h3.692V4.631zM27.354 0h-5.2v3.692h5.17c.53 0 .984.4.984.939v5.215H32V4.631A4.624 4.624 0 0027.354 0zm.954 24.83c0 .532-.4.94-.939.94h-5.215v3.768h5.215c2.577 0 4.631-2.13 4.631-4.707v-5.139h-3.692v5.139zm-23.677.94c-.531 0-.939-.4-.939-.94v-5.138H0v5.139c0 2.577 2.13 4.707 4.708 4.707h5.138V25.77H4.631z'],
  locked: ['0 0 25 32', 'M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0 8 0 4.571 3.429 4.571 7.619v3.048H3.048A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047zm4.724-13.866H7.467V7.619c0-2.59 2.133-4.724 4.723-4.724 2.591 0 4.724 2.133 4.724 4.724v3.048z'],
  unlocked: ['0 0 25 32', 'M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0c-4.114 1.828-1.37 2.133.305 2.438 1.676.305 4.42 2.59 4.42 5.181v3.048H3.047A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047z'],
} as const;

/** Whether nodes can be moved, connected or selected, as the lock button shows it. */
export const isInteractive = ({ options: o }: Flow) => (o.nodesDraggable ?? true) || (o.nodesConnectable ?? true) || (o.elementsSelectable ?? true);
export const setInteractive = (flow: Flow, on: boolean) => flow.override({ nodesDraggable: on, nodesConnectable: on, elementsSelectable: on });

export interface ControlsOptions {
  position?: PanelPosition;
  orientation?: 'horizontal' | 'vertical';
  showZoom?: boolean;
  showFitView?: boolean;
  showInteractive?: boolean;
  fitViewOptions?: FitViewOptions;
  className?: string;
}

/** Buttons for zooming, fitting the view and locking the diagram. */
export function createControls(flow: Flow, o: ControlsOptions = {}) {
  const el = document.createElement('div');
  el.dataset.testid = 'rf__controls';
  el.className = panelClass(o.position ?? 'bottom-left', 'react-flow__controls', o.orientation ?? 'vertical', o.className);
  const names: (() => void)[] = [() => el.setAttribute('aria-label', flow.labels['controls.ariaLabel'])];
  const button = (name: 'zoomIn' | 'zoomOut' | 'fitView' | 'interactive', run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `react-flow__controls-button react-flow__controls-${name.toLowerCase()}`;
    names.push(() => { b.title = controlLabel(flow, name); b.setAttribute('aria-label', b.title); });
    b.addEventListener('click', run);
    el.append(b);
    return b;
  };
  const icon = (b: HTMLElement, name: keyof typeof ICONS) => {
    const s = svg('svg');
    const p = svg('path');
    s.setAttribute('viewBox', ICONS[name][0]);
    p.setAttribute('d', ICONS[name][1]);
    s.append(p);
    b.replaceChildren(s);
  };
  let zooms: HTMLButtonElement[] = [];
  if (o.showZoom !== false) {
    zooms = [button('zoomIn', () => void flow.zoomIn()), button('zoomOut', () => void flow.zoomOut())];
    icon(zooms[0], 'zoomIn');
    icon(zooms[1], 'zoomOut');
  }
  if (o.showFitView !== false) icon(button('fitView', () => void flow.instance.fitView(o.fitViewOptions)), 'fitView');
  const lock = o.showInteractive === false ? undefined : button('interactive', () => setInteractive(flow, !isInteractive(flow)));
  const refresh = () => {
    for (const fn of names) fn();
    const { zoom } = flow.getViewport();
    if (zooms.length) {
      zooms[0].disabled = zoom >= (flow.options.maxZoom ?? 2);
      zooms[1].disabled = zoom <= (flow.options.minZoom ?? 0.5);
    }
    if (lock) icon(lock, isInteractive(flow) ? 'unlocked' : 'locked');
  };
  refresh();
  const stops = [flow.subscribeViewport(refresh), flow.subscribeOptions(refresh)];
  return { el, destroy: () => { for (const stop of stops) stop(); el.remove(); } };
}

// ── Toolbars ──────────────────────────────────────────────────────────────────────────────────

export type Align = 'start' | 'center' | 'end';
/** The CSS transform that puts a toolbar beside a box, at its own size whatever the zoom. */
export function getNodeToolbarTransform(r: Rect, v: Viewport, position: Side, offset: number, align: Align) {
  const k = align === 'start' ? 0 : align === 'end' ? 1 : 0.5;
  const sideways = position === 'left' || position === 'right';
  const x = position === 'left' ? r.x * v.zoom - offset : position === 'right' ? (r.x + r.width) * v.zoom + offset : (r.x + r.width * k) * v.zoom;
  const y = position === 'top' ? r.y * v.zoom - offset : position === 'bottom' ? (r.y + r.height) * v.zoom + offset : (r.y + r.height * k) * v.zoom;
  const [dx, dy] = sideways ? [position === 'left' ? -100 : 0, -100 * k] : [-100 * k, position === 'top' ? -100 : 0];
  return `translate(${x + v.x}px, ${y + v.y}px) translate(${dx}%, ${dy}%)`;
}
/** The same for a toolbar at a point of an edge, inside the zoomed layer. */
export function getEdgeToolbarTransform(x: number, y: number, zoom: number, alignX: 'left' | 'center' | 'right' = 'center', alignY: 'top' | 'center' | 'bottom' = 'center') {
  return `translate(${x}px, ${y}px) scale(${1 / zoom}) translate(${{ left: 0, center: -50, right: -100 }[alignX]}%, ${{ top: 0, center: -50, bottom: -100 }[alignY]}%)`;
}
