// Takes the README's pictures with hardware WebGPU: node bench/shots.mjs   (opens a Chromium window)
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
const out = fileURLToPath(new URL('../docs/', import.meta.url));
mkdirSync(out, { recursive: true });
const server = await serve(fileURLToPath(new URL('.', import.meta.url)));
const { browser, page } = await launch();
await page.setViewportSize({ width: 900, height: 560 });
for (const [name, zoom] of [['nested'], ['orgchart'], ['states'], ['database'], ['mindmap'], ['network'], ['swimlanes'], ['dependencies'], ['detailed', 0.8]]) {
  await page.goto(`${server.url}/?diagram=${name}&lib=bf${zoom ? `&zoom=${zoom}` : ''}`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}${name}.png` });
}
await browser.close(); await server.close();
