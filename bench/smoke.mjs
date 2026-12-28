import { preview } from 'vite';
import { launch } from './browser.mjs';
const out = process.argv[2];
const server = await preview({ preview: { port: 4199, strictPort: true } });
const { browser, page } = await launch();
for (const lib of ['rf', 'bf']) {
  await page.goto(`http://localhost:4199/?lib=${lib}&n=1000&zoom=1&visible=1`);
  await page.waitForSelector('.react-flow__node');
  await page.waitForTimeout(500);
  for (const [x, y] of [[125, 20], [250, 300]]) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 75, y + 90, { steps: 5 }); await page.mouse.up(); }
  await page.mouse.move(640, 385); await page.mouse.wheel(0, 200); await page.waitForTimeout(400);
  console.log(lib, await page.evaluate(() => ({ dom: document.querySelectorAll('.react-flow__node').length,
    moved: [...document.querySelectorAll('.react-flow__node')].filter((e) => { const i = +e.dataset.id.slice(1); return e.style.transform !== `translate(${(i % 32) * 150}px, ${Math.floor(i / 32) * 100}px)`; }).map((e) => e.dataset.id + ' ' + e.style.transform), vp: document.querySelector('.react-flow__viewport').style.transform })));
  await page.screenshot({ path: `${out}/${lib}.png` });
}
await browser.close(); await server.close();
process.exit(0);
