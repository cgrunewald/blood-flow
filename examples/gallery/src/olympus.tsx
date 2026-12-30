/** An org chart. Nobody set a position: `autoLayout` did. */
import { BloodFlow, Handle, useNodesState } from '@grunewaldlabs/blood-flow';

const staff: [id: string, face: string, title: string, hue: string, boss?: string, note?: string][] = [
  ['Zeus', '⚡', 'Chief executive', '#e0a100'],
  ['Hera', '🦚', 'People and weddings', '#0f8b8d', 'Zeus'], ['Poseidon', '🔱', 'Oceans', '#1c74d9', 'Zeus'], ['Athena', '🦉', 'Strategy', '#7a5af0', 'Zeus'], ['Hades', '💀', 'Facilities, lower floors', '#5b5566', 'Zeus', 'remote'],
  ['Eros', '🏹', 'Matchmaking', '#e5487f', 'Hera'], ['Hestia', '🔥', 'Office manager', '#e2662b', 'Hera'],
  ['Triton', '🐚', 'Waves', '#1c9ad9', 'Poseidon'], ['Hermes', '👟', 'Deliveries', '#7a5af0', 'Athena'], ['Hephaestus', '🔨', 'Engineering', '#b4532a', 'Athena'],
  ['Charon', '🛶', 'Onboarding', '#5b5566', 'Hades'], ['Cerberus', '🐕', 'Security, three shifts', '#8c3b3b', 'Hades', 'good boy'],
];
const Person = ({ data, sourcePosition, targetPosition }: any) => (
  <div className="person" style={{ '--hue': data.hue } as any}>
    <Handle type="target" position={targetPosition ?? 'top'} /><Handle type="source" position={sourcePosition ?? 'bottom'} />
    <i>{data.face}</i><b>{data.name}</b><small>{data.title}</small>{data.note && <em>{data.note}</em>}
  </div>
);
const nodeTypes = { person: Person };
const edges = staff.filter((s) => s[4]).map(([id, , , hue, boss]) => ({ id, source: boss!, target: id, type: 'smoothstep', style: { stroke: hue, strokeWidth: 2 } }));
export default function Olympus() {
  const [nodes, , onNodesChange] = useNodesState<any>(staff.map(([name, face, title, hue, , note]) => ({ id: name, type: 'person', position: { x: 0, y: 0 }, data: { name, face, title, hue, note } })));
  return <BloodFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} autoLayout={{ gap: 22, rankGap: 64 }} fitView fitViewOptions={{ padding: '4%' }} />;
}
