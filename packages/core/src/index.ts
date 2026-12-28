import { type Changeset, EdgeChangeset, NodeChangeset } from './changes';
import { EdgeRenderer } from './gpu';
import { Input } from './input';
import type { Ends } from './paths';
import { MARKER_COLOR, SIDES, SvgEdges, svg } from './svg';
import type { EdgeChange, EdgeMarker, FitViewOptions, FlowEdge, FlowNode, FlowOptions, NodeChange, PaddingValue, Viewport, XY } from './types';
import { type Exports, loadCore, Scratch } from './wasm';

export * from './changes';
export * from './types';
export type { Side } from './paths';
export { createHandle, nodeClass, renderNodes } from './dom';

/** Nodes this many pixels outside the pane stay mounted, so short pans change no DOM. */
const MOUNT_MARGIN = 200;
/** Up to this many nodes, all of them stay mounted unless `onlyRenderVisibleElements` says otherwise. */
const KEEP_MOUNTED = 500;
export const NONE = 0xffffffff;
const NODE_ROW = 15;
const EDGE_ROW = 9;
const Z_BIAS = 1048576;
const EDGE_GPU = 8;
/** Edges to refresh one by one; above this, uploading all of them is cheaper. */
const FEW_EDGES = 64;
const SELECTED = 1, DRAGGABLE = 2, SELECTABLE = 4, HIDDEN = 8, EXPAND_PARENT = 16, HOST_DRAWN = 32;
const KINDS: Record<string, number> = { default: 0, straight: 1, step: 2, smoothstep: 3 };
/** Edge styles the GPU can draw. Any other style makes an edge SVG. */
const GPU_STYLES = new Set(['stroke', 'strokeWidth']);

/** A mounted node with its place in the flow. A new object whenever any of it changes. */
export interface Mounted { node: FlowNode; x: number; y: number; z: number; width: number; height: number }

const wasmUrl = new URL('../core.wasm', import.meta.url);
/** Starts loading the core early, so that the first flow appears sooner. */
export const preload = () => void loadCore(wasmUrl);

/** One flow bound to a container element. Has no dependency on React. */
export class Flow {
  readonly surface = document.createElement('div');
  readonly pane = document.createElement('div');
  readonly viewportEl = document.createElement('div');
  readonly nodesEl = document.createElement('div');
  /** Elements in here move and zoom with the nodes, and lie over them. */
  readonly portalEl = document.createElement('div');
  readonly overlay = svg('svg', 'react-flow__connectionline');
  options: FlowOptions;

  /** @internal */ readonly h: bigint;
  /** @internal */ readonly small: Scratch;
  private scratch: Scratch;
  private canvas = document.createElement('canvas');
  /** `undefined` until WebGPU has either started or failed. */
  private gpu?: EdgeRenderer | null;
  private svgEdges = new SvgEdges();
  private input: Input;

  private nodes: FlowNode[] = [];
  private edges: FlowEdge[] = [];
  /** Edges whose two nodes exist, in the core's order. */
  private live: FlowEdge[] = [];
  private slots = new Map<string, number>();
  /** x, y, z per slot. */
  private place = new Float64Array(0);
  private measured = new Map<string, { width: number; height: number }>();
  /** Slots whose handles were measured in their current form. */
  private known = new Set<string>();
  private handleIds = new Map<string, number>();
  private handleNames: string[] = [''];
  private typeSource = new Map<string, string>();
  private els = new Map<string, HTMLElement>();
  private moved = new Set<string>();
  private staleEdges: Set<number> | 'all' = new Set();
  /** Whether any edge may need SVG: because of its style, or because it is raised above nodes. */
  private anyHostDrawn = false;
  private anySelected = false;
  private svgStale = true;
  private view: Viewport = { x: 0, y: 0, zoom: 1 };
  /** @internal The view in the core. Ahead of `view` while an app with its own `viewport` decides. */
  wanted = this.view;
  private given?: Viewport;
  private shownZoom = 1;
  /** @internal */ width = 0;
  /** @internal */ height = 0;
  private raf = 0;
  private hoverRaf = 0;
  private fitPending: boolean;
  private mounted: readonly Mounted[] = [];
  private mountedSlots: number[] = [];
  private mountedView?: Viewport & { w: number; h: number; all: boolean };
  private listeners = new Set<() => void>();
  private viewListeners = new Set<() => void>();
  private abort = new AbortController();
  private paneObserver: ResizeObserver;
  private nodeObserver: ResizeObserver;
  private animation = 0;
  private destroyed = false;
  private optionKey = '';
  private nodeOptionKey = '';
  private colors = { edge: [0, 0, 0, 1], selected: [0, 0, 0, 1], marker: [0, 0, 0, 1] };

  static async create(container: HTMLElement, options: FlowOptions & { wasmUrl?: string | URL } = {}): Promise<Flow> {
    return new Flow(await loadCore(options.wasmUrl ?? wasmUrl), container, options);
  }

  private constructor(/** @internal */ readonly e: Exports, readonly container: HTMLElement, options: FlowOptions) {
    this.h = e.bf_new();
    this.scratch = new Scratch(e);
    this.small = new Scratch(e);
    this.options = options;
    this.fitPending = !!options.fitView;

    container.classList.add('react-flow');
    this.surface.className = 'react-flow__renderer';
    this.pane.className = 'react-flow__pane';
    this.viewportEl.className = 'react-flow__viewport';
    this.nodesEl.className = 'react-flow__nodes';
    this.portalEl.className = 'react-flow__viewport-portal';
    this.viewportEl.append(this.svgEdges.root, this.nodesEl, this.overlay, this.portalEl);
    this.surface.append(this.pane, this.canvas, this.viewportEl);
    container.prepend(this.surface);

    this.width = container.clientWidth;
    this.height = container.clientHeight;
    this.nodeObserver = new ResizeObserver((entries) => this.measure(entries.map((x) => x.target as HTMLElement)));
    this.paneObserver = new ResizeObserver(() => {
      this.width = container.clientWidth;
      this.height = container.clientHeight;
      this.invalidate();
    });
    this.paneObserver.observe(container);
    this.setOptions(options);
    if (options.defaultViewport && !options.viewport) this.setViewport(options.defaultViewport);
    this.input = new Input(this, this.abort.signal);
    void this.startGpu();
  }

  private async startGpu() {
    const gpu = this.options.webgpu === false ? null : await EdgeRenderer.create(this.canvas).catch(() => null);
    if (this.destroyed) return gpu?.destroy();
    this.gpu = gpu;
    this.uploadNodes();
    this.staleEdges = 'all';
    this.svgStale = true;
    this.invalidate();
  }

  /** Replaces the options. Cheap when nothing but callbacks changed. */
  setOptions(o: FlowOptions) {
    this.options = o;
    const { viewport } = o;
    const far = [[-Infinity, -Infinity], [Infinity, Infinity]];
    const [n, v] = [o.nodeExtent ?? far, o.translateExtent ?? far];
    const settings = [o.snapToGrid ? 1 : 0, ...(o.snapGrid ?? [15, 15]), o.elevateNodesOnSelect === false ? 0 : 1, o.connectionMode === 'loose' ? 1 : 0,
      o.minZoom ?? 0.5, o.maxZoom ?? 2, ...n[0], ...n[1], ...v[0], ...v[1], o.elevateEdgesOnSelect === false ? 0 : 1];
    const key = [...settings, o.edgeColor, o.selectedEdgeColor, o.edgeWidth, o.defaultMarkerColor, o.panOnDrag].join();
    const nodeKey = [o.nodesDraggable, o.elementsSelectable, o.nodeOrigin].join();
    if (key !== this.optionKey) {
      this.optionKey = key;
      this.small.f64(settings.length).set(settings);
      this.e.bf_configure(this.h, this.small.ptr, settings.length);
      this.pane.classList.toggle('draggable', o.panOnDrag === undefined || o.panOnDrag === true || (Array.isArray(o.panOnDrag) && o.panOnDrag.includes(0)));
      const css = getComputedStyle(this.container);
      this.colors.edge = rgba(o.edgeColor ?? (css.getPropertyValue('--xy-edge-stroke') || '#b1b1b7'));
      const marker = o.defaultMarkerColor ?? MARKER_COLOR;
      this.colors.marker = rgba(marker);
      this.svgEdges.markerColor = marker;
      this.colors.selected = rgba(o.selectedEdgeColor ?? (css.getPropertyValue('--xy-edge-stroke-selected') || '#555'));
      this.syncMoved();
      this.staleEdges = 'all';
      this.svgStale = true;
      this.invalidate();
    }
    if (nodeKey !== this.nodeOptionKey) {
      this.nodeOptionKey = nodeKey;
      if (this.nodes.length) this.replaceNodes(this.nodes);
    }
    if (viewport && viewport !== this.given) {
      cancelAnimationFrame(this.animation);
      this.e.bf_set_view(this.h, viewport.x, viewport.y, viewport.zoom, this.width, this.height);
      this.wanted = viewport;
      this.show(viewport);
    }
    this.given = viewport;
  }

  // ── Nodes ───────────────────────────────────────────────────────────────────────────────────

  isDraggable(n: FlowNode) { return n.draggable ?? this.options.nodesDraggable ?? true; }
  isSelectable(n: FlowNode) { return n.selectable ?? this.options.elementsSelectable ?? true; }

  private writeRow(row: Float64Array, o: number, n: FlowNode) {
    const size = this.measured.get(n.id);
    const origin = n.origin ?? this.options.nodeOrigin;
    const parent = n.parentId === undefined ? undefined : this.slots.get(n.parentId);
    const box = Array.isArray(n.extent) ? n.extent : undefined;
    row[o] = n.position.x;
    row[o + 1] = n.position.y;
    row[o + 2] = n.measured?.width ?? n.width ?? size?.width ?? n.initialWidth ?? 0;
    row[o + 3] = n.measured?.height ?? n.height ?? size?.height ?? n.initialHeight ?? 0;
    row[o + 4] = origin?.[0] ?? 0;
    row[o + 5] = origin?.[1] ?? 0;
    row[o + 6] = n.zIndex ?? 0;
    row[o + 7] = parent ?? NONE;
    row[o + 8] = (n.selected ? SELECTED : 0) | (this.isDraggable(n) ? DRAGGABLE : 0) | (this.isSelectable(n) ? SELECTABLE : 0)
      | (n.hidden ? HIDDEN : 0) | (n.expandParent ? EXPAND_PARENT : 0);
    row[o + 9] = box ? 1 : n.extent === 'parent' && parent !== undefined ? 2 : 0;
    row[o + 10] = box ? box[0][0] : -Infinity;
    row[o + 11] = box ? box[0][1] : -Infinity;
    row[o + 12] = box ? box[1][0] : Infinity;
    row[o + 13] = box ? box[1][1] : Infinity;
  }

  /** Applies a new node list. Objects with an unchanged reference are skipped. */
  setNodes(next: FlowNode[]) {
    const prev = this.nodes;
    if (prev === next) return;
    let same = prev.length === next.length;
    for (let i = 0; same && i < next.length; i++) same = prev[i].id === next[i].id;
    this.nodes = next;
    this.anySelected = next.some((n) => n.selected);
    if (!same) return this.replaceNodes(next);

    const changed: number[] = [];
    for (let i = 0; i < next.length; i++) if (prev[i] !== next[i]) changed.push(i);
    if (!changed.length) return;
    const rows = this.scratch.f64(changed.length * (NODE_ROW + 1));
    let remount = false;
    changed.forEach((slot, k) => {
      const n = next[slot];
      const o = k * (NODE_ROW + 1);
      rows[o] = slot;
      this.writeRow(rows, o + 1, n);
      if (prev[slot].hidden !== n.hidden) {
        remount = true;
        this.edgesAt(slot);
      }
      if (!prev[slot].selected !== !n.selected) this.edgesAt(slot);
      // Its handles may have changed while nobody was looking.
      if (!this.els.has(n.id) && (prev[slot].data !== n.data || prev[slot].type !== n.type)) this.known.delete(n.id);
    });
    this.e.bf_update_nodes(this.h, this.scratch.ptr, rows.length);
    if (remount) this.mountedView = undefined;
    this.syncMoved();
    this.updateMounted(new Set(changed));
    this.invalidate();
  }

  private replaceNodes(next: FlowNode[]) {
    const before = this.slots;
    this.slots = new Map(next.map((n, i) => [n.id, i]));
    const rows = this.scratch.f64(next.length * NODE_ROW);
    for (let i = 0; i < next.length; i++) {
      this.writeRow(rows, i * NODE_ROW, next[i]);
      rows[i * NODE_ROW + 14] = before.get(next[i].id) ?? NONE;
    }
    this.e.bf_set_nodes(this.h, this.scratch.ptr, rows.length);
    for (const id of before.keys()) {
      if (this.slots.has(id)) continue;
      this.known.delete(id);
      this.measured.delete(id);
    }
    this.place = new Float64Array(next.length * 3);
    this.typeSource.clear();
    for (const n of next) if (this.known.has(n.id)) this.typeSource.set(n.type ?? 'default', n.id);
    for (const [type, id] of this.typeSource) this.lendHandles(type, id);
    this.mountedView = undefined;
    this.syncMoved(false);
    this.uploadNodes();
    const edges = this.edges;
    this.edges = [];
    this.setEdges(edges);
    this.updateMounted();
    this.invalidate();
  }

  /** Lets unmeasured nodes of a type use the handles of a measured one, so off-screen edges start out right. */
  private lendHandles(type: string, from: string) {
    const slots: number[] = [];
    this.nodes.forEach((n, i) => { if ((n.type ?? 'default') === type && !this.known.has(n.id)) slots.push(i); });
    if (!slots.length) return;
    this.scratch.u32(slots.length).set(slots);
    this.e.bf_borrow_handles(this.h, this.slots.get(from)!, this.scratch.ptr, slots.length);
    this.staleEdges = 'all';
  }

  private uploadNodes() {
    const n = this.nodes.length;
    if (!this.gpu) return;
    const len = this.scratch.f32(n * 8).length;
    this.e.bf_write_gpu(this.h, 0, n, this.scratch.ptr, len);
    this.gpu.setNodes(this.scratch.f32(len));
  }

  /** Copies positions that changed in the core to the GPU and queues the DOM for the next frame. */
  private syncMoved(upload = true) {
    const n = this.nodes.length;
    if (!n) return;
    const len = this.scratch.f64(n * 4).length;
    const count = this.e.bf_take_dirty(this.h, this.scratch.ptr, len) >>> 0;
    if (!count) return;
    const rows = this.scratch.f64(len);
    const oneByOne = upload && (count * 4 < n || count < 16);
    for (let k = 0; k < count; k++) {
      const slot = rows[k * 4];
      this.place.set(rows.subarray(k * 4 + 1, k * 4 + 4), slot * 3);
      const id = this.nodes[slot].id;
      this.moved.add(id);
      if (!this.els.has(id)) this.mountedView = undefined;
      if (!this.gpu || !oneByOne) continue;
      this.small.reserve(32);
      this.e.bf_write_gpu(this.h, slot, slot + 1, this.small.ptr, 8);
      this.gpu.updateNode(slot, this.small.f32(8));
    }
    if (upload && !oneByOne) this.uploadNodes();
    this.svgStale = true;
  }

  getNodes() { return this.nodes; }
  getNode(id: string): FlowNode | undefined { return this.nodes[this.slots.get(id) ?? -1]; }
  /** @internal */ slotOf(id: string | undefined) { return id === undefined ? undefined : this.slots.get(id); }
  /** @internal */ nodeAt(slot: number) { return this.nodes[slot]; }
  /** @internal */ element(id: string) { return this.els.get(id); }

  /** A node's absolute position and size. */
  getRect(id: string) {
    const slot = this.slots.get(id);
    if (slot === undefined) return undefined;
    this.small.reserve(40);
    this.e.bf_node_rect(this.h, slot, this.small.ptr, 5);
    const [x, y, width, height] = this.small.f64(5);
    return { x, y, width, height };
  }

  // ── Mounted nodes ───────────────────────────────────────────────────────────────────────────

  /** The nodes that need DOM. The array changes only when one of its entries does. */
  getMounted = () => this.mounted;
  subscribeMounted = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  /** Hands the flow the element that shows a node, so that it can place and measure it. */
  attach(id: string, el: HTMLElement | null) {
    const old = this.els.get(id);
    if (old && old !== el) this.nodeObserver.unobserve(old);
    if (!el) return void this.els.delete(id);
    this.els.set(id, el);
    this.placeElement(id, el);
    this.nodeObserver.observe(el);
  }

  private placeElement(id: string, el: HTMLElement) {
    const slot = this.slots.get(id);
    if (slot === undefined) return;
    const o = slot * 3;
    const node = this.nodes[slot];
    el.style.transform = `translate(${this.place[o]}px,${this.place[o + 1]}px)`;
    if (node.style?.zIndex === undefined) el.style.zIndex = String(this.place[o + 2]);
    const size = this.measured.get(id);
    el.style.visibility = (node.measured?.width ?? node.width ?? size?.width) ? '' : 'hidden';
  }

  /** Measures nodes again after their handles changed. */
  updateNodeInternals(ids: string | string[]) {
    const list = [ids].flat();
    for (const id of list) this.known.delete(id);
    this.measure(list.map((id) => this.els.get(id)).filter((el) => el !== undefined));
  }

  private measure(els: HTMLElement[]) {
    const changes: NodeChange[] = [];
    const fresh: number[] = [];
    for (const el of els) {
      const id = el.dataset.id!;
      const slot = this.slots.get(id);
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (slot === undefined || this.els.get(id) !== el || !width || !height) continue;
      const node = this.nodes[slot];
      const old = this.getRect(id)!;
      const resized = old.width !== width || old.height !== height;
      if (!resized && this.known.has(id)) continue;
      const list = this.readHandles(el);
      const rows = this.small.f64(Math.max(1, list.length * 7));
      list.forEach((h, k) => rows.set(h, k * 7));
      if (this.e.bf_measure(this.h, slot, width, height, this.small.ptr, list.length * 7)) this.edgesAt(slot);
      this.known.add(id);
      fresh.push(slot);
      const type = node.type ?? 'default';
      if (!this.typeSource.has(type)) {
        this.typeSource.set(type, id);
        this.lendHandles(type, id);
      }
      if (!resized) continue;
      this.measured.set(id, { width, height });
      this.moved.add(id);
      changes.push({ id, type: 'dimensions', dimensions: { width, height } });
    }
    if (!fresh.length) return;
    if (fresh.some((slot) => this.nodes[slot].expandParent)) {
      this.scratch.u32(fresh.length).set(fresh);
      changes.push(...this.readChanges(this.e.bf_expand_for(this.h, this.scratch.ptr, fresh.length)).nodes);
    }
    this.syncMoved();
    // Nodes without a size were mounted to be measured. Those off screen can go again.
    if (changes.length) this.mountedView = undefined;
    if (changes.length) this.updateMounted(new Set(changes.map((c) => this.slots.get(c.id)!)));
    this.emit({ nodes: changes, edges: [] });
    this.invalidate();
  }

  private readHandles(el: HTMLElement): number[][] {
    const box = el.getBoundingClientRect();
    return Array.from(el.querySelectorAll<HTMLElement>('.react-flow__handle'), (h) => {
      const r = h.getBoundingClientRect();
      return [h.classList.contains('source') ? 1 : 0, this.handleId(h.dataset.handleid), SIDES.indexOf(h.dataset.handlepos as any),
        (r.left - box.left) / this.shownZoom, (r.top - box.top) / this.shownZoom, h.offsetWidth, h.offsetHeight];
    });
  }

  /** @internal A number for a handle id. 0 stands for no id. */
  handleId(name: string | null | undefined) {
    if (!name) return 0;
    let id = this.handleIds.get(name);
    if (!id) {
      id = this.handleNames.push(name) - 1;
      this.handleIds.set(name, id);
    }
    return id;
  }
  /** @internal */ handleName(id: number) { return this.handleNames[id] || null; }

  private awayView?: Viewport & { w: number; h: number; mounted: readonly Mounted[] };

  /** Marks mounted nodes that are off screen, so that the browser skips painting them and keeps what they remember. */
  private updateAway() {
    const v = this.view;
    const m = this.awayView;
    if (m && m.mounted === this.mounted && m.zoom === v.zoom && m.w === this.width && m.h === this.height
      && Math.abs(m.x - v.x) < MOUNT_MARGIN && Math.abs(m.y - v.y) < MOUNT_MARGIN) return;
    this.awayView = { ...v, w: this.width, h: this.height, mounted: this.mounted };
    const n = this.nodes.length;
    const count = this.e.bf_visible(this.h, this.width, this.height, MOUNT_MARGIN, this.scratch.ptr, this.scratch.u32(n).length) >>> 0;
    const near = new Set(this.scratch.u32(n).subarray(0, count));
    this.mounted.forEach((item, i) => {
      const el = this.els.get(item.node.id);
      const away = !!item.width && !!item.height && !near.has(this.mountedSlots[i]) && item.node.id !== this.input.held;
      if (!el || away === ('away' in el.dataset)) return;
      if (away) {
        el.style.containIntrinsicSize = `${item.width}px ${item.height}px`;
        el.dataset.away = '';
      } else delete el.dataset.away;
    });
  }

  private updateMounted(changed?: Set<number>) {
    const v = this.view;
    const m = this.mountedView;
    const all = !(this.options.onlyRenderVisibleElements ?? this.nodes.length > KEEP_MOUNTED);
    const covered = m && m.all === all && (all || m.zoom === v.zoom && m.w === this.width && m.h === this.height
      && Math.abs(m.x - v.x) < MOUNT_MARGIN && Math.abs(m.y - v.y) < MOUNT_MARGIN);
    if (covered && !changed?.size && !this.moved.size) return;
    let slots = this.mountedSlots;
    if (!covered) {
      this.mountedView = { ...v, w: this.width, h: this.height, all };
      const n = this.nodes.length;
      const count = this.e.bf_visible(this.h, this.width, this.height, all ? 1e12 : MOUNT_MARGIN, this.scratch.ptr, this.scratch.u32(n).length) >>> 0;
      slots = Array.from(this.scratch.u32(n).subarray(0, count));
      // Removing a grabbed element would end its touch gesture.
      const held = this.slots.get(this.input?.held ?? '');
      if (held !== undefined && !slots.includes(held)) slots.push(held);
    }
    const old = new Map(this.mounted.map((x) => [x.node.id, x]));
    let same = slots.length === this.mounted.length;
    const next = slots.map((slot, i) => {
      const node = this.nodes[slot];
      const was = old.get(node.id);
      const o = slot * 3;
      const [x, y, z] = [this.place[o], this.place[o + 1], this.place[o + 2]];
      const width = node.measured?.width ?? node.width ?? this.measured.get(node.id)?.width ?? 0;
      const height = node.measured?.height ?? node.height ?? this.measured.get(node.id)?.height ?? 0;
      if (was && was.node === node && was.x === x && was.y === y && was.z === z && was.width === width && was.height === height) {
        if (was !== this.mounted[i]) same = false;
        return was;
      }
      same = false;
      return { node, x, y, z, width, height };
    });
    this.mountedSlots = slots;
    if (same) return;
    this.mounted = next;
    for (const fn of this.listeners) fn();
  }

  // ── Edges ───────────────────────────────────────────────────────────────────────────────────

  setEdges(edges: FlowEdge[]) {
    if (this.edges === edges) return;
    this.edges = edges;
    this.live = edges.filter((e) => this.slots.has(e.source) && this.slots.has(e.target));
    this.anyHostDrawn = false;
    let heads = 0;
    this.gpuEdges = false;
    const selectable = this.options.elementsSelectable ?? true;
    const rows = this.scratch.u32(this.live.length * EDGE_ROW);
    this.live.forEach((e, i) => {
      const o = i * EDGE_ROW;
      const kind = KINDS[e.type ?? 'default'] ?? 0;
      const s = e.style;
      const [start, end] = [headBits(e.markerStart, s?.stroke), headBits(e.markerEnd, s?.stroke)];
      const mixed = start && end && (start ^ end) & OWN_COLOR;
      const head = start < 0 || end < 0 || mixed ? 0 : ((start & 3) << 12) | ((end & 3) << 14) | ((start | end) & OWN_COLOR);
      heads |= head;
      const host = start < 0 || end < 0 || mixed || kind > 1 || KINDS[e.type ?? 'default'] === undefined || e.animated || e.label !== undefined || e.className || (s && Object.keys(s).some((k) => !GPU_STYLES.has(k)));
      if (host || e.selected || e.zIndex || this.getNode(e.source)!.parentId || this.getNode(e.target)!.parentId) this.anyHostDrawn = true;
      else this.gpuEdges = true;
      rows[o] = this.slots.get(e.source)!;
      rows[o + 1] = this.slots.get(e.target)!;
      rows[o + 2] = this.handleId(e.sourceHandle);
      rows[o + 3] = this.handleId(e.targetHandle);
      rows[o + 4] = kind;
      rows[o + 5] = (e.selected ? SELECTED : 0) | (e.selectable ?? selectable ? SELECTABLE : 0) | (e.hidden ? HIDDEN : 0) | (host ? HOST_DRAWN : 0);
      rows[o + 6] = s?.stroke ? packed(s.stroke) : 0;
      rows[o + 7] = s?.strokeWidth ? Math.min(4095, Math.round(parseFloat(s.strokeWidth) * 16)) : 0;
      rows[o + 7] |= head;
      rows[o + 8] = (e.zIndex ?? 0) + Z_BIAS;
    });
    this.e.bf_set_edges(this.h, this.scratch.ptr, rows.length);
    this.gpuHeads = heads !== 0;
    this.staleEdges = 'all';
    this.svgStale = true;
    this.invalidate();
  }

  getEdges() { return this.edges; }
  /** @internal */ edgeIndexAt(px: number, py: number) {
    if (!this.live.length) return undefined;
    // React Flow's invisible hit area is 20 flow units wide.
    const i = this.e.bf_edge_at(this.h, px, py, 10) >>> 0;
    return i === NONE ? undefined : i;
  }
  /** @internal */ edgeAt(index: number) { return this.live[index]; }
  /** @internal */ edgeIndex(id: string | undefined) { return this.live.findIndex((e) => e.id === id); }

  private edgesAt(slot: number) {
    if (this.staleEdges !== 'all') this.staleEdges.add(slot);
    this.svgStale = true;
  }

  private gpuHeads = false;
  /** Whether the GPU has any edge to draw. */
  private gpuEdges = false;
  private gpuShown?: boolean;

  private uploadEdges() {
    const stale = this.staleEdges;
    if (!this.gpu || (stale !== 'all' && !stale.size)) return;
    this.staleEdges = new Set();
    if (stale !== 'all' && stale.size <= FEW_EDGES) {
      const width = EDGE_GPU + 1;
      const len = this.small.u32(FEW_EDGES * width).length;
      let fits = true;
      for (const slot of stale) {
        const count = this.e.bf_node_edges_gpu(this.h, slot, this.small.ptr, len) >>> 0;
        if (count > FEW_EDGES) { fits = false; break; }
        const rows = this.small.u32(len);
        for (let k = 0; k < count; k++) this.gpu.updateEdge(rows[k * width], rows.subarray(k * width + 1, (k + 1) * width));
      }
      if (fits) return;
    }
    const len = this.scratch.u32(this.live.length * EDGE_GPU).length;
    this.e.bf_edges_gpu(this.h, this.scratch.ptr, len);
    this.gpu.setEdges(this.scratch.u32(len));
  }

  private drawSvgEdges() {
    // While WebGPU is starting, wait instead of drawing SVG for a few frames.
    if (this.gpu === undefined || (this.gpu && !this.anyHostDrawn && !this.anySelected && this.svgEdges.empty) || !this.svgStale) return;
    this.svgStale = false;
    const n = this.live.length;
    const count = n ? this.e.bf_visible_edges(this.h, this.width, this.height, MOUNT_MARGIN, this.gpu ? 1 : 0, this.scratch.ptr, this.scratch.u32(n).length) >>> 0 : 0;
    const list = Array.from(this.scratch.u32(n).subarray(0, count));
    this.svgEdges.update(this.e, this.small, list.map((i) => this.live[i]), (k): (Ends & { z: number }) | null => {
      this.small.reserve(56);
      if (!this.e.bf_edge_ends(this.h, list[k], this.small.ptr, 7)) return null;
      const o = this.small.f64(7);
      return { sourceX: o[0], sourceY: o[1], sourcePosition: SIDES[o[2]], targetX: o[3], targetY: o[4], targetPosition: SIDES[o[5]], z: o[6] };
    });
  }

  // ── Changes ─────────────────────────────────────────────────────────────────────────────────

  /** @internal Reads pending changes. The first `dragged` of them carry the `dragging` flag. */
  readChanges(count: number, dragged = 0, dragging = false): { nodes: NodeChange[]; edges: EdgeChange[] } {
    const out = { nodes: [] as NodeChange[], edges: [] as EdgeChange[] };
    if (!count) return out;
    const len = this.scratch.f64(count * 4).length;
    this.e.bf_changes(this.h, this.scratch.ptr, len);
    const rows = this.scratch.f64(len);
    for (let k = 0; k < count; k++) {
      const [slot, kind, a, b] = rows.subarray(k * 4, k * 4 + 4);
      if (kind === 3) {
        out.edges.push({ id: this.live[slot].id, type: 'select', selected: a === 1 });
        continue;
      }
      const id = this.nodes[slot].id;
      if (kind === 0) out.nodes.push(k < dragged ? { id, type: 'position', position: { x: a, y: b }, dragging } : { id, type: 'position', position: { x: a, y: b } });
      else if (kind === 1) out.nodes.push({ id, type: 'dimensions', setAttributes: true, dimensions: { width: a, height: b } });
      else out.nodes.push({ id, type: 'select', selected: a === 1 });
    }
    return out;
  }

  /** @internal */
  emit(changes: { nodes: NodeChange[]; edges: EdgeChange[] }) {
    if (changes.nodes.length) this.options.onNodesChange?.(new NodeChangeset(changes.nodes) as Changeset<FlowNode, NodeChange>);
    if (changes.edges.length) this.options.onEdgesChange?.(new EdgeChangeset(changes.edges) as Changeset<FlowEdge, EdgeChange>);
  }

  /** Deletes nodes with their children and edges, by reporting `remove` changes. */
  async deleteElements({ nodes = [], edges = [] }: { nodes?: { id: string }[]; edges?: { id: string }[] }) {
    const gone = new Set(nodes.map((n) => n.id));
    const children = new Map<string, FlowNode[]>();
    for (const n of this.nodes) {
      if (n.deletable === false) gone.delete(n.id);
      else if (n.parentId) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
    }
    // A Set visits items that are added while it is being read.
    for (const id of gone) for (const child of children.get(id) ?? []) gone.add(child.id);
    const cut = new Set(edges.map((e) => e.id));
    let items = {
      nodes: this.nodes.filter((n) => gone.has(n.id)),
      edges: this.edges.filter((e) => e.deletable !== false && (cut.has(e.id) || gone.has(e.source) || gone.has(e.target))),
    };
    if (this.options.onBeforeDelete) {
      const answer = await this.options.onBeforeDelete(items);
      if (answer === false) items = { nodes: [], edges: [] };
      else if (answer !== true) items = answer;
    }
    const o = this.options;
    if (items.edges.length) {
      o.onEdgesDelete?.(items.edges);
      this.emit({ nodes: [], edges: items.edges.map((e) => ({ id: e.id, type: 'remove' })) });
    }
    if (items.nodes.length) {
      o.onNodesDelete?.(items.nodes);
      this.emit({ nodes: items.nodes.map((n) => ({ id: n.id, type: 'remove' })), edges: [] });
    }
    if (items.nodes.length || items.edges.length) o.onDelete?.(items);
    return { deletedNodes: items.nodes, deletedEdges: items.edges };
  }

  // ── Viewport ────────────────────────────────────────────────────────────────────────────────

  getViewport = (): Viewport => this.view;
  subscribeViewport = (fn: () => void) => {
    this.viewListeners.add(fn);
    return () => void this.viewListeners.delete(fn);
  };

  setViewport(v: Viewport, { duration = 0 }: { duration?: number } = {}) {
    cancelAnimationFrame(this.animation);
    if (duration <= 0) return this.jump(v);
    const from = this.view;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const zoom = from.zoom * (v.zoom / from.zoom) ** k;
      // Follow the point that stays put between both views, so that zooming doesn't swing sideways.
      const p = v.zoom === from.zoom ? k : (zoom - from.zoom) / (v.zoom - from.zoom);
      this.jump(t === 1 ? v : { x: from.x + (v.x - from.x) * p, y: from.y + (v.y - from.y) * p, zoom });
      if (t < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  private jump(v: Viewport) {
    this.e.bf_set_view(this.h, v.x, v.y, v.zoom, this.width, this.height);
    this.viewChanged();
  }

  private show(v: Viewport) {
    if (v.x === this.view.x && v.y === this.view.y && v.zoom === this.view.zoom) return;
    this.view = v;
    this.svgStale = true;
    this.invalidate();
    for (const fn of this.viewListeners) fn();
  }

  /** @internal Reads the view back after the core moved it. */
  viewChanged() {
    this.small.reserve(24);
    this.e.bf_view(this.h, this.small.ptr, 3);
    const [x, y, zoom] = this.small.f64(3);
    const v = this.wanted;
    if (x === v.x && y === v.y && zoom === v.zoom) return false;
    this.wanted = { x, y, zoom };
    // An app that passes `viewport` decides what is shown.
    if (!this.options.viewport) this.show(this.wanted);
    this.options.onViewportChange?.(this.wanted);
    return true;
  }

  /** @internal Stops a running viewport animation, because the user took over. */
  stopAnimation() { cancelAnimationFrame(this.animation); }

  zoomTo(zoom: number, options?: { duration?: number }) {
    const { x, y, zoom: z } = this.view;
    const next = Math.min(this.options.maxZoom ?? 2, Math.max(this.options.minZoom ?? 0.5, zoom));
    const [cx, cy] = [this.width / 2, this.height / 2];
    this.setViewport({ x: cx - ((cx - x) / z) * next, y: cy - ((cy - y) / z) * next, zoom: next }, options);
  }
  zoomIn(options?: { duration?: number }) { this.zoomTo(this.view.zoom * 1.2, options); }
  zoomOut(options?: { duration?: number }) { this.zoomTo(this.view.zoom / 1.2, options); }
  setCenter(x: number, y: number, { zoom = this.options.maxZoom ?? 2, duration }: { zoom?: number; duration?: number } = {}) {
    this.setViewport({ x: this.width / 2 - x * zoom, y: this.height / 2 - y * zoom, zoom }, { duration });
  }

  /** Shows all nodes, or those given. Returns false if there is nothing to show yet. */
  fitView(o: FitViewOptions = {}): boolean {
    const slots = o.nodes ? o.nodes.map((n) => this.slots.get(n.id)).filter((s) => s !== undefined) : this.nodes.map((_, i) => i);
    if (!slots.length || !this.width || !this.height) return false;
    this.scratch.u32(slots.length).set(slots);
    this.small.reserve(32);
    if (this.e.bf_bounds(this.h, this.scratch.ptr, slots.length, this.small.ptr, 4)) return false;
    const [x, y, w, h] = this.small.f64(4);
    const p = o.padding ?? '5%';
    const side = typeof p === 'object' ? p : { x: p, y: p };
    const [top, bottom] = [side.top, side.bottom].map((v) => pixels(v ?? side.y ?? 0, this.height));
    const [left, right] = [side.left, side.right].map((v) => pixels(v ?? side.x ?? 0, this.width));
    this.e.bf_fit(x, y, w, h, this.width, this.height, o.minZoom ?? this.options.minZoom ?? 0.5, o.maxZoom ?? this.options.maxZoom ?? 2, top, right, bottom, left, this.small.ptr, 3);
    const [vx, vy, zoom] = this.small.f64(3);
    this.setViewport({ x: vx, y: vy, zoom }, o);
    return true;
  }

  screenToFlowPosition(p: XY): XY {
    const b = this.container.getBoundingClientRect();
    const v = this.view;
    return { x: (p.x - b.left - v.x) / v.zoom, y: (p.y - b.top - v.y) / v.zoom };
  }
  flowToScreenPosition(p: XY): XY {
    const b = this.container.getBoundingClientRect();
    const v = this.view;
    return { x: p.x * v.zoom + v.x + b.left, y: p.y * v.zoom + v.y + b.top };
  }

  // ── Drawing and input ───────────────────────────────────────────────────────────────────────

  /** @internal */ invalidate() { if (!this.destroyed) this.raf ||= requestAnimationFrame(this.frame); }

  /** @internal At most one hover check per frame, without redrawing. */
  invalidateHover(check: () => void) {
    this.hoverRaf ||= requestAnimationFrame(() => { this.hoverRaf = 0; if (!this.destroyed) check(); });
  }

  /** Everything visible changes here, so that DOM and canvas always show the same moment. */
  private frame = () => {
    this.raf = 0;
    if (this.fitPending && this.fitView(this.options.fitViewOptions)) {
      this.fitPending = false;
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    const { x, y, zoom } = this.view;
    this.updateMounted();
    for (const id of this.moved) {
      const el = this.els.get(id);
      if (!el) continue;
      this.placeElement(id, el);
      delete el.dataset.away;
    }
    this.moved.clear();
    if (this.mountedView?.all) this.updateAway();
    this.shownZoom = zoom;
    this.viewportEl.style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
    this.input.frame();
    this.uploadEdges();
    this.drawSvgEdges();
    if (!this.gpu) return;
    // A canvas under the nodes costs time even when it is empty.
    if (this.gpuShown !== this.gpuEdges) this.canvas.style.display = (this.gpuShown = this.gpuEdges) ? '' : 'none';
    if (!this.gpuEdges) return;
    this.gpu.heads = this.gpuHeads;
    this.gpu.draw(x, y, zoom, this.width, this.height, this.colors.edge, this.colors.selected, this.colors.marker, this.options.edgeWidth ?? 1);
  };

  /** Handles a click that bubbled to the container. A host that delivers its own events, like React, calls this. */
  click(ev: MouseEvent) { this.input.click(ev); }
  keydown(ev: KeyboardEvent) { this.input.keydown(ev); }
  /** @internal Per-handle callbacks. */ readonly handleOptions = new WeakMap<Element, Pick<FlowOptions, 'isValidConnection' | 'onConnect'>>();
  getConnection = () => this.input.connection;
  subscribeConnection = (fn: () => void) => this.input.subscribeConnection(fn);

  destroy() {
    this.destroyed = true;
    this.abort.abort();
    this.input.destroy();
    this.paneObserver.disconnect();
    this.nodeObserver.disconnect();
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.animation);
    this.gpu?.destroy();
    this.scratch.free();
    this.small.free();
    this.e.bf_free(this.h);
    this.surface.remove();
  }
}

let probe: CanvasRenderingContext2D | undefined;
const cache = new Map<string, number>();
/** A CSS colour as 0xRRGGBBAA. */
const pixels = (v: PaddingValue, size: number) => Math.floor(typeof v === 'number' ? v : v.endsWith('%') ? size * parseFloat(v) * 0.01 : parseFloat(v)) || 0;

/** An arrowhead takes its colour from the edge's own stroke. */
const OWN_COLOR = 1 << 16;
/** An arrowhead for the GPU: 0 for none, 1 open, 2 closed, plus `OWN_COLOR`; -1 if only SVG can draw it. */
function headBits(m: EdgeMarker | string | undefined, stroke?: string): number {
  if (!m) return 0;
  if (typeof m === 'string' || m.width || m.height || m.orient || m.strokeWidth || (m.markerUnits && m.markerUnits !== 'strokeWidth')) return -1;
  if (m.color && m.color !== stroke) return -1;
  return (m.type === 'arrow' ? 1 : 2) | (m.color ? OWN_COLOR : 0);
}

function packed(css: string): number {
  let c = cache.get(css);
  if (c === undefined) {
    probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000';
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    c = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    cache.set(css, c);
  }
  return c;
}
const rgba = (css: string) => { const c = packed(css.trim()); return [c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255].map((v) => v / 255); };
