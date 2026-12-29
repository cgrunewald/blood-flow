// Checks `farView`: from far away there are boxes and no elements, and coming back everything is as if it had never been away.
// Usage: node conformance/farview.mjs [--webgl]   (build first: pnpm --filter bench exec vite build)
import { fileURLToPath } from 'node:url';
import { launch } from '../bench/browser.mjs';
import { serve } from '../bench/serve.mjs';

const server = await serve(fileURLToPath(new URL('../bench', import.meta.url)));
const { browser, page } = await launch({ webgpu: !process.argv.includes('--webgl') });
// Another browser reads the screenshot: the flags that turn WebGPU on here leave 2D canvases blank.
const { browser: reader, page: paper } = await launch({ headless: true });
const countRed = (png) => paper.evaluate(async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
  c.drawImage(img, 0, 0);
  const { data } = c.getImageData(0, 0, img.width, img.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] < 40 && data[i + 2] < 40) n++;
  return n;
}, `data:image/png;base64,${png.toString('base64')}`);
const elements = () => page.locator('.react-flow__node').count();
const zoom = async (z) => { await page.evaluate((z) => flow.setViewport({ x: 100, y: 100, zoom: z }), z); await page.waitForTimeout(250); };
const look = () => page.evaluate(() => ({
  nodes: Object.fromEntries([...document.querySelectorAll('.react-flow__node')].map((e) => [e.dataset.id, `${e.style.transform} ${e.offsetWidth} ${e.offsetHeight} ${e.style.zIndex}`]).sort()),
  edges: Object.fromEntries([...document.querySelectorAll('.react-flow__edge')].map((e) => [e.dataset.id, e.querySelector('path').getAttribute('d').replace(/-?[\d.]+/g, (v) => (+v).toFixed(3))]).sort()),
}));
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more && ` (${more})`}`); };
for (const diagram of ['nested', 'network', 'detailed']) {
  const open = async (far, gpu = '1') => { await page.goto(`${server.url}/?${new URLSearchParams({ diagram, lib: 'bf', zoom: far ? '0.2' : '0.6', ...(far && { far: '0.5' }), gpu })}`); await page.waitForFunction(() => window.flow); await page.waitForTimeout(700); };
  await open(false);
  await zoom(0.6);
  const want = await look();
  // Opened far away, so nothing was ever measured except what had to be.
  await open(true);
  await zoom(0.2);
  check(`${diagram}: no elements far away`, await elements() === 0, `${await elements()}`);
  const red = await countRed(await page.screenshot());
  check(`${diagram}: boxes are drawn`, red > 200, `${red} pixels`);
  await zoom(0.52);
  check(`${diagram}: no flicker just past the border`, await elements() === 0);
  await zoom(0.6);
  const got = await look();
  for (const k of ['nodes', 'edges']) {
    const wrong = Object.keys({ ...want[k], ...got[k] }).filter((id) => want[k][id] !== got[k][id]);
    check(`${diagram}: ${k} as before`, !wrong.length, wrong.length ? `${wrong[0]}: want ${want[k][wrong[0]]}, got ${got[k][wrong[0]]}` : `${Object.keys(want[k]).length}`);
  }
  await open(true, '0');
  check(`${diagram}: elements stay where edges are SVG`, await elements() > 0);
}
await Promise.all([browser.close(), reader.close()]);
await server.close();
console.log(bad ? `${bad} failed` : 'all ok');
process.exit(bad ? 1 : 0);
