/** A mess, and one call to `layout()`. */
import { Background, BloodFlow, Handle, Panel, ReactFlowProvider, useNodesState, useReactFlow } from '@grunewaldlabs/blood-flow';

const groups: Record<string, [string, string]> = { shop: ['Shop', '#38bdf8'], orders: ['Orders', '#fb7185'], stock: ['Stock', '#a3e635'] };
const steps: [id: string, face: string, label: string, group: string, x: number, y: number][] = [
  ['web', '🛒', 'Web shop', 'shop', 30, 150], ['phone', '📱', 'Phone app', 'shop', 90, 40],
  ['basket', '🧺', 'Check basket', 'orders', 250, 170], ['pay', '💳', 'Take payment', 'orders', 20, 60], ['receipt', '🧾', 'Send receipt', 'orders', 180, 30], ['refund', '↩️', 'Refund', 'orders', 60, 220],
  ['reserve', '📋', 'Reserve', 'stock', 210, 40], ['pick', '🧤', 'Pick', 'stock', 30, 140], ['pack', '📦', 'Pack', 'stock', 190, 170],
  ['fraud', '🕵️', 'Fraud check', '', 60, 420], ['bank', '🏦', 'Bank', '', 1010, 40], ['courier', '🚚', 'Courier', '', 330, 20], ['customer', '🙂', 'Customer', '', 470, 480],
];
const links = 'web-basket phone-basket basket-pay basket-reserve pay-fraud pay-bank pay-receipt fraud-refund receipt-customer reserve-pick pick-pack pack-courier courier-customer customer-refund refund-bank'.split(' ').map((l) => l.split('-'));
const hue = (id: string) => groups[steps.find((s) => s[0] === id)![3]]?.[1] ?? '#c4b5fd';
const mess = () => [
  ...([['shop', 760, 330, 300, 240], ['orders', 540, 60, 440, 310], ['stock', 60, 90, 390, 260]] as const).map(([id, x, y, width, height]) => ({ id, type: 'zone', position: { x, y }, width, height, data: { label: groups[id][0], hue: groups[id][1] } })),
  ...steps.map(([id, face, label, parentId, x, y]) => ({ id, type: 'step', position: { x, y }, data: { face, label, hue: hue(id) }, ...(parentId && { parentId }) })),
];
const Step = ({ data, sourcePosition = 'right', targetPosition = 'left' }: any) => (
  <div className="step" style={{ '--hue': data.hue } as any}><Handle type="target" position={targetPosition} /><i>{data.face}</i>{data.label}<Handle type="source" position={sourcePosition} /></div>
);
const Zone = ({ data }: any) => <div className="zone" style={{ '--hue': data.hue } as any}><b>{data.label}</b></div>;
const nodeTypes = { step: Step, zone: Zone };
const edges = links.map(([source, target]) => ({ id: `${source}-${target}`, source, target, markerEnd: { type: 'arrowclosed' as const, color: hue(source) }, style: { stroke: hue(source), strokeWidth: 2 } }));

const padding = { top: '64px', x: '3%', bottom: '4%' } as const;
function Tidy() {
  const [nodes, setNodes, onNodesChange] = useNodesState<any>(mess());
  const { layout, fitView, getNodes } = useReactFlow();
  /** Keeps everything in view while the nodes glide. */
  const follow = async (glide: () => Promise<unknown>) => {
    let going = true;
    const step = () => { fitView({ padding }); if (going) requestAnimationFrame(step); };
    requestAnimationFrame(step);
    await glide();
    going = false;
  };
  const tidy = () => follow(() => layout({ direction: 'right', duration: 1100, gap: 26, rankGap: 40 }));
  const untidy = () => follow(() => new Promise<void>((done) => {
    const from = new Map(getNodes().map((n: any) => [n.id, n])), start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 900), k = t * t * (3 - 2 * t), mix = (a: number, b: number) => a + (b - a) * k;
      setNodes(mess().map((n: any) => {
        const a: any = from.get(n.id);
        return { ...n, position: { x: mix(a.position.x, n.position.x), y: mix(a.position.y, n.position.y) }, ...(n.width && { width: mix(a.width, n.width), height: mix(a.height, n.height) }) };
      }));
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }));
  return (
    <BloodFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} forceColorMode="dark" fitView fitViewOptions={{ padding }} minZoom={0.1}>
      <Background gap={24} color="#2c2542" />
      <Panel position="top-left" className="tools">
        <button data-do="tidy" onClick={tidy}>Tidy up</button><button data-do="mess" onClick={untidy}>Mess it up</button>
      </Panel>
    </BloodFlow>
  );
}
export default () => <ReactFlowProvider><Tidy /></ReactFlowProvider>;
