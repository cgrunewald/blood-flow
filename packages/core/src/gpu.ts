/** Draws bezier edges with WebGPU. Node positions live in a storage buffer that edges index. */
const MAX_SEGMENTS = 32;

const SHADER = /* wgsl */ `
struct View {
  cam_hi: vec2f, cam_lo: vec2f,
  size: vec2f, zoom: f32, segments: f32,
  color: vec4f,
  width: f32, dpr: f32,
}
struct Node { hi: vec2f, lo: vec2f, size: vec2f, pad: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;

struct Out { @builtin(position) pos: vec4f, @location(0) across: f32, @location(1) @interpolate(flat) half: f32 }

fn to_screen(n: Node, off: vec2f) -> vec2f {
  return ((n.hi - view.cam_hi) + (n.lo - view.cam_lo) + off) * view.zoom;
}
fn control(d: f32) -> f32 {
  let w = d / view.zoom;
  return select(0.25 * 25.0 * sqrt(max(-w, 0.0)), 0.5 * w, w >= 0.0) * view.zoom;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) ends: vec2u, @location(1) off: vec4f) -> Out {
  var out: Out;
  let a = to_screen(nodes[ends.x], off.xy);
  let d = to_screen(nodes[ends.y], off.zw);
  let c = control(d.y - a.y);
  let b1 = a + vec2f(0.0, c);
  let b2 = d - vec2f(0.0, c);
  let lo = min(min(a, d), min(b1, b2)) - 2.0;
  let hi = max(max(a, d), max(b1, b2)) + 2.0;
  if (hi.x < 0.0 || hi.y < 0.0 || lo.x > view.size.x || lo.y > view.size.y) {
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
  let half = view.width * view.zoom * 0.5;
  let reach = max(half, 0.5 / view.dpr) + 0.5 / view.dpr;
  let s = p + n * side * reach;
  out.pos = vec4f(s.x / view.size.x * 2.0 - 1.0, 1.0 - s.y / view.size.y * 2.0, 0.0, 1.0);
  out.across = side * reach * view.dpr;
  out.half = half * view.dpr;
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  // Coverage of a one-pixel box by the stroke, so strokes thinner than a pixel fade out.
  let cover = clamp(min(abs(in.across) + 0.5, in.half) - max(abs(in.across) - 0.5, -in.half), 0.0, 1.0);
  let a = view.color.a * cover;
  return vec4f(view.color.rgb * a, a);
}`;

export class EdgeRenderer {
  private nodes?: GPUBuffer;
  private ends?: GPUBuffer;
  private offsets?: GPUBuffer;
  private bind?: GPUBindGroup;
  private count = 0;
  private uniform: GPUBuffer;
  private data = new Float32Array(16);

  private constructor(
    private device: GPUDevice,
    private context: GPUCanvasContext,
    private canvas: HTMLCanvasElement,
    private pipeline: GPURenderPipeline,
  ) {
    this.uniform = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  static async create(canvas: HTMLCanvasElement): Promise<EdgeRenderer | null> {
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
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: {
        module,
        buffers: [
          { arrayStride: 8, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'uint32x2' }] },
          { arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x4' }] },
        ],
      },
      fragment: { module, targets: [{ format, blend: { color: blend, alpha: blend } }] },
      primitive: { topology: 'triangle-strip' },
    });
    return new EdgeRenderer(device, context, canvas, pipeline);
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
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: this.nodes } },
      ],
    });
  }

  updateNode(index: number, data: Float32Array) {
    if (this.nodes) this.device.queue.writeBuffer(this.nodes, index * 32, data as unknown as GPUAllowSharedBufferSource);
  }

  setEdges(ends: Uint32Array, offsets: Float32Array) {
    this.count = ends.length / 2;
    this.ends = this.upload(this.ends, ends, GPUBufferUsage.VERTEX);
    this.offsets = this.upload(this.offsets, offsets, GPUBufferUsage.VERTEX);
  }

  draw(x: number, y: number, zoom: number, width: number, height: number, color: number[], strokeWidth: number) {
    if (!this.bind || !this.ends || !this.offsets || !width || !height) return;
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
    const segments = Math.max(4, Math.min(MAX_SEGMENTS, Math.ceil(MAX_SEGMENTS * zoom)));
    this.data.set([hx, hy, camX - hx, camY - hy, width, height, zoom, segments, ...color, strokeWidth, dpr]);
    this.device.queue.writeBuffer(this.uniform, 0, this.data);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bind);
    pass.setVertexBuffer(0, this.ends);
    pass.setVertexBuffer(1, this.offsets);
    pass.draw((segments + 1) * 2, this.count);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  destroy() {
    this.nodes?.destroy();
    this.ends?.destroy();
    this.offsets?.destroy();
    this.uniform.destroy();
    this.device.destroy();
  }
}
