export const NODE_W = 100;
export const NODE_H = 40;
/** A square grid with about 1.5 edges per node, the same for both libraries. */
export function makeGraph(n: number) {
  const cols = Math.ceil(Math.sqrt(n));
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`, type: 'card', width: NODE_W, height: NODE_H,
    position: { x: (i % cols) * 150, y: Math.floor(i / cols) * 100 }, data: { label: `Node ${i}` },
  }));
  const edges: { id: string; source: string; target: string }[] = [];
  const add = (a: number, b: number) => { if (b < n) edges.push({ id: `e${a}-${b}`, source: `n${a}`, target: `n${b}` }); };
  for (let i = 0; i < n; i++) {
    add(i, i + cols);
    if (i % 2 === 0) add(i, i + cols + 1);
  }
  return { nodes, edges };
}
