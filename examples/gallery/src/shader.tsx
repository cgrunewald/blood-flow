/** A working shader editor. The graph becomes a GLSL shader, and every node shows it up to that point. */
import { addEdge, Background, BloodFlow, Handle, useEdgesState, useNodesState, useReactFlow } from '@grunewaldlabs/blood-flow';
import { type ReactNode, useEffect, useRef } from 'react';
import { program } from './gl';

type RGB = [number, number, number];
const ramps: Record<string, RGB[]> = {
  Magma: [[8, 4, 24], [92, 18, 92], [214, 48, 74], [255, 150, 56], [255, 246, 190]],
  Lagoon: [[4, 12, 40], [8, 66, 112], [18, 150, 150], [130, 226, 170], [250, 255, 214]],
  Orchid: [[20, 6, 46], [82, 36, 160], [196, 72, 196], [255, 150, 170], [255, 236, 214]],
};
/** What a node adds to the shader: the body of `float f(vec2 p)`. `$name` is one of its sliders, `@name(p)` one of its inputs. */
const kinds: Record<string, { title: string; hue: string; inputs?: string[]; sliders: [string, number, number, number][]; glsl: string }> = {
  noise: { title: 'Noise', hue: '#7c9cff', sliders: [['scale', 1, 12, 0.1], ['detail', 1, 5, 1]], glsl: `
    float sum = 0., size = .5, s = $scale;
    for (int i = 0; i < int($detail); i++) { sum += size * noise(p * s + vec2(time * .25 + float(i) * 7., time * .12)); s *= 2.; size /= 2.; }
    return clamp((sum / (1. - pow(.5, $detail)) - .5) * 1.5 + .5, 0., 1.);` },
  rings: { title: 'Rings', hue: '#4fd1a5', sliders: [['count', 1, 14, 0.1], ['speed', 0, 3, 0.1]], glsl: 'return .5 + .5 * sin(distance(p, vec2(.8, .5)) * $count * 6.283 - time * $speed);' },
  warp: { title: 'Warp', hue: '#ff8f5a', inputs: ['image', 'by'], sliders: [['strength', 0, 1, 0.01]], glsl: 'return @image(p + vec2(1., .7) * (@by(p) - .5) * $strength);' },
  blend: { title: 'Blend', hue: '#e879c6', inputs: ['a', 'b'], sliders: [['amount', 0, 1, 0.01]], glsl: 'return mix(@a(p), @b(p), $amount);' },
};
const graph: { nodes: any[]; edges: any[] } = { nodes: [], edges: [] };
const COMMON = `
uniform float time, height; uniform vec3 ramp[5]; out vec4 colour;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float none(vec2 p) { return 0.; }
`;
/** Follows the edges back from a node and writes one shader for all of it. Sliders are uniforms, so moving one compiles nothing. */
function build(id: string) {
  const uniforms: Record<string, number> = {};
  const done = new Map<string, string>();
  let source = '', ramp: RGB[] | undefined;
  const write = (id: string, above: string[]): string => {
    const node = graph.nodes.find((n) => n.id === id);
    if (!node || above.includes(id)) return 'none';
    if (done.has(id)) return done.get(id)!;
    const input = (name: string) => { const e = graph.edges.find((x) => x.target === id && x.targetHandle === name); return e ? write(e.source, [...above, id]) : 'none'; };
    if (node.type === 'screen') return input('colour');
    if (node.type === 'ramp') { ramp = ramps[node.data.ramp]; return input('value'); }
    const kind = kinds[node.type], name = `f_${id}`;
    const inputs = Object.fromEntries((kind.inputs ?? []).map((n) => [n, input(n)]));
    for (const [slider] of kind.sliders) { uniforms[`${name}_${slider}`] = node.data[slider]; source += `uniform float ${name}_${slider};\n`; }
    source += `float ${name}(vec2 p) {${kind.glsl.replace(/\$(\w+)/g, `${name}_$1`).replace(/@(\w+)/g, (_, n) => inputs[n])}}\n`;
    done.set(id, name);
    return name;
  };
  const last = write(id, []);
  return { uniforms, ramp, source: `${COMMON}${source}void main() {
    float v = clamp(${last}(vec2(gl_FragCoord.x, height - gl_FragCoord.y) / height), 0., 1.);
    ${ramp ? 'int i = min(3, int(v * 4.)); colour = vec4(mix(ramp[i], ramp[i + 1], v * 4. - float(i)), 1.);' : 'colour = vec4(vec3(v), 1.);'} }` };
}
function Picture({ id, w, h }: { id: string; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) return;
    let frame = 0, source = '', nodes: any, edges: any, made: WebGLProgram | undefined, built: ReturnType<typeof build>;
    const at = (name: string) => gl.getUniformLocation(made!, name);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (nodes !== graph.nodes || edges !== graph.edges) {
        ({ nodes, edges } = graph);
        built = build(id);
        if (built.source !== source) {
          source = built.source;
          if (made) gl.deleteProgram(made);
          made = program(gl, 'void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0., 1.); }', source);
          gl.useProgram(made);
          gl.uniform1f(at('height'), canvas.height);
        }
        for (const [name, value] of Object.entries(built.uniforms)) gl.uniform1f(at(name), value);
        if (built.ramp) gl.uniform3fv(at('ramp'), built.ramp.flat().map((v) => v / 255));
      }
      gl.uniform1f(at('time'), now / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [id]);
  return <canvas ref={ref} width={w * 2} height={h * 2} />;
}
const Card = ({ title, hue, children, wide }: { title: string; hue: string; children: ReactNode; wide?: boolean }) => (
  <section className={`card ${wide ? 'wide' : ''}`} style={{ '--hue': hue } as any}><header>{title}</header>{children}</section>
);
const Socket = ({ name, out }: { name: string; out?: boolean }) => (
  <div className={`socket ${out ? 'out' : ''}`}><Handle type={out ? 'source' : 'target'} position={out ? 'right' : 'left'} id={name} className={name === 'colour' ? 'colour' : ''} />{name}</div>
);
function Maths({ id, type, data }: any) {
  const { updateNodeData } = useReactFlow();
  const kind = kinds[type];
  return (
    <Card title={kind.title} hue={kind.hue}>
      <Picture id={id} w={160} h={84} />
      <Socket name="value" out />
      {kind.inputs?.map((n) => <Socket key={n} name={n} />)}
      {kind.sliders.map(([name, min, max, step]) => (
        <label key={name}><span>{name}<output>{data[name]}</output></span>
          <input className="nodrag" data-slider={`${id}-${name}`} type="range" {...{ min, max, step }} value={data[name]} style={{ '--at': `${((data[name] - min) / (max - min)) * 100}%` } as any} onChange={(e) => updateNodeData(id, { [name]: +e.target.value })} /></label>
      ))}
    </Card>
  );
}
function Ramp({ id, data }: any) {
  const { updateNodeData } = useReactFlow();
  return (
    <Card title="Colour ramp" hue="#ffd166">
      <Socket name="colour" out /><Socket name="value" />
      <div className="ramps">{Object.entries(ramps).map(([name, stops]) => (
        <button key={name} className="nodrag" data-ramp={name} aria-pressed={data.ramp === name} onClick={() => updateNodeData(id, { ramp: name })}>
          <i style={{ background: `linear-gradient(90deg, ${stops.map((s) => `rgb(${s})`).join()})` }} />{name}</button>
      ))}</div>
    </Card>
  );
}
const Output = ({ id }: any) => <Card title="Output" hue="#ff4d4d" wide><Picture id={id} w={320} h={300} /><Socket name="colour" /></Card>;
const nodeTypes = { noise: Maths, rings: Maths, warp: Maths, blend: Maths, ramp: Ramp, screen: Output };
const at = (id: string, type: string, x: number, y: number, data = {}) => ({ id, type, position: { x, y }, data });
const wire = (source: string, target: string, targetHandle: string, stroke: string, sourceHandle = 'value') => ({ id: `${source}-${target}-${targetHandle}`, source, sourceHandle, target, targetHandle, style: { stroke, strokeWidth: 2.5 } });

export default function Shader() {
  const [nodes, , onNodesChange] = useNodesState<any>([
    at('clouds', 'noise', 0, 0, { scale: 3, detail: 4 }), at('rings', 'rings', 0, 290, { count: 3, speed: 2 }),
    at('warp', 'warp', 262, 300, { strength: 0.45 }), at('blend', 'blend', 524, 90, { amount: 0.62 }),
    at('ramp', 'ramp', 786, 330, { ramp: 'Magma' }), at('screen', 'screen', 1048, 40),
  ]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([
    wire('rings', 'warp', 'image', '#4fd1a5'), wire('clouds', 'warp', 'by', '#7c9cff'), wire('clouds', 'blend', 'a', '#7c9cff'),
    wire('warp', 'blend', 'b', '#ff8f5a'), wire('blend', 'ramp', 'value', '#e879c6'), wire('ramp', 'screen', 'colour', '#ffd166', 'colour'),
  ]);
  graph.nodes = nodes; graph.edges = edges;
  return (
    <BloodFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} forceColorMode="dark" fitView fitViewOptions={{ padding: '4%' }}
      onConnect={(c) => setEdges((es: any) => addEdge({ ...c, style: { stroke: '#cbd5e1', strokeWidth: 2.5 } } as any, es.filter((e: any) => e.target !== c.target || e.targetHandle !== c.targetHandle)))}>
      <Background gap={22} color="#2b2b36" />
    </BloodFlow>
  );
}
