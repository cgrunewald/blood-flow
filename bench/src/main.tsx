import { createRoot } from 'react-dom/client';
const q = new URLSearchParams(location.search);
const sync = q.get('sync');
if (q.get('vanilla')) await import('./vanilla');
const { App } = q.get('diagram') ? { App: (await import('./diagram')).App as any } : q.get('auto') ? { App: (await import('./auto')).App as any } : q.get('features') ? { App: (await import('./features')).App as any } : q.get('interact') ? { App: (await import('./interact')).App as any } : sync ? { App: (await import('./sync')).App as any } : q.get('lib') === 'bf' ? await import('./bf') : await import('./rf');
const frames: number[] = [];
let on = false;
let last = 0;
const tick = (t: number) => { if (!on) return; if (last) frames.push(t - last); last = t; requestAnimationFrame(tick); };
Object.assign(window, {
  startFrames() { frames.length = 0; last = 0; on = true; requestAnimationFrame(tick); },
  stopFrames() { on = false; return frames.slice(); },
});
if (!q.get('vanilla')) createRoot(document.getElementById('root')!).render(
  <App lib={sync} n={+(q.get('n') ?? 1000)} zoom={+(q.get('zoom') ?? 1)} visible={q.get('visible') === '1'} />,
);
