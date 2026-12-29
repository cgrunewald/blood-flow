/** Loads the Blood core and copies data across its memory. */
export interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?(): void;
  blood_alloc(len: number, align: number): number;
  blood_free(ptr: number, len: number): void;
  bf_new(): bigint;
  bf_free(h: bigint): void;
  bf_set_nodes(h: bigint, ptr: number, len: number): void;
  bf_update_nodes(h: bigint, ptr: number, len: number): void;
  bf_measure(h: bigint, slot: number, w: number, ht: number, ptr: number, len: number): number;
  bf_borrow_handles(h: bigint, from: number, ptr: number, len: number): void;
  bf_configure(h: bigint, ptr: number, len: number): void;
  bf_take_dirty(h: bigint, ptr: number, len: number): number;
  bf_write_gpu(h: bigint, from: number, to: number, ptr: number, len: number): void;
  bf_node_rect(h: bigint, slot: number, ptr: number, len: number): void;
  bf_bounds(h: bigint, slotsPtr: number, slotsLen: number, ptr: number, len: number): number;
  bf_visible(h: bigint, w: number, ht: number, margin: number, ptr: number, len: number): number;
  bf_view(h: bigint, ptr: number, len: number): void;
  bf_set_view(h: bigint, x: number, y: number, zoom: number, w: number, ht: number): void;
  bf_pan_begin(h: bigint, px: number, py: number): void;
  bf_pan_to(h: bigint, px: number, py: number, w: number, ht: number): void;
  bf_pan_by(h: bigint, dx: number, dy: number, w: number, ht: number): number;
  bf_zoom_by(h: bigint, px: number, py: number, delta: number, w: number, ht: number): void;
  bf_auto_pan(h: bigint, px: number, py: number, w: number, ht: number, speed: number): number;
  bf_drag_begin(h: bigint, grabbed: number, only: number, px: number, py: number): number;
  bf_drag_move(h: bigint, px: number, py: number): number;
  bf_drag_auto_pan(h: bigint, px: number, py: number, w: number, ht: number, speed: number): number;
  bf_drag_changes(h: bigint): number;
  bf_expand_for(h: bigint, ptr: number, len: number): number;
  bf_nudge(h: bigint, dirX: number, dirY: number, factor: number): number;
  bf_select_none(h: bigint): number;
  bf_click_node(h: bigint, slot: number, multi: number, off: number): number;
  bf_click_edge(h: bigint, slot: number, multi: number): number;
  bf_select_box(h: bigint, x: number, y: number, w: number, ht: number, partially: number): number;
  bf_changes(h: bigint, ptr: number, len: number): void;
  bf_selection_bounds(h: bigint, ptr: number, len: number): number;
  bf_set_edges(h: bigint, ptr: number, len: number): void;
  bf_edges_gpu(h: bigint, ptr: number, len: number): void;
  bf_node_edges_gpu(h: bigint, slot: number, ptr: number, len: number): number;
  bf_edge_ends(h: bigint, edge: number, ptr: number, len: number): number;
  bf_visible_edges(h: bigint, w: number, ht: number, margin: number, hostOnly: number, ptr: number, len: number): number;
  bf_edge_at(h: bigint, px: number, py: number, radius: number, below: number): number;
  bf_closest_handle(h: bigint, px: number, py: number, radius: number, from: number, fromSource: number, fromId: number, ptr: number, len: number): number;
  bf_bezier(ax: number, ay: number, sa: number, bx: number, by: number, sb: number, curvature: number, ptr: number, len: number): void;
  bf_edge_center(ax: number, ay: number, bx: number, by: number, ptr: number, len: number): void;
  bf_smooth_step(ax: number, ay: number, sa: number, bx: number, by: number, sb: number, radius: number, offset: number, step: number,
    centre: number, cx: number, cy: number, ptr: number, len: number): number;
  bf_fit(x: number, y: number, w: number, h: number, width: number, height: number, minZoom: number, maxZoom: number,
    top: number, right: number, bottom: number, left: number, ptr: number, len: number): void;
  bf_resize(ptr: number, len: number, outPtr: number, outLen: number): void;
  bf_layout(nodes: number, nodesLen: number, edges: number, edgesLen: number, s: number, sLen: number, out: number, outLen: number): number;
  bf_inside(h: bigint, x: number, y: number, w: number, ht: number, tx: number, ty: number, zoom: number, partially: number, selectable: number, ptr: number, len: number): number;
}

let loading: Promise<Exports> | undefined;
let loaded: [Exports, Scratch] | undefined;

/** The core and some memory in it, for functions that belong to no flow. */
export function core(): [Exports, Scratch] {
  if (!loaded) throw new Error('blood-flow: the core has not loaded yet. Wait for a flow, or for `ready()`.');
  return loaded;
}

/** The same, or nothing before it has loaded. */
export const coreIfLoaded = () => loaded;

export function loadCore(url: string | URL): Promise<Exports> {
  return (loading ??= (async () => {
    // Node can't fetch files. The import is hidden from bundlers for browsers, which have no such module.
    const fs = String(url).startsWith('file:') && (globalThis as any).process?.getBuiltinModule?.('node:fs');
    const { instance } = fs ? await WebAssembly.instantiate(await fs.promises.readFile(new URL(url)), {}) as unknown as WebAssembly.WebAssemblyInstantiatedSource : await WebAssembly.instantiateStreaming(fetch(url), {});
    const e = instance.exports as unknown as Exports;
    e.__wasm_call_ctors?.();
    loaded = [e, new Scratch(e)];
    return e;
  })());
}

/**
 * A block of wasm memory that grows on demand. Views are made on every access, because any
 * allocation can grow the memory and detach older views.
 */
export class Scratch {
  ptr = 0;
  private bytes = 0;
  private e: Exports;
  constructor(e: Exports) { this.e = e; }

  reserve(bytes: number) {
    if (bytes <= this.bytes) return;
    this.free();
    this.ptr = this.e.blood_alloc(bytes, 16) >>> 0;
    if (!this.ptr) throw new Error('blood-flow: out of wasm memory');
    this.bytes = bytes;
  }
  f64(n: number) { this.reserve(n * 8); return new Float64Array(this.e.memory.buffer, this.ptr, n); }
  f32(n: number) { this.reserve(n * 4); return new Float32Array(this.e.memory.buffer, this.ptr, n); }
  u32(n: number) { this.reserve(n * 4); return new Uint32Array(this.e.memory.buffer, this.ptr, n); }
  free() {
    if (this.ptr) this.e.blood_free(this.ptr, this.bytes);
    this.ptr = 0;
    this.bytes = 0;
  }
}
