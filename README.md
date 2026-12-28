# blood-flow

Node diagrams with [React Flow](https://reactflow.dev)'s interface, a core written in Blood and compiled to WebAssembly, and edges drawn by WebGPU. It works with React, without React, and inside Blood's own UI framework.

![A cloud diagram with groups inside groups](docs/nested.png)

It is early work. The parts listed under [What works](#what-works) behave like React Flow in the tests below; [what's missing](#not-there-yet) is listed too. [PLAN.md](PLAN.md) has the design and the history. The packages aren't published: use them from this repository.

## Examples

### React

```tsx
import { addEdge, BloodFlow, useEdgesState, useNodesState } from '@blood-flow/react';
import '@blood-flow/core/style.css';

const initialNodes = [
  { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Order received' } },
  { id: 'b', position: { x: 0, y: 120 }, data: { label: 'Pack' } },
];
const initialEdges = [{ id: 'ab', source: 'a', target: 'b', label: 'paid', markerEnd: { type: 'arrowclosed' } }];

export function Diagram() {
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  return (
    <div style={{ height: 500 }}>
      <BloodFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
        onConnect={(c) => setEdges((es) => addEdge(c, es))} fitView />
    </div>
  );
}
```

Props, node and edge fields, and CSS classes use React Flow's names. `ReactFlow`, `Node` and `Edge` are exported as well, so trying it on existing code can start with changing the import.

### Your own nodes

A node is any React component. Put a `Handle` wherever an edge may attach.

```tsx
import { Handle, type NodeProps } from '@blood-flow/react';

function Table({ data }: NodeProps<{ name: string; columns: string[] }>) {
  return (
    <div className="table">
      <b>{data.name}</b>
      {data.columns.map((c) => (
        <div key={c} style={{ position: 'relative' }}>
          <Handle type="target" position="left" id={`${c}-in`} />
          {c}
          <Handle type="source" position="right" id={`${c}-out`} />
        </div>
      ))}
    </div>
  );
}
const nodeTypes = { table: Table };   // outside the component, so that it stays the same object

<BloodFlow nodeTypes={nodeTypes} nodes={nodes} edges={[
  { id: '1', source: 'orders', sourceHandle: 'user_id-out', target: 'users', targetHandle: 'id-in', type: 'smoothstep' },
]} />
```

![A database schema with a handle on every row](docs/database.png)

### Very detailed nodes

![Large nodes with forms, lists and handles](docs/detailed.png)

Nodes can hold forms, scrolling lists, sections that open and hundreds of elements. Four things help:

- `nodrag` on a control keeps a press from dragging the node, and `nowheel` on a list lets it scroll.
- `dragHandle: '.header'` on a node makes only its header drag it.
- `useViewport().zoom` lets a node show less, in larger type, when it is far away.
- Diagrams of up to 500 nodes keep every node mounted, so typed text and scroll positions survive leaving the screen. Larger ones remove nodes that are off screen, which forgets them. Pass `onlyRenderVisibleElements={false}` to keep them all, or keep such state in `data`.

### Nested groups

```tsx
const nodes = [
  { id: 'cloud', type: 'group', position: { x: 0, y: 0 }, width: 600, height: 300, data: {} },
  { id: 'subnet', type: 'group', parentId: 'cloud', position: { x: 30, y: 40 }, width: 280, height: 220, data: {} },
  { id: 'api', parentId: 'subnet', extent: 'parent', position: { x: 40, y: 60 }, data: { label: 'API' } },
];
```

A child's position is relative to its parent, and it moves with it. `extent: 'parent'` keeps it inside; `expandParent: true` makes the parent grow instead. A parent may come after its children in the list.

### Hierarchies

```tsx
const nodes = people.map((p) => ({ id: p.id, position: placeOf(p), data: { label: p.name } }));
const edges = people.filter((p) => p.boss).map((p) => ({ id: p.id, source: p.boss, target: p.id, type: 'step' }));
```

![An org chart with four levels](docs/orgchart.png)

There is no automatic layout yet, so `placeOf` is yours; `layTree` in [bench/src/diagrams.ts](bench/src/diagrams.ts) is a short one for trees.

### Edges

| Field | Values |
|---|---|
| `type` | `default` (a curve), `straight`, `step`, `smoothstep` |
| `markerStart`, `markerEnd` | `{ type: 'arrow' }` or `{ type: 'arrowclosed' }`, with `color`, `width`, `height`, `strokeWidth`; or the id of your own SVG marker |
| `label` | Text, with `labelStyle`, `labelShowBg`, `labelBgStyle`, `labelBgPadding` |
| `style`, `className`, `animated`, `zIndex` | As in React Flow |

Curved and straight edges, with or without arrowheads, are drawn by the GPU. Stepped, labelled, animated, dashed or selected ones, and those attached to nodes in groups, are SVG. So is everything where WebGPU isn't available.

![A state machine with labels and loops](docs/states.png)

### Your own viewport, and things drawn over the diagram

```tsx
const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });

<BloodFlow nodes={nodes} viewport={viewport} onViewportChange={setViewport} panOnScroll>
  <ViewportPortal><div style={{ position: 'absolute', left: 100, top: 40 }}>Moves with the nodes</div></ViewportPortal>
</BloodFlow>
```

### Without React

```ts
import { createHandle, Flow, renderNodes } from '@blood-flow/core';
import '@blood-flow/core/style.css';

let nodes = [{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } }, { id: 'b', position: { x: 200, y: 80 }, data: { label: 'B' } }];
const flow = await Flow.create(document.getElementById('diagram'), {
  onNodesChange: (changes) => flow.setNodes((nodes = changes.applyTo(nodes))),
});
renderNodes(flow, (el, { node }) => {
  el.replaceChildren(createHandle({ type: 'target', position: 'left' }), node.data.label, createHandle({ type: 'source', position: 'right' }));
});
flow.setNodes(nodes);
flow.setEdges([{ id: 'ab', source: 'a', target: 'b' }]);
flow.fitView();
```

### In Blood's own UI

`native/` (package `bf.view`) is the same core as a widget for `ui`, Blood's UI framework, with no JavaScript or React. Node bodies are ordinary `ui` views, and their buttons work.

```blood
// In the app's state: canvas: bf.view.Canvas, made with bf.view.Canvas.new(bf.view.Look.dark())
canvas.add_nodes([bf.view.NodeSpec { key: 1, x: 0.0, y: 0.0 }, bf.view.NodeSpec { key: 2, x: 250.0, y: 80.0 }],
    [bf.view.input(.Left), bf.view.output(.Right)])
canvas.add_edge(bf.view.EdgeSpec { source: 1, target: 2 })

// In draw:
s.canvas.draw(mut v, "flow", size, |ev: bf.view.Event| -> Msg { .Flow { ev } }) { mut v, move b =>
    v.label("Node ${b.key}")
}

// In on, for Msg.Flow { ev }:
match s.canvas.on(ev, mut cmds, |ev: bf.view.Event| -> Msg { .Flow { ev } }) {
    .Connect { edge } => s.canvas.add_edge(edge)
    .Delete => { let _ = s.canvas.delete_selected() }
    _ => ()
}
```

[examples/native](examples/native) is a complete app, hosted in the browser by `ui.web`. Build it with `sh scripts/build-native.sh`, then serve `examples/native/dist`, for example with `pnpm --filter bench exec vite preview ../examples/native --open`. It has not been run in a native desktop window yet, and the widget has no arrowheads.

## What works

Dragging nodes, selections and groups; snapping, limits and auto-pan; box, Shift and Ctrl selection; connecting by dragging or clicking; deleting; keyboard movement; panning and zooming with mouse, wheel and touch; fit view; nested nodes; arrowheads and labels; a viewport you control; portals.

### Not there yet

Automatic layout, custom edge components, reconnecting edges, resizing nodes, the minimap, controls and background, `EdgeLabelRenderer`, `useReactFlow` and React Flow's other store hooks, focusing edges with the keyboard, and holding Space to pan.

## How it is tested

React Flow 13.1.0 is the reference. The same page runs once with each library, receives the same real mouse, wheel and keyboard input, and is compared after every step.

| Test | Result |
|---|---|
| **17 kinds of diagram**: fit, drag a node, drag a container, zoom, pan, click an edge, delete a node, delete a container | All equal: node places, sizes and stacking, edge paths, arrowheads, labels, viewport, selection |
| **Very detailed nodes**, 110 elements each, 12 steps: buttons, typing, lists, drag handles, sections that open, leaving the screen and coming back, tabbing | All equal |
| **71 interaction sequences**: dragging, selecting, connecting, deleting, touch | All equal |
| **Random geometry**: 20,000 each of curves, straight lines, stepped lines and fits | All equal |

The kinds are flowchart, org chart, mind map, nested groups, groups eight deep, swimlanes, database schema, state machine, dependency graph, network, data pipeline, class diagram, family tree, timeline, detailed nodes, a single node, and a mix of odd cases (overlaps, hidden parts, parents listed after children, edges to nothing). To look at one, build the bench pages, run `pnpm --filter bench exec vite preview --open`, and add `?diagram=nested&lib=bf` to the address, or `lib=rf` for React Flow.

These comparisons run without a GPU, so that edges can be read as SVG. WebGPU edges were compared by eye in screenshots.

<table><tr>
<td><img src="docs/swimlanes.png" alt="Swimlanes"></td><td><img src="docs/mindmap.png" alt="Mind map"></td>
</tr><tr>
<td><img src="docs/network.png" alt="Network"></td><td><img src="docs/dependencies.png" alt="Dependency graph"></td>
</tr></table>

<!-- benchmarks -->

## Commands

```sh
export PATH="$PWD/.tools/node/bin:$PWD/.tools/pnpm/node_modules/.bin:$PATH"
pnpm install
pnpm build:wasm && pnpm typecheck
blood test bf && blood test bf.view
pnpm --filter bench exec vite build     # the pages that everything below uses

node conformance/diagrams.mjs           # kinds of diagram
node conformance/detailed.mjs           # very detailed nodes
node conformance/interact.mjs           # interaction sequences
node conformance/geometry.mjs           # paths and rectangles against @xyflow/system
node conformance/vanilla.mjs            # without React
sh scripts/build-native.sh && node conformance/native.mjs   # the all-Blood app

node bench/run.mjs --diagrams nested,orgchart --sizes 1000 --zooms 1   # opens a Chromium window
node bench/shots.mjs                    # the pictures in this file
```
