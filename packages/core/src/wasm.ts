/** Loads the Blood core and copies data across its memory. */
export interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?(): void;
  blood_alloc(len: number, align: number): number;
  blood_free(ptr: number, len: number): void;
  bs_new(): bigint;
  bs_free(h: bigint): void;
  bs_set_nodes(h: bigint, ptr: number, len: number): void;
  bs_set_node(h: bigint, i: number, x: number, y: number, w: number, ht: number): void;
  bs_write_gpu(h: bigint, from: number, to: number, ptr: number, len: number): void;
  bs_set_view(h: bigint, x: number, y: number, zoom: number): void;
  bs_set_zoom_range(h: bigint, lo: number, hi: number): void;
  bs_pan(h: bigint, dx: number, dy: number): void;
  bs_zoom_at(h: bigint, px: number, py: number, delta: number): void;
  bs_view(h: bigint, ptr: number, len: number): void;
  bs_visible(h: bigint, w: number, ht: number, margin: number, ptr: number, len: number): number;
  bs_drag_begin(h: bigint, ptr: number, len: number): void;
  bs_drag_to(h: bigint, dx: number, dy: number, ptr: number, len: number): void;
  bs_edge_offsets(h: bigint, endsPtr: number, endsLen: number, ptr: number, len: number): void;
  bs_bezier(ax: number, ay: number, sa: number, bx: number, by: number, sb: number, curvature: number, ptr: number, len: number): void;
  bs_edge_center(ax: number, ay: number, bx: number, by: number, ptr: number, len: number): void;
  bs_smooth_step(ax: number, ay: number, sa: number, bx: number, by: number, sb: number, radius: number, offset: number, step: number,
    centre: number, cx: number, cy: number, ptr: number, len: number): number;
  bs_fit(x: number, y: number, w: number, h: number, width: number, height: number, minZoom: number, maxZoom: number,
    top: number, right: number, bottom: number, left: number, ptr: number, len: number): void;
  bs_inside(h: bigint, x: number, y: number, w: number, ht: number, tx: number, ty: number, zoom: number, partially: number, ptr: number, len: number): number;
}

let loading: Promise<Exports> | undefined;

export function loadCore(url: string | URL): Promise<Exports> {
  return (loading ??= (async () => {
    const { instance } = await WebAssembly.instantiateStreaming(fetch(url), {});
    const e = instance.exports as unknown as Exports;
    e.__wasm_call_ctors?.();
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
    if (!this.ptr) throw new Error('blood-state: out of wasm memory');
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
