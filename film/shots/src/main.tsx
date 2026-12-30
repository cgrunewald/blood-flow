/**
 * The diagrams of the film: every one is a `<BloodFlow>`, apart from React Flow's own in the race. `seek(seconds)` shows what
 * is on screen at that time of the film, and `record.mjs` takes its pictures. The words, bars and sounds are Bloodshot's.
 */
import { BaseEdge, BloodFlow, getBezierPath, getStraightPath, Handle } from '@grunewaldlabs/blood-flow';
import '@grunewaldlabs/blood-flow-core/style.css';
import * as rf from '@xyflow/react';
import '../../../examples/gallery/src/gallery.css';
import './shots.css';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { makeGraph } from '../../../bench/src/graph';
import { diagram, names } from '../../../bench/src/diagrams';
import Body from '../../../examples/gallery/src/body';
import Galaxy from '../../../examples/gallery/src/galaxy';

/** When each shot starts, in beats of half a second. The same numbers are in ../blood_flow/main.blood. */
const STARTS = { title: 0, what: 10, body: 18, kinds: 30, galaxy: 42, open: 50, pan: 62, drag: 72, nest: 80, where: 88, end: 96, stop: 106 };
type Shot = keyof typeof STARTS;
const OPEN_MS = [136, 1194], OPEN_SLOW = 2.1;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const over = (t: number, from: number, long: number) => clamp((t - from) / long);
const arrive = (t: number, from: number, long: number) => 1 - (1 - over(t, from, long)) ** 4;
const whip = (t: number, from: number, long: number) => { const u = over(t, from, long); return u < 0.5 ? 8 * u ** 4 : 1 - 8 * (1 - u) ** 4; };
const beats = (n: number) => n / 2;

/** What every shot has in common: it fills a box, and nobody can move it. */
const still = { minZoom: 0.00001, maxZoom: 100, zoomOnScroll: false, forceColorMode: 'dark' as const, defaultViewport: { x: 0, y: 0, zoom: 1 } };

// Blocks and wires: a block shows as far as `on`, a wire is drawn as far as `grow` and has a light at `light` of its way.
const Block = memo(({ data }: any) => (
  <div className={`block ${data.look ?? ''}`} style={{ opacity: data.on, scale: data.wide === undefined ? undefined : `${data.wide} 1` }}>
    <Handle type="target" position="left" />{data.text}<Handle type="source" position="right" />
  </div>
));
function Wire({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: any) {
  const ends = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
  const [path] = data.straight ? getStraightPath(ends) : getBezierPath(ends);
  const head = clamp(data.light ?? 0), tail = clamp((data.light ?? 0) - 0.2);
  return <>
    <BaseEdge path={path} pathLength={1} style={{ stroke: data.ink, strokeWidth: data.width, opacity: data.on ?? 1, strokeDasharray: `${data.grow} 2`, visibility: data.grow > 0 ? 'visible' : 'hidden' }} />
    {head - tail > 0.002 && <path className="light" d={path} pathLength={1} strokeWidth={data.width * 2} strokeDasharray={`${head - tail} 2`} strokeDashoffset={-tail} />}
  </>;
}
const blockTypes = { block: Block }, wireTypes = { wire: Wire };
const block = (id: string, x: number, y: number, width: number, height: number, data: object) => ({ id, type: 'block', position: { x, y }, width, height, data });
const wire = (source: string, target: string, data: object) => ({ id: `${source}-${target}`, type: 'wire', source, target, data });
const Blocks = ({ nodes, edges, ...more }: any) => <BloodFlow {...still} nodes={nodes} edges={edges} nodeTypes={blockTypes} edgeTypes={wireTypes} {...more} />;

/** The tree doubles on every beat, then falls onto the line that the name stands on. */
function Title({ t }: { t: number }) {
  const xs = [180, 380, 580, 780], count = [1, 3, 6, 12], gone = whip(t, beats(3.4), 0.5);
  const y = (i: number, n: number) => mix(270 + (i - (n - 1) / 2) * (372 / n), 336, gone);
  const nodes: any[] = [], edges: any[] = [];
  xs.forEach((x, d) => {
    const born = arrive(t, beats(d ? 0.8 + d * 0.75 : 0.2), 0.3);
    for (let i = 0; i < count[d]; i++) {
      nodes.push(block(`${d}.${i}`, x - 14, y(i, count[d]) - 5.5, 28, 11, { on: born * (1 - gone), wide: born }));
      if (d) edges.push(wire(`${d - 1}.${Math.floor((i * count[d - 1]) / count[d])}`, `${d}.${i}`, { ink: '#ff3a2a', width: 1.6, on: 0.75 * (1 - gone), grow: arrive(t, beats(0.5 + d * 0.75), 0.42) }));
    }
  });
  return <Blocks nodes={nodes} edges={edges} />;
}

function What({ t }: { t: number }) {
  const at: [string, number, number][] = [['pointer', 500, 120], ['nodes', 500, 330], ['wasm', 655, 196], ['edges', 655, 386], ['gpu', 810, 270]];
  const links = [['pointer', 'wasm'], ['nodes', 'wasm'], ['nodes', 'edges'], ['wasm', 'gpu'], ['edges', 'gpu']];
  return <Blocks
    nodes={at.map(([id, x, y], i) => block(id, x, y, 88, 38, { look: 'named', text: id, on: arrive(t, 0.15 + i * 0.12, 0.35) }))}
    edges={links.map(([a, b], i) => { const u = (t - 1 - i * 0.17) * 1.25; return wire(a, b, { ink: '#be261f', width: 1.5, grow: arrive(t, 0.35 + i * 0.12, 0.5), light: u > 0 ? u % 1.5 : 0 }); })} />;
}

// The 17 diagrams that the tests compare.
const Port = ({ p }: any) => <Handle type={p.type} position={p.side} id={p.id} style={p.at === undefined ? undefined : { [p.side === 'left' || p.side === 'right' ? 'top' : 'left']: `${p.at * 100}%` }} />;
const Shape = memo(({ data }: any) => <div className={`kind ${data.shape}`}>{(data.ports ?? []).map((p: any) => <Port key={p.type + p.id + p.side} p={p} />)}{data.shape !== 'group' && data.label}</div>);
const Rows = memo(({ data, type }: any) => (
  <div className="kind rows">
    {type === 'class' && <><Port p={{ type: 'target', side: 'bottom', id: 'is' }} /><Port p={{ type: 'source', side: 'top' }} /><Port p={{ type: 'source', side: 'bottom', id: 'down' }} /><Port p={{ type: 'target', side: 'top', id: 'up' }} /></>}
    <b />{(data.rows ?? data.commands).map((r: string, i: number) => <div key={r}>{type !== 'class' && <><Port p={{ type: 'target', side: 'left', id: type === 'detail' ? `in${i}` : `${r}-in` }} /><Port p={{ type: 'source', side: 'right', id: type === 'detail' ? `out${i}` : `${r}-out` }} /></>}</div>)}
  </div>
));
const kindTypes = { shape: Shape, table: Rows, class: Rows, detail: Rows };
const kinds = names.map((name) => { const d = diagram(name); return { name, nodes: d.nodes, edges: d.edges.map((e: any) => ({ ...e, label: undefined, animated: false, markerEnd: undefined, markerStart: undefined, style: { stroke: '#be261f', strokeWidth: 5 } })) }; });
// A browser keeps 16 WebGL canvases, so these 17 have their edges drawn as SVG.
const Kind = memo(({ nodes, edges }: any) => <BloodFlow {...still} nodes={nodes} edges={edges} nodeTypes={kindTypes} fitView fitViewOptions={{ padding: 0.02, minZoom: 0.001, maxZoom: 0.4 }} webgpu={false} />);
const Kinds = ({ t }: { t: number }) => kinds.map((k, i) => {
  const hit = beats(0.5 + i * 0.25), check = beats(7 + i * 0.0625);
  const lit = clamp(1 - (t - hit) / 0.35) * +(t > hit) + clamp(1 - (t - check) / 0.4) * +(t > check);
  return <div key={k.name} className="place" style={{ left: 336 + (i % 5) * 118, top: 62 + Math.floor(i / 5) * 108, width: 96, height: 66, opacity: arrive(t, hit, 0.25), filter: `brightness(${1 + lit * 0.7})` }}><Kind {...k} /></div>;
});

/** From one node out to all 10,000 of them. */
function Stars({ t }: { t: number }) {
  useLayoutEffect(() => {
    const flow = (window as any).flow;
    if (!flow) return;
    const u = over(t, 0.5, 3.1), k = u * u * (3 - 2 * u), near = 1.5, far = 0.033, n = flow.getNodes()[900];
    const zoom = near * (far / near) ** k, share = (1 / zoom - 1 / near) / (1 / far - 1 / near);
    flow.setViewport({ x: 480 - (n.position.x + 46) * (1 - share) * zoom, y: 270 - (n.position.y + 20) * (1 - share) * zoom, zoom });
  });
  return <div className="demo galaxy"><Galaxy /></div>;
}

// What the benchmark opens: 10,000 nodes in either library, through the 1280 by 800 window that it measures in.
const graph = makeGraph(10_000);
const red = (ink: string, width: number) => graph.edges.map((e) => ({ ...e, style: { stroke: ink, strokeWidth: width } }));
const card = (H: any) => memo(({ data }: any) => <div className="plain"><H type="target" position="top" />{data.label}<H type="source" position="bottom" /></div>);
const ourTypes = { card: card(Handle) }, theirTypes = { card: card(rf.Handle) };
const ReactFlow = rf.ReactFlow as any;
const small = { x: 0, y: 0, zoom: 190 / 1280 };
const Ours = memo(() => { const edges = useMemo(() => red('#ff3a2a', 2), []); return <BloodFlow {...still} nodes={graph.nodes} edges={edges} nodeTypes={ourTypes} defaultViewport={small} />; });
const Theirs = memo(() => { const edges = useMemo(() => red('#ff3a2a', 2), []); return <ReactFlow nodes={graph.nodes} edges={edges} nodeTypes={theirTypes} defaultViewport={small} minZoom={0.01} onlyRenderVisibleElements proOptions={{ hideAttribution: true }} colorMode="dark" style={{ background: 'none' }} />; });
const Open = ({ t }: { t: number }) => [Ours, Theirs].map((Lib, i) => (
  <div key={i} className="place" style={{ left: 480 + i * 210, top: 91, width: 190, height: 119, opacity: ((t - 1) * 1000) / OPEN_SLOW >= OPEN_MS[i] ? 1 : 0 }}><Lib /></div>
));
function Pan({ t }: { t: number }) {
  const edges = useMemo(() => red('#ff3a2a', 1.5), []);
  const [flow, setFlow] = useState<any>();
  useLayoutEffect(() => { flow?.setViewport({ x: -4000 - whip(t, 0, 5) * 1500, y: -4000 - t * 60, zoom: 1 }); });
  return <BloodFlow {...still} nodes={graph.nodes} edges={edges} nodeTypes={ourTypes} onInit={setFlow} />;
}

/** `record.mjs` moves a real mouse along this way, and blood-flow does the rest. */
const HUB = [420, 380];
const hubAt = (t: number) => { const a = whip(t, beats(1.5), 0.6), b = whip(t, beats(3.5), 0.6), c = whip(t, beats(5), 0.6); return [HUB[0] + 150 * a - 110 * b + 70 * c, HUB[1] - 90 * a + 160 * b * 0.62 - 90 * c]; };
const mouseAt = (t: number) => { const [x, y] = hubAt(t); return { x: x + 96, y: y + 32, down: t >= beats(1) && t < beats(6.6) }; };
const left = [290, 370, 450], right = [70, 160, 250, 340, 430];
function Drag({ t }: { t: number }) {
  const [place, setPlace] = useState({ x: HUB[0], y: HUB[1] });
  const on = arrive(t, 0, 0.35), light = (i: number, step: number) => (t * 1.3 + i * step) % 1.2;
  const nodes = [
    ...left.map((y, i) => block(`l${i}`, 110, y - 16, 94, 32, { look: 'end', on })), ...right.map((y, i) => block(`r${i}`, 800, y - 16, 94, 32, { look: 'end', on })),
    { ...block('hub', 0, 0, 130, 44, { look: 'hub', text: 'node', on }), position: place },
  ];
  const line = { ink: '#ff3a2a', width: 1.8, grow: on };
  const edges = [...left.map((_, i) => wire(`l${i}`, 'hub', { ...line, light: light(i, 0.4) })), ...right.map((_, i) => wire('hub', `r${i}`, { ...line, light: light(i, 0.27) }))];
  const { x, y } = mouseAt(t);
  return <>
    <Blocks nodes={nodes} edges={edges} nodeDragThreshold={0} autoPanOnNodeDrag={false} onNodesChange={(changes: any[]) => { for (const c of changes) if (c.type === 'position' && c.position) setPlace(c.position); }} />
    <svg id="pointer" width="26" height="26" viewBox="0 0 24 24" style={{ translate: `${x}px ${y}px` }}><path d="M3 2l7 19 3-8 8-3z" fill="#ff9678" stroke="#050102" strokeWidth="1.5" strokeLinejoin="round" /></svg>
  </>;
}

/** Groups in groups: each holds the next at a third of its size, in its middle. The innermost has its natural size. */
const LEVELS = 8;
const Group = memo(({ data }: any) => <div className="nest" style={{ border: `${data.line}px solid #ff3a2a`, borderRadius: data.line * 5 }} />);
const Leaf = memo(() => <div className="nest" style={{ background: '#be261f' }}><Handle type="target" position="left" /><Handle type="source" position="right" /></div>);
const Tall = memo(() => <div className="nest" style={{ background: '#be261f' }}><Handle type="source" position="bottom" /></div>);
const InnerGroup = memo(({ data }: any) => <div className="nest" style={{ border: `${data.line}px solid #ff3a2a`, borderRadius: data.line * 5 }}><Handle type="target" position="left" id="l" /><Handle type="target" position="top" id="t" /><Handle type="source" position="right" id="r" /></div>);
const nestTypes = { outer: Group, inner: InnerGroup, leaf: Leaf, tall: Tall };
const nested = (() => {
  const nodes: any[] = [], edges: any[] = [];
  for (let k = 0; k < LEVELS; k++) {
    const s = 3 ** (LEVELS - 1 - k), w = 620 * s, h = 350 * s, parentId = k ? `g${k - 1}` : undefined, id = `g${k}`;
    nodes.push({ id, type: k ? 'inner' : 'outer', parentId, position: k ? { x: w, y: h } : { x: -w / 2, y: -h / 2 }, width: w, height: h, data: { line: 2 * s } });
    const bw = w * 0.17, bh = h * 0.13, style = { stroke: '#be261f', strokeWidth: 1.8 * s };
    nodes.push({ id: `a${k}`, type: 'leaf', parentId: id, position: { x: w * 0.06, y: (h - bh) / 2 }, width: bw, height: bh, data: {} },
      { id: `b${k}`, type: 'leaf', parentId: id, position: { x: w * 0.77, y: (h - bh) / 2 }, width: bw, height: bh, data: {} },
      { id: `c${k}`, type: 'tall', parentId: id, position: { x: (w - bw) / 2, y: h * 0.1 }, width: bw, height: bh, data: {} });
    if (k + 1 < LEVELS) edges.push({ id: `a${k}`, source: `a${k}`, target: `g${k + 1}`, targetHandle: 'l', type: 'straight', style }, { id: `b${k}`, source: `g${k + 1}`, sourceHandle: 'r', target: `b${k}`, type: 'straight', style }, { id: `c${k}`, source: `c${k}`, target: `g${k + 1}`, targetHandle: 't', type: 'straight', style });
  }
  return { nodes, edges };
})();
function Nest({ t }: { t: number }) {
  const [flow, setFlow] = useState<any>();
  useLayoutEffect(() => { flow?.setViewport({ x: 480, y: 270, zoom: 3 ** ((t / 4) * 3.6 - (LEVELS - 1)) }); });
  return <BloodFlow {...still} {...nested} nodeTypes={nestTypes} onInit={setFlow} />;
}

function End({ t }: { t: number }) {
  const u = (t - 1) * 0.8, [a, b] = [arrive(t, 0.25, 0.3), arrive(t, 0.8, 0.3)];
  // As wide as the name above it.
  const [l, r] = [106, 854];
  return <Blocks nodes={[block('a', l - 13, 324, 26, 12, { on: a, wide: a }), block('b', r - 13, 324, 26, 12, { on: b, wide: b })]}
    edges={[wire('a', 'b', { straight: true, ink: '#be261f', width: 1.6, grow: whip(t, 0.25, 0.6), light: u > 0 ? (u % 1) * 1.2 : 0 })]} />;
}

const shots: Record<string, (p: { t: number }) => any> = { title: Title, what: What, body: () => <div className="demo body"><Body /></div>, kinds: Kinds, galaxy: Stars, open: Open, pan: Pan, drag: Drag, nest: Nest, end: End };
let move: (now: number) => void;
function Film() {
  const [now, setNow] = useState(-1);
  move = setNow;
  const name = (Object.keys(STARTS) as Shot[]).findLast((s) => now >= beats(STARTS[s]));
  const Shot = name && shots[name];
  return <div className="shot" data-shot={name}>{Shot && <Shot key={name} t={now - beats(STARTS[name!])} />}</div>;
}
createRoot(document.getElementById('root')!).render(<Film />);
const frame = () => new Promise((done) => requestAnimationFrame(done));
Object.assign(window, {
  STARTS, mouseAt,
  /** Shows the film at a time, and says when it is drawn. */
  seek: async (now: number) => {
    // React Flow's stylesheet would also reach blood-flow, which has its own. So it only comes to the shot with both.
    if (now >= beats(STARTS.open) && now < beats(STARTS.pan)) await import('@xyflow/react/dist/style.css');
    flushSync(() => move(now));
    // The heart is at its largest 0.12 s into its second: on the beat of the drum.
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = (now + 10.12) * 1000; }
    await frame(); await frame();
  },
});
