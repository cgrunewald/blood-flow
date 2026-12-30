/** The README's demos: `?demo=body`. With `&bare` there is no menu, which is how `shoot.mjs` records them. */
import '@grunewaldlabs/blood-flow-core/style.css';
import './gallery.css';
import { createRoot } from 'react-dom/client';

const demos: Record<string, [string, () => Promise<{ default: () => any }>]> = {
  body: ['Circulation', () => import('./body')],
  shader: ['Shader graph', () => import('./shader')],
  schema: ['Database', () => import('./schema')],
  cloud: ['Cloud', () => import('./cloud')],
  olympus: ['Org chart', () => import('./olympus')],
  tidy: ['Layout', () => import('./tidy')],
  cat: ['State machine', () => import('./cat')],
  galaxy: ['10,000 nodes', () => import('./galaxy')],
};
const q = new URLSearchParams(location.search);
const name = demos[q.get('demo') ?? ''] ? q.get('demo')! : 'body';
const Demo = (await demos[name][1]()).default;
createRoot(document.getElementById('root')!).render(
  <main className={`demo ${name}`}>
    <Demo />
    {!q.has('bare') && <nav>{Object.entries(demos).map(([k, [title]]) => <a key={k} href={`?demo=${k}`} aria-current={k === name ? 'page' : undefined}>{title}</a>)}</nav>}
  </main>,
);
