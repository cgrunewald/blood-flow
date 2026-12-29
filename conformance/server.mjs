// Makes a page on a server, checks what is in it, and lets a browser take it over.
// Usage: node conformance/server.mjs [--shots folder]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../bench/browser.mjs';

process.env.NODE_ENV = 'development';
const { build } = await import('../bench/node_modules/vite/dist/node/index.js');
const root = fileURLToPath(new URL('../bench', import.meta.url));
const out = (name) => fileURLToPath(new URL(`./dist/${name}`, import.meta.url));
const common = { root, mode: 'development', logLevel: 'error' };
const opts = { emptyOutDir: true, minify: false };
await Promise.all([
  build({ ...common, ssr: { noExternal: true }, build: { ...opts, outDir: out('server'), ssr: 'src/server-entry.tsx', ssrEmitAssets: true } }),
  build({ ...common, build: { ...opts, outDir: out('browser'), rolldownOptions: { input: 'src/browser-entry.tsx', output: { entryFileNames: 'main.js', assetFileNames: '[name][extname]' } } } }),
]);
let bad = 0;
const check = (what, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${detail}`}`); };

const server = await import(pathToFileURL(join(out('server'), 'server-entry.js')));
const early = server.render();
check('without the core: nodes, and no edges', early.includes('data-id="a"') && !early.includes('react-flow__edge-path'));
check('without the core: nothing that has to be arranged', !server.render(true).includes('data-id="a"'));
// The bundler has put everything in one file, away from the core.
await server.load(new URL('../packages/core/core.wasm', import.meta.url));
const html = server.render();
const lines = (page) => page.match(/class="react-flow__edge-path/g)?.length;
check('with the core: every edge, own types included', lines(html) === 6, lines(html));
const arrangedHtml = server.render(true);
check('the same with automatic layout', lines(arrangedHtml) === 7, lines(arrangedHtml));
check('a node without a size leaves the layout to the browser', !server.renderLoose().includes('data-id="a"'));
check('text is escaped', html.includes('&lt;a&gt; &amp; co') && html.includes('to &#34;c&#34;'));
check('the hidden node is left out', !html.includes('data-id="off"'));
const arranged = await server.layout([{ id: 'x', position: { x: 0, y: 0 }, data: {} }, { id: 'y', position: { x: 0, y: 0 }, data: {} }], [{ id: 'xy', source: 'x', target: 'y' }]);
check('layout works on a server', arranged.nodes[1].position.y === 100, JSON.stringify(arranged.nodes));

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const web = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/' || path === '/auto') { res.setHeader('content-type', 'text/html'); return res.end(`<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="/browser-entry.css"><style>body{margin:0;font:11px sans-serif}</style><div id="root">${path === '/' ? html : arrangedHtml}</div><script type="module" src="/main.js"></script>`); }
  try { const data = await readFile(join(out('browser'), path)); res.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream'); res.end(data); } catch { res.statusCode = 404; res.end(); }
});
await new Promise((done) => web.listen(0, '127.0.0.1', done));
const { browser } = await launch({ headless: true });
for (const [path, count] of [['/', 6], ['/auto', 7]]) {
const name = path.slice(1);
console.log(name ? 'automatic layout' : 'nodes in their places');
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const said = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text()); });
page.on('pageerror', (e) => said.push(e.message));
await page.goto(`http://127.0.0.1:${web.address().port}${path}`);
await page.waitForFunction(() => window.take);
const look = () => page.evaluate(() => {
  const all = (css) => [...document.querySelectorAll(css)];
  const rect = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  return {
    nodes: Object.fromEntries(all('.react-flow__node').map((n) => [n.dataset.id, [...rect(n), +n.style.zIndex, n.className, getComputedStyle(n).visibility].join()])),
    edges: Object.fromEntries(all('.react-flow__edge').map((e) => [e.dataset.id, [e.closest('svg').style.zIndex, ...rect(e.querySelector('path')), e.querySelector('path').getAttribute('d').replace(/-?[\d.]+/g, (v) => Math.round(v * 10) / 10 + 0), !!e.querySelector('path').getAttribute('marker-end'), getComputedStyle(e.querySelector('path')).stroke].join()])),
    labels: Object.fromEntries(all('.tag').map((n) => [n.dataset.of, [n.textContent, ...rect(n)].join()])),
    still: all('.react-flow__still').length,
  };
});
const before = await look();
const shots = process.argv.indexOf('--shots') > 0 && process.argv.at(-1);
if (shots) await page.screenshot({ path: join(shots, `server${name}-before.png`) });
// A frame in which both or neither are shown would flicker.
await page.evaluate(() => {
  window.gaps = 0;
  const watch = () => { const seen = [...document.querySelectorAll('.react-flow__node')].filter((n) => n.dataset.id === 'a' && getComputedStyle(n).visibility === 'visible'); if (!seen.length) window.gaps++; requestAnimationFrame(watch); };
  watch();
  window.take();
});
await page.waitForFunction(() => window.starts.length && !document.querySelector('.react-flow__still'), null, { timeout: 5000 }).catch(() => said.push('the flow did not take over'));
const after = await look();
if (shots) await page.screenshot({ path: join(shots, `server${name}-after.png`) });
check('the browser has the same nodes in the same places', JSON.stringify(before.nodes) === JSON.stringify(after.nodes), `\n${JSON.stringify(before.nodes, null, 1)}\n${JSON.stringify(after.nodes, null, 1)}`);
check('and the same edges', JSON.stringify(before.edges) === JSON.stringify(after.edges) && Object.keys(after.edges).length === count, `\n${JSON.stringify(before.edges, null, 1)}\n${JSON.stringify(after.edges, null, 1)}`);
check('and the same labels outside of the drawing', Object.keys(before.labels).length === 1 && JSON.stringify(before.labels) === JSON.stringify(after.labels), `${JSON.stringify(before.labels)} ${JSON.stringify(after.labels)}`);
check('nodes were on screen in every frame', (await page.evaluate(() => window.gaps)) === 0, await page.evaluate(() => window.gaps));
await page.locator('.react-flow__node[data-id=a] button').click({ timeout: 3000 }).catch((e) => said.push(e.message.split('\n')[0]));
check('its nodes work', (await page.locator('.react-flow__node[data-id=a] button').textContent()).endsWith(': 1'));
check('it started once', (await page.evaluate(() => window.starts.length)) === 1);
const problems = await page.evaluate(() => window.problems);
check('React has no complaints', !said.length && !problems.length, [...said, ...problems].join('\n').slice(0, 1500));
}
await browser.close();
web.close();
console.log(bad ? `server: ${bad} failed` : 'server: ok');
process.exit(bad ? 1 : 0);
