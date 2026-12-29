/**
 * 10,000 nodes and as many edges. Close up, the nodes are React components. From far away, where a label would be a pixel
 * high, `Sky` draws all of them as one picture: a browser can't move 10,000 elements at once without dropping frames.
 */
import { BloodFlow, type FlowInstance, Handle, useNodesState } from '@blood-flow/react';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { program } from './gl';

const COUNT = 10_000, ARMS = 4, WIDTH = 92, HEIGHT = 40;
/** Zooming out past the first one shows the sky, and zooming in past the second one the nodes. */
const FAR = 0.3, NEAR = 0.34;
const random = (i: number, k: number) => { const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h); };
const hsl = (h: number, s: number, l: number) => [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
const stars = Array.from({ length: COUNT }, (_, i) => {
  const far = Math.sqrt(i / COUNT), arm = i % ARMS;
  const spread = (random(i, 1) + random(i, 2) + random(i, 3) - 1.5) * (0.75 - far * 0.25);
  const angle = (arm / ARMS) * Math.PI * 2 + far * 6.2 + spread, r = 260 + far * 9000;
  const colour = hsl(far < 0.25 ? 45 - far * 80 : 385 - far * 165, 0.95, 0.74 - far * 0.16);
  return { id: `${i}`, type: 'star', position: { x: Math.cos(angle) * r * 1.35, y: Math.sin(angle) * r * 0.82 }, width: WIDTH, height: HEIGHT, data: { label: `Star ${(i + 1).toLocaleString('en')}`, colour } };
});
const PINK = '#a04a78', VIOLET = '#5a4a8c';
const links = Array.from({ length: COUNT - ARMS }, (_, i) => ({ id: `e${i}`, source: `${i}`, target: `${i + ARMS}`, type: 'straight', style: { stroke: i % 3 ? VIOLET : PINK, strokeWidth: 2 } }));
const css = (c: number[]) => `rgb(${c.map((v) => Math.round(v * 255))})`;
const Star = memo(({ data }: any) => <div className="star" style={{ background: css(data.colour) }}><Handle type="target" position="left" />{data.label}<Handle type="source" position="right" /></div>);
const nodeTypes = { star: Star };
const NOTHING: any[] = [];

/** It is there from the start, so that nothing has to be prepared in the middle of a zoom. */
function Sky({ flow, nodes, shown }: { flow: FlowInstance['flow']; nodes: typeof stars; shown: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const redraw = useRef(() => {});
  const on = useRef(shown);
  useLayoutEffect(() => { on.current = shown; redraw.current(); }, [shown]);
  useEffect(() => {
    const canvas = ref.current!, gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) return;
    const place = 'uniform vec3 view; uniform vec2 size; vec4 place(vec2 p) { return vec4(((p * view.z + view.xy) / size * 2. - 1.) * vec2(1, -1), 0, 1); }';
    const paint = 'in vec4 ink; out vec4 colour; void main() { colour = vec4(ink.rgb * ink.a, ink.a); }';
    const round = `in vec4 ink; in vec2 p; uniform float px; out vec4 colour;
      void main() { float d = length(vec2(max(abs(p.x) - ${(WIDTH - HEIGHT) / 2}., 0.), p.y)) - ${HEIGHT / 2}.; float a = px < .1 ? 1. : clamp(.5 - d * px, 0., 1.); colour = vec4(ink.rgb * a, a); }`;
    const pills = program(gl, `${place} layout(location = 0) in vec2 at; layout(location = 1) in vec3 c; out vec4 ink; out vec2 p;
      void main() { vec2 box = vec2(${WIDTH}, ${HEIGHT}), corner = vec2(gl_VertexID % 2, gl_VertexID / 2); ink = vec4(c, 1); p = (corner - .5) * box; gl_Position = place(at + corner * box); }`, round);
    // A line is a pixel wide here, so one that should be thinner is fainter instead.
    const lines = program(gl, `${place} layout(location = 0) in vec2 at; layout(location = 1) in vec3 c; out vec4 ink; void main() { ink = vec4(c, min(1., view.z * 2. + .08)); gl_Position = place(at); }`, paint);
    const array = (rows: number[], each: number) => {
      const it = gl.createVertexArray();
      gl.bindVertexArray(it);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows), gl.STATIC_DRAW);
      for (const [k, n, from] of [[0, 2, 0], [1, 3, 8]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, 20, from); gl.vertexAttribDivisor(k, each); }
      return it;
    };
    const place1 = nodes.map((n) => [n.position.x, n.position.y]);
    const pillRows = array(nodes.flatMap((n) => [n.position.x, n.position.y, ...n.data.colour]), 1);
    const [violet, pink] = [VIOLET, PINK].map((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255));
    const lineRows = array(links.flatMap((_, i) => {
      const [a, b, c] = [place1[i], place1[i + ARMS], i % 3 ? violet : pink];
      return [a[0] + WIDTH, a[1] + HEIGHT / 2, ...c, b[0], b[1] + HEIGHT / 2, ...c];
    }), 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const draw = () => {
      if (!on.current) return;
      const { x, y, zoom } = flow.getViewport(), [w, h] = [canvas.clientWidth, canvas.clientHeight];
      const [pw, ph] = [w, h].map((v) => Math.round(v * devicePixelRatio));
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      gl.viewport(0, 0, pw, ph);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const [p, rows] of [[lines, lineRows], [pills, pillRows]] as const) {
        gl.useProgram(p);
        gl.uniform3f(gl.getUniformLocation(p, 'view'), x, y, zoom);
        gl.uniform2f(gl.getUniformLocation(p, 'size'), w, h);
        gl.uniform1f(gl.getUniformLocation(p, 'px'), zoom * devicePixelRatio);
        gl.bindVertexArray(rows);
        if (p === lines) gl.drawArrays(gl.LINES, 0, links.length * 2);
        else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nodes.length);
      }
    };
    redraw.current = draw;
    draw();
    const stop = flow.subscribeViewport(draw);
    const sized = new ResizeObserver(draw);
    sized.observe(canvas);
    return () => { stop(); sized.disconnect(); };
  }, [flow, nodes]);
  return <canvas ref={ref} className="sky" style={{ visibility: shown ? undefined : 'hidden' }} />;
}

export default function Galaxy() {
  const [nodes, , onNodesChange] = useNodesState<any>(stars);
  const [flow, setFlow] = useState<FlowInstance['flow']>();
  const [far, setFar] = useState(false);
  useEffect(() => {
    if (!flow || !document.createElement('canvas').getContext('webgl2')) return;
    return flow.subscribeViewport(() => { const { zoom } = flow.getViewport(); setFar((was) => zoom < (was ? NEAR : FAR)); });
  }, [flow]);
  return (
    <>
      <BloodFlow nodes={far ? NOTHING : nodes} edges={far ? NOTHING : links} nodeTypes={nodeTypes} onNodesChange={onNodesChange} forceColorMode="dark" minZoom={0.02} defaultViewport={{ x: 600, y: 350, zoom: 1 }}
        onInit={(it) => { setFlow(it.flow); Object.assign(window, { flow: it }); }} />
      {flow && <Sky flow={flow} nodes={nodes} shown={far} />}
    </>
  );
}
