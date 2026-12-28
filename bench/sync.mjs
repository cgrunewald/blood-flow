// Measures the horizontal gap between a DOM node and the edge attached to it in every displayed
// frame of a pan and a zoom. Any gap means the canvas and the DOM were shown out of step.
import { PNG } from 'pngjs';
import { preview } from 'vite';
import { launch } from './browser.mjs';
const server = await preview({ preview: { port: 4198, strictPort: true } });
const { browser, page } = await launch();
const cdp = await page.context().newCDPSession(page);
const centre = (png, hit) => {
  let sum = 0, count = 0;
  for (let y = 0; y < png.height; y += 2) for (let x = 0; x < png.width; x++) {
    const i = (y * png.width + x) * 4, d = png.data;
    if (hit(d[i], d[i + 1], d[i + 2])) { sum += x; count++; }
  }
  return count > 20 ? sum / count : null;
};
let failed = false;
for (const lib of ['rf', 'bs']) {
  await page.goto(`http://localhost:4198/?sync=${lib}`);
  await page.waitForSelector('.react-flow__node');
  await page.waitForTimeout(600);
  const shots = [];
  const onFrame = (f) => { shots.push(f.data); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.mouse.move(300, 300); await page.mouse.down();
  for (let i = 1; i <= 90; i++) await page.mouse.move(300 + Math.sin(i / 7) * 280, 300);
  await page.mouse.up();
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, i % 20 < 10 ? 60 : -60);
  await page.waitForTimeout(300);
  await cdp.send('Page.stopScreencast'); cdp.off('Page.screencastFrame', onFrame);
  const xs = new Set(); const gaps = [];
  for (const s of shots) {
    const png = PNG.sync.read(Buffer.from(s, 'base64'));
    const red = centre(png, (r, g, b) => r > 200 && g < 60 && b < 60);
    const blue = centre(png, (r, g, b) => b > 200 && r < 60 && g < 60);
    if (red !== null && blue !== null) { gaps.push(Math.abs(red - blue)); xs.add(Math.round(red)); }
  }
  const max = Math.max(...gaps);
  console.log(`${lib}: ${gaps.length} frames, ${xs.size} distinct positions, largest gap ${max.toFixed(2)} px, frames over 1 px: ${gaps.filter((g) => g > 1).length}`);
  if (lib === 'bs' && (max > 1 || xs.size < 20)) failed = true;
}
await browser.close(); await server.close();
process.exit(failed ? 1 : 0);
