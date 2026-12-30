/** A record shop's database. Point at a table to see only what it is joined to. */
import { Background, BloodFlow, Handle, useNodesState } from '@grunewaldlabs/blood-flow';
import { useState } from 'react';

type Column = [name: string, type: string, key?: 'pk' | 'fk'];
const tables: Record<string, { hue: string; x: number; y: number; rows: string; columns: Column[] }> = {
  artists: { hue: '#e5484d', x: 0, y: 0, rows: '4,812', columns: [['id', 'uuid', 'pk'], ['name', 'text'], ['formed', 'int2'], ['country', 'char(2)']] },
  records: { hue: '#f0801a', x: 310, y: 36, rows: '21,306', columns: [['id', 'uuid', 'pk'], ['artist_id', 'uuid', 'fk'], ['label_id', 'uuid', 'fk'], ['title', 'text'], ['released', 'date'], ['rpm', 'enum']] },
  labels: { hue: '#8e4ec6', x: 0, y: 250, rows: '938', columns: [['id', 'uuid', 'pk'], ['name', 'text'], ['city', 'text']] },
  stock: { hue: '#2f9e60', x: 620, y: 0, rows: '58,117', columns: [['id', 'uuid', 'pk'], ['record_id', 'uuid', 'fk'], ['condition', 'enum'], ['price', 'money'], ['crate', 'text']] },
  sales: { hue: '#0b7fd1', x: 620, y: 262, rows: '190,443', columns: [['id', 'uuid', 'pk'], ['stock_id', 'uuid', 'fk'], ['customer_id', 'uuid', 'fk'], ['sold_at', 'timestamptz']] },
  customers: { hue: '#d6409f', x: 310, y: 316, rows: '12,650', columns: [['id', 'uuid', 'pk'], ['email', 'citext'], ['favourite_id', 'uuid', 'fk']] },
};
const joins: [string, string, string, 'left' | 'right', 'left' | 'right'][] = [
  ['records', 'artist_id', 'artists', 'left', 'right'], ['records', 'label_id', 'labels', 'left', 'right'], ['stock', 'record_id', 'records', 'left', 'right'],
  ['sales', 'stock_id', 'stock', 'right', 'right'], ['sales', 'customer_id', 'customers', 'left', 'right'], ['customers', 'favourite_id', 'artists', 'left', 'right'],
];
const Table = ({ id }: any) => {
  const { hue, rows, columns } = tables[id];
  return (
    <div className="sheet" style={{ '--hue': hue } as any}>
      <header><b>{id}</b><small>{rows} rows</small></header>
      {columns.map(([name, type, key]) => (
        <div key={name} className={`column ${key ?? ''}`}>
          {(['left', 'right'] as const).map((side) => <Handle key={side} type={key === 'pk' ? 'target' : 'source'} position={side} id={`${name}-${side}`} />)}
          <i>{key === 'pk' ? 'PK' : key === 'fk' ? 'FK' : ''}</i><span>{name}</span><code>{type}</code>
        </div>
      ))}
    </div>
  );
};
const nodeTypes = { table: Table };
export default function Schema() {
  const [nodes, , onNodesChange] = useNodesState<any>(Object.entries(tables).map(([id, t]) => ({ id, type: 'table', position: { x: t.x, y: t.y }, data: {} })));
  const [over, setOver] = useState<string>();
  const near = new Set(over ? [over, ...joins.flatMap(([a, , b]) => (a === over ? [b] : b === over ? [a] : []))] : Object.keys(tables));
  return (
    <BloodFlow nodes={nodes.map((n: any) => ({ ...n, className: near.has(n.id) ? '' : 'dim' }))} nodeTypes={nodeTypes} onNodesChange={onNodesChange} fitView fitViewOptions={{ padding: '6%' }}
      onNodeMouseEnter={(_, n) => setOver(n.id)} onNodeMouseLeave={() => setOver(undefined)}
      edges={joins.map(([a, column, b, from, to]) => ({ id: `${a}.${column}`, source: a, sourceHandle: `${column}-${from}`, target: b, targetHandle: `id-${to}`, type: from === to ? 'smoothstep' : 'default', pathOptions: { borderRadius: 12 },
        markerEnd: { type: 'arrowclosed', color: tables[b].hue }, style: { stroke: tables[b].hue, strokeWidth: 2, opacity: !over || a === over || b === over ? 1 : 0.12 } }))}>
      <Background variant="lines" gap={24} color="#ece7df" />
    </BloodFlow>
  );
}
