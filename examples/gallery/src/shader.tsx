/** A working shader editor. Every node computes its own picture from what is plugged into it. */
import { addEdge, Background, BloodFlow, Handle, useEdgesState, useNodesState, useReactFlow } from '@blood-flow/react';
import { type ReactNode, useEffect, useRef } from 'react';

type RGB = [number, number, number];
type Field = (x: number, y: number, t: number) => number;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const hash = (x: number, y: number) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
const smooth = (v: number) => v * v * (3 - 2 * v);
function noise(x: number, y: number) {
  const [i, j] = [Math.floor(x), Math.floor(y)], [u, v] = [smooth(x - i), smooth(y - j)];
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const ramps: Record<string, RGB[]> = {
  Magma: [[8, 4, 24], [92, 18, 92], [214, 48, 74], [255, 150, 56], [255, 246, 190]],
  Lagoon: [[4, 12, 40], [8, 66, 112], [18, 150, 150], [130, 226, 170], [250, 255, 214]],
  Orchid: [[20, 6, 46], [82, 36, 160], [196, 72, 196], [255, 150, 170], [255, 236, 214]],
};
const shade = (ramp: RGB[], v: number): RGB => {
  const at = clamp(v) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(at)), k = at - i;
  return ramp[i].map((c, n) => c + (ramp[i + 1][n] - c) * k) as RGB;
};
const kinds: Record<string, { title: string; hue: string; inputs?: string[]; sliders: [string, number, number, number][]; make: (d: any, inputs: Field[]) => Field }> = {
  noise: { title: 'Noise', hue: '#7c9cff', sliders: [['scale', 1, 12, 0.1], ['detail', 1, 5, 1]], make: (d) => (x, y, t) => {
    let sum = 0, size = 0.5, s = d.scale;
    for (let i = 0; i < d.detail; i++) { sum += size * noise(x * s + t * 0.25 + i * 7, y * s + t * 0.12); s *= 2; size /= 2; }
    return clamp((sum / (1 - 0.5 ** d.detail) - 0.5) * 1.5 + 0.5);
  } },
  rings: { title: 'Rings', hue: '#4fd1a5', sliders: [['count', 1, 14, 0.1], ['speed', 0, 3, 0.1]], make: (d) => (x, y, t) => 0.5 + 0.5 * Math.sin(Math.hypot(x - 0.8, y - 0.5) * d.count * 6.283 - t * d.speed) },
  warp: { title: 'Warp', hue: '#ff8f5a', inputs: ['image', 'by'], sliders: [['strength', 0, 1, 0.01]], make: (d, [a, by]) => (x, y, t) => { const w = (by(x, y, t) - 0.5) * d.strength; return a(x + w, y + w * 0.7, t); } },
  blend: { title: 'Blend', hue: '#e879c6', inputs: ['a', 'b'], sliders: [['amount', 0, 1, 0.01]], make: (d, [a, b]) => (x, y, t) => a(x, y, t) * (1 - d.amount) + b(x, y, t) * d.amount },
};
const graph: { nodes: any[]; edges: any[] } = { nodes: [], edges: [] };
/** Follows the edges back from a node and builds one function for it. */
function build(id: string, seen: string[] = []): { field: Field; ramp?: RGB[] } {
  const node = graph.nodes.find((n) => n.id === id);
  if (!node || seen.includes(id)) return { field: () => 0 };
  const input = (name: string) => { const e = graph.edges.find((x) => x.target === id && x.targetHandle === name); return e ? build(e.source, [...seen, id]) : { field: () => 0 }; };
  if (node.type === 'ramp') return { field: input('value').field, ramp: ramps[node.data.ramp] };
  if (node.type === 'screen') return input('colour');
  const kind = kinds[node.type];
  return { field: kind.make(node.data, (kind.inputs ?? []).map((n) => input(n).field)) };
}
function Picture({ id, w, h }: { id: string; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext('2d', { willReadFrequently: true })!, image = c.createImageData(w, h);
    let frame = 0;
    const draw = (now: number) => {
      const { field, ramp } = build(id);
      for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
        const v = field(x / h, y / h, now / 1000);
        const [r, g, b] = ramp ? shade(ramp, v) : [v * 255, v * 255, v * 255];
        image.data[o] = r; image.data[o + 1] = g; image.data[o + 2] = b; image.data[o + 3] = 255;
      }
      c.putImageData(image, 0, 0);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [id, w, h]);
  return <canvas ref={ref} width={w} height={h} />;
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
