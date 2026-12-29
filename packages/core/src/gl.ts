/** Draws what `gpu.ts` draws, for browsers without WebGPU. The shaders are the same ones, in WebGL's language. */
import { type Renderer, segmentsAt } from './gpu';

/** Nodes in a row of the texture that holds them. Each takes two texels. */
const PER_ROW = 1024;

const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec4 cam;
uniform vec2 size;
uniform float zoom, segments, width, dpr, radius;
`;
const PLACES = /* glsl */ `
uniform highp sampler2D nodes;
const vec2 SIDES[4] = vec2[4](vec2(-1, 0), vec2(0, -1), vec2(1, 0), vec2(0, 1));
const vec4 NOWHERE = vec4(2, 2, 2, 1);
ivec2 texel(uint node) { return ivec2(int(node % ${PER_ROW}u) * 2, int(node / ${PER_ROW}u)); }
vec2 to_screen(uint node, vec2 off) {
  vec4 at = texelFetch(nodes, texel(node), 0);
  return ((at.xy - cam.xy) + (at.zw - cam.zw) + off) * zoom;
}
vec2 control(vec2 p, vec2 other, uint side) {
  vec2 dir = SIDES[side];
  float w = dot(other - p, dir) / zoom;
  return p + dir * (w >= 0.0 ? 0.5 * w : 0.25 * 25.0 * sqrt(max(-w, 0.0))) * zoom;
}
float stroke_width(uint bits) {
  float own = float((bits >> 8) & 0xfffu) / 16.0;
  return own > 0.0 ? own : width;
}
vec4 clip(vec2 s) { return vec4(s.x / size.x * 2.0 - 1.0, 1.0 - s.y / size.y * 2.0, 0, 1); }
vec4 unpack(uint c) { return vec4(c >> 24, (c >> 16) & 255u, (c >> 8) & 255u, c & 255u) / 255.0; }
`;

const EDGE_VS = /* glsl */ `${HEAD}${PLACES}
uniform vec4 color, selected;
layout(location = 0) in uvec4 edge;
layout(location = 1) in vec4 off;
out float across;
flat out float half_width;
flat out vec4 ink;
void main() {
  uint bits = edge.z;
  vec2 a = to_screen(edge.x, off.xy), d = to_screen(edge.y, off.zw);
  bool straight = (bits & 16u) != 0u;
  vec2 b1 = straight ? mix(a, d, 1.0 / 3.0) : control(a, d, bits & 3u);
  vec2 b2 = straight ? mix(a, d, 2.0 / 3.0) : control(d, a, (bits >> 2) & 3u);
  vec2 lo = min(min(a, d), min(b1, b2)) - 2.0, hi = max(max(a, d), max(b1, b2)) + 2.0;
  across = half_width = 0.0;
  ink = vec4(0);
  if ((bits & 64u) != 0u || hi.x < 0.0 || hi.y < 0.0 || lo.x > size.x || lo.y > size.y) { gl_Position = NOWHERE; return; }
  float t = float(gl_VertexID >> 1) / segments, side = float(gl_VertexID & 1) * 2.0 - 1.0, u = 1.0 - t;
  vec2 p = u*u*u*a + 3.0*u*u*t*b1 + 3.0*u*t*t*b2 + t*t*t*d;
  vec2 g = u*u*(b1 - a) + 2.0*u*t*(b2 - b1) + t*t*(d - b2);
  if (dot(g, g) < 1e-6) g = d - a;
  if (dot(g, g) < 1e-6) g = vec2(1, 0);
  vec2 n = normalize(vec2(-g.y, g.x));
  float h = stroke_width(bits) * zoom * 0.5, reach = max(h, 0.5 / dpr) + 0.5 / dpr;
  gl_Position = clip(p + n * side * reach);
  across = side * reach * dpr;
  half_width = h * dpr;
  ink = (bits & 32u) != 0u ? selected : edge.w != 0u ? unpack(edge.w) : color;
}`;
const EDGE_FS = /* glsl */ `${HEAD}
in float across;
flat in float half_width;
flat in vec4 ink;
out vec4 result;
void main() {
  float a = ink.a * clamp(min(abs(across) + 0.5, half_width) - max(abs(across) - 0.5, -half_width), 0.0, 1.0);
  result = vec4(ink.rgb * a, a);
}`;

const HEAD_VS = /* glsl */ `${HEAD}${PLACES}
uniform vec4 marker;
layout(location = 0) in uvec4 edge;
layout(location = 1) in vec4 off;
out vec2 at;
flat out float unit;
flat out vec4 ink;
flat out uint closed;
const vec2 CORNERS[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(0, 1), vec2(1, 0), vec2(1, 1));
void main() {
  uint bits = edge.z;
  bool at_end = gl_VertexID < 6;
  uint shape = (bits >> (at_end ? 22 : 20)) & 3u, side = at_end ? (bits >> 2) & 3u : bits & 3u;
  vec2 a = to_screen(edge.x, off.xy), d = to_screen(edge.y, off.zw);
  vec2 tip = at_end ? d : a, other = at_end ? a : d, back = other - tip;
  at = vec2(0);
  unit = 0.0;
  ink = vec4(0);
  closed = 0u;
  if ((bits & 16u) == 0u) {
    vec2 c = control(tip, other, side) - tip;
    if (dot(c, c) > 1e-6) back = c;
  }
  float u = stroke_width(bits) * zoom * 0.625;
  if ((bits & 64u) != 0u || shape == 0u || tip.x < -20.0 * u || tip.y < -20.0 * u || tip.x > size.x + 20.0 * u || tip.y > size.y + 20.0 * u) { gl_Position = NOWHERE; return; }
  vec2 dir = dot(back, back) < 1e-6 ? vec2(1, 0) : -normalize(back);
  float room = 1.0 / (u * dpr);
  at = mix(vec2(-5.5, -4.5) - room, vec2(0.5, 4.5) + room, CORNERS[gl_VertexID % 6]);
  gl_Position = clip(tip + (dir * at.x + vec2(-dir.y, dir.x) * at.y) * u);
  unit = u * dpr;
  ink = (bits & (1u << 24)) != 0u ? unpack(edge.w) : marker;
  closed = shape - 1u;
}`;
const HEAD_FS = /* glsl */ `${HEAD}
in vec2 at;
flat in float unit;
flat in vec4 ink;
flat in uint closed;
out vec4 result;
float segment(vec2 p, vec2 a, vec2 b) { return distance(p, mix(a, b, clamp(dot(p - a, b - a) / dot(b - a, b - a), 0.0, 1.0))); }
void main() {
  vec2 p = vec2(at.x, abs(at.y)), back = vec2(-5, 4);
  float d = segment(p, back, vec2(0));
  if (closed != 0u) {
    d = min(d, segment(p, back, vec2(-5, 0)));
    if (p.x > -5.0 && p.y < -0.8 * p.x) d = 0.0;
  }
  float a = ink.a * clamp((0.5 - d) * unit + 0.5, 0.0, 1.0);
  result = vec4(ink.rgb * a, a);
}`;

const BOX_VS = /* glsl */ `${HEAD}${PLACES}
layout(location = 0) in uvec2 box;
out vec2 at;
flat out vec2 extent;
flat out vec4 ink;
void main() {
  vec2 lo = to_screen(box.x, vec2(0));
  extent = texelFetch(nodes, texel(box.x) + ivec2(1, 0), 0).xy * zoom * dpr * 0.5;
  ink = unpack(box.y);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  at = corner * (extent + 0.5);
  vec2 s = lo + (extent + at) / dpr;
  gl_Position = extent.x > 0.0 && extent.y > 0.0 ? clip(s) : NOWHERE;
}`;
const BOX_FS = /* glsl */ `${HEAD}
in vec2 at;
flat in vec2 extent;
flat in vec4 ink;
out vec4 result;
void main() {
  float r = min(radius * zoom * dpr, min(extent.x, extent.y));
  // How much of the pixel the box covers, so that boxes smaller than a pixel fade out. Then the corners.
  vec2 cover = clamp(min(at + 0.5, extent) - max(at - 0.5, -extent), 0.0, 1.0);
  vec2 q = max(abs(at) - extent + r, 0.0);
  float a = ink.a * cover.x * cover.y * (r > 0.5 && q.x > 0.0 && q.y > 0.0 ? clamp(0.5 + r - length(q), 0.0, 1.0) : 1.0);
  result = vec4(ink.rgb * a, a);
}`;

interface Program { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }

export class GlRenderer implements Renderer {
  heads = false;
  boxes = false;
  private edgeCount = 0;
  private boxCount = 0;
  private lost = false;
  private texture: WebGLTexture;
  private edgeBuffer: WebGLBuffer;
  private boxBuffer: WebGLBuffer;
  private edgeRows: WebGLVertexArrayObject;
  private boxRows: WebGLVertexArrayObject;
  private lines: Program;
  private arrows: Program;
  private plain: Program;

  private constructor(private gl: WebGL2RenderingContext, private canvas: HTMLCanvasElement, onLost: () => void) {
    this.lines = compile(gl, EDGE_VS, EDGE_FS);
    this.arrows = compile(gl, HEAD_VS, HEAD_FS);
    this.plain = compile(gl, BOX_VS, BOX_FS);
    canvas.addEventListener('webglcontextlost', () => { if (!this.lost) { this.lost = true; onLost(); } });
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.edgeBuffer = gl.createBuffer()!;
    this.boxBuffer = gl.createBuffer()!;
    this.edgeRows = gl.createVertexArray()!;
    gl.bindVertexArray(this.edgeRows);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeBuffer);
    gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_INT, 32, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    this.boxRows = gl.createVertexArray()!;
    for (const k of [0, 1]) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); }
    gl.bindVertexArray(this.boxRows);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuffer);
    gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribDivisor(0, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Null where WebGL is missing or done in software, which is no faster than SVG. */
  static create(canvas: HTMLCanvasElement, onLost: () => void): GlRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    return gl && new GlRenderer(gl, canvas, onLost);
  }

  setNodes(data: Float32Array) {
    const { gl } = this;
    const rows = Math.max(1, Math.ceil(data.length / 8 / PER_ROW));
    const full = new Float32Array(rows * PER_ROW * 8);
    full.set(data);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PER_ROW * 2, rows, 0, gl.RGBA, gl.FLOAT, full);
  }
  updateNode(index: number, data: Float32Array) {
    const { gl } = this;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (index % PER_ROW) * 2, Math.floor(index / PER_ROW), 2, 1, gl.RGBA, gl.FLOAT, data);
  }
  private fill(buffer: WebGLBuffer, data: Uint32Array) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.DYNAMIC_DRAW);
  }
  setEdges(data: Uint32Array) { this.edgeCount = data.length / 8; this.fill(this.edgeBuffer, data); }
  updateEdge(index: number, data: Uint32Array) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.edgeBuffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, index * 32, data);
  }
  setBoxes(data: Uint32Array) { this.boxCount = data.length / 2; this.fill(this.boxBuffer, data); }

  draw(x: number, y: number, zoom: number, width: number, height: number, color: number[], selected: number[], marker: number[], strokeWidth: number, radius: number) {
    if (!width || !height || this.lost) return;
    const { gl, canvas } = this;
    const dpr = devicePixelRatio;
    const [pw, ph] = [Math.round(width * dpr), Math.round(height * dpr)];
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    gl.viewport(0, 0, pw, ph);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const [camX, camY] = [-x / zoom, -y / zoom];
    const [hx, hy] = [Math.fround(camX), Math.fround(camY)];
    const segments = segmentsAt(zoom);
    const use = ({ program, at }: Program) => {
      gl.useProgram(program);
      gl.uniform4f(at('cam'), hx, hy, camX - hx, camY - hy);
      gl.uniform2f(at('size'), width, height);
      for (const [name, v] of Object.entries({ zoom, segments, width: strokeWidth, dpr, radius })) gl.uniform1f(at(name), v);
      for (const [name, v] of Object.entries({ color, selected, marker })) gl.uniform4fv(at(name), v);
    };
    gl.bindVertexArray(this.edgeRows);
    if (this.edgeCount) {
      use(this.lines);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (segments + 1) * 2, this.edgeCount);
      if (this.heads) {
        use(this.arrows);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 12, this.edgeCount);
      }
    }
    if (this.boxes && this.boxCount) {
      gl.bindVertexArray(this.boxRows);
      use(this.plain);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.boxCount);
    }
  }

  destroy() {
    this.lost = true;
    // Browsers keep only a few contexts, and drop one that is in use when there are more.
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram()!;
  for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`blood-flow: ${gl.getProgramInfoLog(program)} ${gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
  }
  const known = new Map<string, WebGLUniformLocation | null>();
  return { program, at: (name) => { if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name)); return known.get(name)!; } };
}
