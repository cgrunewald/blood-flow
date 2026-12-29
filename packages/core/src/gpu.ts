/** Draws bezier and straight edges, and nodes as plain boxes, with WebGPU. Node positions live in a storage buffer that both index. */
const MAX_SEGMENTS = 32;
export const segmentsAt = (zoom: number) => Math.max(4, Math.min(MAX_SEGMENTS, Math.ceil(MAX_SEGMENTS * zoom)));

/** What draws under the nodes. `gl.ts` has the other one. */
export interface Renderer {
  /** Whether any edge has an arrowhead to draw. */
  heads: boolean;
  /** Whether to draw nodes as boxes. */
  boxes: boolean;
  setNodes(data: Float32Array): void;
  updateNode(index: number, data: Float32Array): void;
  setEdges(data: Uint32Array): void;
  updateEdge(index: number, data: Uint32Array): void;
  /** Per box the index of its node and its colour, in the order they are drawn. */
  setBoxes(data: Uint32Array): void;
  draw(x: number, y: number, zoom: number, width: number, height: number, color: number[], selected: number[], marker: number[], strokeWidth: number, radius: number): void;
  destroy(): void;
}
const EDGE_BYTES = 32;

const SHADER = /* wgsl */ `
struct View {
  cam_hi: vec2f, cam_lo: vec2f,
  size: vec2f, zoom: f32, segments: f32,
  color: vec4f,
  selected: vec4f,
  marker: vec4f,
  width: f32, dpr: f32, radius: f32,
}
struct Node { hi: vec2f, lo: vec2f, size: vec2f, pad: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;

struct Out {
  @builtin(position) pos: vec4f,
  @location(0) across: f32,
  @location(1) @interpolate(flat) half: f32,
  @location(2) @interpolate(flat) color: vec4f,
}
const SIDES = array(vec2f(-1.0, 0.0), vec2f(0.0, -1.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0));

fn to_screen(n: Node, off: vec2f) -> vec2f {
  return ((n.hi - view.cam_hi) + (n.lo - view.cam_lo) + off) * view.zoom;
}
/// The control point of an edge end at p that leaves towards a side and heads for the other end.
fn control(p: vec2f, other: vec2f, side: u32) -> vec2f {
  let dir = SIDES[side];
  let w = dot(other - p, dir) / view.zoom;
  return p + dir * select(0.25 * 25.0 * sqrt(max(-w, 0.0)), 0.5 * w, w >= 0.0) * view.zoom;
}
fn stroke_width(bits: u32) -> f32 {
  let own = f32((bits >> 8u) & 0xfffu) / 16.0;
  return select(view.width, own, own > 0.0);
}
// edge.z holds the style bits written by Flow.edge_gpu in the Blood core, edge.w the colour.
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) edge: vec4u, @location(1) off: vec4f) -> Out {
  var out: Out;
  let bits = edge.z;
  let a = to_screen(nodes[edge.x], off.xy);
  let d = to_screen(nodes[edge.y], off.zw);
  let straight = (bits & 16u) != 0u;
  let b1 = select(control(a, d, bits & 3u), mix(a, d, 1.0 / 3.0), straight);
  let b2 = select(control(d, a, (bits >> 2u) & 3u), mix(a, d, 2.0 / 3.0), straight);
  let lo = min(min(a, d), min(b1, b2)) - 2.0;
  let hi = max(max(a, d), max(b1, b2)) + 2.0;
  if ((bits & 64u) != 0u || hi.x < 0.0 || hi.y < 0.0 || lo.x > view.size.x || lo.y > view.size.y) {
    out.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return out;
  }
  let t = f32(vi >> 1u) / view.segments;
  let side = f32(vi & 1u) * 2.0 - 1.0;
  let u = 1.0 - t;
  let p = u*u*u*a + 3.0*u*u*t*b1 + 3.0*u*t*t*b2 + t*t*t*d;
  var g = u*u*(b1 - a) + 2.0*u*t*(b2 - b1) + t*t*(d - b2);
  if (dot(g, g) < 1e-6) { g = d - a; }
  if (dot(g, g) < 1e-6) { g = vec2f(1.0, 0.0); }
  let n = normalize(vec2f(-g.y, g.x));
  let half = stroke_width(bits) * view.zoom * 0.5;
  let reach = max(half, 0.5 / view.dpr) + 0.5 / view.dpr;
  let s = p + n * side * reach;
  out.pos = vec4f(s.x / view.size.x * 2.0 - 1.0, 1.0 - s.y / view.size.y * 2.0, 0.0, 1.0);
  out.across = side * reach * view.dpr;
  out.half = half * view.dpr;
  let base = select(view.color, unpack4x8unorm(edge.w).wzyx, edge.w != 0u);
  out.color = select(base, view.selected, (bits & 32u) != 0u);
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  // Coverage of a one-pixel box by the stroke, so strokes thinner than a pixel fade out.
  let cover = clamp(min(abs(in.across) + 0.5, in.half) - max(abs(in.across) - 0.5, -in.half), 0.0, 1.0);
  let a = in.color.a * cover;
  return vec4f(in.color.rgb * a, a);
}

// Arrowheads: React Flow's marker shapes. Units are a twentieth of the marker's 12.5 stroke widths.
struct Head {
  @builtin(position) pos: vec4f,
  @location(0) at: vec2f,
  @location(1) @interpolate(flat) unit: f32,
  @location(2) @interpolate(flat) color: vec4f,
  @location(3) @interpolate(flat) closed: u32,
}
@vertex fn head_vs(@builtin(vertex_index) vi: u32, @location(0) edge: vec4u, @location(1) off: vec4f) -> Head {
  var out: Head;
  let bits = edge.z;
  let at_end = vi < 6u;
  let shape = (bits >> select(20u, 22u, at_end)) & 3u;
  let a = to_screen(nodes[edge.x], off.xy);
  let d = to_screen(nodes[edge.y], off.zw);
  let tip = select(a, d, at_end);
  let far = select(d, a, at_end);
  let side = select(bits & 3u, (bits >> 2u) & 3u, at_end);
  var back = far - tip;
  if ((bits & 16u) == 0u) {
    // A curve arrives along its handle's side, unless its control point sits on the handle.
    let c = control(tip, far, side) - tip;
    if (dot(c, c) > 1e-6) { back = c; }
  }
  let unit = stroke_width(bits) * view.zoom * 0.625;
  if ((bits & 64u) != 0u || shape == 0u || tip.x < -20.0 * unit || tip.y < -20.0 * unit || tip.x > view.size.x + 20.0 * unit || tip.y > view.size.y + 20.0 * unit) {
    out.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return out;
  }
  let dir = select(-normalize(back), vec2f(1.0, 0.0), dot(back, back) < 1e-6);
  let corner = array(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0))[vi % 6u];
  let edge_room = 1.0 / (unit * view.dpr);
  let local = mix(vec2f(-5.5, -4.5) - edge_room, vec2f(0.5, 4.5) + edge_room, corner);
  let s = tip + (dir * local.x + vec2f(-dir.y, dir.x) * local.y) * unit;
  out.pos = vec4f(s.x / view.size.x * 2.0 - 1.0, 1.0 - s.y / view.size.y * 2.0, 0.0, 1.0);
  out.at = local;
  out.unit = unit * view.dpr;
  out.color = select(view.marker, unpack4x8unorm(edge.w).wzyx, (bits & (1u << 24u)) != 0u);
  out.closed = shape - 1u;
  return out;
}
fn segment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let t = clamp(dot(p - a, b - a) / dot(b - a, b - a), 0.0, 1.0);
  return distance(p, mix(a, b, t));
}
@fragment fn head_fs(in: Head) -> @location(0) vec4f {
  let p = vec2f(in.at.x, abs(in.at.y));
  let back = vec2f(-5.0, 4.0);
  var d = segment(p, back, vec2f(0.0, 0.0));
  if (in.closed != 0u) {
    d = min(d, segment(p, back, vec2f(-5.0, 0.0)));
    if (p.x > -5.0 && p.y < -0.8 * p.x) { d = 0.0; }
  }
  let a = in.color.a * clamp((0.5 - d) * in.unit + 0.5, 0.0, 1.0);
  return vec4f(in.color.rgb * a, a);
}

// Nodes seen from far away: rounded boxes. Lengths are in pixels of the screen.
struct Box {
  @builtin(position) pos: vec4f,
  @location(0) at: vec2f,
  @location(1) @interpolate(flat) extent: vec2f,
  @location(2) @interpolate(flat) color: vec4f,
}
@vertex fn box_vs(@builtin(vertex_index) vi: u32, @location(0) box: vec2u) -> Box {
  var out: Box;
  let node = nodes[box.x];
  let extent = node.size * view.zoom * view.dpr * 0.5;
  let at = (vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0) * (extent + 0.5);
  let s = to_screen(node, vec2f(0.0)) + (extent + at) / view.dpr;
  out.pos = select(vec4f(2.0, 2.0, 2.0, 1.0), vec4f(s.x / view.size.x * 2.0 - 1.0, 1.0 - s.y / view.size.y * 2.0, 0.0, 1.0), extent.x > 0.0 && extent.y > 0.0);
  out.at = at;
  out.extent = extent;
  out.color = unpack4x8unorm(box.y).wzyx;
  return out;
}
@fragment fn box_fs(in: Box) -> @location(0) vec4f {
  let r = min(view.radius * view.zoom * view.dpr, min(in.extent.x, in.extent.y));
  // How much of the pixel the box covers, so that boxes smaller than a pixel fade out. Then the corners.
  let cover = clamp(min(in.at + 0.5, in.extent) - max(in.at - 0.5, -in.extent), vec2f(0.0), vec2f(1.0));
  let q = max(abs(in.at) - in.extent + r, vec2f(0.0));
  let round = select(1.0, clamp(0.5 + r - length(q), 0.0, 1.0), r > 0.5 && q.x > 0.0 && q.y > 0.0);
  let a = in.color.a * cover.x * cover.y * round;
  return vec4f(in.color.rgb * a, a);
}`;

export class GpuRenderer implements Renderer {
  private nodes?: GPUBuffer;
  private edges?: GPUBuffer;
  private bind?: GPUBindGroup;
  private count = 0;
  private boxData?: GPUBuffer;
  private boxCount = 0;
  heads = false;
  boxes = false;
  private uniform: GPUBuffer;
  private data = new Float32Array(24);

  private constructor(
    private device: GPUDevice,
    private context: GPUCanvasContext,
    private canvas: HTMLCanvasElement,
    private layout: GPUBindGroupLayout,
    private pipeline: GPURenderPipeline,
    private headPipeline: GPURenderPipeline,
    private boxPipeline: GPURenderPipeline,
  ) {
    this.uniform = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  static async create(canvas: HTMLCanvasElement): Promise<GpuRenderer | null> {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;
    const device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
      },
    });
    const context = canvas.getContext('webgpu')!;
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'premultiplied' });
    const module = device.createShaderModule({ code: SHADER });
    const blend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const group = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [group] });
    const EDGES: GPUVertexBufferLayout = { arrayStride: EDGE_BYTES, stepMode: 'instance', attributes: [
      { shaderLocation: 0, offset: 0, format: 'uint32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] };
    const BOXES: GPUVertexBufferLayout = { arrayStride: 8, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'uint32x2' }] };
    const make = (vs: string, fs: string, topology: GPUPrimitiveTopology, buffer = EDGES) => device.createRenderPipelineAsync({
      layout,
      vertex: {
        module,
        entryPoint: vs,
        buffers: [buffer],
      },
      fragment: { module, entryPoint: fs, targets: [{ format, blend: { color: blend, alpha: blend } }] },
      primitive: { topology },
    });
    const [pipeline, heads, boxes] = await Promise.all([make('vs', 'fs', 'triangle-strip'), make('head_vs', 'head_fs', 'triangle-list'), make('box_vs', 'box_fs', 'triangle-strip', BOXES)]);
    return new GpuRenderer(device, context, canvas, group, pipeline, heads, boxes);
  }

  private upload(old: GPUBuffer | undefined, data: ArrayBufferView, usage: number): GPUBuffer {
    old?.destroy();
    const buffer = this.device.createBuffer({ size: Math.max(32, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(buffer, 0, data as unknown as GPUAllowSharedBufferSource);
    return buffer;
  }

  setNodes(data: Float32Array) {
    this.nodes = this.upload(this.nodes, data, GPUBufferUsage.STORAGE);
    this.bind = this.device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: this.nodes } },
      ],
    });
  }

  updateNode(index: number, data: Float32Array) {
    if (this.nodes) this.device.queue.writeBuffer(this.nodes, index * 32, data as unknown as GPUAllowSharedBufferSource);
  }

  setEdges(data: Uint32Array) {
    this.count = data.length / (EDGE_BYTES / 4);
    this.edges = this.upload(this.edges, data, GPUBufferUsage.VERTEX);
  }

  updateEdge(index: number, data: Uint32Array) {
    if (this.edges) this.device.queue.writeBuffer(this.edges, index * EDGE_BYTES, data as unknown as GPUAllowSharedBufferSource);
  }

  setBoxes(data: Uint32Array) {
    this.boxCount = data.length / 2;
    this.boxData = this.upload(this.boxData, data, GPUBufferUsage.VERTEX);
  }

  draw(x: number, y: number, zoom: number, width: number, height: number, color: number[], selected: number[], marker: number[], strokeWidth: number, radius: number) {
    if (!this.bind || !this.edges || !width || !height) return;
    const dpr = devicePixelRatio;
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    const camX = -x / zoom;
    const camY = -y / zoom;
    const hx = Math.fround(camX);
    const hy = Math.fround(camY);
    const segments = segmentsAt(zoom);
    this.data.set([hx, hy, camX - hx, camY - hy, width, height, zoom, segments, ...color, ...selected, ...marker, strokeWidth, dpr, radius]);
    this.device.queue.writeBuffer(this.uniform, 0, this.data);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bind);
    pass.setVertexBuffer(0, this.edges);
    pass.draw((segments + 1) * 2, this.count);
    if (this.heads) {
      pass.setPipeline(this.headPipeline);
      pass.draw(12, this.count);
    }
    if (this.boxes && this.boxData && this.boxCount) {
      pass.setPipeline(this.boxPipeline);
      pass.setVertexBuffer(0, this.boxData);
      pass.draw(4, this.boxCount);
    }
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  destroy() {
    this.nodes?.destroy();
    this.edges?.destroy();
    this.boxData?.destroy();
    this.uniform.destroy();
    this.device.destroy();
  }
}
