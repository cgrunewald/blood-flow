/** Turns pointer and keyboard events into calls to the Blood core. The behaviour follows React Flow's. */
import type { Flow } from './index';
import { NONE } from './index';
import type { Side } from './paths';
import { edgePath, SIDES, svg } from './svg';
import type { Connection, ConnectionState, FlowNode, HandleRef, HandleType, NodeChange, XY } from './types';

interface Gesture { move(ev: PointerEvent): void; end(ev: PointerEvent): void; cancel(ev: PointerEvent): void }
const HANDLE = '.react-flow__handle';
const OPPOSITE: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const isMac = () => /mac/i.test(navigator.userAgent);
const isTyping = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"]),.nokey');

export class Input {
  connection: ConnectionState | null = null;
  /** The node whose element must stay mounted. */
  held?: string;
  private gesture?: Gesture;
  private pointers = new Map<number, PointerEvent>();
  private keys = new Set<string>();
  private selectionBox = document.createElement('div');
  private selectionActive = false;
  private userBox = document.createElement('div');
  private line = svg('path', 'react-flow__connection-path');
  private connectionListeners = new Set<() => void>();
  private clickStart?: { el: HTMLElement; from: HandleRef };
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
    window.addEventListener('keydown', (ev) => {
      this.keys.add(ev.key);
      if (ev.key === (flow.options.deleteKeyCode === undefined ? 'Backspace' : flow.options.deleteKeyCode) && !ev.repeat && !isTyping(ev.target)) this.deleteSelected();
    }, { signal });
    window.addEventListener('keyup', (ev) => void this.keys.delete(ev.key), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
  }

  private point(ev: { clientX: number; clientY: number }, b = this.flow.container.getBoundingClientRect()): XY {
    return { x: ev.clientX - b.left, y: ev.clientY - b.top };
  }

  private holds(key: string | null | undefined, ev: MouseEvent, fallback: string) {
    const k = key === undefined ? fallback : key;
    return k !== null && (this.keys.has(k) || ev.getModifierState(k));
  }
  private multi(ev: MouseEvent) { return this.holds(this.flow.options.multiSelectionKeyCode, ev, isMac() ? 'Meta' : 'Control'); }

  // ── Pointer dispatch ────────────────────────────────────────────────────────────────────────

  private down = (ev: PointerEvent) => {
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

    const byKey = this.holds(o.selectionKeyCode, ev, 'Shift');
    if (left && (o.elementsSelectable ?? true) && (byKey || (o.selectionOnDrag && onPane)) && !target.closest('.nokey')
      && (byKey || ev.pointerType !== 'touch' || o.panOnDrag === false)) return this.select(ev, byKey);

    const handle = target.closest<HTMLElement>(HANDLE);
    if (handle) return left && handle.classList.contains('connectablestart') ? this.connect(ev, handle) : undefined;
    if (target === this.selectionBox) return left ? this.drag(ev, undefined) : undefined;

    const el = target.closest<HTMLElement>('.react-flow__node');
    const node = el ? f.getNode(el.dataset.id!) : undefined;
    if (el && node && f.isDraggable(node)) {
      const grip = node.dragHandle ? target.closest(node.dragHandle) : el;
      return left && !target.closest('.nodrag') && grip && el.contains(grip) ? this.drag(ev, node, el) : undefined;
    }
    if (target.closest('.nopan,.react-flow__edge')) return undefined;
    const p = this.point(ev);
    if (onPane && f.edgeIndexAt(p.x, p.y) !== undefined) return undefined;
    const pan = o.panOnDrag ?? true;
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

  /** Swallows the click that the browser sends right after a drag. */
  private preventClick() {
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
    f.pane.classList.add('dragging');
    const end = (e: PointerEvent) => {
      f.pane.classList.remove('dragging');
      if (!started) return;
      f.options.onMoveEnd?.(e, f.getViewport());
      const p = this.point(e, bounds);
      if (Math.hypot(p.x - from.x, p.y - from.y) > (f.options.paneClickDistance ?? 1)) this.preventClick();
    };
    return {
      move: (e) => {
        const p = this.point(e, bounds);
        if (!started) f.options.onMoveStart?.(e, f.getViewport());
        started = true;
        f.e.bf_pan_to(f.h, p.x, p.y, f.width, f.height);
        if (f.viewChanged()) f.options.onMove?.(e, f.getViewport());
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
    const done = (e: PointerEvent) => f.options.onMoveEnd?.(e, f.getViewport());
    f.options.onMoveStart?.(null, f.getViewport());
    return {
      move: (e) => {
        if (this.pointers.size !== 2) return;
        const now = read();
        f.e.bf_pan_by(f.h, now.x - last.x, now.y - last.y, f.width, f.height);
        f.e.bf_zoom_by(f.h, now.x, now.y, Math.log2(now.d / last.d), f.width, f.height);
        last = now;
        if (f.viewChanged()) f.options.onMove?.(e, f.getViewport());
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
        if (r && f.viewChanged()) f.options.onMove?.(null, f.getViewport());
        if (r & 2) publish(true);
      });
    };
    const gone = () => id !== undefined && f.slotOf(id) === undefined;
    const publish = (dragging: boolean) => {
      moved = true;
      const changes = f.readChanges(f.e.bf_drag_changes(f.h), count, dragging);
      latest = changes.nodes.slice(0, count);
      f.emit(changes);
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
      f.emit(f.readChanges(f.e.bf_select_box(f.h, x, y, width, height, f.options.selectionMode === 'partial' ? 1 : 0)));
    };
    const finish = (e: PointerEvent) => {
      this.stopLoop();
      this.userBox.remove();
      if (!started) return;
      this.preventClick();
      this.showSelection(true);
      f.options.onSelectionEnd?.(e);
    };
    return {
      move: (e) => {
        last = this.point(e, bounds);
        if (!started) {
          if (Math.hypot(last.x - p0.x, last.y - p0.y) <= (byKey ? 0 : 1)) return;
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
  private showSelection(on: boolean) {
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

  private report(connection: Connection, own: Element) {
    this.flow.options.onConnect?.(connection);
    this.flow.handleOptions.get(own)?.onConnect?.(connection);
  }

  private connect(ev: PointerEvent, handle: HTMLElement): Gesture {
    const f = this.flow;
    const bounds = f.container.getBoundingClientRect();
    const from = this.describe(handle);
    const fromNode = f.getNode(from.nodeId)!;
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
      handle.classList.add('connectingfrom');
      f.container.classList.add('connecting');
      f.overlay.append(this.line);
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
      const { x, y } = handle.isConnected ? this.describe(handle) : from;
      this.publish({
        isValid: valid ? true : near ? false : null,
        from: { x, y }, fromHandle: from, fromPosition: from.position, fromNode,
        to: valid ? { x: result!.to.x, y: result!.to.y } : pointer, toHandle: result?.to ?? null,
        toPosition: valid ? result!.to.position : OPPOSITE[from.position], toNode: result ? f.getNode(result.to.nodeId)! : null, pointer,
      });
    };
    const finish = (e: PointerEvent, canceled: boolean) => {
      this.stopLoop();
      this.held = undefined;
      if (!started) return;
      this.preventClick();
      handle.classList.remove('connectingfrom');
      f.container.classList.remove('connecting');
      mark();
      this.line.remove();
      const state = this.connection;
      this.publish(null);
      if (!canceled && result?.valid) this.report(result.connection, handle);
      if (state) f.options.onConnectEnd?.(e, state);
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

  private publish(state: ConnectionState | null) {
    this.connection = state;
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
  private clickHandle(el: HTMLElement) {
    if (this.flow.options.connectOnClick === false) return;
    const start = this.clickStart;
    if (!start) {
      if (!el.classList.contains('connectablestart')) return;
      this.clickStart = { el, from: this.describe(el) };
      el.classList.add('clickconnecting');
      return;
    }
    this.clearClickStart();
    const r = this.check(start.from, el, start.el);
    if (r.valid) this.report(r.connection, start.el);
  }
  private clearClickStart() {
    this.clickStart?.el.classList.remove('clickconnecting');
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
    if (!f.surface.contains(target) || target === this.selectionBox) return;
    const handle = target.closest<HTMLElement>(HANDLE);
    if (handle) this.clickHandle(handle);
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
    const p = this.point(ev);
    const index = drawn ? f.edgeIndex(drawn.dataset.id) : f.edgeIndexAt(p.x, p.y);
    if (index !== undefined) {
      const edge = f.edgeAt(index);
      if (edge.selectable ?? o.elementsSelectable ?? true) {
        this.showSelection(false);
        f.emit(f.readChanges(f.e.bf_click_edge(f.h, index, this.multi(ev) ? 1 : 0)));
      }
      return o.onEdgeClick?.(ev, edge);
    }
    this.clearClickStart();
    o.onPaneClick?.(ev);
    this.showSelection(false);
    f.emit(f.readChanges(f.e.bf_select_none(f.h)));
  }

  keydown(ev: KeyboardEvent) {
    const f = this.flow;
    const target = ev.composedPath()[0] as HTMLElement;
    if (f.options.disableKeyboardA11y || isTyping(target)) return;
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
    f.emit(f.readChanges(count, count, false));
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
    if ((ev.target as Element).closest('.nowheel')) return;
    const zoom = ev.ctrlKey ? o.zoomOnPinch !== false : !o.panOnScroll && o.zoomOnScroll !== false;
    if (!zoom && !o.panOnScroll) return;
    if (o.preventScrolling !== false || ev.ctrlKey) ev.preventDefault();
    f.stopAnimation();
    const p = this.point(ev);
    if (zoom) {
      const delta = -ev.deltaY * (ev.deltaMode === 1 ? 0.05 : ev.deltaMode ? 1 : 0.002) * (ev.ctrlKey && isMac() ? 10 : 1);
      f.e.bf_zoom_by(f.h, p.x, p.y, delta, f.width, f.height);
    } else {
      const k = (ev.deltaMode === 1 ? 20 : 1) * (o.panOnScrollSpeed ?? 0.5);
      // Shift turns a vertical wheel sideways, except on macOS, which already does so.
      const [dx, dy] = ev.shiftKey && !isMac() ? [ev.deltaY, 0] : [ev.deltaX, ev.deltaY];
      f.e.bf_pan_by(f.h, -dx * k, -dy * k, f.width, f.height);
    }
    if (!this.wheelEnd) o.onMoveStart?.(ev, f.getViewport());
    if (f.viewChanged()) o.onMove?.(ev, f.getViewport());
    clearTimeout(this.wheelEnd);
    this.wheelEnd = window.setTimeout(() => { this.wheelEnd = 0; f.options.onMoveEnd?.(ev, f.getViewport()); }, 150);
  };

  private doubleClick = (ev: MouseEvent) => {
    const f = this.flow;
    const target = ev.composedPath()[0] as HTMLElement;
    const node = f.getNode(target.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '');
    if (f.options.zoomOnDoubleClick === false || target.closest('.nopan,.react-flow__edge') || (node && f.isDraggable(node))) return;
    const { x, y, zoom } = f.getViewport();
    const p = this.point(ev);
    const next = Math.min(f.options.maxZoom ?? 2, Math.max(f.options.minZoom ?? 0.5, zoom * (ev.shiftKey ? 0.5 : 2)));
    f.setViewport({ x: p.x - ((p.x - x) / zoom) * next, y: p.y - ((p.y - y) / zoom) * next, zoom: next }, { duration: 200 });
  };

  private hoverMove = (ev: PointerEvent) => {
    this.hover = ev;
    if (!this.gesture) this.flow.invalidateHover(() => {
      const e = this.hover!;
      const p = this.point(e);
      const over = e.target === this.flow.pane && !this.gesture && this.flow.edgeIndexAt(p.x, p.y) !== undefined;
      this.flow.pane.classList.toggle('over-edge', over);
    });
  };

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
