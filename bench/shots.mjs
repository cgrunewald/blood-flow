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
// Automatic layout.
const names = { shop: ['Web shop', 'Phone app'], orders: ['Check basket', 'Take payment', 'Send receipt', 'Refund'], stock: ['Reserve', 'Pick', 'Pack'], '': ['Fraud check', 'Bank', 'Courier', 'Customer'] };
const nodes = [], edges = [], id = (n) => n.toLowerCase().replaceAll(' ', '-');
for (const [group, list] of Object.entries(names)) {
  if (group) nodes.push({ id: group, type: 'group', position: { x: 0, y: 0 }, data: { label: group[0].toUpperCase() + group.slice(1) } });
  for (const n of list) nodes.push({ id: id(n), type: 'box', position: { x: 0, y: 0 }, data: { label: n, width: 118, height: 40 }, ...(group ? { parentId: group } : {}) });
}
for (const [a, ...to] of [['Web shop', 'Check basket'], ['Phone app', 'Check basket'], ['Check basket', 'Take payment', 'Reserve'], ['Take payment', 'Fraud check', 'Bank', 'Send receipt'], ['Fraud check', 'Refund'], ['Send receipt', 'Customer'], ['Reserve', 'Pick'], ['Pick', 'Pack'], ['Pack', 'Courier'], ['Courier', 'Customer'], ['Customer', 'Refund'], ['Refund', 'Bank']]) for (const b of to) edges.push({ id: `${id(a)}>${id(b)}`, source: id(a), target: id(b) });
await page.setViewportSize({ width: 1100, height: 300 });
await page.goto(`${server.url}/?auto=1&gpu=1&direction=right#${encodeURIComponent(JSON.stringify({ nodes, edges }))}`);
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}layout.png` });
await browser.close(); await server.close();
