// Automatic layout against dagre and ELK: how long each takes and how good the drawing is.
// `node layout.mjs` runs each engine and kind of graph in a process of its own; `node layout.mjs --quick` skips the big graphs.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const GAP = 40, RANK_GAP = 60, PAD = 24, TITLE = 24;
const LIMIT = 4_000; // An engine that takes longer than this for a size isn't given the next one.
const ONLY = process.env.ENGINE; // Just this engine, while working on it.
const quick = process.argv.includes('--quick');
const SIZES = quick ? [30, 100, 300] : [30, 100, 300, 1000, 3000];
const SEEDS = { 30: 10, 100: 10, 300: 3, 1000: 1, 3000: 1 };

function random(seed) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const boxes = (n, r) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, position: { x: 0, y: 0 }, width: 80 + Math.floor(r() * 15) * 10, height: 40, data: {} }));
const link = (edges, seen, a, b) => { if (a !== b && !seen.has(`${a}-${b}`)) { seen.add(`${a}-${b}`); edges.push({ id: `e${edges.length}`, source: `n${a}`, target: `n${b}` }); } };

const GRAPHS = {
  // An org chart: every node but the first has one parent.
  tree(n, r) {
    const nodes = boxes(n, r), edges = [], seen = new Set();
    for (let i = 1; i < n; i++) link(edges, seen, Math.floor((i - 1) / (2 + 2 * r())), i);
    return { nodes, edges };
  },
  // A pipeline: one or two inputs each, mostly from shortly before.
  pipeline(n, r) {
    const nodes = boxes(n, r), edges = [], seen = new Set();
    for (let i = 1; i < n; i++) for (let k = r() < 0.5 ? 2 : 1; k--;) link(edges, seen, Math.max(0, i - 1 - Math.floor(r() * r() * 24)), i);
    return { nodes, edges };
  },
  // The same with one edge in ten leading back.
  loops(n, r) {
    const g = GRAPHS.pipeline(n, r);
    for (const e of g.edges) if (r() < 0.1) [e.source, e.target] = [e.target, e.source];
    return g;
  },
  // A pipeline in groups of about eight, a third of which sit inside another group.
  groups(n, r) {
    const { nodes, edges } = GRAPHS.pipeline(n, r);
    const count = Math.ceil(n / 8);
    const groups = Array.from({ length: count }, (_, i) => ({ id: `g${i}`, position: { x: 0, y: 0 }, data: {}, ...(i % 3 === 2 ? { parentId: `g${i - 1}` } : {}) }));
    nodes.forEach((x, i) => { x.parentId = `g${Math.floor(i / 8)}`; });
    return { nodes: [...groups, ...nodes], edges };
  },
};

/** A line from the middle of one box's top or bottom, where handles are, to that of the other. */
function join(a, mid, b) {
  const end = (o, next) => ({ x: o.x + o.w / 2, y: next.y >= o.y + o.h / 2 ? o.y + o.h : o.y });
  const centre = (o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
  return [end(a, mid[0] ?? centre(b)), ...mid, end(b, mid.at(-1) ?? centre(a))];
}

// Each engine returns boxes with absolute corners by id, and each edge's points by id.
const ENGINES = {
  async 'blood-flow'() {
    const { arrange } = await import('../packages/core/src/layout.ts');
    const { Scratch } = await import('../packages/core/src/wasm.ts');
    const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../packages/core/core.wasm', import.meta.url)), {});
    instance.exports.__wasm_call_ctors?.();
    const s = new Scratch(instance.exports);
    const size = (n) => ({ width: n.width ?? 0, height: n.height ?? 0 });
    return {
      run: ({ nodes, edges }) => arrange(instance.exports, s, nodes, edges, size, { gap: GAP, rankGap: RANK_GAP, padding: PAD, titleHeight: TITLE }),
      read({ nodes, edges }, { changes, bends }) {
        const at = new Map(nodes.map((n) => [n.id, { x: 0, y: 0, w: n.width, h: n.height, parent: n.parentId }]));
        for (const c of changes) {
          if (c.type === 'position') Object.assign(at.get(c.id), c.position);
          if (c.type === 'dimensions') Object.assign(at.get(c.id), { w: c.dimensions.width, h: c.dimensions.height });
        }
        for (const n of nodes) if (n.parentId) { const p = at.get(n.parentId), b = at.get(n.id); b.x += p.x; b.y += p.y; }
        const lines = new Map(edges.map((e) => {
          const a = at.get(e.source), b = at.get(e.target), mid = bends[e.id] ?? [];
          return [e.id, join(a, mid, b)];
        }));
        return { at, lines };
      },
    };
  },
  async dagre() {
    const { default: dagre } = await import('@dagrejs/dagre');
    return {
      run({ nodes, edges }) {
        const g = new dagre.graphlib.Graph({ compound: true, multigraph: true });
        g.setGraph({ rankdir: 'TB', nodesep: GAP, ranksep: RANK_GAP });
        g.setDefaultEdgeLabel(() => ({}));
        for (const n of nodes) g.setNode(n.id, { width: n.width ?? 0, height: n.height ?? 0 });
        for (const n of nodes) if (n.parentId) g.setParent(n.id, n.parentId);
        for (const e of edges) g.setEdge(e.source, e.target, {}, e.id);
        dagre.layout(g);
        return g;
      },
      read({ nodes, edges }, g) {
        const at = new Map(nodes.map((n) => { const b = g.node(n.id); return [n.id, { x: b.x - b.width / 2, y: b.y - b.height / 2, w: b.width, h: b.height, parent: n.parentId }]; }));
        // Its own first and last points lie anywhere on the box; swapping them for handles favours it.
        return { at, lines: new Map(edges.map((e) => [e.id, join(at.get(e.source), g.edge(e.source, e.target, e.id).points.slice(1, -1), at.get(e.target))])) };
      },
    };
  },
  async elk() {
    const { default: ELK } = await import('elkjs/lib/elk.bundled.js');
    const elk = new ELK();
    // Groups don't take these over from the diagram.
    const spacing = { 'elk.direction': 'DOWN', 'elk.edgeRouting': 'POLYLINE', 'elk.spacing.nodeNode': `${GAP}`, 'elk.layered.spacing.nodeNodeBetweenLayers': `${RANK_GAP}` };
    return {
      run({ nodes, edges }) {
        const all = new Map(nodes.map((n) => [n.id, { id: n.id, ...(n.width === undefined ? {} : { width: n.width, height: n.height }), children: [], layoutOptions: { ...spacing, 'elk.padding': `[top=${PAD + TITLE},left=${PAD},bottom=${PAD},right=${PAD}]` } }]));
        const top = [];
        for (const n of nodes) (n.parentId ? all.get(n.parentId).children : top).push(all.get(n.id));
        return elk.layout({
          id: 'root', children: top, edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
          layoutOptions: { 'elk.algorithm': 'layered', ...spacing, 'elk.hierarchyHandling': 'INCLUDE_CHILDREN', 'elk.json.shapeCoords': 'ROOT', 'elk.json.edgeCoords': 'ROOT' },
        });
      },
      read({ nodes }, out) {
        const at = new Map(), parents = new Map(nodes.map((n) => [n.id, n.parentId]));
        const walk = (list) => { for (const c of list) { at.set(c.id, { x: c.x, y: c.y, w: c.width, h: c.height, parent: parents.get(c.id) }); walk(c.children ?? []); } };
        walk(out.children);
        return { at, lines: new Map(out.edges.map((e) => [e.id, e.sections.flatMap((s) => [s.startPoint, ...(s.bendPoints ?? []), s.endPoint])])) };
      },
    };
  },
};

/** Segments of all lines, the highest first. */
function segments(lines) {
  const all = [];
  for (const [id, pts] of lines) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    all.push({ id, a, b, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y), x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) });
  }
  return all.sort((p, q) => p.y0 - q.y0);
}
const turn = (a, b, c) => { const v = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); return Math.abs(v) < 1e-6 ? 0 : Math.sign(v); };

function crossings(lines) {
  const s = segments(lines);
  let count = 0;
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && s[j].y0 <= s[i].y1; j++) {
    const p = s[i], q = s[j];
    if (p.id === q.id || p.x1 < q.x0 || q.x1 < p.x0) continue;
    if (turn(p.a, p.b, q.a) * turn(p.a, p.b, q.b) < 0 && turn(q.a, q.b, p.a) * turn(q.a, q.b, p.b) < 0) count++;
  }
  return count;
}

/** Whether a segment runs through the inside of a box. */
function hits({ a, b }, r) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, r.x + 1, r.x + r.w - 1], [a.y, b.y - a.y, r.y + 1, r.y + r.h - 1]]) {
    if (d === 0) { if (p <= lo || p >= hi) return false; continue; }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

function judge({ nodes, edges }, { at, lines }) {
  const bad = (why) => { throw new Error(why); };
  const leaves = nodes.filter((n) => n.width !== undefined).map((n) => ({ id: n.id, ...at.get(n.id) })).sort((a, b) => a.y - b.y);
  let overlaps = 0;
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length && leaves[j].y < leaves[i].y + leaves[i].h - 0.01; j++) {
    if (leaves[i].x < leaves[j].x + leaves[j].w - 0.01 && leaves[j].x < leaves[i].x + leaves[i].w - 0.01) overlaps++;
  }
  // The checks that keep this script honest: every node inside its group, every line from its source to its target.
  for (const [id, b] of at) {
    if (![b.x, b.y, b.w, b.h].every(Number.isFinite)) bad(`${id} has no place`);
    const p = at.get(b.parent);
    if (p && (b.x < p.x - 0.1 || b.y < p.y - 0.1 || b.x + b.w > p.x + p.w + 0.1 || b.y + b.h > p.y + p.h + 0.1)) bad(`${id} sticks out of ${b.parent}`);
  }
  const near = (p, b) => p.x > b.x - 2 && p.x < b.x + b.w + 2 && p.y > b.y - 2 && p.y < b.y + b.h + 2;
  let through = 0, length = 0;
  const box = new Map(leaves.map((l) => [l.id, l]));
  for (const e of edges) {
    const pts = lines.get(e.id);
    if (!near(pts[0], box.get(e.source)) || !near(pts.at(-1), box.get(e.target))) bad(`${e.id} doesn't join its nodes`);
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  const ends = new Map(edges.map((e) => [e.id, [e.source, e.target]]));
  const under = new Set();
  let from = 0;
  for (const s of segments(lines)) {
    while (from < leaves.length && leaves[from].y + 40 < s.y0) from++;
    for (let i = from; i < leaves.length && leaves[i].y < s.y1; i++) if (!ends.get(s.id).includes(leaves[i].id) && hits(s, leaves[i])) under.add(`${s.id} ${leaves[i].id}`);
  }
  through = under.size;
  const all = [...at.values()];
  const w = Math.max(...all.map((b) => b.x + b.w)) - Math.min(...all.map((b) => b.x));
  const h = Math.max(...all.map((b) => b.y + b.h)) - Math.min(...all.map((b) => b.y));
  return { crossings: crossings(lines), through, overlaps, length, area: w * h };
}

if (process.argv[2] === '--draw') {
  // `node layout.mjs --draw groups 30 1 elk > x.svg`
  const [name, n, seed, engine] = process.argv.slice(3);
  const g = GRAPHS[name](+n, random(seed * 7919 + +n));
  const { run, read } = await ENGINES[engine]();
  const { at, lines } = read(g, await run(g));
  const all = [...at.values()];
  const w = Math.max(...all.map((b) => b.x + b.w)), h = Math.max(...all.map((b) => b.y + b.h));
  console.log(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 ${w + 40} ${h + 40}" width="${w}" height="${h}"><rect x="-20" y="-20" width="100%" height="100%" fill="#fff"/>`);
  for (const [id, b] of at) console.log(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${id[0] === 'g' ? '#3366cc18' : '#fff'}" stroke="#345"/><text x="${b.x + 6}" y="${b.y + 16}" font-size="14">${id}</text>`);
  for (const [, pts] of lines) console.log(`<polyline points="${pts.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#c33"/>`);
  console.log('</svg>');
} else if (process.argv[2] === '--engine') {
  const { run, read } = await ENGINES[process.argv[3]]();
  for (let i = 0; i < 30; i++) for (const make of Object.values(GRAPHS)) await run(make(40, random(1000 + i))); // Warm up.
  const only = process.argv[4];
  for (const [name, make] of Object.entries(GRAPHS)) for (const n of name === only ? SIZES : []) {
    const times = [], marks = [];
    let error;
    try {
      for (let seed = 1; seed <= SEEDS[n]; seed++) {
        const g = make(n, random(seed * 7919 + n));
        const mine = [];
        const began = performance.now();
        do {
          const t = performance.now();
          const out = await run(g);
          mine.push(performance.now() - t);
          if (mine.length === 1) marks.push(judge(g, read(g, out)));
        } while (mine.length < 25 && performance.now() - began < 2500 / SEEDS[n]);
        times.push(Math.min(...mine)); // The fastest: whatever else the computer does only ever adds time.
      }
    } catch (e) { error = String(e?.message ?? e).split('\n')[0].slice(0, 90); }
    const mean = (k) => marks.reduce((a, m) => a + m[k], 0) / marks.length;
    const ms = times.sort((a, b) => a - b)[times.length >> 1];
    console.log(JSON.stringify({ name, n, engine: process.argv[3], error, ms, crossings: mean('crossings'), through: mean('through'), overlaps: mean('overlaps'), length: mean('length'), area: mean('area') }));
    if (!error && ms > LIMIT) break;
  }
} else {
  const jobs = Object.keys(ENGINES).flatMap((engine) => Object.keys(GRAPHS).map((graph) => [engine, graph]));
  const start = (job) => new Promise((done, fail) => {
    const p = spawn(process.execPath, ['--stack-size=4000', fileURLToPath(import.meta.url), '--engine', ...job, ...(quick ? ['--quick'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    p.stdout.on('data', (d) => { text += d; });
    p.on('exit', (code) => (code ? fail(new Error(`${job.join(' ')} exited with ${code}`)) : done(text.trim().split('\n').map((l) => JSON.parse(l)))));
  });
  // A few at a time: more of them slow each other down through the memory they share.
  const rows = [];
  await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) rows.push(...(await start(jobs.pop()))); }));
  const num = (v) => (v < 10 ? v.toFixed(v < 1 ? 2 : 1) : Math.round(v).toLocaleString('en'));
  console.log('| Graph | Nodes | Engine | Time, ms | Crossings | Edges through nodes | Node overlaps | Edge length | Area, Mpx |\n|---|--:|---|--:|--:|--:|--:|--:|--:|');
  for (const name of Object.keys(GRAPHS)) for (const n of SIZES) for (const engine of Object.keys(ENGINES).filter((e) => !ONLY || e === ONLY)) {
    const r = rows.find((x) => x.name === name && x.n === n && x.engine === engine);
    console.log(`| ${name} | ${n} | ${engine} | ${!r ? 'not run | | | | |' : r.error ? `failed: ${r.error} | | | | |` : [num(r.ms), num(r.crossings), num(r.through), num(r.overlaps), num(r.length), num(r.area / 1e6)].join(' | ')} |`);
  }
}
