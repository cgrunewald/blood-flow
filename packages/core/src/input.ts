/** Turns pointer and keyboard events into calls to the Blood core. The behaviour follows React Flow's. */
import type { Flow } from './index';
import { NONE } from './index';
import { type KeyCode, isMac, isTyping, Keys } from './keys';
import type { Side } from './paths';
import { anchorAt, dress, edgePath, SIDES, svg } from './svg';
import type { Connection, ConnectionState, Interaction, FlowEdge, FlowNode, HandleRef, HandleType, NodeChange, XY } from './types';

export interface ResizeParams extends XY { width: number; height: number }
type ResizeEvent<T, R = void> = (event: PointerEvent, params: T) => R;
export interface ResizeOptions {
  /** The side or corner that this resizes. Defaults to `bottom-right`. */
  position?: Side | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  keepAspectRatio?: boolean;
  /** The node to resize, if the control isn't inside it. */
  nodeId?: string;
  /** Changes only the width or only the height. */
  resizeDirection?: 'horizontal' | 'vertical';
  /** Returning false keeps the size as it is. */
  shouldResize?: ResizeEvent<ResizeParams & { direction: number[] }, boolean>;
  onResizeStart?: ResizeEvent<ResizeParams>;
  onResize?: ResizeEvent<ResizeParams & { direction: number[] }>;
  onResizeEnd?: ResizeEvent<ResizeParams>;
}
/** An edge whose end is being moved; `from` is the end that stays. */
interface Reconnection { edge: FlowEdge; from: HandleRef; onGpu: boolean }
type Hit = { node: FlowNode } | { edge: FlowEdge } | 'pane' | 'selection' | undefined;

interface Gesture { move(ev: PointerEvent): void; end(ev: PointerEvent): void; cancel(ev: PointerEvent): void }
const HANDLE = '.react-flow__handle';
const OPPOSITE: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

const HOVERS = ['Node', 'Edge', 'Pane'].flatMap((on) => ['Enter', 'Move', 'Leave'].map((what) => `on${on}Mouse${what}`)) as (keyof Flow['options'])[];

export class Input {
  connection: ConnectionState | null = null;
  /** The node whose element must stay mounted. */
  held?: string;
  private gesture?: Gesture;
  private pointers = new Map<number, PointerEvent>();
  private keys = new Keys();
  private over: Hit;
  private inside = false;
  /** The element that the last press was on. */
  private pressed?: EventTarget;
  /** The edge on the GPU that the last press was on. */
  private pressedEdge?: number;
  private selectionBox = document.createElement('div');
  private selectionActive = false;
  private userBox = document.createElement('div');
  private line = svg('path', 'react-flow__connection-path');
  private connectionListeners = new Set<() => void>();
  private clickStart?: { el?: HTMLElement; from: HandleRef };
  /** Undoes what `show` has done. */
  private hide?: () => void;
  private hover?: PointerEvent;
  private wheelEnd = 0;
  private loop = 0;

  constructor(private flow: Flow, signal: AbortSignal) {
    this.selectionBox.className = 'react-flow__nodesselection-rect';
    this.selectionBox.tabIndex = -1;
    this.userBox.className = 'react-flow__selection';
    const { surface } = flow;
    surface.addEventListener('pointerdown', this.down, { signal });
    surface.addEventListener('pointermove', this.hoverMove, { signal });
    surface.addEventListener('wheel', this.wheel, { signal, passive: false });
    surface.addEventListener('dblclick', this.doubleClick, { signal });
    window.addEventListener('pointermove', this.move, { signal });
    window.addEventListener('pointerup', this.up, { signal });
    window.addEventListener('pointercancel', this.cancel, { signal });
    surface.addEventListener('pointerleave', (ev) => this.hovers(ev, undefined), { signal });
    flow.nodesEl.addEventListener('focusin', this.focused, { signal });
    flow.viewportEl.addEventListener('focusin', this.edgeFocused, { signal });
    window.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Tab') return;
      this.tabbed = ev.shiftKey;
      setTimeout(() => { this.tabbed = undefined; }, 0);
    }, { signal, capture: true });
    const keysChanged = () => {
      flow.showPannable();
      const code = flow.options.multiSelectionKeyCode;
      this.set({ multiSelectionActive: this.keys.held(code === undefined ? (isMac() ? 'Meta' : 'Control') : code) });
    };
    window.addEventListener('keydown', (ev) => {
      if (isTyping(ev.composedPath()[0] ?? null)) return;
      this.keys.press(ev);
      const code = flow.options.deleteKeyCode;
      if (!ev.repeat && this.keys.match(code === undefined ? 'Backspace' : code)) this.deleteSelected();
      // Space would scroll the page.
      if (this.panKey() && ev.key === ' ' && flow.container.matches(':hover,:focus-within') && !(ev.target as Element).closest?.('button,a')) ev.preventDefault();
      keysChanged();
    }, { signal });
    window.addEventListener('keyup', (ev) => { this.keys.release(ev); keysChanged(); }, { signal });
    window.addEventListener('blur', () => { this.keys.clear(); keysChanged(); }, { signal });
  }

  interaction: Interaction = { paneDragging: false, userSelectionActive: false, nodesSelectionActive: false, multiSelectionActive: false, userSelectionRect: null, connectionClickStartHandle: null };
  readonly interactionListeners = new Set<() => void>();
  private set(p: Partial<Interaction>) {
    if ((Object.keys(p) as (keyof Interaction)[]).every((k) => this.interaction[k] === p[k])) return;
    const clicked = this.interaction.connectionClickStartHandle;
    this.interaction = { ...this.interaction, ...p };
    if (clicked !== this.interaction.connectionClickStartHandle) this.indicate();
    for (const fn of this.interactionListeners) fn();
  }
  /** Marks the handles where a connection can start or, during one, where it can end. */
  private indicate() {
    const [from, click] = [this.connection?.fromHandle, this.interaction.connectionClickStartHandle];
    const loose = this.flow.options.connectionMode === 'loose';
    for (const h of this.flow.nodesEl.querySelectorAll<HTMLElement>('.react-flow__handle')) {
      const [nodeId, id, type] = [h.closest<HTMLElement>('.react-flow__node')?.dataset.id, h.dataset.handleid ?? null, h.classList.contains('source') ? 'source' : 'target'];
      const is = (x?: { nodeId: string; id?: string | null; type: string } | null) => !!x && x.nodeId === nodeId && (x.id ?? null) === id && (loose || x.type === type);
      const possible = !from || (loose ? !is(from) : from.type !== type);
      const on = from || click ? h.classList.contains('connectableend') || (is(click) && click!.type === type) : h.classList.contains('connectablestart');
      h.classList.toggle('connectionindicator', possible && on && h.classList.contains('connectable'));
    }
  }
  /** Ends a connection being dragged as if the pointer had been lost. */
  cancelConnection() {
    if (!this.connection) return;
    if (this.hide) { this.hide(); return this.publish(null); }
    const g = this.gesture;
    this.gesture = undefined;
    g?.cancel(new PointerEvent('pointercancel'));
  }

  private point(ev: { clientX: number; clientY: number }, b = this.flow.container.getBoundingClientRect()): XY {
    return { x: ev.clientX - b.left, y: ev.clientY - b.top };
  }

  private holds(key: KeyCode | null | undefined, ev: MouseEvent | KeyboardEvent, fallback: string) {
    return this.keys.held(key === undefined ? fallback : key, ev);
  }
  /** Whether the key is down that makes the pane pan. */
  panKey() { const code = this.flow.options.panActivationKeyCode; return this.keys.held(code === undefined ? 'Space' : code); }
  private multi(ev: MouseEvent | KeyboardEvent) { return this.holds(this.flow.options.multiSelectionKeyCode, ev, isMac() ? 'Meta' : 'Control'); }

  // ── Pointer dispatch ────────────────────────────────────────────────────────────────────────

  private down = (ev: PointerEvent) => {
    this.pressed = ev.composedPath()[0];
    this.pressedEdge = this.pressed === this.flow.pane ? this.edgeUnder(ev) : undefined;
    const f = this.flow;
    this.pointers.set(ev.pointerId, ev);
    f.stopAnimation();
    if (this.pointers.size === 2) {
      this.gesture?.cancel(ev);
      this.gesture = f.options.zoomOnPinch === false ? undefined : this.pinch();
      return;
    }
    if (this.gesture || this.pointers.size > 2) return;
    this.gesture = this.start(ev, ev.composedPath()[0] as HTMLElement);
  };

  private start(ev: PointerEvent, target: HTMLElement): Gesture | undefined {
    const f = this.flow;
    const o = f.options;
    const left = ev.button === 0;
    const onPane = target === f.pane;
    const panKey = this.panKey();

    const control = target.closest('.react-flow__resize-control');
    const resizer = control && f.resizers.get(control);
    if (resizer) {
      const resized = f.getNode(resizer.nodeId ?? control.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '');
      return left && resized ? this.resize(ev, resized, resizer) : undefined;
    }

    const byKey = this.holds(o.selectionKeyCode, ev, 'Shift');
    if (left && (o.elementsSelectable ?? true) && (byKey || (o.selectionOnDrag && onPane && !panKey)) && !target.closest('.nokey')
      && (byKey || ev.pointerType !== 'touch' || o.panOnDrag === false)) return this.select(ev, byKey);

    const handle = target.closest<HTMLElement>(HANDLE);
    if (handle) return left && handle.classList.contains('connectablestart') ? this.connect(ev, handle) : undefined;
    if (target === this.selectionBox) return left ? this.drag(ev, undefined) : undefined;

    const p = this.point(ev);
    const drawn = target.closest<SVGElement>('.react-flow__edge');
    const index = drawn ? f.edgeIndex(drawn.dataset.id) : onPane ? this.edgeUnder(ev) : undefined;
    if (left && index !== undefined) {
      const end = drawn ? this.endOf(target) : this.endAt(index, f.screenToFlowPosition({ x: ev.clientX, y: ev.clientY }));
      const from = end && this.otherEnd(index, end);
      if (from) return this.connect(ev, undefined, { edge: f.edgeAt(index), from, onGpu: !drawn });
    }

    const el = target.closest<HTMLElement>('.react-flow__node');
    // The middle button pans from anywhere.
    if (ev.button === 1 && (el || index !== undefined)) return this.pan(ev);
    const node = el ? f.getNode(el.dataset.id!) : undefined;
    if (el && node && f.isDraggable(node)) {
      const grip = node.dragHandle ? target.closest(node.dragHandle) : el;
      return left && !target.closest(`.${o.noDragClassName ?? 'nodrag'}`) && grip && el.contains(grip) ? this.drag(ev, node, el) : undefined;
    }
    if (target.closest(`.${o.noPanClassName ?? 'nopan'}`) || (index !== undefined && !panKey)) return undefined;
    const pan = panKey || (o.panOnDrag ?? true);
    const allowed = Array.isArray(pan) ? pan.includes(ev.button) : pan && ev.button <= 1;
    return allowed && !ev.ctrlKey ? this.pan(ev) : undefined;
  }

  private move = (ev: PointerEvent) => {
    if (!this.pointers.has(ev.pointerId)) return;
    this.pointers.set(ev.pointerId, ev);
    this.gesture?.move(ev);
  };
  private up = (ev: PointerEvent) => this.finish(ev, 'end');
  private cancel = (ev: PointerEvent) => this.finish(ev, 'cancel');
  private finish(ev: PointerEvent, how: 'end' | 'cancel') {
    if (!this.pointers.delete(ev.pointerId)) return;
    const g = this.gesture;
    this.gesture = undefined;
    g?.[how](ev);
  }

  private ignoring = false;
  /** Swallows the click that the browser sends right after a drag. */
  private preventClick(onlyHere = false) {
    // The page may still hear of it.
    if (onlyHere) {
      this.ignoring = true;
      setTimeout(() => { this.ignoring = false; }, 0);
      return;
    }
    const stop = (ev: Event) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
    window.addEventListener('click', stop, { capture: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
  }

  /** Calls `step` every frame until `stopLoop`. */
  private startLoop(step: () => void) {
    cancelAnimationFrame(this.loop);
    const tick = () => { this.loop = requestAnimationFrame(tick); step(); };
    this.loop = requestAnimationFrame(tick);
  }
  private stopLoop() { cancelAnimationFrame(this.loop); }

  // ── Gestures ────────────────────────────────────────────────────────────────────────────────

  private pan(ev: PointerEvent): Gesture {
    const f = this.flow;
    const bounds = f.container.getBoundingClientRect();
    const from = this.point(ev, bounds);
    let started = false;
    f.e.bf_pan_begin(f.h, from.x, from.y);
    const least = f.options.paneDragThreshold ?? f.options.paneClickDistance ?? 1;
    const begin = (e: PointerEvent) => {
      started = true;
      f.pane.classList.add('dragging');
      this.set({ paneDragging: true });
      f.reportMove('Start', e);
    };
    const end = (e: PointerEvent) => {
      if (!started) return;
      f.pane.classList.remove('dragging');
      this.set({ paneDragging: false });
      f.reportMove('End', e);
      const p = this.point(e, bounds);
      if (least > 0 || Math.hypot(p.x - from.x, p.y - from.y) > 0) this.preventClick();
    };
    if (least === 0) begin(ev);
    return {
      move: (e) => {
        const p = this.point(e, bounds);
        if (!started) {
          if (Math.hypot(p.x - from.x, p.y - from.y) <= least) return;
          begin(e);
        }
        f.e.bf_pan_to(f.h, p.x, p.y, f.width, f.height);
        if (f.viewChanged()) f.reportMove('', e);
      },
      end, cancel: end,
    };
  }

  /** Two fingers: the flow points under both stay under them. */
  private pinch(): Gesture {
    const f = this.flow;
    const bounds = f.container.getBoundingClientRect();
    const read = () => {
      const [a, b] = [...this.pointers.values()].map((p) => this.point(p, bounds));
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    };
    let last = read();
    const done = (e: PointerEvent) => f.reportMove('End', e);
    f.reportMove('Start', null);
    return {
      move: (e) => {
        if (this.pointers.size !== 2) return;
        const now = read();
        f.e.bf_pan_by(f.h, now.x - last.x, now.y - last.y, f.width, f.height);
        f.e.bf_zoom_by(f.h, now.x, now.y, Math.log2(now.d / last.d), f.width, f.height);
        last = now;
        if (f.viewChanged()) f.reportMove('', e);
      },
      end: done, cancel: done,
    };
  }

  /** Drags `node`, along with the rest of the selection if it is selected, or the selection box. */
  private drag(ev: PointerEvent, node: FlowNode | undefined, el?: HTMLElement): Gesture {
    const f = this.flow;
    const bounds = f.container.getBoundingClientRect();
    const id = node?.id;
    let started = false;
    let moved = false;
    let count = 0;
    let last = ev;
    let latest: NodeChange[] = [];
    this.held = id;

    const begin = (e: PointerEvent) => {
      const o = f.options;
      started = true;
      const current = id === undefined ? undefined : f.getNode(id);
      const slot = f.slotOf(id);
      const multi = this.multi(e);
      const only = !!current && !multi && !current.selected;
      if (current && slot !== undefined) {
        if ((o.selectNodesOnDrag ?? true) && f.isSelectable(current)) this.selectNode(slot, multi, false);
        else if (only) f.emit(f.readChanges(f.e.bf_select_none(f.h)));
      }
      const p = this.point(e, bounds);
      count = f.e.bf_drag_begin(f.h, slot ?? NONE, only ? 1 : 0, p.x, p.y);
      if (!count) return;
      latest = f.readChanges(f.e.bf_drag_changes(f.h), count, true).nodes.slice(0, count);
      report('Start', e, true);
      this.startLoop(() => {
        if (o.autoPanOnNodeDrag === false || gone()) return;
        const q = this.point(last, bounds);
        const r = f.e.bf_drag_auto_pan(f.h, q.x, q.y, f.width, f.height, f.options.autoPanSpeed ?? 15);
        if (r && f.viewChanged()) f.reportMove('', null);
        if (r & 2) publish(true);
      });
    };
    const gone = () => id !== undefined && f.slotOf(id) === undefined;
    const publish = (dragging: boolean) => {
      moved = true;
      const changes = f.readChanges(f.e.bf_drag_changes(f.h), count, dragging);
      latest = changes.nodes.slice(0, count);
      f.change(changes);
      if (dragging) report('', last, true);
    };
    const report = (when: '' | 'Start' | 'Stop', e: PointerEvent, dragging: boolean) => {
      const o = f.options;
      const one = o[`onNodeDrag${when}`];
      const many = id === undefined ? o[`onSelectionDrag${when}`] : undefined;
      if (!one && !many) return;
      const nodes = latest.flatMap((c) => {
        const n = f.getNode(c.id);
        return n && c.type === 'position' ? [{ ...n, position: c.position!, dragging }] : [];
      });
      const own = nodes.find((n) => n.id === id) ?? (id === undefined ? nodes[0] : f.getNode(id));
      if (own) one?.(e, own, nodes);
      many?.(e, nodes);
    };
    const finish = (e: PointerEvent, canceled: boolean) => {
      this.stopLoop();
      this.held = undefined;
      const outside = !canceled && !(el ?? this.selectionBox).contains(e.composedPath()[0] as Node);
      if (moved || outside) this.preventClick();
      if (!started || !count) return;
      if (moved) publish(false);
      if (!canceled && !gone()) report('Stop', e, false);
    };
    if (f.options.nodeDragThreshold === 0) begin(ev);
    return {
      move: (e) => {
        if (gone()) return this.stopLoop();
        last = e;
        // The drag is anchored where the pointer crosses the threshold, not where it went down.
        if (!started) {
          if (Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) > (f.options.nodeDragThreshold ?? 1)) begin(e);
          // Snapping moves a node onto the grid as soon as it is picked up.
          if (!started || !f.options.snapToGrid) return;
        }
        const p = this.point(e, bounds);
        if (f.e.bf_drag_move(f.h, p.x, p.y)) publish(true);
      },
      end: (e) => finish(e, false),
      cancel: (e) => finish(e, true),
    };
  }

  /** Draws a box and selects what is inside. */
  private select(ev: PointerEvent, byKey: boolean): Gesture {
    const f = this.flow;
    const bounds = f.container.getBoundingClientRect();
    const v = f.getViewport();
    const p0 = this.point(ev, bounds);
    // Held in flow coordinates, so that the corner stays put while the view pans.
    const start = { x: (p0.x - v.x) / v.zoom, y: (p0.y - v.y) / v.zoom };
    let started = false;
    let last = p0;
    if (ev.target !== f.pane) ev.preventDefault();
    const commit = () => {
      const w = f.getViewport();
      const a = { x: start.x * w.zoom + w.x, y: start.y * w.zoom + w.y };
      const [x, y] = [Math.min(a.x, last.x), Math.min(a.y, last.y)];
      const [width, height] = [Math.abs(a.x - last.x), Math.abs(a.y - last.y)];
      this.userBox.style.transform = `translate(${x}px,${y}px)`;
      this.userBox.style.width = `${width}px`;
      this.userBox.style.height = `${height}px`;
      this.set({ userSelectionActive: true, userSelectionRect: { x, y, width, height, startX: start.x, startY: start.y } });
      f.emit(f.readChanges(f.e.bf_select_box(f.h, x, y, width, height, f.options.selectionMode === 'partial' ? 1 : 0)));
    };
    const finish = (e: PointerEvent) => {
      this.stopLoop();
      this.userBox.remove();
      this.set({ userSelectionActive: false, userSelectionRect: null });
      if (!started) return;
      this.preventClick();
      this.showSelection(true);
      f.options.onSelectionEnd?.(e);
    };
    return {
      move: (e) => {
        last = this.point(e, bounds);
        if (!started) {
          if (Math.hypot(last.x - p0.x, last.y - p0.y) <= (byKey ? 0 : f.options.paneDragThreshold ?? f.options.paneClickDistance ?? 1)) return;
          started = true;
          this.showSelection(false);
          f.surface.append(this.userBox);
          f.options.onSelectionStart?.(e);
          this.startLoop(() => {
            if (f.options.autoPanOnSelection === false) return;
            if (f.e.bf_auto_pan(f.h, last.x, last.y, f.width, f.height, f.options.autoPanSpeed ?? 15) && f.viewChanged()) commit();
          });
        }
        commit();
      },
      end: finish, cancel: finish,
    };
  }

  /** The frame around a box selection, which drags all of it. */
  showSelection(on: boolean) {
    this.set({ nodesSelectionActive: on });
    this.selectionActive = on;
    if (!on) this.selectionBox.remove();
    this.flow.invalidate();
  }

  // ── Connections ─────────────────────────────────────────────────────────────────────────────

  private describe(el: HTMLElement): HandleRef {
    const r = el.getBoundingClientRect();
    const at = this.flow.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    return {
      nodeId: el.closest<HTMLElement>('.react-flow__node')!.dataset.id!, id: el.dataset.handleid || null,
      type: el.classList.contains('target') ? 'target' : 'source', position: el.dataset.handlepos as Side, ...at,
    };
  }

  /** Whether a connection from `from` may end at `el`. */
  private check(from: HandleRef, el: HTMLElement, own?: Element): { connection: Connection; to: HandleRef; valid: boolean } {
    const f = this.flow;
    const to = this.describe(el);
    const [s, t] = from.type === 'target' ? [to, from] : [from, to];
    const connection = { source: s.nodeId, sourceHandle: s.id, target: t.nodeId, targetHandle: t.id };
    const fits = f.options.connectionMode === 'loose' ? to.nodeId !== from.nodeId || to.id !== from.id : to.type !== from.type;
    const valid = fits && el.classList.contains('connectable') && el.classList.contains('connectableend')
      && ((own && f.handleOptions.get(own)?.isValidConnection) ?? f.options.isValidConnection ?? (() => true))(connection);
    return { connection, to, valid };
  }

  private report(connection: Connection, own?: Element) {
    this.flow.options.onConnect?.({ ...this.flow.options.defaultEdgeOptions, ...connection });
    if (own) this.flow.handleOptions.get(own)?.onConnect?.(connection);
  }

  /** Which end of an SVG edge `target` is the anchor of. */
  private endOf(target: Element): HandleType | undefined {
    const anchor = target.closest('.react-flow__edgeupdater');
    return anchor ? (anchor.classList.contains('react-flow__edgeupdater-source') ? 'source' : 'target') : undefined;
  }
  /** The edge on the GPU at the pointer: near its line, or in one of the circles at its ends that reconnect it. */
  private edgeUnder(ev: MouseEvent): number | undefined {
    const f = this.flow;
    // A press can lie between two pixels, but Chromium rounds a click down. Both must find the same edge.
    const p = this.point({ clientX: Math.floor(ev.clientX), clientY: Math.floor(ev.clientY) });
    const index = f.edgeIndexAt(p.x, p.y);
    if (index !== undefined || !f.options.onReconnect || f.rules.radius <= 10) return index;
    // Circles of the usual size lie within reach of the line.
    const wide = f.edgeIndexAt(p.x, p.y, 2 * f.rules.radius);
    return wide !== undefined && this.endAt(wide, f.screenToFlowPosition({ x: ev.clientX, y: ev.clientY })) ? wide : undefined;
  }
  /** Which end of an edge on the GPU can be picked up at a flow point. */
  private endAt(index: number, p: XY): HandleType | undefined {
    const f = this.flow;
    const can = f.rules.reconnectable(f.edgeAt(index));
    const at = can && f.ends(index);
    if (!at) return undefined;
    return (['target', 'source'] as const).find((end) => {
      if (can !== true && can !== end) return false;
      const c = anchorAt(at, end, f.rules.radius);
      return Math.hypot(c.x - p.x, c.y - p.y) <= f.rules.radius;
    });
  }
  /** The handle at the end that stays. */
  private otherEnd(index: number, moving: HandleType): HandleRef | undefined {
    const f = this.flow;
    const edge = f.edgeAt(index);
    const type = moving === 'source' ? 'target' : 'source';
    const [nodeId, id] = type === 'source' ? [edge.source, edge.sourceHandle ?? null] : [edge.target, edge.targetHandle ?? null];
    const node = f.getInternalNode(nodeId);
    const { [type]: own, [moving]: others } = node?.internals.handleBounds ?? { source: null, target: null };
    const h = own?.find((x) => x.id === id) ?? (id === null ? own?.[0] : undefined) ?? others?.find((x) => x.id === id);
    if (!node || !h) return undefined;
    const { x, y } = node.internals.positionAbsolute;
    return { nodeId, id, type, position: h.position, x: x + h.x + h.width / 2, y: y + h.y + h.height / 2 };
  }

  /** Makes a connection from a handle, or moves the end of an edge. */
  private connect(ev: PointerEvent, handle: HTMLElement | undefined, moved?: Reconnection): Gesture {
    const f = this.flow;
    const bounds = f.container.getBoundingClientRect();
    const from = moved ? moved.from : this.describe(handle!);
    const fromNode = f.getInternalNode(from.nodeId)!;
    const type: HandleType = from.type;
    let started = false;
    let last = ev;
    let target: HTMLElement | undefined;
    let result: { connection: Connection; to: HandleRef; valid: boolean } | undefined;
    this.held = from.nodeId;

    const mark = (el?: HTMLElement, valid = false) => {
      if (target !== el) target?.classList.remove('connectingto', 'valid');
      target = el;
      el?.classList.add('connectingto');
      el?.classList.toggle('valid', valid);
    };
    const begin = () => {
      started = true;
      this.hide?.();
      handle?.classList.add('connectingfrom');
      f.container.classList.add('connecting');
      if (moved) f.liftEdge(moved.edge.id, moved.onGpu);
      this.showLine();
      if (moved) f.options.onReconnectStart?.(ev, moved.edge, type);
      f.options.onConnectStart?.(ev, { nodeId: from.nodeId, handleId: from.id, handleType: type });
      this.startLoop(() => {
        if (f.options.autoPanOnConnect === false) return;
        const p = this.point(last, bounds);
        if (f.e.bf_auto_pan(f.h, p.x, p.y, f.width, f.height, f.options.autoPanSpeed ?? 15) && f.viewChanged()) update();
      });
    };
    const update = () => {
      const p = this.point(last, bounds);
      f.small.reserve(48);
      const near = f.e.bf_closest_handle(f.h, p.x, p.y, f.options.connectionRadius ?? 20, f.slotOf(from.nodeId) ?? NONE,
        type === 'source' ? 1 : 0, f.handleId(from.id), f.small.ptr, 6);
      let el: HTMLElement | undefined;
      if (near) {
        const [slot, source, id] = f.small.f64(6);
        const name = f.handleName(id);
        el = [...(f.element(f.nodeAt(slot).id)?.querySelectorAll<HTMLElement>(HANDLE) ?? [])]
          .find((h) => h.classList.contains(source ? 'source' : 'target') && (h.dataset.handleid || null) === name);
      }
      // The handle under the pointer wins over one whose centre is closer.
      const root = f.container.getRootNode() as Document | ShadowRoot;
      const under = root.elementFromPoint(last.clientX, last.clientY)?.closest<HTMLElement>(HANDLE);
      if (under && f.container.contains(under)) el = under;
      result = el ? this.check(from, el, handle) : undefined;
      const valid = result?.valid ?? false;
      mark(el, valid);
      const pointer = f.screenToFlowPosition({ x: last.clientX, y: last.clientY });
      const { x, y } = handle?.isConnected ? this.describe(handle) : from;
      this.publish({
        inProgress: true, isValid: valid ? true : near ? false : null,
        from: { x, y }, fromHandle: from, fromPosition: from.position, fromNode,
        to: valid ? { x: result!.to.x, y: result!.to.y } : pointer, toHandle: result?.to ?? null,
        toPosition: valid ? result!.to.position : OPPOSITE[from.position], toNode: result ? f.getInternalNode(result.to.nodeId)! : null, pointer,
      });
    };
    const finish = (e: PointerEvent, canceled: boolean) => {
      this.stopLoop();
      this.held = undefined;
      if (!started) return;
      this.preventClick(true);
      handle?.classList.remove('connectingfrom');
      if (moved) f.liftEdge(undefined, moved.onGpu);
      f.container.classList.remove('connecting');
      mark();
      this.line.remove();
      const state = this.connection;
      this.publish(null);
      if (!canceled && result?.valid) {
        if (moved) f.options.onReconnect?.(moved.edge, result.connection);
        else this.report(result.connection, handle!);
      }
      if (!state) return;
      f.options.onConnectEnd?.(e, state);
      if (moved) f.options.onReconnectEnd?.(e, moved.edge, type, state);
    };
    if (f.options.connectionDragThreshold === 0) begin();
    return {
      move: (e) => {
        last = e;
        if (!started) {
          if (Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) <= (f.options.connectionDragThreshold ?? 1)) return;
          begin();
        }
        update();
      },
      end: (e) => finish(e, false),
      cancel: (e) => finish(e, true),
    };
  }

  private showLine() {
    const { ownConnectionLine, connectionLineStyle } = this.flow.options;
    if (!ownConnectionLine) this.flow.overlay.append(this.line);
    this.line.removeAttribute('style');
    if (connectionLineStyle) dress(this.line, connectionLineStyle);
  }
  /** The element of a handle, if its node is on screen. */
  private elementOf(h: { nodeId: string; id?: string | null; type: HandleType } | null) {
    return h ? [...(this.flow.element(h.nodeId)?.querySelectorAll<HTMLElement>(HANDLE) ?? [])].find((el) => el.classList.contains(h.type) && (el.dataset.handleid || null) === (h.id ?? null)) : undefined;
  }
  /** Shows a connection that code is making. */
  show(state: ConnectionState | null, inFlow: boolean) {
    const f = this.flow;
    if (!state?.inProgress) return this.cancelConnection();
    this.hide?.();
    const [from, to] = [this.elementOf(state.fromHandle), this.elementOf(state.toHandle)];
    from?.classList.add('connectingfrom');
    to?.classList.add('connectingto');
    to?.classList.toggle('valid', !!state.isValid);
    if (f.options.nodesConnectable !== false) this.showLine();
    const place = () => {
      const { x, y, zoom } = f.getViewport();
      this.publish(inFlow ? state : { ...state, to: { x: (state.to.x - x) / zoom, y: (state.to.y - y) / zoom } });
    };
    const off = inFlow ? undefined : f.subscribeViewport(place);
    this.hide = () => {
      this.hide = undefined;
      off?.();
      from?.classList.remove('connectingfrom');
      to?.classList.remove('connectingto', 'valid');
      this.line.remove();
    };
    place();
  }

  private publish(state: ConnectionState | null) {
    const was = this.connection?.fromHandle;
    this.connection = state;
    if (was !== state?.fromHandle && (was?.nodeId !== state?.fromHandle?.nodeId || was?.id !== state?.fromHandle?.id || was?.type !== state?.fromHandle?.type)) this.indicate();
    if (state) {
      const { from, to, fromPosition, toPosition } = state;
      this.line.setAttribute('d', edgePath(this.flow.e, this.flow.small, this.flow.options.connectionLineType,
        { sourceX: from.x, sourceY: from.y, sourcePosition: fromPosition, targetX: to.x, targetY: to.y, targetPosition: toPosition })[0]);
    }
    for (const fn of this.connectionListeners) fn();
  }
  subscribeConnection(fn: () => void) {
    this.connectionListeners.add(fn);
    return () => void this.connectionListeners.delete(fn);
  }

  /** Connects by clicking one handle and then another. */
  private clickHandle(ev: MouseEvent, el: HTMLElement) {
    if (this.flow.options.connectOnClick === false) return;
    const start = this.clickStart;
    if (!start) {
      if (!el.classList.contains('connectablestart')) return;
      this.clickStart = { el, from: this.describe(el) };
      el.classList.add('clickconnecting');
      const { nodeId, id, type } = this.clickStart.from;
      this.set({ connectionClickStartHandle: { nodeId, id, type } });
      this.flow.options.onClickConnectStart?.(ev, { nodeId, handleId: id, handleType: type });
      return;
    }
    this.clearClickStart();
    const r = this.check(start.from, el, start.el);
    if (r.valid) this.report(r.connection, start.el);
    const { from } = start;
    this.flow.options.onClickConnectEnd?.(ev, {
      inProgress: true, isValid: r.valid, from: { x: from.x, y: from.y }, fromHandle: from, fromPosition: from.position, fromNode: this.flow.getInternalNode(from.nodeId)!,
      to: { x: r.to.x, y: r.to.y }, toHandle: r.to, toPosition: r.to.position, toNode: this.flow.getInternalNode(r.to.nodeId) ?? null, pointer: this.flow.screenToFlowPosition({ x: ev.clientX, y: ev.clientY }),
    });
  }
  startClick(h: NonNullable<Interaction['connectionClickStartHandle']>) {
    this.clickStart?.el?.classList.remove('clickconnecting');
    const el = this.elementOf(h);
    el?.classList.add('clickconnecting');
    this.clickStart = { el, from: el ? this.describe(el) : { nodeId: h.nodeId, id: h.id ?? null, type: h.type, position: h.type === 'source' ? 'bottom' : 'top', x: 0, y: 0 } };
    this.set({ connectionClickStartHandle: h });
  }
  clearClickStart() {
    this.set({ connectionClickStartHandle: null });
    this.clickStart?.el?.classList.remove('clickconnecting');
    this.clickStart = undefined;
  }

  // ── Clicks, wheel and keys ──────────────────────────────────────────────────────────────────

  private selectNode(slot: number, multi: boolean, off: boolean) {
    const f = this.flow;
    this.showSelection(false);
    f.emit(f.readChanges(f.e.bf_click_node(f.h, slot, multi ? 1 : 0, off ? 1 : 0)));
  }

  click(ev: MouseEvent) {
    const f = this.flow;
    const o = f.options;
    const target = ev.composedPath()[0] as HTMLElement;
    if (this.ignoring || !f.surface.contains(target) || target === this.selectionBox) return;
    const handle = target.closest<HTMLElement>(HANDLE);
    if (handle) this.clickHandle(ev, handle);
    const el = target.closest<HTMLElement>('.react-flow__node');
    if (el) {
      const slot = f.slotOf(el.dataset.id);
      if (slot === undefined) return;
      const node = f.nodeAt(slot);
      if (f.isSelectable(node)) this.selectNode(slot, this.multi(ev), false);
      return o.onNodeClick?.(ev, node);
    }
    const drawn = target.closest<SVGElement>('.react-flow__edge');
    // A press on one element released on another clicks their shared parent, the surface.
    if (target !== f.pane && target !== f.surface && !drawn) return;
    const index = drawn ? f.edgeIndex(drawn.dataset.id) : this.edgeUnder(ev);
    // Pressed on one thing and released on another: that is no click on either, nor on the pane unless one of them is that.
    const pressed = this.pressed as Element | undefined;
    if (target === f.surface && (index !== undefined || this.pressedEdge !== undefined || pressed?.closest('.react-flow__node'))) return;
    if (target === f.pane && index !== undefined && this.pressedEdge !== index) return;
    if (index !== undefined) return this.edgeClicked(ev, f.edgeAt(index).id);
    this.clearClickStart();
    o.onPaneClick?.(ev);
    this.showSelection(false);
    f.emit(f.readChanges(f.e.bf_select_none(f.h)));
  }

  edgeClicked(ev: MouseEvent, id: string) {
    const f = this.flow;
    const index = f.edgeIndex(id);
    if (index === undefined) return;
    const edge = f.edgeAt(index);
    if (f.rules.selectable(edge)) {
      this.showSelection(false);
      f.emit(f.readChanges(f.e.bf_click_edge(f.h, index, this.multi(ev) ? 1 : 0)));
    }
    f.options.onEdgeClick?.(ev, edge);
  }

  /** Edges that the Tab key reaches, in the order of the list. Those that the host draws stand apart in the page. */
  private tabStops() {
    const f = this.flow;
    return [...f.viewportEl.querySelectorAll<SVGElement>('.react-flow__edge[tabindex]')].map((el) => ({ el, at: f.edgeIndex(el.dataset.id) ?? 0 })).sort((a, b) => a.at - b.at).map((s) => s.el);
  }
  private tabOverEdges(ev: KeyboardEvent, from: SVGElement) {
    if (!this.flow.getDrawnEdges().length) return;
    const stops = this.tabStops();
    const next = stops[stops.indexOf(from) + (ev.shiftKey ? -1 : 1)];
    if (next) {
      ev.preventDefault();
      return next.focus({ preventScroll: true });
    }
    // Leave from the edge that is outermost in the page, so that the browser goes on from there.
    const inPage = [...stops].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    inPage.at(ev.shiftKey ? 0 : -1)!.focus({ preventScroll: true });
  }
  /** The first edge that the Tab key reaches is the first in the list, or the last when going back. */
  private edgeFocused = (ev: FocusEvent) => {
    const el = (ev.target as Element).closest<SVGElement>('.react-flow__edge');
    if (!el || this.tabbed === undefined || (ev.relatedTarget as Element | null)?.closest?.('.react-flow__edge') || !this.flow.getDrawnEdges().length) return;
    const first = this.tabStops().at(this.tabbed ? -1 : 0);
    if (first !== el) first?.focus({ preventScroll: true });
  };
  /** Whether Shift is down with the Tab key that is moving the focus. */
  private tabbed?: boolean;

  keydown(ev: KeyboardEvent) {
    const f = this.flow;
    const target = ev.composedPath()[0] as HTMLElement;
    if (f.options.disableKeyboardA11y || isTyping(target)) return;
    const line = target.closest<SVGElement>('.react-flow__edge');
    if (line && ev.key === 'Tab') return this.tabOverEdges(ev, line);
    const index = line ? f.edgeIndex(line.dataset.id) : undefined;
    if (index !== undefined && ['Enter', ' ', 'Escape'].includes(ev.key)) {
      const edge = f.edgeAt(index);
      if (!f.rules.selectable(edge)) return;
      if (ev.key === ' ') ev.preventDefault();
      if (ev.key !== 'Escape') return f.emit(f.readChanges(f.e.bf_click_edge(f.h, index, this.multi(ev) ? 1 : 0)));
      if (edge.selected) f.emit({ nodes: [], edges: [{ id: edge.id, type: 'select', selected: false }] });
      return line!.blur();
    }
    const slot = f.slotOf(target.closest<HTMLElement>('.react-flow__node')?.dataset.id);
    const node = slot === undefined ? undefined : f.nodeAt(slot);
    if (slot !== undefined && node && ['Enter', ' ', 'Escape'].includes(ev.key) && f.isSelectable(node)) {
      this.selectNode(slot, false, ev.key === 'Escape');
      return;
    }
    const arrow = ARROWS[ev.key];
    if (!arrow || !(target === this.selectionBox || (node?.selected && f.isDraggable(node)))) return;
    ev.preventDefault();
    const count = f.e.bf_nudge(f.h, arrow[0], arrow[1], ev.shiftKey ? 4 : 1);
    const changes = f.readChanges(count, count, false);
    const r = node && f.getRect(node.id);
    const moved = node && changes.nodes.find((c) => c.id === node.id);
    if (r && moved?.type === 'position' && moved.position) {
      r.x += moved.position.x - node.position.x;
      r.y += moved.position.y - node.position.y;
    }
    f.change(changes);
    if (r) f.announce(f.labels['node.a11yDescription.ariaLiveMessage']({ direction: ev.key.slice(5).toLowerCase(), x: Math.trunc(r.x), y: Math.trunc(r.y) }));
  }

  private deleteSelected() {
    const f = this.flow;
    const nodes = f.getNodes().filter((n) => n.selected);
    const edges = f.getEdges().filter((e) => e.selected);
    if (nodes.length || edges.length) void f.deleteElements({ nodes, edges });
    this.showSelection(false);
  }

  private wheel = (ev: WheelEvent) => {
    const f = this.flow;
    const o = f.options;
    if (ev.target === f.pane) o.onPaneScroll?.(ev);
    if ((ev.target as Element).closest(`.${o.noWheelClassName ?? 'nowheel'}`)) {
      // Pinching would zoom the page.
      if (ev.ctrlKey) ev.preventDefault();
      return;
    }
    const zoomKey = !ev.ctrlKey && this.holds(o.zoomActivationKeyCode, ev, isMac() ? 'Meta' : 'Control');
    const pan = (o.panOnScroll || this.panKey()) && !zoomKey;
    const zoom = zoomKey || (ev.ctrlKey ? o.zoomOnPinch !== false : !pan && o.zoomOnScroll !== false);
    if (!zoom && !pan) return;
    if (o.preventScrolling !== false || ev.ctrlKey) ev.preventDefault();
    f.stopAnimation();
    const p = this.point(ev);
    if (zoom) {
      const delta = -ev.deltaY * (ev.deltaMode === 1 ? 0.05 : ev.deltaMode ? 1 : 0.002) * (ev.ctrlKey && isMac() ? 10 : 1);
      f.e.bf_zoom_by(f.h, p.x, p.y, delta, f.width, f.height);
    } else {
      const k = (ev.deltaMode === 1 ? 20 : 1) * (o.panOnScrollSpeed ?? 0.5);
      // Shift turns a vertical wheel sideways, except on macOS, which already does so.
      const mode = o.panOnScrollMode ?? 'free';
      const [dx, dy] = ev.shiftKey && !isMac() && mode !== 'vertical' ? [mode === 'horizontal' ? 0 : ev.deltaY, 0]
        : [mode === 'vertical' ? 0 : ev.deltaX, mode === 'horizontal' ? 0 : ev.deltaY];
      f.e.bf_pan_by(f.h, -dx * k, -dy * k, f.width, f.height);
    }
    if (!this.wheelEnd) f.reportMove('Start', ev);
    if (f.viewChanged()) f.reportMove('', ev);
    clearTimeout(this.wheelEnd);
    this.wheelEnd = window.setTimeout(() => { this.wheelEnd = 0; f.reportMove('End', ev); }, 150);
  };

  private doubleClick = (ev: MouseEvent) => {
    const f = this.flow;
    const target = ev.composedPath()[0] as HTMLElement;
    const node = f.getNode(target.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '');
    if (f.options.zoomOnDoubleClick === false || target.closest(`.${f.options.noPanClassName ?? 'nopan'},.react-flow__edge`) || (node && f.isDraggable(node))) return;
    const { x, y, zoom } = f.getViewport();
    const p = this.point(ev);
    const next = Math.min(f.options.maxZoom ?? 2, Math.max(f.options.minZoom ?? 0.5, zoom * (ev.shiftKey ? 0.5 : 2)));
    f.setViewport({ x: p.x - ((p.x - x) / zoom) * next, y: p.y - ((p.y - y) / zoom) * next, zoom: next }, { duration: 200 }, ev);
  };

  /** What an event happened on. */
  private hit(ev: MouseEvent): Hit {
    const f = this.flow;
    const target = ev.composedPath()[0] ?? ev.target;
    if (!(target instanceof Element) || !f.surface.contains(target)) return undefined;
    if (target === this.selectionBox) return 'selection';
    const node = f.getNode(target.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '');
    if (node) return { node };
    const drawn = target.closest<SVGElement>('.react-flow__edge');
    if (!drawn && target !== f.pane) return undefined;
    const p = this.point(ev);
    const index = drawn ? f.edgeIndex(drawn.dataset.id) : this.edgeUnder(ev);
    return index === undefined ? 'pane' : { edge: f.edgeAt(index) };
  }

  doubleClicked(ev: MouseEvent) {
    const o = this.flow.options;
    if (!o.onNodeDoubleClick && !o.onEdgeDoubleClick) return;
    const on = this.hit(ev);
    if (typeof on !== 'object') return;
    if ('node' in on) o.onNodeDoubleClick?.(ev, on.node); else o.onEdgeDoubleClick?.(ev, on.edge);
  }

  contextMenu(ev: MouseEvent) {
    const o = this.flow.options;
    const on = this.hit(ev);
    if (on === 'selection') return o.onSelectionContextMenu?.(ev, this.flow.getNodes().filter((n) => n.selected));
    // The right button pans, so its menu would be in the way.
    if (on === 'pane') return Array.isArray(o.panOnDrag) && o.panOnDrag.includes(2) ? ev.preventDefault() : o.onPaneContextMenu?.(ev);
    if (!on) return;
    if ('node' in on) o.onNodeContextMenu?.(ev, on.node); else o.onEdgeContextMenu?.(ev, on.edge);
  }

  private hoverMove = (ev: PointerEvent) => {
    this.hover = ev;
    const target = ev.composedPath()[0];
    if (!this.gesture) this.flow.invalidateHover(() => {
      const e = this.hover!;
      const p = this.point(e);
      const f = this.flow;
      const o = f.options;
      const index = target === f.pane && !this.gesture ? this.edgeUnder(e) : undefined;
      f.pane.classList.toggle('over-edge', index !== undefined);
      f.pane.classList.toggle('over-end', index !== undefined && !!o.onReconnect && !!this.endAt(index, f.screenToFlowPosition({ x: e.clientX, y: e.clientY })));
      if (!HOVERS.some((k) => o[k])) return;
      // The event has been delivered by now, and with that it has lost its path.
      const element = target instanceof Element ? target : undefined;
      const node = f.getNode(element?.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '');
      const drawn = element?.closest<SVGElement>('.react-flow__edge');
      const at = drawn ? f.edgeIndex(drawn.dataset.id) : index;
      this.hovers(e, node ? { node } : at !== undefined ? { edge: f.edgeAt(at) } : target === f.pane ? 'pane' : undefined);
    });
  };

  /** Reports what the pointer left, entered and moved over. */
  private hovers(ev: PointerEvent, now: Hit) {
    const o = this.flow.options;
    const was = this.over;
    this.over = now;
    const key = (h: Hit) => (typeof h === 'object' ? ('node' in h ? `n${h.node.id}` : `e${h.edge.id}`) : h);
    const tell = (h: Hit, what: 'Enter' | 'Move' | 'Leave') => {
      if (h === 'pane') o[`onPaneMouse${what}`]?.(ev);
      else if (typeof h !== 'object') return;
      else if ('node' in h) o[`onNodeMouse${what}`]?.(ev, h.node);
      else o[`onEdgeMouse${what}`]?.(ev, h.edge);
    };
    // Nodes and edges lie on the pane: the pointer doesn't leave it by moving onto one.
    const inside = now !== undefined;
    if (inside && !this.inside) tell('pane', 'Enter');
    if (key(was) !== key(now)) {
      if (was !== 'pane') tell(was, 'Leave');
      if (now !== 'pane') tell(now, 'Enter');
    }
    if (now !== 'pane') tell(now, 'Move');
    if (inside) tell('pane', 'Move');
    else if (this.inside) tell('pane', 'Leave');
    this.inside = inside;
  }

  /** Brings a node into view when the Tab key reaches it. */
  private focused = (ev: FocusEvent) => {
    const f = this.flow;
    const el = ev.target as HTMLElement;
    if (f.options.disableKeyboardA11y || f.options.autoPanOnNodeFocus === false || !el.classList.contains('react-flow__node') || !el.matches(':focus-visible')) return;
    const r = f.getRect(el.dataset.id!);
    if (!r) return;
    const { x, y, zoom } = f.getViewport();
    const [left, top] = [r.x * zoom + x, r.y * zoom + y];
    if (left < f.width && top < f.height && left + r.width * zoom > 0 && top + r.height * zoom > 0) return;
    void f.setCenter(r.x + r.width / 2, r.y + r.height / 2, { zoom });
  };

  // ── Resizing ────────────────────────────────────────────────────────────────────────────────

  private resize(ev: PointerEvent, first: FlowNode, o: ResizeOptions): Gesture {
    const f = this.flow;
    const { id } = first;
    const where = o.position ?? 'bottom-right';
    const across = where.includes('left') ? -1 : where.includes('right') ? 1 : 0;
    const down = where.includes('top') ? -1 : where.includes('bottom') ? 1 : 0;
    const pointer = (e: PointerEvent) => f.instance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const node = f.getInternalNode(id)!;
    const { width = 0, height = 0 } = node.measured;
    const [ox, oy] = node.origin ?? f.options.nodeOrigin ?? [0, 0];
    const parent = node.parentId ? f.getInternalNode(node.parentId) : undefined;
    const base = parent?.internals.positionAbsolute ?? { x: 0, y: 0 };
    const at = node.internals.positionAbsolute;
    let now: ResizeParams = { width, height, x: at.x - base.x + ox * width, y: at.y - base.y + oy * height };
    const start = { ...now };
    const p0 = pointer(ev);

    const outer = Array.isArray(node.extent) ? node.extent.flat() : parent && node.extent === 'parent' ? [0, 0, parent.measured.width ?? 0, parent.measured.height ?? 0] : [-Infinity, -Infinity, Infinity, Infinity];
    const inner = [Infinity, Infinity, -Infinity, -Infinity];
    let children = f.getNodes().filter((n) => n.parentId === id).map((n) => ({ id: n.id, position: { ...n.position } }));
    for (const { id: child } of children) {
      const c = f.getInternalNode(child)!;
      if (c.extent !== 'parent' && !c.expandParent) continue;
      const [x, y] = [now.x + c.internals.positionAbsolute.x - at.x, now.y + c.internals.positionAbsolute.y - at.y];
      inner[0] = Math.min(inner[0], x); inner[1] = Math.min(inner[1], y);
      inner[2] = Math.max(inner[2], x + (c.measured.width ?? 0)); inner[3] = Math.max(inner[3], y + (c.measured.height ?? 0));
    }
    this.held = id;
    o.onResizeStart?.(ev, { ...now });

    const move = (e: PointerEvent) => {
      const current = f.getNode(id);
      if (!current) return;
      const p = pointer(e);
      f.small.f64(29).set([start.x, start.y, start.width, start.height, p0.x, p0.y, across, down, o.minWidth ?? 10, o.maxWidth ?? Number.MAX_VALUE, o.minHeight ?? 10, o.maxHeight ?? Number.MAX_VALUE,
        o.keepAspectRatio ? 1 : 0, ox, oy, ...outer, ...inner, p.x, p.y]);
      f.e.bf_resize(f.small.ptr, 25, f.small.ptr + 200, 4);
      const [x, y, w, h] = f.small.f64(29).subarray(25);
      const was = now;
      const [wider, higher] = [w !== was.width, h !== was.height];
      if (!wider && !higher) return;
      const [movesX, movesY] = [x !== was.x && wider, y !== was.y && higher];
      const moves = movesX || movesY || ox === 1 || oy === 1;
      const next = {
        x: movesX ? x : was.x, y: movesY ? y : was.y,
        width: wider && o.resizeDirection !== 'vertical' ? w : was.width, height: higher && o.resizeDirection !== 'horizontal' ? h : was.height,
      };
      // Children stay where they are on screen.
      const shifted = moves ? children.map((c) => ({ id: c.id, position: { x: c.position.x - (x - was.x) + ox * (w - was.width), y: c.position.y - (y - was.y) + oy * (h - was.height) } })) : children;
      const placed = { ...next };
      const shift = { x: 0, y: 0 };
      if (parent && node.expandParent && moves) {
        for (const [k, limit] of [['x', ox * next.width], ['y', oy * next.height]] as const) {
          if (!next[k] || next[k] >= limit) continue;
          // The parent grows to that side instead, which moves everything in it.
          shift[k] = limit - next[k];
          next[k] = limit;
        }
      }
      const sign = (d: number, flip: boolean) => (d ? Math.sign(d) * (flip ? -1 : 1) : 0);
      const direction = [sign(next.width - was.width, across < 0), sign(next.height - was.height, down < 0)];
      if (o.shouldResize?.(e, { ...next, direction }) === false) return;
      now = next;
      start.x += shift.x;
      start.y += shift.y;
      children = shifted;
      o.onResize?.(e, { ...next, direction });

      const changes: NodeChange[] = [];
      const dimensions = { width: next.width, height: next.height };
      if (node.expandParent && parent) {
        const slot = f.slotOf(id)!;
        changes.push(...f.growAround({ ...current, position: { x: placed.x, y: placed.y }, ...dimensions, measured: dimensions }).filter((c) => c.id !== id));
        f.writeAhead(slot);
      }
      if (moves) changes.push({ id, type: 'position', position: { x: next.x, y: next.y } });
      changes.push({ id, type: 'dimensions', resizing: true, setAttributes: o.resizeDirection === 'horizontal' ? 'width' : o.resizeDirection === 'vertical' ? 'height' : true, dimensions });
      if (moves) for (const c of children) changes.push({ id: c.id, type: 'position', position: c.position });
      f.emit({ nodes: changes, edges: [] });
    };
    const end = (e: PointerEvent) => {
      this.held = undefined;
      if (e.clientX !== ev.clientX || e.clientY !== ev.clientY) this.preventClick();
      o.onResizeEnd?.(e, { ...now });
      f.emit({ nodes: [{ id, type: 'dimensions', resizing: false, dimensions: { width: now.width, height: now.height } }], edges: [] });
    };
    return { move, end, cancel: end };
  }

  /** Runs with every drawn frame. */
  frame() {
    if (!this.selectionActive) return;
    const f = this.flow;
    f.small.reserve(32);
    if (!f.e.bf_selection_bounds(f.h, f.small.ptr, 4)) return this.showSelection(false);
    const [x, y, w, h] = f.small.f64(4);
    const v = f.getViewport();
    this.selectionBox.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.zoom}) translate(${x}px,${y}px)`;
    this.selectionBox.style.width = `${w}px`;
    this.selectionBox.style.height = `${h}px`;
    if (this.selectionBox.isConnected) return;
    f.surface.append(this.selectionBox);
    if (!f.options.disableKeyboardA11y) this.selectionBox.focus({ preventScroll: true });
  }

  destroy() {
    this.stopLoop();
    clearTimeout(this.wheelEnd);
  }
}
