import { EdgeRenderer } from './gpu';
import { type Exports, loadCore, Scratch } from './wasm';

export interface FlowNode<D = any> {
  id: string;
  position: { x: number; y: number };
  width: number;
  height: number;
  data: D;
  type?: string;
}
export interface FlowEdge { id: string; source: string; target: string }
export interface Viewport { x: number; y: number; zoom: number }
export interface PositionChange { type: 'position'; id: string; position: { x: number; y: number }; dragging: boolean }

export interface FlowOptions {
  wasmUrl?: string | URL;
  viewport?: Viewport;
  minZoom?: number;
  maxZoom?: number;
  edgeColor?: [number, number, number, number];
  edgeWidth?: number;
  onNodesChange?: (changes: PositionChange[]) => void;
}

/** Nodes this many pixels outside the pane stay mounted, so short pans change no DOM. */
const MOUNT_MARGIN = 200;
const DRAG_THRESHOLD = 1;
const DEFAULT_COLOR: [number, number, number, number] = [0xb1 / 255, 0xb1 / 255, 0xb7 / 255, 1];

/** One flow bound to a container element. Has no dependency on React. */
export class Flow {
  readonly viewportEl = document.createElement('div');
  readonly nodesEl = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  onNodesChange?: (changes: PositionChange[]) => void;

  private h: bigint;
  private scratch: Scratch;
  private small: Scratch;
  private gpu: EdgeRenderer | null = null;
  private nodes: FlowNode[] = [];
  private edges: FlowEdge[] = [];
  private slots = new Map<string, number>();
  private els = new Map<number, HTMLElement>();
  private view: Viewport = { x: 0, y: 0, zoom: 1 };
  private width = 0;
  private height = 0;
  private raf = 0;
  private mounted: readonly number[] = [];
  private mountedView?: Viewport & { w: number; h: number };
  private listeners = new Set<() => void>();
  private abort = new AbortController();
  private observer: ResizeObserver;
  private gesture?: { kind: 'pan' | 'drag'; pointer: number; x: number; y: number; slots: number[]; started: boolean };

  static async create(container: HTMLElement, options: FlowOptions = {}): Promise<Flow> {
    const exports = await loadCore(options.wasmUrl ?? new URL('../core.wasm', import.meta.url));
    const flow = new Flow(exports, container, options);
    flow.gpu = await EdgeRenderer.create(flow.canvas);
    return flow;
  }

  private constructor(private e: Exports, readonly container: HTMLElement, private options: FlowOptions) {
    this.h = e.bs_new();
    this.scratch = new Scratch(e);
    this.small = new Scratch(e);
    this.onNodesChange = options.onNodesChange;
    e.bs_set_zoom_range(this.h, options.minZoom ?? 0.5, options.maxZoom ?? 2);

    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    this.viewportEl.className = 'react-flow__viewport';
    this.viewportEl.style.cssText = 'position:absolute;top:0;left:0;transform-origin:0 0';
    this.nodesEl.className = 'react-flow__nodes';
    this.viewportEl.append(this.nodesEl);
    container.style.userSelect = 'none';
    container.append(this.canvas, this.viewportEl);

    const signal = this.abort.signal;
    container.addEventListener('pointerdown', this.onPointerDown, { signal });
    container.addEventListener('pointermove', this.onPointerMove, { signal });
    container.addEventListener('pointerup', this.onPointerUp, { signal });
    container.addEventListener('pointercancel', this.onPointerUp, { signal });
    container.addEventListener('wheel', this.onWheel, { signal, passive: false });
    this.width = container.clientWidth;
    this.height = container.clientHeight;
    this.observer = new ResizeObserver(() => {
      this.width = container.clientWidth;
      this.height = container.clientHeight;
      this.invalidate();
    });
    this.observer.observe(container);
    if (options.viewport) this.setViewport(options.viewport);
  }

  /** Applies a new node list. Objects with an unchanged reference are skipped. */
  setNodes(next: FlowNode[]) {
    const prev = this.nodes;
    this.nodes = next;
    let same = prev.length === next.length;
    for (let i = 0; same && i < next.length; i++) same = prev[i].id === next[i].id;
    if (same) {
      for (let i = 0; i < next.length; i++) if (prev[i] !== next[i]) this.placeNode(i, next[i]);
      return this.invalidate();
    }
    this.slots.clear();
    const geo = this.scratch.f64(next.length * 4);
    for (let i = 0; i < next.length; i++) {
      const n = next[i];
      this.slots.set(n.id, i);
      geo[i * 4] = n.position.x;
      geo[i * 4 + 1] = n.position.y;
      geo[i * 4 + 2] = n.width;
      geo[i * 4 + 3] = n.height;
    }
    this.e.bs_set_nodes(this.h, this.scratch.ptr, geo.length);
    const out = this.scratch.f32(next.length * 8).length;
    this.e.bs_write_gpu(this.h, 0, next.length, this.scratch.ptr, out);
    this.gpu?.setNodes(this.scratch.f32(out));
    this.mountedView = undefined;
    this.setEdges(this.edges);
  }

  setEdges(edges: FlowEdge[]) {
    this.edges = edges;
    const valid = edges.filter((e) => this.slots.has(e.source) && this.slots.has(e.target));
    const m = valid.length;
    // One block: 2 u32 per edge, then 4 f32 per edge.
    const ends = this.scratch.u32(m * 6);
    for (let i = 0; i < m; i++) {
      ends[i * 2] = this.slots.get(valid[i].source)!;
      ends[i * 2 + 1] = this.slots.get(valid[i].target)!;
    }
    const at = this.scratch.ptr + m * 8;
    this.e.bs_edge_offsets(this.h, this.scratch.ptr, m * 2, at, m * 4);
    const memory = this.e.memory.buffer;
    this.gpu?.setEdges(new Uint32Array(memory, this.scratch.ptr, m * 2), new Float32Array(memory, at, m * 4));
    this.invalidate();
  }

  private placeNode(slot: number, n: FlowNode) {
    this.e.bs_set_node(this.h, slot, n.position.x, n.position.y, n.width, n.height);
    const len = this.small.f32(8).length;
    this.e.bs_write_gpu(this.h, slot, slot + 1, this.small.ptr, len);
    this.gpu?.updateNode(slot, this.small.f32(len));
    const el = this.els.get(slot);
    if (el) el.style.transform = `translate(${n.position.x}px,${n.position.y}px)`;
  }

  getNode(slot: number) { return this.nodes[slot]; }
  getViewport(): Viewport { return this.view; }

  setViewport(v: Viewport) {
    this.e.bs_set_view(this.h, v.x, v.y, v.zoom);
    this.readView();
  }

  private readView() {
    const len = this.small.f64(3).length;
    this.e.bs_view(this.h, this.small.ptr, len);
    const v = this.small.f64(len);
    this.view = { x: v[0], y: v[1], zoom: v[2] };
    this.invalidate();
  }

  /** Slots of the nodes that need DOM. The array changes only when that set changes. */
  getMounted = () => this.mounted;
  subscribeMounted = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  /** Hands the flow the element that shows a node, so that it can move it. */
  attach(slot: number, el: HTMLElement | null) {
    if (!el) return void this.els.delete(slot);
    this.els.set(slot, el);
    const { x, y } = this.nodes[slot].position;
    el.style.transform = `translate(${x}px,${y}px)`;
  }

  /** Shows dragged nodes above the others, as React Flow does for selected nodes. */
  private raise(slots: number[]) {
    for (const el of this.els.values()) el.style.zIndex = '';
    for (const slot of slots) this.els.get(slot)?.style.setProperty('z-index', '1000');
  }

  private invalidate() { this.raf ||= requestAnimationFrame(this.frame); }

  private frame = () => {
    this.raf = 0;
    const { x, y, zoom } = this.view;
    this.updateMounted();
    this.viewportEl.style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
    this.gpu?.draw(x, y, zoom, this.width, this.height, this.options.edgeColor ?? DEFAULT_COLOR, this.options.edgeWidth ?? 1);
  };

  private updateMounted() {
    const v = this.view;
    const m = this.mountedView;
    const covered = m && m.zoom === v.zoom && m.w === this.width && m.h === this.height
      && Math.abs(m.x - v.x) < MOUNT_MARGIN && Math.abs(m.y - v.y) < MOUNT_MARGIN;
    if (covered) return;
    this.mountedView = { ...v, w: this.width, h: this.height };
    const len = this.scratch.u32(this.nodes.length).length;
    const count = this.e.bs_visible(this.h, this.width, this.height, MOUNT_MARGIN, this.scratch.ptr, len) >>> 0;
    const next = Array.from(this.scratch.u32(len).subarray(0, count));
    for (const slot of this.gesture?.slots ?? []) if (!next.includes(slot)) next.push(slot);
    if (next.length === this.mounted.length && next.every((s, i) => s === this.mounted[i])) return;
    this.mounted = next;
    for (const fn of this.listeners) fn();
  }

  private onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 || this.gesture) return;
    const el = (ev.target as Element).closest<HTMLElement>('.react-flow__node');
    const slot = el ? this.slots.get(el.dataset.id!) : undefined;
    this.gesture = { kind: slot === undefined ? 'pan' : 'drag', pointer: ev.pointerId, x: ev.clientX, y: ev.clientY, slots: slot === undefined ? [] : [slot], started: false };
    this.container.setPointerCapture(ev.pointerId);
    if (slot !== undefined) {
      this.small.u32(1)[0] = slot;
      this.e.bs_drag_begin(this.h, this.small.ptr, 1);
    }
  };

  private onPointerMove = (ev: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.pointer !== ev.pointerId) return;
    if (g.kind === 'pan') {
      this.e.bs_pan(this.h, ev.clientX - g.x, ev.clientY - g.y);
      g.x = ev.clientX;
      g.y = ev.clientY;
      return this.readView();
    }
    if (!g.started) {
      // Like React Flow: a drag starts where the pointer crosses the threshold, not where it went down.
      if (Math.hypot(ev.clientX - g.x, ev.clientY - g.y) <= DRAG_THRESHOLD) return;
      g.started = true;
      if (g.kind === 'drag') this.raise(g.slots);
      g.x = ev.clientX;
      g.y = ev.clientY;
    }
    this.emitDrag(ev, true);
  };

  private onPointerUp = (ev: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.pointer !== ev.pointerId) return;
    if (g.started) this.emitDrag(ev, false);
    this.gesture = undefined;
  };

  private emitDrag(ev: PointerEvent, dragging: boolean) {
    const g = this.gesture!;
    const len = this.small.f64(g.slots.length * 2).length;
    this.e.bs_drag_to(this.h, ev.clientX - g.x, ev.clientY - g.y, this.small.ptr, len);
    const out = this.small.f64(len);
    this.onNodesChange?.(g.slots.map((slot, i) => ({
      type: 'position', id: this.nodes[slot].id, position: { x: out[i * 2], y: out[i * 2 + 1] }, dragging,
    })));
  }

  private onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    const rect = this.container.getBoundingClientRect();
    const delta = -ev.deltaY * (ev.deltaMode === 1 ? 0.05 : ev.deltaMode ? 1 : 0.002);
    this.e.bs_zoom_at(this.h, ev.clientX - rect.left, ev.clientY - rect.top, delta);
    this.readView();
  };

  destroy() {
    this.abort.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.raf);
    this.gpu?.destroy();
    this.scratch.free();
    this.small.free();
    this.e.bs_free(this.h);
    this.canvas.remove();
    this.viewportEl.remove();
  }
}
