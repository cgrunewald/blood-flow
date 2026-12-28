// Prints the README's benchmark tables from saved runs: node bench/table.mjs q-nested q-orgchart q-grid10000
// Each cell is ours against React Flow's, taking for each column the better of React Flow's two settings.
import { readFileSync } from 'node:fs';
const rows = process.argv.slice(2).flatMap((t) => JSON.parse(readFileSync(new URL(`results/${t}.json`, import.meta.url))).rows);
const groups = new Map();
for (const r of rows) { const k = `${r.kind}|${r.n}|${r.zoom}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
console.log('| Diagram | Nodes | Pan | Zoom | Drag | Load |\n|---|---|---|---|---|---|');
for (const [k, rs] of groups) {
  const [kind, n] = k.split('|');
  const of = (v, s, f) => mean(rs.filter((r) => r.variant === v && r.scenario === s).map((r) => r[f]));
  const cell = (s, f, digits, unit) => {
    const [bf, rf] = [of('bf', s, f), Math.min(of('rf', s, f), of('rf-visible', s, f))].map((v) => +v.toFixed(digits));
    return `${bf < rf ? `**${bf}**` : bf} vs ${rf}${unit}`;
  };
  console.log(`| ${kind} | ${(+n).toLocaleString('en')} | ${['pan', 'zoom', 'drag'].map((s) => cell(s, 'task', 1, '')).join(' | ')} | ${cell('pan', 'load', 0, ' ms')} |`);
  if (process.env.RANGE) for (const s of ['pan', 'zoom', 'drag']) console.log('   ', s, ['bf', 'rf', 'rf-visible'].map((v) => `${v}: ${rs.filter((r) => r.variant === v && r.scenario === s).map((r) => `${r.task.toFixed(1)}/p95 ${r.p95.toFixed(0)}`).join(', ')}`).join('  '));
}
