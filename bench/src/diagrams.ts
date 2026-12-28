/** Diagrams of many kinds, described once and drawn by both libraries. */
type Side = 'left' | 'top' | 'right' | 'bottom';
export interface Port { type: 'source' | 'target'; side: Side; id?: string; at?: number }
export interface Diagram {
  title: string;
  nodes: any[];
  edges: any[];
  /** The node that the tests drag, and the point inside it to press. */
  grab: string;
  at?: [number, number];
  /** A container to drag by its corner, with everything in it. */
  holder?: string;
}
const T: Port = { type: 'target', side: 'top' }, B: Port = { type: 'source', side: 'bottom' };
const L: Port = { type: 'target', side: 'left' }, R: Port = { type: 'source', side: 'right' };
const ARROW = { type: 'arrowclosed' }, OPEN = { type: 'arrow' };

const node = (id: string, x: number, y: number, label: string, more: any = {}) => {
  const { shape = 'box', ports = [T, B], w = 120, h = 40, fill, data, ...rest } = more;
  return { id, type: 'shape', position: { x, y }, width: w, height: h, data: { label, shape, ports, fill, ...data }, ...rest };
};
const group = (id: string, x: number, y: number, w: number, h: number, label: string, more: any = {}) =>
  node(id, x, y, label, { shape: 'group', ports: [], w, h, ...more });
const edge = (source: string, target: string, more: any = {}) => ({ id: `${source}-${target}${more.sourceHandle ?? ''}${more.targetHandle ?? ''}`, source, target, ...more });

/** Repeatable random numbers. */
function random(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}

interface Tree { name: string; kids?: Tree[] }
/** Places leaves side by side and every parent over the middle of its children. */
function layTree(root: Tree, place: (t: Tree, across: number, depth: number, parent?: Tree) => void) {
  let next = 0;
  const walk = (t: Tree, depth: number, parent?: Tree): number => {
    const xs = (t.kids ?? []).map((k) => walk(k, depth + 1, t));
    const across = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : next++;
    place(t, across, depth, parent);
    return across;
  };
  walk(root, 0);
}
const tree = (name: string, widths: number[]): Tree => ({ name, kids: widths.length ? Array.from({ length: widths[0] }, (_, i) => tree(`${name}.${i + 1}`, widths.slice(1))) : [] });

const make: Record<string, () => Diagram> = {
  flowchart: () => ({
    title: 'Flowchart with decisions, labels and a loop', grab: 'check',
    nodes: [
      node('start', 200, 0, 'Order received', { shape: 'pill', ports: [B] }),
      node('check', 190, 90, 'In stock?', { shape: 'diamond', w: 140, h: 80, ports: [T, { ...B, id: 'yes' }, { type: 'source', side: 'right', id: 'no' }] }),
      node('pack', 200, 230, 'Pack'), node('wait', 420, 110, 'Order more', { ports: [L, { type: 'source', side: 'top' }] }),
      node('ship', 200, 320, 'Ship'), node('end', 200, 410, 'Done', { shape: 'pill', ports: [T] }),
    ],
    edges: [
      edge('start', 'check', { type: 'smoothstep', markerEnd: ARROW }), edge('check', 'pack', { type: 'smoothstep', sourceHandle: 'yes', label: 'yes', markerEnd: ARROW }),
      edge('check', 'wait', { type: 'smoothstep', sourceHandle: 'no', label: 'no', markerEnd: ARROW }), edge('wait', 'check', { type: 'smoothstep', animated: true, markerEnd: OPEN }),
      edge('pack', 'ship', { markerEnd: ARROW }), edge('ship', 'end', { markerEnd: { ...ARROW, color: '#2563eb' }, style: { stroke: '#2563eb', strokeWidth: 2 } }),
    ],
  }),
  orgchart: () => {
    const nodes: any[] = [], edges: any[] = [];
    layTree(tree('CEO', [3, 3, 2]), (t, x, d, p) => { nodes.push(node(t.name, x * 135, d * 100, t.name)); if (p) edges.push(edge(p.name, t.name, { type: 'step' })); });
    return { title: 'Hierarchy: org chart with four levels', nodes, edges, grab: 'CEO.2' };
  },
  mindmap: () => {
    const nodes: any[] = [node('Idea', 0, 0, 'Idea', { shape: 'pill', ports: [{ type: 'source', side: 'left', id: 'l' }, { ...R, id: 'r' }] })], edges: any[] = [];
    for (const [side, dir] of [['l', -1], ['r', 1]] as const) layTree(tree(side, [3, 3]), (t, y, d, p) => {
      if (!d) return;
      const ports = dir < 0 ? [{ type: 'target', side: 'right' }, { type: 'source', side: 'left' }] : [L, R];
      nodes.push(node(t.name, dir * d * 200, (y - 4) * 52, t.name, { shape: 'pill', h: 32, ports }));
      edges.push(edge(p!.name === side ? 'Idea' : p!.name, t.name, p!.name === side ? { sourceHandle: side } : {}));
    });
    return { title: 'Mind map growing both ways', nodes, edges, grab: 'l.2' };
  },
  nested: () => ({
    title: 'Nested groups, with edges across their borders', grab: 'api', holder: 'cloud',
    nodes: [
      group('cloud', 0, 0, 640, 360, 'Cloud'), group('public', 30, 40, 250, 290, 'Public subnet', { parentId: 'cloud' }), group('private', 330, 40, 280, 290, 'Private subnet', { parentId: 'cloud', extent: 'parent' }),
      node('lb', 60, 50, 'Load balancer', { parentId: 'public', extent: 'parent' }), node('web', 60, 170, 'Web', { parentId: 'public' }),
      group('services', 20, 40, 240, 110, 'Services', { parentId: 'private' }), node('api', 10, 40, 'API', { w: 90, parentId: 'services', extent: 'parent' }), node('jobs', 130, 40, 'Jobs', { w: 90, parentId: 'services', extent: 'parent' }),
      node('db', 80, 210, 'Database', { parentId: 'private', expandParent: true }), node('user', -220, 90, 'User', { ports: [T, R] }),
    ],
    edges: [edge('user', 'lb', { markerEnd: ARROW }), edge('lb', 'web'), edge('web', 'api', { type: 'smoothstep', markerEnd: ARROW }), edge('api', 'db', { markerEnd: ARROW }), edge('jobs', 'db', { type: 'straight', markerEnd: OPEN })],
  }),
  deep: () => {
    const nodes: any[] = [], edges: any[] = [];
    const DEPTH = 8;
    for (let d = 0; d < DEPTH; d++) {
      const parent = d ? { parentId: `g${d - 1}` } : {};
      nodes.push(group(`g${d}`, d ? 24 : 0, d ? 30 : 0, 660 - d * 70, 560 - d * 60, `Level ${d + 1}`, parent));
      nodes.push(node(`n${d}`, 660 - d * 70 - 34, 100 - d * 4, `${d + 1}`, { w: 28, h: 28, parentId: `g${d}` }));
      if (d) edges.push(edge(`n${d - 1}`, `n${d}`, { type: d % 2 ? 'default' : 'step' }));
    }
    return { title: 'Groups nested eight deep', nodes, edges, grab: 'n7', holder: 'g4' };
  },
  swimlanes: () => {
    const lanes = ['Customer', 'Sales', 'Warehouse'];
    const step = (id: string, lane: number, col: number, label: string, more = {}) => node(id, 40 + col * 160, 35, label, { ports: [L, R, { ...T, id: 't' }, { ...B, id: 'b' }], parentId: `lane${lane}`, extent: 'parent', ...more });
    return {
      title: 'Process in swimlanes', grab: 'quote', at: [30, 32], holder: 'lane1',
      nodes: [
        ...lanes.map((l, i) => group(`lane${i}`, 0, i * 110, 820, 110, l)),
        step('ask', 0, 0, 'Ask', { shape: 'pill' }), step('quote', 1, 1, 'Quote'), step('accept', 0, 2, 'Accept?', { shape: 'diamond', h: 50 }), step('book', 1, 3, 'Book'), step('pick', 2, 3, 'Pick'), step('send', 2, 4, 'Send'), step('receive', 0, 4, 'Receive', { shape: 'pill' }),
      ],
      edges: [['ask', 'quote'], ['quote', 'accept'], ['accept', 'book'], ['pick', 'send'], ['send', 'receive', 't']].map(([a, b, h]) => edge(a, b, { type: 'smoothstep', markerEnd: ARROW, ...(h && { zIndex: 5 }) }))
        .concat(edge('book', 'pick', { sourceHandle: 'b', targetHandle: 't', type: 'smoothstep', markerEnd: ARROW })),
    };
  },
  database: () => {
    const tables: [string, number, number, string[]][] = [
      ['users', 0, 0, ['id', 'name', 'email']], ['orders', 280, -40, ['id', 'user_id', 'status', 'created']], ['items', 560, 0, ['id', 'order_id', 'product_id', 'count']],
      ['products', 280, 170, ['id', 'title', 'price', 'category_id']], ['categories', 0, 190, ['id', 'title', 'parent_id']],
    ];
    const refs = [['orders', 'user_id', 'users'], ['items', 'order_id', 'orders'], ['items', 'product_id', 'products'], ['products', 'category_id', 'categories'], ['categories', 'parent_id', 'categories']];
    return {
      title: 'Database schema: a handle on every row, and a table that refers to itself', grab: 'orders', at: [70, 12],
      nodes: tables.map(([id, x, y, rows]) => ({ id, type: 'table', position: { x, y }, data: { label: id, rows } })),
      edges: refs.map(([a, col, b]) => edge(a, b, { type: 'smoothstep', sourceHandle: `${col}-out`, targetHandle: 'id-in', markerEnd: OPEN })),
    };
  },
  states: () => {
    const p: Port[] = [{ ...T, id: 'ti' }, { type: 'source', side: 'top', id: 'to', at: 0.75 }, { ...B, id: 'bo' }, { type: 'target', side: 'bottom', id: 'bi', at: 0.75 }, { ...L, id: 'li' }, { ...R, id: 'ro' }, { type: 'source', side: 'left', id: 'lo', at: 0.75 }, { type: 'target', side: 'right', id: 'ri', at: 0.75 }];
    const s = (id: string, x: number, y: number) => node(id, x, y, id, { shape: 'pill', ports: p });
    const go = (a: string, b: string, sh: string, th: string, label: string, more = {}) => edge(a, b, { sourceHandle: sh, targetHandle: th, label, markerEnd: ARROW, ...more });
    return {
      title: 'State machine: loops, pairs of opposite edges, labels', grab: 'Loading',
      nodes: [s('Idle', 0, 0), s('Loading', 260, 0), s('Ready', 520, 0), s('Failed', 260, 170)],
      edges: [go('Idle', 'Loading', 'ro', 'li', 'fetch'), go('Loading', 'Ready', 'ro', 'li', 'ok'), go('Ready', 'Loading', 'lo', 'ri', 'refresh'), go('Loading', 'Failed', 'bo', 'ti', 'error'), go('Failed', 'Loading', 'to', 'bi', 'retry'), go('Loading', 'Loading', 'to', 'ti', 'tick'), go('Failed', 'Idle', 'lo', 'bi', 'give up', { type: 'smoothstep' })],
    };
  },
  dependencies: () => {
    const r = random(7), nodes: any[] = [], edges: any[] = [];
    for (let i = 0; i < 60; i++) {
      nodes.push(node(`p${i}`, (i % 10) * 140, Math.floor(i / 10) * 110 + (i % 2) * 12, `pkg-${i}`, { w: 110, h: 32 }));
      if (i >= 10) for (const t of new Set([0, 1, 2].slice(0, 1 + Math.floor(r() * 3)).map(() => Math.floor(r() * (i - (i % 10)))))) edges.push(edge(`p${t}`, `p${i}`, { markerEnd: ARROW }));
    }
    return { title: 'Layered dependency graph with long edges', nodes, edges, grab: 'p23' };
  },
  network: () => {
    const r = random(3), nodes: any[] = [], edges: any[] = [], all = [T, B];
    for (let h = 0; h < 5; h++) {
      const cx = Math.cos((h / 5) * 6.283) * 330, cy = Math.sin((h / 5) * 6.283) * 330;
      nodes.push(node(`hub${h}`, cx - 25, cy - 25, `H${h}`, { shape: 'circle', w: 50, h: 50, ports: all, fill: '#fde68a' }));
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 6.283;
        nodes.push(node(`h${h}k${k}`, cx + Math.cos(a) * 120 - 12, cy + Math.sin(a) * 120 - 12, '', { shape: 'circle', w: 24, h: 24, ports: all }));
        edges.push(edge(`hub${h}`, `h${h}k${k}`, { type: 'straight', style: { stroke: '#94a3b8', strokeWidth: 1 + (k % 3) } }));
      }
    }
    for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) edges.push(edge(`hub${i}`, `hub${j}`, { type: 'straight' }));
    for (let i = 0; i < 25; i++) { const [a, b] = [r, r].map((f) => `h${Math.floor(f() * 5)}k${Math.floor(f() * 12)}`); if (a !== b && !edges.some((e) => e.id === `${a}-${b}`)) edges.push(edge(a, b, { type: 'straight' })); }
    return { title: 'Network of hubs with straight, weighted edges', nodes, edges, grab: 'hub1' };
  },
  pipeline: () => {
    const ins = (n: number): Port[] => Array.from({ length: n }, (_, i) => ({ type: 'target', side: 'left', id: `in${i}`, at: (i + 1) / (n + 1) }));
    const outs = (n: number): Port[] => Array.from({ length: n }, (_, i) => ({ type: 'source', side: 'right', id: `out${i}`, at: (i + 1) / (n + 1) }));
    const op = (id: string, x: number, y: number, i: number, o: number, h = 60) => node(id, x, y, id, { h, ports: [...ins(i), ...outs(o)] });
    const wire = (a: string, o: number, b: string, i: number, more = {}) => edge(a, b, { sourceHandle: `out${o}`, targetHandle: `in${i}`, ...more });
    return {
      title: 'Data pipeline with several ports per side', grab: 'join',
      nodes: [op('images', 0, 0, 0, 2), op('labels', 0, 120, 0, 1), op('resize', 200, -20, 1, 1), op('augment', 200, 60, 1, 1), op('join', 400, 30, 3, 2, 100), op('train', 600, 0, 2, 3, 90), op('metrics', 800, -40, 1, 0), op('model', 800, 40, 1, 0), op('logs', 800, 120, 2, 0)],
      edges: [wire('images', 0, 'resize', 0), wire('images', 1, 'augment', 0), wire('labels', 0, 'join', 2), wire('resize', 0, 'join', 0), wire('augment', 0, 'join', 1), wire('join', 0, 'train', 0, { animated: true }), wire('join', 1, 'train', 1), wire('train', 0, 'metrics', 0), wire('train', 1, 'model', 0), wire('train', 2, 'logs', 0), wire('join', 1, 'logs', 1)],
    };
  },
  classes: () => {
    const c = (id: string, x: number, y: number, rows: string[]) => ({ id, type: 'class', position: { x, y }, data: { label: id, rows } });
    const is = { type: 'step', markerEnd: { type: 'arrowclosed', width: 20, height: 20, color: '#334155' } }, has = { type: 'step', markerStart: { type: 'arrow' }, style: { strokeDasharray: '6 4' } };
    return {
      title: 'Class diagram with custom arrowheads and dashed edges', grab: 'Shape', at: [40, 10],
      nodes: [c('Shape', 220, 0, ['+ area(): number', '+ move(x, y)']), c('Circle', 0, 170, ['- radius: number']), c('Polygon', 220, 170, ['- points: Point[]', '+ sides(): number']), c('Group', 470, 170, ['- children: Shape[]']), c('Point', 220, 330, ['+ x: number', '+ y: number'])],
      edges: [edge('Circle', 'Shape', is), edge('Polygon', 'Shape', is), edge('Group', 'Shape', is), edge('Polygon', 'Point', { ...has, sourceHandle: 'down', targetHandle: 'up' })],
    };
  },
  family: () => ({
    title: 'Family tree: two parents for each child', grab: 'Dan',
    nodes: [['Ann', 0, 0], ['Bob', 160, 0], ['Cleo', 400, 0], ['Dan', 80, 120], ['Eve', 320, 120], ['Finn', 560, 120], ['Gia', 120, 240], ['Hal', 280, 240]].map(([n, x, y]) => node(n as string, x as number, y as number, n as string, { shape: 'pill' })),
    edges: [['Ann', 'Dan'], ['Bob', 'Dan'], ['Bob', 'Eve'], ['Cleo', 'Eve'], ['Cleo', 'Finn'], ['Dan', 'Gia'], ['Eve', 'Gia'], ['Dan', 'Hal'], ['Eve', 'Hal']].map(([a, b]) => edge(a, b, { type: 'smoothstep' })),
  }),
  timeline: () => ({
    title: 'Timeline: bars of many widths on locked rows', grab: 'bar3',
    nodes: [
      ...Array.from({ length: 5 }, (_, i) => group(`row${i}`, 0, i * 44, 760, 40, '', { draggable: false, selectable: false })),
      ...[[0, 160], [120, 220], [300, 90], [340, 260], [560, 180]].map(([x, w], i) => node(`bar${i}`, x, 7, `Task ${i + 1}`, { w, h: 26, ports: [L, R], parentId: `row${i}`, extent: 'parent', fill: '#bfdbfe' })),
    ],
    edges: [0, 1, 2, 3].map((i) => edge(`bar${i}`, `bar${i + 1}`, { type: 'smoothstep', markerEnd: ARROW })),
  }),
  mixed: () => ({
    title: 'Odd cases: overlap, stacking, origins, hidden parts, unsized nodes and a missing target', grab: 'top', at: [20, 105],
    nodes: [
      node('under', 0, 0, 'zIndex -1', { w: 200, h: 120, zIndex: -1 }), node('mid', 60, 40, 'zIndex 0', { w: 200, h: 120 }), node('top', 120, 80, 'zIndex 5', { w: 200, h: 120, zIndex: 5 }),
      node('centred', 460, 60, 'origin 0.5', { origin: [0.5, 0.5] }), node('hidden', 400, 160, 'hidden', { hidden: true }), node('tiny', 420, 200, '', { w: 6, h: 6 }), node('far', -400, 700, 'far away'),
      { id: 'auto', type: 'table', position: { x: 560, y: 120 }, data: { label: 'no size', rows: ['short', 'a much longer row'] } },
      node('late', 10, 50, 'before its parent', { parentId: 'box', w: 130 }), group('box', 560, 260, 180, 120, 'Parent'),
    ],
    edges: [edge('under', 'top'), edge('mid', 'centred', { zIndex: 10, type: 'straight' }), edge('top', 'hidden'), edge('centred', 'late', { hidden: true }), edge('tiny', 'late', { type: 'smoothstep' }), edge('mid', 'nowhere'), edge('far', 'under')],
  }),
  detailed: () => {
    const names = ['Orders', 'Billing', 'Inventory', 'Customers', 'Shipping', 'Support'];
    const verbs = ['Open', 'Change', 'Approve', 'Reject', 'Close', 'Archive', 'Restore', 'Export'];
    return {
      title: 'Very detailed nodes: forms, scrolling lists, sections that open, a handle on every row', grab: 'Billing', at: [150, 14],
      nodes: names.map((label, i) => ({
        id: label, type: 'detail', position: { x: (i % 3) * 460, y: Math.floor(i / 3) * 620 }, dragHandle: '.detail-head', width: 340,
        data: { label, commands: verbs.map((v) => `${v} ${label.toLowerCase()}`), rules: Array.from({ length: 5 }, (_, k) => `${label.toLowerCase()}.rule${k + 1}(state, command) = ok`), log: Array.from({ length: 24 }, (_, k) => `${String(k + 8).padStart(2, '0')}:00  ${verbs[(k * 5 + i) % 8]} #${1000 + k * 7 + i}`) },
      })),
      edges: names.slice(1).flatMap((n, i) => [0, 3].map((r) => edge(names[i], n, { sourceHandle: `out${(r + i) % 8}`, targetHandle: `in${(r * 2 + i) % 8}`, markerEnd: ARROW }))),
    };
  },
  single: () => ({ title: 'One node', grab: 'only', nodes: [node('only', 0, 0, 'Alone')], edges: [] }),
};
export const names = Object.keys(make);

/** A diagram by name, repeated in a grid until it has at least `size` nodes. */
export function diagram(name: string, size = 0): Diagram {
  const d = make[name]();
  if (d.nodes.length >= size) return d;
  const copies = Math.ceil(size / d.nodes.length), columns = Math.ceil(Math.sqrt(copies));
  const own = d.nodes.filter((n) => !n.parentId);
  const spread = (k: 'x' | 'y', s: 'width' | 'height') => Math.max(...own.map((n) => n.position[k] + (n[s] ?? 180))) - Math.min(...own.map((n) => n.position[k])) + 80;
  const [w, h] = [spread('x', 'width'), spread('y', 'height')];
  const nodes: any[] = [], edges: any[] = [];
  for (let c = 0; c < copies; c++) {
    const t = (id: string) => (c ? `${id}@${c}` : id);
    for (const n of d.nodes) nodes.push({ ...n, id: t(n.id), ...(n.parentId ? { parentId: t(n.parentId) } : { position: { x: n.position.x + (c % columns) * w, y: n.position.y + Math.floor(c / columns) * h } }) });
    for (const e of d.edges) edges.push({ ...e, id: t(e.id), source: t(e.source), target: t(e.target) });
  }
  return { ...d, nodes, edges };
}
