/** One diagram in either library: `?diagram=nested&lib=bf`. Add `size=5000` to repeat it, `zoom=1` to skip fitting. */
import * as bf from '@grunewaldlabs/blood-flow';
import * as rf from '@xyflow/react';
import { memo, useState } from 'react';
import { diagram } from './diagrams';

const q = new URLSearchParams(location.search);
const blood = q.get('lib') !== 'rf';
const lib: any = blood ? bf : rf;
const { Handle } = lib;
const Root = blood ? bf.BloodFlow : (rf.ReactFlow as any);
if (blood) await import('@grunewaldlabs/blood-flow-core/style.css');
else await import('@xyflow/react/dist/style.css');

const Ports = ({ ports }: any) => ports.map((p: any) => (
  <Handle key={`${p.type}${p.id}`} type={p.type} position={p.side} id={p.id} style={p.at === undefined ? undefined : { [p.side === 'left' || p.side === 'right' ? 'top' : 'left']: `${p.at * 100}%` }} />
));
const Shape = memo(({ data }: any) => <div className={`shape ${data.shape}`} style={{ background: data.fill }}><Ports ports={data.ports} /><span>{data.label}</span></div>);
const Table = memo(({ data }: any) => (
  <div className="table"><b>{data.label}</b>{data.rows.map((r: string) => (
    <div key={r}><Handle type="target" position="left" id={`${r}-in`} />{r}<Handle type="source" position="right" id={`${r}-out`} /></div>
  ))}</div>
));
const Class = memo(({ data }: any) => (
  <div className="table"><Handle type="target" position="bottom" id="is" /><Handle type="source" position="top" />
    <Handle type="source" position="bottom" id="down" /><Handle type="target" position="top" id="up" />
    <b>{data.label}</b>{data.rows.map((r: string) => <div key={r}>{r}</div>)}</div>
));
/** Shows small print only where it can be read, and big type from far away. */
const far = (zoom: number) => zoom < 0.4;
const useFar: () => boolean = blood ? () => bf.useViewport((v) => far(v.zoom)) : () => (rf as any).useViewportStore((s: any) => far(s.transform[2]));
const Small = ({ children, big }: any) => (useFar() ? <strong className="far">{big}</strong> : children);
const Detail = memo(({ data, id }: any) => {
  const [note, setNote] = useState('');
  const [picked, pick] = useState('');
  return (
    <article className="detail">
      <header className="detail-head"><b>{data.label}</b><small>Aggregate · event sourced</small><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 8l3 4 7-9" fill="none" stroke="currentColor" strokeWidth="2" /></svg></header>
      <Small big={`${data.commands.length} commands`}>
        <section className="rules">{data.rules.map((r: string) => <code key={r}>{r}</code>)}</section>
      </Small>
      <ul>{data.commands.map((c: string, i: number) => (
        <li key={c}><Handle type="target" position="left" id={`in${i}`} /><button className="nodrag" data-pick={`${id}${i}`} aria-pressed={picked === c} onClick={(e) => { e.stopPropagation(); pick(c); }}>{c}</button><kbd>{i + 1}</kbd><Handle type="source" position="right" id={`out${i}`} /></li>
      ))}</ul>
      <label>Note <input className="nodrag" data-note={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type here" /></label>
      <label><input type="checkbox" className="nodrag" /> Watch</label> <select className="nodrag"><option>Newest first</option><option>Oldest first</option></select>
      <div className="log nowheel nodrag" data-log={id}>{data.log.map((l: string) => <div key={l}>{l}</div>)}</div>
      <details data-more={id}><summary className="nodrag">More</summary><table><tbody>{data.rules.map((r: string, i: number) => <tr key={r}><td>{i + 1}</td><td>{r.split('(')[0]}</td><td>proved</td></tr>)}</tbody></table></details>
      <footer>{picked || 'Nothing picked'} · {note.length} characters</footer>
    </article>
  );
});
const nodeTypes = { detail: Detail, shape: Shape, table: Table, class: Class };
const zoom = q.get('zoom');
const d = diagram(q.get('diagram')!, +(q.get('size') ?? 0));
/** Starts with the node that gets dragged near the middle, when asked. */
const start = { x: 60, y: 60 };
if (q.get('centre')) {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  start.x = 560; start.y = 330;
  for (let n = byId.get(d.grab); n; n = byId.get(n.parentId)) { start.x -= n.position.x * +zoom!; start.y -= n.position.y * +zoom!; }
}
const view = zoom ? { defaultViewport: { ...start, zoom: +zoom } } : { fitView: true };
const round = (v: number) => Math.round(v * 1e3) / 1e3;
let flow: any;

export function App() {
  const [nodes, , onNodesChange] = lib.useNodesState(d.nodes);
  const [edges, setEdges, onEdgesChange] = lib.useEdgesState(d.edges);
  Object.assign(window, {
    target: { grab: d.grab, at: d.at, holder: d.holder, title: d.title },
    state: () => ({
      nodes: Object.fromEntries(nodes.map((n: any) => [n.id, [round(n.position.x), round(n.position.y), n.width ?? n.measured?.width, n.height ?? n.measured?.height, n.selected ? 'selected' : '']])),
      edges: edges.map((e: any) => `${e.id}${e.selected ? ' selected' : ''}`).sort(),
      view: Object.values(flow?.getViewport() ?? {}).map((v: any) => round(v)),
    }),
  });
  return <Root nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onInit={(f: any) => { flow = f; (window as any).flow = f; }}
    onConnect={(c: any) => setEdges((es: any) => lib.addEdge(c, es))} minZoom={0.05} deleteKeyCode="Delete" onlyRenderVisibleElements={q.get('visible') === '1' || (blood ? undefined : false)} webgpu={blood ? q.get('gpu') !== '0' : undefined} farView={blood && q.get('far') ? { zoom: +q.get('far')!, nodeColor: '#f00' } : undefined} {...view} />;
}
