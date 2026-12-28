// Feeds the same random inputs to @xyflow/system and the Blood core and requires identical results.
import { readFileSync } from 'node:fs';
import * as rf from '@xyflow/system';
import { bezierPath, smoothStepPath, straightPath } from '../packages/core/src/paths.ts';
import { Scratch } from '../packages/core/src/wasm.ts';

const COUNT = +(process.argv[2] ?? 200000);
const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../packages/core/core.wasm', import.meta.url)), {});
const e = instance.exports;
e.__wasm_call_ctors?.();
const s = new Scratch(e);

let seed = +(process.argv[3] ?? 1);
const rand = () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
// Small whole numbers make ties and straight lines common; the rest are fractional or large.
const coord = () => { const r = rand(); return r < 0.4 ? Math.floor(rand() * 9) * 10 - 40 : r < 0.9 ? rand() * 1000 - 500 : (rand() - 0.5) * 1e7; };
const sides = ['left', 'top', 'right', 'bottom'];
const maybe = (f) => (rand() < 0.5 ? f() : undefined);
const ends = () => ({ sourceX: coord(), sourceY: coord(), targetX: coord(), targetY: coord(), sourcePosition: pick(sides), targetPosition: pick(sides) });

const results = {};
function compare(name, input, want, got) {
  const r = (results[name] ??= { runs: 0, bad: 0 });
  r.runs++;
  // `===` per value: also treats 0 and -0 as equal, which print the same in a path.
  if (want.length === got.length && want.every((v, i) => v === got[i] || (v !== v && got[i] !== got[i]))) return;
  if (r.bad++ < 2) console.log(`${name} differs\n  input ${JSON.stringify(input)}\n  want  ${JSON.stringify(want)}\n  got   ${JSON.stringify(got)}`);
}

for (let i = 0; i < COUNT; i++) {
  const b = { ...ends(), curvature: maybe(rand) };
  compare('bezier', b, rf.getBezierPath(b), bezierPath(e, s, b));
  compare('straight', b, rf.getStraightPath(b), straightPath(e, s, b));
  const k = { ...ends(), borderRadius: maybe(() => pick([0, 5, 12.5, 40])), offset: maybe(() => pick([0, 0.5, 1, 20, 33.3])), stepPosition: maybe(rand), centerX: maybe(coord), centerY: maybe(coord) };
  compare('smoothstep', k, rf.getSmoothStepPath(k), smoothStepPath(e, s, k));
  const r = { x: coord(), y: coord(), width: rand() * 2000 + 1, height: rand() * 2000 + 1 };
  const pad = { top: Math.floor(rand() * 80), right: Math.floor(rand() * 80), bottom: Math.floor(rand() * 80), left: Math.floor(rand() * 80) };
  const pane = [200 + rand() * 2000, 200 + rand() * 2000, rand() * 0.5, 1 + rand() * 4];
  const v = rf.getViewportForBounds(r, ...pane, pad);
  s.reserve(24);
  e.bf_fit(r.x, r.y, r.width, r.height, ...pane, pad.top, pad.right, pad.bottom, pad.left, s.ptr, 3);
  compare('fit view', { r, pane, pad }, [v.x, v.y, v.zoom], [...s.f64(3)]);
}

const N = 300;
const h = e.bf_new();
for (let round = 0; round < COUNT / 100; round++) {
  const lookup = new Map();
  const geo = s.f64(N * 15).fill(0);
  for (let i = 0; i < N; i++) {
    const [x, y] = [coord(), coord()];
    const [width, height] = rand() < 0.05 ? [0, 0] : [rand() * 200, rand() * 100];
    geo.set([x, y, width, height, 0, 0, 0, 0xffffffff, 4, 0, 0, 0, 0, 0, 0xffffffff], i * 15);
    lookup.set(String(i), { id: String(i), measured: { width, height }, internals: { positionAbsolute: { x, y }, handleBounds: {} } });
  }
  e.bf_set_nodes(h, s.ptr, geo.length);
  const rect = { x: coord(), y: coord(), width: rand() * 800, height: rand() * 800 };
  const t = [rand() * 400 - 200, rand() * 400 - 200, 0.1 + rand() * 3];
  const partially = rand() < 0.5;
  s.reserve(N * 4);
  const n = e.bf_inside(h, rect.x, rect.y, rect.width, rect.height, ...t, partially ? 1 : 0, 0, s.ptr, N) >>> 0;
  compare('nodes inside', { round, rect, t, partially }, rf.getNodesInside(lookup, rect, t, partially).map((x) => +x.id), [...s.u32(N).subarray(0, n)]);
}
e.bf_free(h);

console.table(results);
process.exit(Object.values(results).some((r) => r.bad) ? 1 : 0);
