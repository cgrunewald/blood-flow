// Works inside very detailed nodes in React Flow and blood-flow: buttons, typing, scrolling lists, sections that open,
// drag handles, and whether what a node remembers survives leaving the screen. Compares both after each step.
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';
const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page: first } = await launch({ headless: true });
await first.close();
const steps = {
  'press a button in a node': (p) => p.locator('[data-pick=Billing3]').click(),
  'type in a node, with Delete and space': async (p) => { await p.locator('[data-note=Orders]').click(); await p.keyboard.type('two words'); await p.keyboard.press('Backspace'); await p.keyboard.press('Home'); await p.keyboard.press('Delete'); },
  'drag across a button does not move the node': (p) => drag(p, '[data-pick=Orders1]', 20, 8, 90, 40),
  'drag the body does not move the node': (p) => drag(p, '[data-id=Orders] footer', 10, 5, 0, 0),
  'drag by the header': (p) => drag(p, '[data-id=Billing] .detail-head', 60, 12, 70, 45),
  'scroll a list, not the diagram': async (p) => { await p.locator('[data-log=Orders]').hover(); await p.mouse.wheel(0, 90); },
  'choose and tick': async (p) => { await p.locator('[data-id=Orders] select').selectOption({ index: 1 }); await p.locator('[data-id=Orders] input[type=checkbox]').check(); },
  'open a section, so the node grows': (p) => p.locator('[data-more=Orders] summary').click(),
  'pan far away and back': async (p) => { for (const d of [-2600, 2600]) { await p.evaluate((x) => { const v = flow.getViewport(); flow.setViewport({ ...v, x: v.x + x }); }, d); await p.waitForTimeout(150); } },
  'zoom out to big type': async (p) => { await p.evaluate(() => flow.setViewport({ x: 60, y: 60, zoom: 0.3 })); },
  'zoom back in': async (p) => { await p.evaluate(() => flow.setViewport({ x: 20, y: 20, zoom: 0.8 })); },
  'tab moves through the fields': async (p) => { await p.locator('[data-note=Orders]').focus(); for (let i = 0; i < 3; i++) await p.keyboard.press('Tab'); },
};
async function drag(p, sel, ox, oy, dx, dy) {
  const b = await p.locator(sel).boundingBox();
  const [x, y] = [Math.round(b.x + ox), Math.round(b.y + oy)];
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 5 }); await p.mouse.up();
}
const look = (p) => p.evaluate(() => {
  const r = (v) => Math.round(v * 10) / 10;
  const q = (s) => [...document.querySelectorAll(s)];
  const focus = document.activeElement;
  return {
    nodes: Object.entries(state().nodes).map(String), view: state().view.map(r).join(),
    places: q('.react-flow__node').map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.id, r(b.x), r(b.y), r(b.width), r(b.height)].join(' '); }).sort(),
    text: q('.detail').map((e) => e.innerText).sort(), notes: q('[data-note]').map((e) => e.value).join('|'), scroll: q('[data-log]').map((e) => e.scrollTop).join(),
    open: q('details').map((e) => e.open).join(), ticks: q('input[type=checkbox]').map((e) => e.checked).join(), selects: q('select').map((e) => e.value).join('|'),
    edges: q('.react-flow__edge-path').map((e) => e.getAttribute('d').match(/-?[\d.]+(e-?\d+)?/g).map((v) => r(+v)).join(' ')).sort(),
    focus: focus?.closest('[data-id]') ? `${focus.closest('[data-id]').dataset.id} ${focus.tagName} ${focus.dataset.note ?? focus.dataset.more ?? ''}` : '',
  };
});
async function run(lib) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${server.url}/?diagram=detailed&lib=${lib}&gpu=0&zoom=0.8`);
  await p.waitForFunction(() => window.flow && document.querySelector('[data-note=Orders]') && document.querySelectorAll('.react-flow__edge-path').length);
  await p.waitForTimeout(200);
  const seen = { start: await look(p) };
  for (const [name, act] of Object.entries(steps)) { await act(p); await p.waitForTimeout(120); seen[name] = await look(p); }
  const elements = await p.evaluate(() => document.querySelectorAll('.react-flow__node *').length);
  await p.close();
  return { seen, errors, elements };
}
const [rf, bf] = await Promise.all([run('rf'), run('bf')]);
let bad = bf.errors.length;
const close = (x, y) => { const [a, b] = [x, y].map((s) => String(s).split(/(-?\d+(?:\.\d+)?)/)); return a.length === b.length && a.every((v, i) => v === b[i] || (i % 2 && Math.abs(v - b[i]) <= 0.11)); };
for (const step of Object.keys(rf.seen)) {
  const diffs = Object.keys(rf.seen[step]).filter((k) => !close(JSON.stringify(rf.seen[step][k]), JSON.stringify(bf.seen[step][k])));
  console.log(`${diffs.length ? 'DIFFERENT' : 'equal    '} ${step}`);
  for (const k of diffs) console.log(`    ${k}\n      react flow: ${JSON.stringify(rf.seen[step][k]).slice(0, 500)}\n      blood-flow: ${JSON.stringify(bf.seen[step][k]).slice(0, 500)}`);
  bad += diffs.length;
}
console.log(bf.errors.join('\n') || `${rf.elements} elements inside 6 nodes`, bad ? '' : '— all steps equal');
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
