/** Groups inside groups, with moving charts in the nodes (the numbers are made up) and traffic on the edges. */
import { Background, BloodFlow, Handle, useNodesState } from '@grunewaldlabs/blood-flow';
import { useEffect, useState } from 'react';

const icons: Record<string, string> = {
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  split: 'M4 12h6M10 12l8-7M10 12l8 7M10 12h9', box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  disk: 'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0', queue: 'M4 5h16M4 10h16M4 15h16M4 20h10',
};
const wave = (seed: number, t: number, i: number) => 0.5 + 0.28 * Math.sin((i + t) * 0.55 + seed) + 0.18 * Math.sin((i + t) * 1.3 + seed * 3);
const Service = ({ data }: any) => {
  const [t, setT] = useState(0);
  useEffect(() => { const timer = setInterval(() => setT((v) => v + 1), 500); return () => clearInterval(timer); }, []);
  const line = Array.from({ length: 16 }, (_, i) => `${i * 10},${26 - wave(data.seed, t, i) * 24}`);
  return (
    <div className={`service ${data.hot ? 'hot' : ''}`} style={{ '--hue': data.hue } as any}>
      <Handle type="target" position="left" /><Handle type="source" position="right" />
      <span className="icon"><svg viewBox="0 0 24 24" width="18"><path d={icons[data.icon]} /></svg></span>
      <b>{data.label}</b><small>{data.note}</small>
      <svg className="spark" viewBox="0 0 150 28" preserveAspectRatio="none"><polygon points={`0,28 ${line.join(' ')} 150,28`} /><polyline points={line.join(' ')} /></svg>
    </div>
  );
};
const Zone = ({ data }: any) => <div className="zone" style={{ '--hue': data.hue } as any}><b>{data.label}</b><small>{data.note}</small></div>;
const nodeTypes = { service: Service, zone: Zone };
const zone = (id: string, label: string, note: string, hue: string, x: number, y: number, width: number, height: number, parentId?: string) => ({ id, type: 'zone', position: { x, y }, width, height, data: { label, note, hue }, parentId });
let seed = 0;
const service = (id: string, label: string, note: string, icon: string, hue: string, x: number, y: number, parentId?: string, hot = false) => ({ id, type: 'service', position: { x, y }, data: { label, note, icon, hue, hot, seed: (seed += 1.7) }, parentId, extent: parentId ? 'parent' : undefined });
const start = [
  zone('region', 'eu-north', 'Region', '#6ea8fe', 200, 0, 1010, 520),
  zone('public', 'Public', '10.0.1.0/24', '#4cc9a4', 24, 52, 230, 440, 'region'), zone('private', 'Private', '10.0.2.0/24', '#b18cff', 282, 52, 700, 440, 'region'),
  zone('cluster', 'Cluster', '3 of 3 healthy', '#ff9f5a', 24, 52, 420, 362, 'private'),
  service('users', 'Visitors', '18k online', 'globe', '#e2e8f0', 0, 220),
  service('wall', 'Firewall', '212 blocked/s', 'shield', '#4cc9a4', 34, 90, 'public'), service('balance', 'Load balancer', '9.4k req/s', 'split', '#4cc9a4', 34, 280, 'public'),
  service('api', 'API', 'p99 41 ms', 'box', '#ff9f5a', 26, 52, 'cluster'), service('checkout', 'Checkout', 'p99 380 ms', 'box', '#ff5d5d', 26, 150, 'cluster', true), service('search', 'Search', 'p99 12 ms', 'box', '#ff9f5a', 26, 250, 'cluster'),
  service('jobs', 'Workers', '64 running', 'bolt', '#ff9f5a', 232, 100, 'cluster'), service('stream', 'Events', '1.1M today', 'queue', '#ff9f5a', 232, 220, 'cluster'),
  service('db', 'Orders', '2 replicas', 'disk', '#b18cff', 500, 70, 'private'), service('cache', 'Cache', '98.2% hits', 'bolt', '#b18cff', 500, 190, 'private'), service('index', 'Search index', '41 GB', 'disk', '#b18cff', 500, 310, 'private'),
];
const hues: Record<string, string> = Object.fromEntries(start.map((n) => [n.id, n.data.hue]));
const edges = ([['users', 'wall'], ['users', 'balance'], ['wall', 'api'], ['balance', 'api'], ['balance', 'checkout'], ['balance', 'search'], ['api', 'jobs'], ['checkout', 'jobs'], ['checkout', 'stream'], ['search', 'stream'], ['jobs', 'db'], ['jobs', 'cache'], ['stream', 'cache'], ['stream', 'index']] as const)
  .map(([source, target]) => ({ id: `${source}-${target}`, source, target, animated: true, style: { stroke: hues[source], strokeWidth: 1.8 } }));
export default function Cloud() {
  const [nodes, , onNodesChange] = useNodesState<any>(start);
  return <BloodFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} forceColorMode="dark" fitView fitViewOptions={{ padding: '3%' }}><Background gap={20} color="#22304d" /></BloodFlow>;
}
