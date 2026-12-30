import { type Changeset, EdgeChangeset, NodeChangeset } from './changes';
import { GlRenderer } from './gl';
import { GpuRenderer, type Renderer } from './gpu';
import { boundsOf, getViewportForBounds, type Rect } from './graph';
import { createInstance, type FlowInstance } from './instance';
import { Input, type ResizeOptions } from './input';
import { type Piece, pieceDistance, type Place, type Route, routePieces, routesOf } from './route';
import { arrange, type Bends, type LayoutOptions } from './layout';
import type { Ends } from './paths';
import { DEVELOPMENT, type ErrorId, MESSAGES, warn } from './errors';
import { between, cubic, type Deferred, type Motion } from './motion';
import { dress, knownType, MARKER_COLOR, SIDES, SvgEdges, svg } from './svg';
import { type ChangeMiddleware, type Interaction, type Labels, LABELS } from './types';
import type { ConnectionState, DrawnEdge, EdgeChange, EdgeMarker, FitViewOptions, FlowEdge, FlowNode, FlowOptions, InternalNode, NodeChange, NodeConnection, NodeHandle, Selection, Viewport, XY } from './types';
import { type Exports, loadCore, Scratch } from './wasm';

export * from './changes';
export { DEVELOPMENT, MESSAGES, type OnError, warn } from './errors';
export type { Deferred, Motion } from './motion';
export * from './types';
export type { Ends, PathResult, Side, SmoothStepParams } from './paths';
export { createHandle, createResizer, RESIZE_CORNERS, RESIZE_LINES, nodeClass, renderEdges, renderNodes } from './dom';
export * from './extras';
export * from './graph';
export type { FlowInstance } from './instance';
export { isMac, isTyping, type KeyCode, Keys } from './keys';
export type { Bends, LayoutDirection, LayoutOptions } from './layout';
export type { ResizeOptions, ResizeParams } from './input';
export { type Place, type Route, routePath as getRoutedPath } from './route';
export { stillPicture, type StillPicture } from './still';
export { anchorAt, edgeClass, edgeLabel, knownType } from './svg';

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
/** In the style bits of an edge on the GPU. */
const GPU_HIDDEN = 64;
const KINDS: Record<string, number> = { default: 0, straight: 1, step: 2, smoothstep: 3 };
/** An edge whose path only the host knows. */
const OWN_KIND = 4;
/** Edge styles the GPU can draw. Any other style makes an edge SVG. */
const GPU_STYLES = new Set(['stroke', 'strokeWidth']);

/** A mounted node with its place in the flow. A new object whenever any of it changes. */
export interface Mounted { /** Whether other nodes are inside it. */ parent: boolean; node: FlowNode; x: number; y: number; z: number; width: number; height: number }

const wasmUrl = new URL('../core.wasm', import.meta.url);
/** Starts loading the core early, so that the first flow appears sooner. */
export const preload = () => void loadCore(wasmUrl);
/**
 * Resolves when the core has loaded and functions such as `getBezierPath` can be called. On a server, wait for it before
 * rendering. Name the file if a bundler has moved this code away from it: `import.meta.resolve('@grunewaldlabs/blood-flow-core/core.wasm')`.
 */
export const ready = async (file: string | URL = wasmUrl) => void (await loadCore(file));

/** Arranges nodes without a flow. Sizes come from `measured` or `width` and `height`, or else are taken to be 150 by 40. */
export async function layout<N extends FlowNode>(nodes: N[], edges: FlowEdge[], options: LayoutOptions & { nodeOrigin?: [number, number] } = {}): Promise<{ nodes: N[]; bends: Bends }> {
  const e = await loadCore(wasmUrl);
  const s = new Scratch(e);
  const { changes, bends } = arrange(e, s, nodes, edges, (n) => ({ width: n.measured?.width ?? n.width ?? n.initialWidth ?? 150, height: n.measured?.height ?? n.height ?? n.initialHeight ?? 40 }), options, options.nodeOrigin);
  s.free();
  return { nodes: new NodeChangeset(changes).applyTo(nodes) as N[], bends };
}
let flows = 0;
const NO_BENDS: Bends = {};

/** One flow bound to a container element. Has no dependency on React. */
export class Flow {
  readonly surface = document.createElement('div');
  readonly pane = document.createElement('div');
  readonly viewportEl = document.createElement('div');
  readonly nodesEl = document.createElement('div');
  /** Elements in here move and zoom with the nodes, and lie over them. */
  readonly portalEl = document.createElement('div');
  readonly overlay = svg('svg', 'react-flow__connectionline');
  /** Edges that the host draws go in here, each in an `svg` of its own. */
  readonly ownEdgesEl = document.createElement('div');
  /** Moves and zooms with the edges, and lies over them but under the nodes. */
  readonly labelsEl = document.createElement('div');
  readonly id = `bf-${++flows}`;
  options: FlowOptions;
  /** What the options say, before `override`. */
  private givenOptions: FlowOptions;
  private overrides: Partial<FlowOptions> = {};
  /** React Flow's instance: what `useReactFlow` returns. */
  readonly instance: FlowInstance;

  /** @internal */ readonly h: bigint;
  /** @internal */ readonly small: Scratch;
  private scratch: Scratch;
  private canvas = document.createElement('canvas');
  /**
   * Clear, and over the canvas. The browser then paints all nodes together: one layer has to hold the sheet and them.
   * Without it, it compares every node with every other on each frame, to find out which of them touch the canvas.
   */
  private sheet = document.createElement('div');
  private spoken = document.createElement('div');
  /** Draws with WebGPU, or with WebGL where that is missing. `undefined` until it has started, null if neither works. */
  private gpu?: Renderer | null;
  /** @internal */ readonly svgEdges = new SvgEdges(this.edgeRules());
  /** Take the focus when it arrives by the Tab key while edges are on the GPU, where it can't go. */
  private gates = [document.createElement('i'), document.createElement('i')];
  /** Every edge is SVG, because the keyboard is among them. */
  private tabbing = false;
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
  /** The size that a node had when its handles were read. */
  private readAt = new Map<string, number>();
  private handles = new Map<string, InternalNode['internals']['handleBounds']>();
  private internals = new Map<string, InternalNode>();
  /** Nodes whose handles must be read again after the host has drawn them. */
  private remeasure = new Set<string>();
  private renew = false;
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
  private mountedView?: Viewport & { w: number; h: number; all: boolean; far: boolean };
  private listeners = new Set<() => void>();
  private viewListeners = new Set<() => void>();
  private nodeListeners = new Set<() => void>();
  private edgeListeners = new Set<() => void>();
  private optionListeners = new Set<() => void>();
  private selectionListeners = new Set<(s: Selection) => void>();
  private moveListeners = new Set<MoveListener>();
  private selectionKey?: string;
  private selectionQueued = false;
  private layoutDue = false;
  private laidOut = false;
  private layoutKey = '';
  private lastBends = NO_BENDS;
  private routes = new Map<string, { given: Route; now: Route; dx: number; dy: number }>();
  /** Whether the GPU draws an edge, by its index. Only kept while there are routes. */
  private gpuDraws: boolean[] = [];
  /** The routed edges on the GPU, by their index, with the stretches they are drawn as. */
  private onGpu = new Map<number, { pieces: Piece[]; straight: boolean; box: [number, number, number, number]; dx: number; dy: number }>();
  /** Frames left to wait for the host to apply changes. */
  private awaiting = 0;
  private waiters: { frames: number; done: () => void }[] = [];
  private animated: Promise<boolean> = Promise.resolve(true);
  private stopped?: (arrived?: boolean) => void;
  private abort = new AbortController();
  private paneObserver: ResizeObserver;
  private nodeObserver: ResizeObserver;
  private animation = 0;
  private destroyed = false;
  private optionKey = '';
  private nodeOptionKey = '';
  private edgeOptionKey = '';
  private merged = new WeakMap<FlowEdge, FlowEdge>();
  private mergedWith?: Partial<FlowEdge>;
  private colors = { edge: [0, 0, 0, 1], selected: [0, 0, 0, 1], marker: [0, 0, 0, 1] };

  static async create(container: HTMLElement, options: FlowOptions & { wasmUrl?: string | URL } = {}): Promise<Flow> {
    return new Flow(await loadCore(options.wasmUrl ?? wasmUrl), container, options);
  }

  private constructor(/** @internal */ readonly e: Exports, readonly container: HTMLElement, options: FlowOptions) {
    this.h = e.bf_new();
    this.scratch = new Scratch(e);
    this.small = new Scratch(e);
    this.options = this.givenOptions = options;
    this.fitPending = !!options.fitView;
    this.layoutDue = !!options.autoLayout;
    this.instance = createInstance(this);
    this.svgEdges.onDrawn = () => { for (const fn of this.drawnListeners) fn(); };

    container.classList.add('react-flow');
    this.surface.className = 'react-flow__renderer';
    this.pane.className = 'react-flow__pane';
    this.viewportEl.className = 'react-flow__viewport xyflow__viewport react-flow__container';
    this.nodesEl.className = 'react-flow__nodes';
    this.portalEl.className = 'react-flow__viewport-portal';
    this.ownEdgesEl.className = 'react-flow__edges';
    this.labelsEl.className = 'react-flow__edgelabel-renderer';
    for (const [i, gate] of this.gates.entries()) {
      gate.className = 'react-flow__edge-gate';
      gate.addEventListener('focus', () => this.enterEdges(i === 0));
    }
    this.viewportEl.append(this.gates[0], this.svgEdges.root, this.ownEdgesEl, this.gates[1], this.labelsEl, this.nodesEl, this.overlay, this.portalEl);
    this.viewportEl.addEventListener('focusout', (ev) => {
      if (this.tabbing && !(ev.relatedTarget as Element | null)?.closest?.('.react-flow__edge')) this.leaveEdges();
    });
    // Nothing shows until it has been arranged.
    if (options.autoLayout) this.surface.style.opacity = '0';
    this.sheet.className = 'react-flow__sheet';
    this.surface.append(this.pane, this.canvas, this.sheet, this.viewportEl);
    container.prepend(this.surface);
    this.spoken.id = `react-flow__aria-live-${this.id}`;
    this.spoken.className = 'react-flow__aria-live';
    this.spoken.setAttribute('aria-live', 'assertive');
    this.spoken.setAttribute('aria-atomic', 'true');
    this.surface.append(this.spoken);

    this.width = container.clientWidth || options.width || 0;
    this.height = container.clientHeight || options.height || 0;
    this.nodeObserver = new ResizeObserver((entries) => this.measure(entries.map((x) => x.target as HTMLElement)));
    this.paneObserver = new ResizeObserver(() => {
      if (container.clientWidth && container.clientHeight) this.forgive('004');
      else if (container.checkVisibility()) this.report('004');
      this.width = container.clientWidth || this.options.width || 0;
      this.height = container.clientHeight || this.options.height || 0;
      this.invalidate();
      for (const fn of this.viewListeners) fn();
    });
    this.paneObserver.observe(container);
    this.setOptions(options);
    if (options.defaultViewport && !options.viewport) this.setViewport(options.defaultViewport);
    this.input = new Input(this, this.abort.signal);
    void this.startGpu();
  }

  private async startGpu() {
    const gpu = this.options.webgpu === false ? null : await GpuRenderer.create(this.canvas).catch(() => null) ?? this.startGl();
    if (this.destroyed) return gpu?.destroy();
    this.gpu = gpu;
    this.uploadNodes();
    this.staleEdges = 'all';
    this.svgStale = true;
    this.boxesStale = true;
    this.showGates();
    this.invalidate();
  }
  private startGl(): Renderer | null {
    if (this.destroyed) return null;
    try {
      return GlRenderer.create(this.canvas, () => {
        // The browser took the canvas away. Edges go on as SVG, and nodes as elements.
        if (this.destroyed) return;
        this.gpu = null;
        this.canvas.style.display = this.sheet.style.display = 'none';
        this.svgStale = true;
        this.showGates();
        this.invalidate();
      });
    } catch (e) {
      console.warn(e);
      return null;
    }
  }

  // ── Nodes from far away ─────────────────────────────────────────────────────────────────────

  private far = false;
  private boxesStale = true;
  /** Coming back needs a little more zoom than leaving, so that nothing flickers at the border. */
  private lookFar() {
    const at = this.gpu === null ? 0 : this.options.farView?.zoom ?? 0;
    this.far = this.view.zoom < (this.far ? at * 1.1 : at);
  }
  private uploadBoxes() {
    if (!this.gpu || !this.boxesStale) return;
    this.boxesStale = false;
    const color = this.options.farView?.nodeColor;
    const z = (slot: number) => this.place[slot * 3 + 2];
    const slots = this.nodes.map((_, i) => i).filter((i) => !this.nodes[i].hidden);
    if (slots.some((slot, i) => i && z(slot) < z(slots[i - 1]))) slots.sort((a, b) => z(a) - z(b));
    const rows = new Uint32Array(slots.length * 2);
    slots.forEach((slot, i) => {
      const n = this.nodes[slot];
      rows[i * 2] = slot;
      rows[i * 2 + 1] = packed((typeof color === 'function' ? color(n) : color) ?? n.style?.background ?? n.style?.backgroundColor ?? '#b1b1b7');
    });
    this.gpu.setBoxes(rows);
  }

  /** Replaces the options. Cheap when nothing but callbacks changed. */
  setOptions(given: FlowOptions) {
    for (const k of Object.keys(this.overrides) as (keyof FlowOptions)[]) if (given[k] !== this.givenOptions[k]) delete this.overrides[k];
    this.givenOptions = given;
    const before = this.options;
    const o = (this.options = Object.keys(this.overrides).length ? { ...given, ...this.overrides } : given);
    const { viewport } = o;
    const manual = o.zIndexMode === 'manual';
    const far = [[-Infinity, -Infinity], [Infinity, Infinity]];
    const [n, v] = [o.nodeExtent ?? far, o.translateExtent ?? far];
    const settings = [o.snapToGrid ? 1 : 0, ...(o.snapGrid ?? [15, 15]), manual || o.elevateNodesOnSelect === false ? 0 : 1, o.connectionMode === 'loose' ? 1 : 0,
      o.minZoom ?? 0.5, o.maxZoom ?? 2, ...n[0], ...n[1], ...v[0], ...v[1], manual || o.elevateEdgesOnSelect === false ? 0 : 1, manual ? 1 : 0];
    const key = [...settings, o.edgeColor, o.selectedEdgeColor, o.edgeWidth, o.defaultMarkerColor, o.panOnDrag, o.forceColorMode, o.disableKeyboardA11y, JSON.stringify(o.connectionLineContainerStyle)].join();
    const nodeKey = [o.nodesDraggable, o.elementsSelectable, o.nodesConnectable, o.nodesFocusable, o.nodeOrigin, o.zIndexMode === 'auto'].join();
    const edgeKey = [o.edgesFocusable, o.edgesReconnectable, o.elementsSelectable, o.reconnectRadius, !!o.onReconnect, o.disableKeyboardA11y, o.ownEdgeTypes?.join('|'), JSON.stringify(o.defaultEdgeOptions)].join();
    const layoutKey = JSON.stringify(o.autoLayout);
    if (key !== this.optionKey) {
      this.optionKey = key;
      this.small.f64(settings.length).set(settings);
      this.e.bf_configure(this.h, this.small.ptr, settings.length);
      this.showPannable();
      this.overlay.removeAttribute('style');
      dress(this.overlay, o.connectionLineContainerStyle);
      const css = getComputedStyle(this.container);
      this.colors.edge = rgba(o.edgeColor ?? (css.getPropertyValue('--xy-edge-stroke') || '#b1b1b7'));
      const marker = o.defaultMarkerColor ?? MARKER_COLOR;
      this.colors.marker = rgba(marker);
      this.svgEdges.markerColor = marker;
      this.spoken.hidden = !!o.disableKeyboardA11y;
      this.colors.selected = rgba(o.selectedEdgeColor ?? (css.getPropertyValue('--xy-edge-stroke-selected') || '#555'));
      if (this.syncMoved()) {
        this.updateMounted();
        this.nodesChanged();
      }
      this.staleEdges = 'all';
      this.svgStale = true;
      this.invalidate();
    }
    if (nodeKey !== this.nodeOptionKey) {
      this.nodeOptionKey = nodeKey;
      this.renew = true;
      if (this.nodes.length) this.replaceNodes(this.nodes);
    }
    if (edgeKey !== this.edgeOptionKey) {
      this.edgeOptionKey = edgeKey;
      this.svgEdges.forget();
      this.refreshEdges();
    }
    if (layoutKey !== this.layoutKey) {
      this.layoutKey = layoutKey;
      this.layoutDue = !!o.autoLayout;
      this.invalidate();
    }
    if (o.farView !== before.farView) {
      this.boxesStale = true;
      this.invalidate();
    }
    if (o.onSelectionChange !== before.onSelectionChange) this.selectionMayHaveChanged();
    if (o !== before && (Object.keys({ ...before, ...o }) as (keyof FlowOptions)[]).some((k) => o[k] !== before[k])) for (const fn of this.optionListeners) fn();
    if (viewport && viewport !== this.given) {
      this.stopAnimation();
      this.e.bf_set_view(this.h, viewport.x, viewport.y, viewport.zoom, this.width, this.height);
      this.wanted = viewport;
      this.show(viewport);
    }
    this.given = viewport;
  }

  /** Changes options until the app passes something else for them. The lock in the controls uses this. */
  override(o: Partial<FlowOptions>) {
    Object.assign(this.overrides, o);
    this.setOptions(this.givenOptions);
  }
  /** Calls `fn` whenever any option changes. */
  subscribeOptions = (fn: () => void) => subscribe(this.optionListeners, fn);
  get labels(): Labels { return this.options.ariaLabelConfig ? { ...LABELS, ...this.options.ariaLabelConfig } : LABELS; }
  /** What screen readers were last told. */
  get announced() { return this.spoken.textContent ?? ''; }
  announce(text: string) { this.spoken.textContent = text; for (const fn of this.optionListeners) fn(); }

  getInteraction = (): Interaction => this.input.interaction;
  subscribeInteraction = (fn: () => void) => subscribe(this.input.interactionListeners, fn);
  /** Shows or hides the frame around the selected nodes that a box selection leaves. */
  showSelection(on: boolean) { this.input.showSelection(on); }
  cancelConnection() { this.input.cancelConnection(); }
  /** Forgets the first of two handles that are connected by clicking. */
  cancelClickConnection() { this.input.clearClickStart(); }
  /** Starts a connection that a click on another handle completes, as if the user had clicked this one. */
  startClickConnection(from: NonNullable<Interaction['connectionClickStartHandle']>) { this.input.startClick(from); }
  /**
   * Shows a connection that code is making. `to` is a place in the pane, and stays there when the view moves; with
   * `inFlow` it is a place in the flow. `null` takes the connection away.
   */
  showConnection(connection: ConnectionState | null, { inFlow = false } = {}) { this.input.show(connection, inFlow); }

  /** Change the changes that come from dragging, from arrow keys and from code, before they are reported. */
  readonly nodeMiddleware = new Map<unknown, ChangeMiddleware<NodeChange>>();
  readonly edgeMiddleware = new Map<unknown, ChangeMiddleware<EdgeChange>>();
  /** @internal */ change({ nodes, edges }: { nodes: NodeChange[]; edges: EdgeChange[] }) {
    for (const fn of this.nodeMiddleware.values()) nodes = fn(nodes);
    if (edges.length) for (const fn of this.edgeMiddleware.values()) edges = fn(edges);
    this.emit({ nodes, edges });
  }

  /** @internal */ showPannable() {
    const o = this.options.panOnDrag;
    this.pane.classList.toggle('draggable', o === undefined || o === true || (Array.isArray(o) && o.includes(0)) || !!this.input?.panKey());
  }

  private edgeRules() {
    const flow = this;
    const o = () => flow.options;
    return {
      own: (e: FlowEdge) => !!o().ownEdgeTypes?.includes(knownType(e, o())),
      type: (e: FlowEdge) => knownType(e, o()),
      get noPan() { return o().noPanClassName ?? 'nopan'; },
      selectable: (e: FlowEdge) => e.selectable ?? o().elementsSelectable ?? true,
      focusable: (e: FlowEdge) => !o().disableKeyboardA11y && (e.focusable ?? o().edgesFocusable ?? true),
      reconnectable: (e: FlowEdge) => (o().onReconnect ? e.reconnectable ?? o().edgesReconnectable ?? true : false),
      get radius() { return o().reconnectRadius ?? 10; },
      get description() { return `react-flow__edge-desc-${flow.id}`; },
    };
  }
  /** @internal */ readonly rules = this.edgeRules();

  // ── Nodes ───────────────────────────────────────────────────────────────────────────────────

  /** Calls `fn` whenever nodes, their places or their sizes change. */
  subscribeNodes = (fn: () => void) => subscribe(this.nodeListeners, fn);
  /** Goes up whenever nodes, their places or their sizes change. */
  nodesVersion = 0;
  private nodesChanged() {
    this.nodesVersion++;
    for (const fn of this.nodeListeners) fn();
    this.selectionMayHaveChanged();
  }

  /** @internal */ sizeOf = (n: FlowNode) => {
    const size = this.measured.get(n.id);
    return { width: n.measured?.width ?? n.width ?? size?.width ?? n.initialWidth ?? 0, height: n.measured?.height ?? n.height ?? size?.height ?? n.initialHeight ?? 0 };
  };

  /** A node with its absolute place, its size and its handles. The same object until one of them changes. */
  getInternalNode(id: string): InternalNode | undefined {
    const slot = this.slots.get(id);
    if (slot === undefined) return undefined;
    const node = this.nodes[slot];
    const [x, y, z] = this.place.subarray(slot * 3, slot * 3 + 3);
    const { width, height } = this.sizeOf(node);
    const handleBounds = this.handles.get(id);
    const was = this.internals.get(id);
    if (was && was.internals.userNode === node && was.internals.positionAbsolute.x === x && was.internals.positionAbsolute.y === y && was.internals.z === z
      && (was.measured.width ?? 0) === width && (was.measured.height ?? 0) === height && was.internals.handleBounds === handleBounds) return was;
    const next: InternalNode = { ...node, measured: { width: width || undefined, height: height || undefined }, internals: { positionAbsolute: { x, y }, z, userNode: node, handleBounds } };
    this.internals.set(id, next);
    return next;
  }

  /** Calls `fn` with every node that isn't hidden and has a size, the lowest first. */
  eachNode(fn: (node: FlowNode, x: number, y: number, width: number, height: number) => void) {
    this.nodes.forEach((n, slot) => {
      if (n.hidden) return;
      const { width, height } = this.sizeOf(n);
      if (width && height) fn(n, this.place[slot * 3], this.place[slot * 3 + 1], width, height);
    });
  }

  /** Whether every node that isn't hidden has a size. False without nodes. */
  nodesInitialized({ includeHiddenNodes = false } = {}) {
    return this.nodes.length > 0 && this.nodes.every((n) => { const s = this.sizeOf(n); return (n.hidden && !includeHiddenNodes) || (s.width > 0 && s.height > 0); });
  }

  /** The same, except that a group may lack a size: a layout fits it around what is in it. */
  private sized() {
    return this.nodes.every((n) => { const s = this.sizeOf(n); return n.hidden || (s.width > 0 && s.height > 0) || this.nodes.some((c) => c.parentId === n.id); });
  }

  /** The box around these nodes, or around all that aren't hidden. */
  getNodesBounds(ids?: string[]): Rect {
    return boundsOf((ids ?? this.nodes.filter((n) => !n.hidden).map((n) => n.id)).map((id) => this.getRect(id)).filter((r) => r !== undefined));
  }

  isDraggable(n: FlowNode) { return n.draggable ?? this.options.nodesDraggable ?? true; }
  isSelectable(n: FlowNode) { return n.selectable ?? this.options.elementsSelectable ?? true; }

  private writeRow(row: Float64Array, o: number, n: FlowNode) {
    const size = this.measured.get(n.id);
    const origin = n.origin ?? this.options.nodeOrigin;
    const parent = n.parentId === undefined ? undefined : this.slots.get(n.parentId);
    const box = Array.isArray(n.extent) ? n.extent : undefined;
    if (n.extent === 'parent' && parent === undefined && !n.expandParent) this.report('005');
    row[o] = n.position.x;
    row[o + 1] = n.position.y;
    row[o + 2] = n.measured?.width ?? n.width ?? size?.width ?? n.initialWidth ?? 0;
    row[o + 3] = n.measured?.height ?? n.height ?? size?.height ?? n.initialHeight ?? 0;
    row[o + 4] = origin?.[0] ?? 0;
    row[o + 5] = origin?.[1] ?? 0;
    row[o + 6] = (n.zIndex ?? 0) + (this.steps.get(n.id) ?? 0);
    row[o + 7] = parent ?? NONE;
    row[o + 8] = (n.selected ? SELECTED : 0) | (this.isDraggable(n) ? DRAGGABLE : 0) | (this.isSelectable(n) ? SELECTABLE : 0)
      | (n.hidden ? HIDDEN : 0) | (n.expandParent ? EXPAND_PARENT : 0);
    row[o + 9] = box ? 1 : n.extent === 'parent' && parent !== undefined ? 2 : 0;
    row[o + 10] = box ? box[0][0] : -Infinity;
    row[o + 11] = box ? box[0][1] : -Infinity;
    row[o + 12] = box ? box[1][0] : Infinity;
    row[o + 13] = box ? box[1][1] : Infinity;
  }

  /** How far each outermost group is raised with `zIndexMode: 'auto'`. */
  private steps = new Map<string, number>();
  private stepsChanged(next: FlowNode[]) {
    const was = this.steps;
    if (this.options.zIndexMode !== 'auto' && !was.size) return false;
    this.steps = this.options.zIndexMode === 'auto' ? groupSteps(next) : new Map();
    return was.size !== this.steps.size || [...was].some(([id, z]) => this.steps.get(id) !== z);
  }

  /** Applies a new node list. Objects with an unchanged reference are skipped. */
  setNodes(next: FlowNode[]) {
    const prev = this.nodes;
    if (prev === next) return;
    let same = prev.length === next.length;
    for (let i = 0; same && i < next.length; i++) same = prev[i].id === next[i].id;
    this.nodes = next;
    this.awaiting = 0;
    this.anySelected = next.some((n) => n.selected);
    this.boxesStale = true;
    if (!same || this.stepsChanged(next)) return this.replaceNodes(next);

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
      const was = prev[slot];
      if (was.parentId !== n.parentId) { this.readParents(); remount = true; }
      if (was.hidden !== n.hidden || was.parentId !== n.parentId || was.width !== n.width || was.height !== n.height) this.layoutDue = true;
      if (was.type !== n.type || was.sourcePosition !== n.sourcePosition || was.targetPosition !== n.targetPosition) this.remeasure.add(n.id);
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
    this.nodesChanged();
    this.invalidate();
  }

  private parents = new Set<string>();
  private readParents() { this.parents.clear(); for (const n of this.nodes) if (n.parentId) this.parents.add(n.parentId); }
  private replaceNodes(next: FlowNode[]) {
    this.readParents();
    this.stepsChanged(next);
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
      this.readAt.delete(id);
      this.measured.delete(id);
      this.handles.delete(id);
      this.internals.delete(id);
    }
    this.layoutDue = true;
    this.place = new Float64Array(next.length * 3);
    this.boxesStale = true;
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
    this.nodesChanged();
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
  private syncMoved(upload = true): boolean {
    const n = this.nodes.length;
    if (!n) return false;
    const len = this.scratch.f64(n * 4).length;
    const count = this.e.bf_take_dirty(this.h, this.scratch.ptr, len) >>> 0;
    if (!count) return false;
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
    return true;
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
      const size = width * 2 ** 24 + height;
      if (!resized && this.known.has(id) && (this.readAt.get(id) ?? size) === size) continue;
      this.readAt.set(id, size);
      const list = this.readHandles(el);
      this.handles.set(id, this.describeHandles(id, list));
      this.checkSoon();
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
      this.layoutDue = true;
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
    if (changes.length || this.far) this.mountedView = undefined;
    if (changes.length) this.updateMounted(new Set(changes.map((c) => this.slots.get(c.id)!)));
    this.emit({ nodes: changes, edges: [] });
    this.nodesChanged();
    this.invalidate();
  }

  private describeHandles(id: string, list: number[][]) {
    const all = list.map(([source, name, side, x, y, width, height]): NodeHandle => ({ id: this.handleName(name), type: source ? 'source' : 'target', nodeId: id, position: SIDES[side], x, y, width, height }));
    const of = (type: string) => { const some = all.filter((h) => h.type === type); return some.length ? some : null; };
    return { source: of('source'), target: of('target') };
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
    this.lookFar();
    const { far } = this;
    const covered = m && m.all === all && m.far === far && (all || far || m.zoom === v.zoom && m.w === this.width && m.h === this.height
      && Math.abs(m.x - v.x) < MOUNT_MARGIN && Math.abs(m.y - v.y) < MOUNT_MARGIN);
    if (covered && !changed?.size && !this.moved.size) return;
    let slots = this.mountedSlots;
    if (!covered) {
      this.mountedView = { ...v, w: this.width, h: this.height, all, far };
      const n = this.nodes.length;
      const count = this.e.bf_visible(this.h, this.width, this.height, all || far ? 1e12 : MOUNT_MARGIN, this.scratch.ptr, this.scratch.u32(n).length) >>> 0;
      slots = Array.from(this.scratch.u32(n).subarray(0, count));
      if (far) {
        // Boxes need no elements. What has to be measured does: nodes without a size, and one of each type for its handles.
        const types = new Set(this.typeSource.keys());
        slots = slots.filter((slot) => {
          const node = this.nodes[slot];
          const type = node.type ?? 'default';
          const sized = (node.measured?.width ?? node.width ?? this.measured.get(node.id)?.width) && (node.measured?.height ?? node.height ?? this.measured.get(node.id)?.height);
          if (sized && types.has(type)) return false;
          types.add(type);
          return true;
        });
      }
      // Removing a grabbed element would end its touch gesture.
      const held = this.slots.get(this.input?.held ?? '');
      if (held !== undefined && !slots.includes(held)) slots.push(held);
    }
    const old = new Map(this.mounted.map((x) => [x.node.id, x]));
    let same = slots.length === this.mounted.length;
    const next = slots.map((slot, i) => {
      const node = this.nodes[slot];
      const was = this.renew ? undefined : old.get(node.id);
      const o = slot * 3;
      const [x, y, z] = [this.place[o], this.place[o + 1], this.place[o + 2]];
      const width = node.measured?.width ?? node.width ?? this.measured.get(node.id)?.width ?? 0;
      const height = node.measured?.height ?? node.height ?? this.measured.get(node.id)?.height ?? 0;
      const parent = this.parents.has(node.id);
      if (was && was.node === node && was.parent === parent && was.x === x && was.y === y && was.z === z && was.width === width && was.height === height) {
        if (was !== this.mounted[i]) same = false;
        return was;
      }
      same = false;
      return { node, parent, x, y, z, width, height };
    });
    this.mountedSlots = slots;
    this.renew = false;
    if (same) return;
    this.mounted = next;
    for (const fn of this.listeners) fn();
  }

  // ── Edges ───────────────────────────────────────────────────────────────────────────────────

  setEdges(edges: FlowEdge[]) {
    if (this.edges === edges) return;
    if (this.options.autoLayout && !this.layoutDue) this.layoutDue = edges.length !== this.edges.length || edges.some((e, i) => {
      const was = this.edges[i];
      return e !== was && (e.source !== was.source || e.target !== was.target || e.hidden !== was.hidden || e.label !== was.label);
    });
    this.edges = edges;
    this.edgeIds = this.connections = undefined;
    this.refreshEdges();
    for (const fn of this.edgeListeners) fn();
    this.selectionMayHaveChanged();
  }

  /** An edge with the defaults for all edges. */
  private withDefaults = (e: FlowEdge) => {
    const { defaultEdgeOptions: d } = this.options;
    if (!d) return e;
    if (d !== this.mergedWith) { this.merged = new WeakMap(); this.mergedWith = d; }
    let full = this.merged.get(e);
    if (!full) this.merged.set(e, (full = { ...d, ...e }));
    return full;
  };

  private refreshEdges() {
    this.live = this.edges.filter((e) => this.slots.has(e.source) && this.slots.has(e.target)).map(this.withDefaults);
    this.anyHostDrawn = false;
    let heads = 0;
    this.gpuEdges = false;
    const selectable = this.options.elementsSelectable ?? true;
    const rows = this.scratch.u32(this.live.length * EDGE_ROW);
    this.live.forEach((e, i) => {
      const o = i * EDGE_ROW;
      const own = this.rules.own(e);
      const kind = own ? OWN_KIND : KINDS[e.type ?? 'default'] ?? 0;
      const s = e.style;
      if (e.type && this.rules.type(e) !== e.type) this.report('011', e.type);
      for (const m of [e.markerStart, e.markerEnd]) if (typeof m === 'object' && m && m.type !== 'arrow' && m.type !== 'arrowclosed') this.report('009', m.type);
      const [start, end] = [headBits(e.markerStart, s?.stroke), headBits(e.markerEnd, s?.stroke)];
      const mixed = start && end && (start ^ end) & OWN_COLOR;
      const head = start < 0 || end < 0 || mixed ? 0 : ((start & 3) << 12) | ((end & 3) << 14) | ((start | end) & OWN_COLOR);
      heads |= head;
      const host = start < 0 || end < 0 || mixed || kind > 1 || KINDS[e.type ?? 'default'] === undefined || e.pathOptions || e.interactionWidth !== undefined || e.animated || e.label !== undefined || e.className || e.domAttributes || (s && Object.keys(s).some((k) => !GPU_STYLES.has(k)));
      if (host || e.selected || e.zIndex || this.getNode(e.source)!.parentId || this.getNode(e.target)!.parentId) this.anyHostDrawn = true;
      else this.gpuEdges = true;
      rows[o] = this.slots.get(e.source)!;
      rows[o + 1] = this.slots.get(e.target)!;
      rows[o + 2] = this.handleId(e.sourceHandle);
      rows[o + 3] = this.handleId(e.targetHandle);
      rows[o + 4] = kind;
      rows[o + 5] = (e.selected ? SELECTED : 0) | (e.selectable ?? selectable ? SELECTABLE : 0) | (e.hidden || e.id === this.lifted ? HIDDEN : 0) | (host ? HOST_DRAWN : 0);
      rows[o + 6] = s?.stroke ? packed(s.stroke) : 0;
      rows[o + 7] = s?.strokeWidth ? Math.min(4095, Math.round(parseFloat(s.strokeWidth) * 16)) : 0;
      rows[o + 7] |= head;
      rows[o + 8] = (e.zIndex ?? 0) + Z_BIAS;
    });
    this.e.bf_set_edges(this.h, this.scratch.ptr, rows.length);
    this.checkSoon();
    this.gpuHeads = heads !== 0;
    this.staleEdges = 'all';
    this.svgStale = true;
    this.showGates();
    this.invalidate();
  }

  /** An edge on the GPU that is hidden while its end is dragged. */
  private lifted?: string;
  /** @internal Shows or hides an edge whose end is being dragged. */
  liftEdge(id: string | undefined, onGpu: boolean) {
    if (onGpu) {
      this.lifted = id;
      return this.refreshEdges();
    }
    this.svgEdges.reconnecting = id;
    this.svgEdges.forget();
    this.svgStale = true;
    this.invalidate();
  }

  /** Calls `fn` whenever the list of edges changes. */
  subscribeEdges = (fn: () => void) => subscribe(this.edgeListeners, fn);
  private edgeIds?: Map<string, FlowEdge>;
  getEdge(id: string): FlowEdge | undefined { return (this.edgeIds ??= new Map(this.edges.map((e) => [e.id, e]))).get(id); }

  private connections?: Map<string, NodeConnection[]>;
  private connectionOf = new WeakMap<FlowEdge, NodeConnection>();
  /** The connections of a node, or of one of its handles. The connections of an unchanged edge are the same objects. */
  getNodeConnections({ nodeId, type, handleId }: { nodeId: string; type?: 'source' | 'target' | null; handleId?: string | null }): NodeConnection[] {
    if (!this.connections) {
      const all = (this.connections = new Map<string, NodeConnection[]>());
      const add = (key: string, c: NodeConnection) => { const list = all.get(key); if (!list) all.set(key, [c]); else if (list.at(-1) !== c) list.push(c); };
      for (const e of this.edges) {
        let c = this.connectionOf.get(e);
        if (!c) this.connectionOf.set(e, (c = { edgeId: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null }));
        for (const [node, side, handle] of [[c.source, 'source', c.sourceHandle], [c.target, 'target', c.targetHandle]] as const) {
          add(node, c);
          add(`${node}-${side}`, c);
          if (handle) add(`${node}-${side}-${handle}`, c);
        }
      }
    }
    return this.connections.get(!type ? nodeId : handleId ? `${nodeId}-${type}-${handleId}` : `${nodeId}-${type}`) ?? [];
  }

  private drawnListeners = new Set<() => void>();
  /** The visible edges whose type is in `ownEdgeTypes`. The array changes only when one of its entries does. */
  getDrawnEdges = (): readonly DrawnEdge[] => this.svgEdges.drawn;
  subscribeDrawnEdges = (fn: () => void) => subscribe(this.drawnListeners, fn);

  private showGates() {
    const on = !!this.gpu && !this.tabbing && this.gpuEdges && !this.options.disableKeyboardA11y && this.options.edgesFocusable !== false;
    for (const gate of this.gates) if (on) gate.tabIndex = 0; else gate.removeAttribute('tabindex');
  }
  private enterEdges(forward: boolean) {
    this.tabbing = true;
    this.svgStale = true;
    this.drawSvgEdges();
    this.canvas.style.visibility = 'hidden';
    const all = [...this.viewportEl.querySelectorAll<SVGElement>('.react-flow__edge[tabindex]')];
    if (!all.length) return this.leaveEdges();
    all.at(forward ? 0 : -1)!.focus({ preventScroll: true });
    // Not before: a gate that can't be reached any more loses the focus at once.
    this.showGates();
  }
  private leaveEdges() {
    this.tabbing = false;
    this.svgStale = true;
    this.canvas.style.visibility = '';
    this.showGates();
    this.invalidate();
  }

  /** @internal Where an edge runs, or nothing if it can't be drawn. */
  ends(index: number): (Ends & { z: number }) | null {
    this.small.reserve(56);
    if (!this.e.bf_edge_ends(this.h, index, this.small.ptr, 7)) return null;
    const o = this.small.f64(7);
    return { sourceX: o[0], sourceY: o[1], sourcePosition: SIDES[o[2]], targetX: o[3], targetY: o[4], targetPosition: SIDES[o[5]], z: o[6] };
  }

  getEdges() { return this.edges; }
  /** @internal */ edgeIndexAt(px: number, py: number, reach = 10) {
    if (!this.live.length) return undefined;
    // React Flow's invisible hit area is 20 flow units wide.
    let i = this.e.bf_edge_at(this.h, px, py, reach, NONE) >>> 0;
    // The core only knows the direct line of an edge that takes another way.
    while (i !== NONE && this.onGpu.has(i)) i = this.e.bf_edge_at(this.h, px, py, reach, i) >>> 0;
    if (!this.onGpu.size) return i === NONE ? undefined : i;
    const p = { x: (px - this.view.x) / this.view.zoom, y: (py - this.view.y) / this.view.zoom };
    let found = i === NONE ? -1 : i;
    for (const [k, { pieces, straight, box, dx, dy }] of this.onGpu) {
      if (k <= found) continue;
      const s = this.getRect(this.live[k].source)!;
      const q = { x: p.x - s.x + dx, y: p.y - s.y + dy };
      if (q.x < box[0] - reach || q.y < box[1] - reach || q.x > box[2] + reach || q.y > box[3] + reach) continue;
      if (pieces.some((piece) => pieceDistance(q, piece, straight) <= reach)) found = k;
    }
    return found < 0 ? undefined : found;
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
        // A copy, because looking at routes uses the same memory.
        const rows = this.routes.size ? this.small.u32(len).slice() : this.small.u32(len);
        // Whether an edge follows its route decides how many stretches there are, so then all are uploaded again.
        if (this.routes.size && Array.from({ length: count }, (_, k) => rows[k * width]).some((i) => this.onGpu.has(i) !== (!!this.routeOf(this.live[i]) && !(this.gpuRow(rows, i, count)! & GPU_HIDDEN)))) { fits = false; break; }
        for (let k = 0; k < count; k++) if (!this.onGpu.has(rows[k * width])) this.gpu.updateEdge(rows[k * width], rows.subarray(k * width + 1, (k + 1) * width));
      }
      if (fits) return;
    }
    const len = this.scratch.u32(this.live.length * EDGE_GPU).length;
    this.e.bf_edges_gpu(this.h, this.scratch.ptr, len);
    this.onGpu.clear();
    this.gpu.setEdges(this.routes.size ? this.withRoutes(this.scratch.u32(len)) : this.scratch.u32(len));
  }
  /** An edge takes its way or leaves it when its nodes move. The GPU moves everything else along by itself. */
  private checkRoutes() {
    const changed = this.live.some((e, i) => this.routes.has(e.id) && (this.moved.has(e.source) || this.moved.has(e.target)) && this.gpuDraws[i] && this.onGpu.has(i) !== !!this.routeOf(e));
    if (changed) this.staleEdges = 'all';
  }
  private gpuRow(rows: Uint32Array, index: number, count: number) {
    for (let k = 0; k < count; k++) if (rows[k * (EDGE_GPU + 1)] === index) return rows[k * (EDGE_GPU + 1) + 3];
    return undefined;
  }
  /** Replaces each edge that goes around nodes by its stretches, which are placed relative to its source. */
  private withRoutes(given: Uint32Array): Uint32Array {
    const base = given.slice();
    const more: number[] = [];
    this.gpuDraws = this.live.map((_, i) => !(base[i * EDGE_GPU + 2] & GPU_HIDDEN));
    const float = new Float32Array(1), bits = new Uint32Array(float.buffer);
    const raw = (v: number) => { float[0] = v; return bits[0]; };
    this.live.forEach((e, i) => {
      const o = i * EDGE_GPU;
      const route = this.routes.has(e.id) && !(base[o + 2] & GPU_HIDDEN) && this.routeOf(e);
      const at = route && this.ends(i);
      if (!route || !at) return;
      const straight = e.type === 'straight';
      const pieces = routePieces(at, route, straight);
      const { x, y } = this.getRect(e.source)!;
      const style = base[o + 2];
      pieces.forEach(({ a, sa, b, sb }, k) => {
        // An arrowhead goes only on the first or the last stretch.
        const own = (style & ~0xf & ~(k ? 3 << 20 : 0) & ~(k < pieces.length - 1 ? 3 << 22 : 0)) | SIDES.indexOf(sa) | (SIDES.indexOf(sb) << 2);
        more.push(base[o], base[o], own, base[o + 3], raw(a.x - x), raw(a.y - y), raw(b.x - x), raw(b.y - y));
      });
      base[o + 2] |= GPU_HIDDEN;
      const [xs, ys] = [pieces.flatMap((p) => [p.a.x, p.b.x]), pieces.flatMap((p) => [p.a.y, p.b.y])];
      this.onGpu.set(i, { pieces, straight, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], dx: x, dy: y });
    });
    const out = new Uint32Array(base.length + more.length);
    out.set(base);
    out.set(more, base.length);
    return out;
  }

  private drawSvgEdges() {
    // While WebGPU is starting, wait instead of drawing SVG for a few frames.
    if (this.gpu === undefined || (this.gpu && !this.tabbing && !this.anyHostDrawn && !this.anySelected && this.svgEdges.empty) || !this.svgStale) return;
    this.svgStale = false;
    const n = this.live.length;
    const count = n ? this.e.bf_visible_edges(this.h, this.width, this.height, MOUNT_MARGIN, this.gpu && !this.tabbing ? 1 : 0, this.scratch.ptr, this.scratch.u32(n).length) >>> 0 : 0;
    let list = Array.from(this.scratch.u32(n).subarray(0, count));
    if (this.routes.size) {
      // The core looks at where an edge starts and ends. Its way can come past the pane even when both are outside.
      const seen = new Set(list);
      const { x, y, zoom } = this.view;
      const [left, top, right, bottom] = [-x / zoom, -y / zoom, (this.width - x) / zoom, (this.height - y) / zoom];
      this.live.forEach((e, i) => {
        const r = !seen.has(i) && !e.hidden && (!this.gpu || this.tabbing || !this.gpuDraws[i]) && this.routes.get(e.id)?.now.points;
        if (!r || !r.length) return;
        const [xs, ys] = [r.map((p) => p.x), r.map((p) => p.y)];
        if (Math.min(...xs) <= right && Math.max(...xs) >= left && Math.min(...ys) <= bottom && Math.max(...ys) >= top) seen.add(i);
      });
      if (seen.size > list.length) list = [...seen].sort((a, b) => a - b);
    }
    this.svgEdges.update(this.e, this.small, list.map((i) => this.live[i]), (k) => {
      const at = this.ends(list[k]);
      return at && this.routes.size ? { ...at, route: this.routeOf(this.live[list[k]]) } : at;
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
    if (this.options.debug) for (const kind of ['nodes', 'edges'] as const) if (changes[kind].length) console.log(`blood-flow: changes of ${kind}`, changes[kind]);
    if (changes.nodes.length) this.options.onNodesChange?.(new NodeChangeset(changes.nodes) as Changeset<FlowNode, NodeChange>);
    if (changes.edges.length) this.options.onEdgesChange?.(new EdgeChangeset(changes.edges) as Changeset<FlowEdge, EdgeChange>);
  }

  /** Calls `fn` with what is selected, whenever that changes. */
  subscribeSelection = (fn: (s: Selection) => void) => {
    this.selectionKey = undefined;
    this.selectionMayHaveChanged();
    const stop = subscribe(this.selectionListeners, fn);
    this.selectionHandlerList = undefined;
    return () => { stop(); this.selectionHandlerList = undefined; };
  };
  private selectionHandlerList?: ((s: Selection) => void)[];
  /** @internal Everything that `subscribeSelection` was given. The same array until that changes. */
  get selectionHandlers() { return (this.selectionHandlerList ??= [...this.selectionListeners]); }
  set selectionHandlers(all) { this.selectionListeners = new Set(all); this.selectionHandlerList = undefined; this.selectionMayHaveChanged(); }
  getSelection = (): Selection => ({ nodes: this.nodes.filter((n) => n.selected), edges: this.edges.filter((e) => e.selected) });
  /** Looks after the current task, when nodes and edges have both been updated. */
  private selectionMayHaveChanged() {
    if (this.selectionQueued || (!this.options.onSelectionChange && !this.selectionListeners.size)) return;
    this.selectionQueued = true;
    queueMicrotask(() => {
      this.selectionQueued = false;
      if (this.destroyed) return;
      const now = this.getSelection();
      const key = JSON.stringify([now.nodes.map((n) => n.id), now.edges.map((e) => e.id)]);
      if (key === this.selectionKey) return;
      this.selectionKey = key;
      this.options.onSelectionChange?.(now);
      for (const fn of this.selectionListeners) fn(now);
    });
  }

  // ── Layout ──────────────────────────────────────────────────────────────────────────────────

  /** @internal Resolves in a frame where every node has a size and the host has applied what it was told. */
  settled(): Promise<void> {
    return new Promise((done) => { this.waiters.push({ frames: 2, done }); this.invalidate(); });
  }
  /** @internal Waits for the host's next `setNodes`, but not for ever: it may ignore the changes. */
  expectNodes() { this.awaiting = 10; this.invalidate(); }

  private setRoutes(bends: Bends, places: Map<string, Place>, direction = 'down') {
    this.lastBends = bends;
    const had = this.routes.size;
    this.routes.clear();
    for (const [id, given] of routesOf(this.edges, bends, places, direction)) this.routes.set(id, { given, now: given, dx: 0, dy: 0 });
    if (had || this.routes.size) this.refreshEdges();
  }
  /** The way that an edge takes, as long as its nodes are where they were put, or have moved together. */
  private routeOf(e: FlowEdge): Route | undefined {
    const r = this.routes.get(e.id);
    const [s, t] = r ? [this.getRect(e.source), this.getRect(e.target)] : [];
    if (!r || !s || !t) return undefined;
    const { source, target } = r.given;
    const [dx, dy] = [s.x - source.x, s.y - source.y];
    const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
    if (!near(t.x - target.x, dx) || !near(t.y - target.y, dy) || !near(s.width, source.width) || !near(s.height, source.height) || !near(t.width, target.width) || !near(t.height, target.height)) return undefined;
    if (!near(dx, r.dx) || !near(dy, r.dy)) {
      const by = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: p.x + dx, y: p.y + dy });
      Object.assign(r, { dx, dy, now: { ...r.given, points: r.given.points.map(by), source: by(source), target: by(target) } });
    }
    return r.now;
  }

  /** The bends of the last layout. */
  getBends = (): Bends => this.lastBends;

  /**
   * Arranges all nodes and reports the changes through `onNodesChange`. With `duration`, nodes glide to their places.
   * Resolves when it is done, with points that long edges should pass to stay clear of nodes.
   */
  async layout({ duration = 0, ...o }: LayoutOptions & { duration?: number } = typeof this.options.autoLayout === 'object' ? this.options.autoLayout : {}): Promise<Bends> {
    await this.settled();
    if (this.destroyed) return NO_BENDS;
    const { changes, bends, places } = arrange(this.e, this.scratch, this.nodes, this.edges.map(this.withDefaults), this.sizeOf, o, this.options.nodeOrigin);
    this.setRoutes(bends, places, o.direction);
    const moves = changes.filter((c) => c.type === 'position');
    if (duration > 0 && moves.length) {
      this.emit({ nodes: changes.filter((c) => c.type !== 'position'), edges: [] });
      const from = new Map(this.nodes.map((n) => [n.id, n.position]));
      const start = performance.now();
      await new Promise<void>((done) => {
        const step = (now: number) => {
          const t = Math.min(1, Math.max(0, (now - start) / duration));
          const k = cubic(t);
          if (this.destroyed) return done();
          this.emit({ nodes: moves.map((c) => { const a = from.get(c.id)!, b = c.position!; return { ...c, position: t === 1 ? b : { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k } }; }), edges: [] });
          if (t < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
    } else this.emit({ nodes: changes, edges: [] });
    if (changes.length) this.expectNodes();
    await this.settled();
    return bends;
  }

  private autoLayout() {
    const o = this.options.autoLayout;
    if (!o || !this.layoutDue || this.awaiting || !this.nodes.length || !this.sized() || this.nodes.some((n) => n.dragging || n.resizing)) return;
    this.layoutDue = false;
    const settings = o === true ? {} : o;
    const { changes, bends, places } = arrange(this.e, this.scratch, this.nodes, this.edges.map(this.withDefaults), this.sizeOf, settings, this.options.nodeOrigin);
    this.setRoutes(bends, places, settings.direction);
    this.laidOut = true;
    if (!changes.length) return;
    this.expectNodes();
    this.emit({ nodes: changes, edges: [] });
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

  /** Resolves when the view has arrived, or with false when something else took over. */
  setViewport(v: Viewport, { duration = 0, ease = cubic, interpolate }: Motion = {}, by: Event | null = null): Promise<boolean> {
    this.stopAnimation();
    // Like in React Flow, only what the user starts has a start.
    if (by) this.reportMove('Start', by);
    if (duration <= 0) {
      this.jump(v, by);
      this.reportMove('End', by);
      return (this.animated = Promise.resolve(true));
    }
    const path = between(this.view, v, this.width || 1, this.height || 1, interpolate);
    const start = performance.now();
    return (this.animated = new Promise((done) => {
      this.stopped = (arrived = false) => { this.stopped = undefined; this.reportMove('End', by); done(arrived); };
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / duration));
        this.jump(t === 1 ? v : path(ease(t)), by);
        if (t < 1) this.animation = requestAnimationFrame(step);
        else this.stopped?.(true);
      };
      this.animation = requestAnimationFrame(step);
    }));
  }
  /** @internal Resolves when no viewport animation is running. */
  get arrived() { return this.animated; }

  /** Calls the listeners when the view starts to move, moves and stops. */
  subscribeMove = (l: MoveListener) => subscribe(this.moveListeners, l);
  /** @internal */ moveHandler(when: 'onStart' | 'onEnd') { return [...this.moveListeners].findLast((l) => l[when])?.[when]; }
  /** @internal */ reportMove(when: '' | 'Start' | 'End', ev: Event | null) {
    this.options[`onMove${when}`]?.(ev, this.wanted);
    for (const l of this.moveListeners) (when === 'Start' ? l.onStart : when === 'End' ? l.onEnd : l.onChange)?.(this.wanted);
  }

  private jump(v: Viewport, by: Event | null) {
    this.e.bf_set_view(this.h, v.x, v.y, v.zoom, this.width, this.height);
    if (this.viewChanged()) this.reportMove('', by);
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

  /** @internal What waits for the next `fitView`. */ fitResolver: Deferred<boolean> | null = null;
  /** Whether the diagram is fitted into the view as soon as it can be. */
  get fitQueued() { return this.fitPending; }
  set fitQueued(on: boolean) { this.fitPending = on; if (on) this.invalidate(); }

  // ── Errors ──────────────────────────────────────────────────────────────────────────────────

  private reported = new Set<string>();
  /** @internal Tells `onError`, or the console during development, about a problem. The same one only once. */
  report<K extends ErrorId>(id: K, ...about: Parameters<(typeof MESSAGES)[K]>) {
    const message = (MESSAGES[id] as (...a: unknown[]) => string)(...about);
    if (this.reported.has(id + message)) return;
    this.reported.add(id + message);
    (this.options.onError ?? warn)(id, message);
  }
  /** @internal Lets a problem that comes and goes be reported again. */
  forgive(id: ErrorId) { for (const key of this.reported) if (key.startsWith(id)) this.reported.delete(key); }
  private checking?: ReturnType<typeof setTimeout>;
  /** Looks for edges to handles that aren't there, once things have settled and only if anyone would hear of it. */
  private checkSoon() {
    if (!this.options.onError && !DEVELOPMENT) return;
    clearTimeout(this.checking);
    this.checking = setTimeout(() => {
      if (this.destroyed) return;
      const loose = this.options.connectionMode === 'loose';
      const has = (all: NodeHandle[] | null | undefined, id?: string | null) => !!all && (id ? all.some((h) => h.id === id) : all.length > 0);
      for (const e of this.live) {
        const [from, to] = [this.handles.get(e.source), this.handles.get(e.target)];
        if (!from || !to || e.hidden) continue;
        const start = has(from.source, e.sourceHandle);
        if (start && (has(to.target, e.targetHandle) || (loose && has(to.source, e.targetHandle)))) continue;
        this.report('008', start ? 'target' : 'source', (start ? e.targetHandle : e.sourceHandle) ?? null, e.id);
      }
    }, 30);
  }

  /** @internal Stops a running viewport animation, because the user took over. */
  stopAnimation() { cancelAnimationFrame(this.animation); this.stopped?.(); }

  zoomTo(zoom: number, options?: Motion): Promise<boolean> {
    const { x, y, zoom: z } = this.view;
    const next = Math.min(this.options.maxZoom ?? 2, Math.max(this.options.minZoom ?? 0.5, zoom));
    const [cx, cy] = [this.width / 2, this.height / 2];
    return this.setViewport({ x: cx - ((cx - x) / z) * next, y: cy - ((cy - y) / z) * next, zoom: next }, options);
  }
  zoomIn(options?: Motion) { return this.zoomTo(this.view.zoom * 1.2, options); }
  zoomOut(options?: Motion) { return this.zoomTo(this.view.zoom / 1.2, options); }
  setCenter(x: number, y: number, { zoom = this.options.maxZoom ?? 2, ...how }: Motion & { zoom?: number } = {}) {
    return this.setViewport({ x: this.width / 2 - x * zoom, y: this.height / 2 - y * zoom, zoom }, how);
  }

  /** Shows a box, given in flow coordinates. */
  fitBounds(b: Rect, o: Motion & { padding?: FitViewOptions['padding'] } = {}): Promise<boolean> {
    return this.setViewport(getViewportForBounds(b, this.width, this.height, this.options.minZoom ?? 0.5, this.options.maxZoom ?? 2, o.padding), o);
  }

  /** Shows all nodes, or those given. Returns false if there is nothing to show yet. */
  fitView(o: FitViewOptions = {}): boolean {
    const slots = o.nodes ? o.nodes.map((n) => this.slots.get(n.id)).filter((s) => s !== undefined) : this.nodes.map((_, i) => i);
    if (!slots.length || !this.width || !this.height) return false;
    let around: Rect;
    if (o.includeHiddenNodes) {
      const rects = slots.map((i) => this.getRect(this.nodes[i].id)).filter((r) => r && r.width > 0 && r.height > 0) as Rect[];
      if (!rects.length) return false;
      around = boundsOf(rects);
    } else {
      this.scratch.u32(slots.length).set(slots);
      this.small.reserve(32);
      if (this.e.bf_bounds(this.h, this.scratch.ptr, slots.length, this.small.ptr, 4)) return false;
      const [x, y, width, height] = this.small.f64(4);
      around = { x, y, width, height };
    }
    const view = getViewportForBounds(around, this.width, this.height, o.minZoom ?? this.options.minZoom ?? 0.5, o.maxZoom ?? this.options.maxZoom ?? 2, o.padding);
    void this.setViewport(view, o);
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
    if (this.remeasure.size) {
      const ids = [...this.remeasure];
      this.remeasure.clear();
      this.updateNodeInternals(ids);
    }
    this.autoLayout();
    if (this.awaiting) { this.awaiting--; this.invalidate(); }
    const arranged = !this.options.autoLayout || (this.laidOut && !this.awaiting);
    if (this.fitPending && arranged && this.fitView(this.options.fitViewOptions)) {
      this.fitPending = false;
      const waiting = this.fitResolver;
      if (waiting) void this.arrived.then((ok) => { waiting.resolve(ok); if (this.fitResolver === waiting) this.fitResolver = null; });
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    if (arranged && this.surface.style.opacity) this.surface.style.opacity = '';
    const { x, y, zoom } = this.view;
    this.updateMounted();
    if (this.gpu && this.routes.size && this.moved.size && this.staleEdges !== 'all') this.checkRoutes();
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
    this.wake();
    if (!this.gpu) return;
    // A canvas under the nodes costs time even when it is empty.
    if (this.gpuShown !== (this.gpuEdges || this.far)) this.canvas.style.display = this.sheet.style.display = (this.gpuShown = this.gpuEdges || this.far) ? '' : 'none';
    if (!this.gpuShown) return;
    this.gpu.heads = this.gpuHeads;
    this.gpu.boxes = this.far;
    if (this.far) this.uploadBoxes();
    this.gpu.draw(x, y, zoom, this.width, this.height, this.colors.edge, this.colors.selected, this.colors.marker, this.options.edgeWidth ?? 1, this.options.farView?.nodeBorderRadius ?? 3);
  };

  private wake() {
    if (!this.waiters.length) return;
    const ready = !this.awaiting && this.sized();
    // Nodes that never get a size, say in a pane that isn't shown, mustn't hold things up for ever.
    this.waiters = this.waiters.filter((w) => { if (--w.frames > 0 || (!ready && w.frames > -60)) return true; w.done(); return false; });
    if (this.waiters.length) this.invalidate();
  }

  /** Handles a click that bubbled to the container. A host that delivers its own events, like React, calls this. */
  click(ev: MouseEvent) { this.input.click(ev); }
  /** Handles a click on something that belongs to an edge but isn't inside its element, such as a label. */
  edgeClick(ev: MouseEvent, id: string) { this.input.edgeClicked(ev, id); }
  doubleClick(ev: MouseEvent) { this.input.doubleClicked(ev); }
  contextMenu(ev: MouseEvent) { this.input.contextMenu(ev); }
  keydown(ev: KeyboardEvent) { this.input.keydown(ev); }
  /** Makes an element inside a node resize that node when it is dragged. */
  readonly resizers = new WeakMap<Element, ResizeOptions>();
  /** @internal Lets the core see a node as it will be, and lists how its parent grows around it. */
  growAround(node: FlowNode): NodeChange[] {
    const slot = this.slots.get(node.id)!;
    this.writeAhead(slot, node);
    this.scratch.u32(1).set([slot]);
    return this.readChanges(this.e.bf_expand_for(this.h, this.scratch.ptr, 1)).nodes;
  }
  /** @internal Writes one node to the core, by default as the host last gave it. */
  writeAhead(slot: number, node = this.nodes[slot]) {
    const rows = this.scratch.f64(NODE_ROW + 1);
    rows[0] = slot;
    this.writeRow(rows, 1, node);
    this.e.bf_update_nodes(this.h, this.scratch.ptr, rows.length);
  }
  /** @internal Per-handle callbacks. */ readonly handleOptions = new WeakMap<Element, Pick<FlowOptions, 'isValidConnection' | 'onConnect'>>();
  getConnection = (): ConnectionState | null => this.input.connection;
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

/** React Flow's order: each outermost group with nodes in it lies ten above the one before. */
function groupSteps(nodes: FlowNode[]): Map<string, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const steps = new Map<string, number>();
  const waiting = new Map<string, FlowNode[]>();
  const done = new Set<string>();
  let last = 0;
  const visit = (n: FlowNode) => {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    if (n.parentId && !done.has(n.parentId)) return void waiting.set(n.parentId, [...(waiting.get(n.parentId) ?? []), n]);
    if (parent) {
      if (!parent.parentId && !steps.has(parent.id)) steps.set(parent.id, (last + 1) * 10);
      last = (steps.get(parent.id) ?? last * 10) / 10;
    }
    done.add(n.id);
    const children = waiting.get(n.id);
    waiting.delete(n.id);
    children?.forEach(visit);
  };
  nodes.forEach(visit);
  return steps;
}

export interface MoveListener { onStart?: (v: Viewport) => void; onChange?: (v: Viewport) => void; onEnd?: (v: Viewport) => void }
function subscribe<T>(set: Set<T>, item: T) { set.add(item); return () => void set.delete(item); }
let probe: CanvasRenderingContext2D | undefined;
const cache = new Map<string, number>();

/** An arrowhead takes its colour from the edge's own stroke. */
const OWN_COLOR = 1 << 16;
/** An arrowhead for the GPU: 0 for none, 1 open, 2 closed, plus `OWN_COLOR`; -1 if only SVG can draw it. */
function headBits(m: EdgeMarker | string | undefined, stroke?: string): number {
  if (!m) return 0;
  if (typeof m === 'string' || m.width || m.height || m.orient || m.strokeWidth || (m.markerUnits && m.markerUnits !== 'strokeWidth')) return -1;
  if (m.color && m.color !== stroke) return -1;
  return (m.type === 'arrow' ? 1 : 2) | (m.color ? OWN_COLOR : 0);
}

/** A CSS colour as 0xRRGGBBAA. */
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
