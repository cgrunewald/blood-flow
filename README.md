<div align="center">

<img src="docs/blood-flow.svg" alt="blood-flow" width="420">

**Stupidly fast node diagrams, with React Flow's interface.**

[**Try it**](https://cgrunewald.github.io/blood-flow/) · [Benchmarks](#benchmarks) · [Get started](#get-started) · [Examples](#examples) · [What works](#what-works) · [How it is tested](#how-it-is-tested)

[![Watch the film: 53 seconds, with sound](docs/film.png)](https://cgrunewald.github.io/blood-flow/)

<sub>The diagrams in the film are blood-flow itself, recorded. You can also [play with the demos](https://cgrunewald.github.io/blood-flow/demos/).</sub>

</div>

> [!WARNING]
> **blood-flow is early work and will change.** What behaves like React Flow is listed under [What works](#what-works), and so are [the differences](#compared-with-react-flow).

blood-flow draws diagrams of nodes and edges. The core is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly, and the graphics card draws the edges, through WebGPU or, where a browser lacks it, WebGL.

- **Fast.** 10,000 nodes open in 136 ms, against 1,194 ms for [React Flow](https://reactflow.dev), and pan with less than half the work per frame. [All the numbers](#benchmarks), including the ones where React Flow wins.
- **Automatic layout is built in.** 1,000 nodes in groups are arranged in 14 ms, against 1,618 ms for ELK and 4,628 ms for dagre, with fewer crossings than either. [How they compare](#benchmark-of-automatic-layout).
- **Familiar.** Props, node and edge fields and CSS classes use React Flow's names. Code written for it needs few changes.
- **Your components are the nodes.** Any React component works, including forms, lists and nodes with hundreds of elements.
- **React is optional.** The same core runs in plain JavaScript and in `ui`, Blood's own UI framework.
- **Checked against the original.** 17 kinds of diagram and 210 interaction sequences run in both libraries with the same input, and the results are equal.

[![Blood flowing from a beating heart through seven organs and back, and through the lungs](docs/body.webp)](https://cgrunewald.github.io/blood-flow/demos/?demo=body)

Where your heart sends its five litres a minute. The organs are React components and the vessels are [edges of our own](#your-own-edges-and-resizing), as wide as what flows through them. This and the other demos are in [examples/gallery](examples/gallery): click a picture to play with it in your browser, or run `pnpm --filter gallery dev`.

## Get started

```sh
npm install @grunewaldlabs/blood-flow
```

```tsx
import { BloodFlow } from '@grunewaldlabs/blood-flow';
import '@grunewaldlabs/blood-flow/style.css';
```

That is the package for React. For plain JavaScript or another framework, install `@grunewaldlabs/blood-flow-core`. Every diagram needs `style.css`, which both packages have. The [examples](#examples) start from here.

### From this repository

You need Node, pnpm and [Blood 0.0.25](https://github.com/anomalyco/blood#get-started), plus `wasm-ld` for WebAssembly.

```sh
pnpm install
pnpm build:wasm
pnpm --filter bench exec vite build
pnpm --filter bench exec vite preview --open
```

Add `?diagram=nested&lib=bf` to the address to see one of the test diagrams, or `lib=rf` to see it in React Flow. [PLAN.md](PLAN.md) has the design and the history.

## Examples

Everything for React comes from `@grunewaldlabs/blood-flow`, and `Flow`, `layout` and the rest that works without React from `@grunewaldlabs/blood-flow-core`. [examples/gallery](examples/gallery) is an app that uses both.

### React

```tsx
import { addEdge, BloodFlow, type Edge, useEdgesState, useNodesState } from '@grunewaldlabs/blood-flow';
import '@grunewaldlabs/blood-flow/style.css';

const initialNodes = [
  { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Order received' } },
  { id: 'b', position: { x: 0, y: 120 }, data: { label: 'Pack' } },
];
const initialEdges: Edge[] = [{ id: 'ab', source: 'a', target: 'b', label: 'paid', markerEnd: { type: 'arrowclosed' } }];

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

Props, node and edge fields, and CSS classes use React Flow's names. `ReactFlow`, `Node` and `Edge` are exported as well, so code written for React Flow needs few changes.

### Your own nodes

A node is any React component. Put a `Handle` wherever an edge may attach.

```tsx
import { BloodFlow, Handle, type NodeProps } from '@grunewaldlabs/blood-flow';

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

[![The database of a record shop, with a handle on every key](docs/schema.png)](https://cgrunewald.github.io/blood-flow/demos/?demo=schema)

### Very detailed nodes

[![A shader editor: sliders in the nodes change the picture that the graph computes](docs/shader.webp)](https://cgrunewald.github.io/blood-flow/demos/?demo=shader)

A working shader editor. The graph is compiled to a shader, and every node shows it up to that point, while you drag its sliders.

Nodes can hold forms, scrolling lists, sections that open and hundreds of elements. Four things help:

- `nodrag` on a control keeps a press from dragging the node, and `nowheel` on a list lets it scroll.
- `dragHandle: '.header'` on a node makes only its header drag it.
- `useViewport((v) => v.zoom < 0.4)` lets a node show less, in larger type, when it is far away, and only re-renders it when that answer changes. (React Flow's name for it, `useViewportStore`, works too.)
- Diagrams of up to 500 nodes keep every node mounted, so typed text and scroll positions survive leaving the screen; the browser skips painting the ones off screen. Pass `onlyRenderVisibleElements` for the lowest cost per frame if your nodes keep nothing. Larger ones remove nodes that are off screen, which forgets them. Pass `onlyRenderVisibleElements={false}` to keep them all, or keep such state in `data`.

### Nested groups

```tsx
const nodes = [
  { id: 'cloud', type: 'group', position: { x: 0, y: 0 }, width: 600, height: 300, data: {} },
  { id: 'subnet', type: 'group', parentId: 'cloud', position: { x: 30, y: 40 }, width: 280, height: 220, data: {} },
  { id: 'api', parentId: 'subnet', extent: 'parent', position: { x: 40, y: 60 }, data: { label: 'API' } },
];
```

[![A cloud region with networks and a cluster inside it, moving charts in the nodes, and one service in trouble](docs/cloud.png)](https://cgrunewald.github.io/blood-flow/demos/?demo=cloud)

The numbers and charts in this demo are made up.

A child's position is relative to its parent, and it moves with it. `extent: 'parent'` keeps it inside; `expandParent: true` makes the parent grow instead. A parent may come after its children in the list.

### Hierarchies

```tsx
const nodes = people.map((p) => ({ id: p.id, position: { x: 0, y: 0 }, data: { label: p.name } }));
const edges = people.filter((p) => p.boss).map((p) => ({ id: p.id, source: p.boss, target: p.id, type: 'step' }));

<BloodFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} autoLayout fitView />
```

[![The org chart of Olympus: Zeus, four departments and their staff](docs/olympus.png)](https://cgrunewald.github.io/blood-flow/demos/?demo=olympus)

`autoLayout` finds the positions. Nobody set any in the picture.

### Automatic layout

[![A tangle of nodes and groups glides into order, from left to right](docs/tidy.webp)](https://cgrunewald.github.io/blood-flow/demos/?demo=tidy)

```tsx
<BloodFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} autoLayout={{ direction: 'right', gap: 30 }} fitView />
```

It arranges the nodes when the diagram opens, and again when nodes, edges or sizes change. New positions arrive through `onNodesChange`, like a drag does, so your state stays the only truth. Groups are fitted around what is in them, and in between you can drag nodes as usual.

Edges go around the nodes in their way, in every built-in edge type. When you drag one of an edge's nodes, the edge goes straight there until the next layout.

| Option | Default | |
|---|---|---|
| `direction` | `'down'` | Or `'right'`, `'up'`, `'left'` |
| `gap`, `rankGap` | 40, 60 | Between neighbours, and between one rank and the next |
| `padding`, `titleHeight` | 24, 24 | Inside a group, and more at its top |
| `labelSize` | estimated | `(edge) => ({ width, height })`: the room for an edge's label |
| `handles` | `true` | Sets `sourcePosition` and `targetPosition` to suit the direction |

To arrange only when asked, leave `autoLayout` out and call it, here with nodes gliding to their places:

```tsx
const { layout, fitView } = useReactFlow();
<button onClick={async () => { await layout({ direction: 'right', duration: 300 }); fitView(); }}>Tidy up</button>
```

`flow.layout()` does the same without React, and `await layout(nodes, edges, options)` from `@grunewaldlabs/blood-flow-core` works without a diagram on screen. It returns the nodes and the points that long edges should pass. Your own edge components receive their way as `route`; `getRoutedPath(type, props, props.route)` turns it into a path.

### Edges

| Field | Values |
|---|---|
| `type` | `default` (a curve), `straight`, `step`, `smoothstep`, `simplebezier`, or one of your own |
| `markerStart`, `markerEnd` | `{ type: 'arrow' }` or `{ type: 'arrowclosed' }`, with `color`, `width`, `height`, `strokeWidth`; or the id of your own SVG marker |
| `label` | Text, with `labelStyle`, `labelShowBg`, `labelBgStyle`, `labelBgPadding` |
| `style`, `className`, `animated`, `zIndex`, `reconnectable`, `focusable`, `interactionWidth` | As in React Flow |

Curved and straight edges, with or without arrowheads, are drawn by the GPU. Your own, and stepped, labelled, animated, dashed or selected ones, and those attached to nodes in groups, are SVG. So is everything where neither WebGPU nor WebGL is available.

### Very large diagrams

A browser can't move thousands of elements at once without dropping frames, and zoomed out far enough, all of them are in view. `farView` has blood-flow draw the nodes as plain boxes below a zoom that you choose, on the canvas that holds the edges:

```tsx
<BloodFlow farView={{ zoom: 0.3, nodeColor: (node) => node.data.color, nodeBorderRadius: 20 }} … />
```

Above that zoom the nodes are your components again. It is off unless you ask for it: while nodes are boxes they can't be clicked, dragged or focused, and what their components keep in state is forgotten. It has no effect where edges are SVG.

[![The states of a cat, with labels and loops](docs/cat.png)](https://cgrunewald.github.io/blood-flow/demos/?demo=cat)

### Your own edges, and resizing

```tsx
import { BaseEdge, BloodFlow, EdgeLabelRenderer, type EdgeProps, getBezierPath, type NodeProps, NodeResizer, reconnectEdge, useReactFlow } from '@grunewaldlabs/blood-flow';

function Cut(props: EdgeProps) {
  const { deleteElements } = useReactFlow();
  const [path, x, y] = getBezierPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} />
      <EdgeLabelRenderer>
        <button className="nodrag nopan" onClick={() => deleteElements({ edges: [{ id: props.id }] })}
          style={{ position: 'absolute', transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`, pointerEvents: 'all' }}>×</button>
      </EdgeLabelRenderer>
    </>
  );
}
const Note = ({ data, selected }: NodeProps<{ text: string }>) => <div><NodeResizer isVisible={selected} minWidth={80} />{data.text}</div>;

<BloodFlow edgeTypes={{ cut: Cut }} nodeTypes={{ note: Note }} onReconnect={(edge, c) => setEdges((es) => reconnectEdge(edge, c, es))} … />
```

With `onReconnect`, an edge's ends can be dragged to another handle. (Keep `edgeTypes` and `nodeTypes` outside your component, so that they stay the same objects.)

### Background, map and buttons

```tsx
import { Background, BloodFlow, Controls, MiniMap, Panel } from '@grunewaldlabs/blood-flow';

<BloodFlow …>
  <Background variant="dots" gap={20} />
  <MiniMap pannable zoomable />
  <Controls />
  <Panel position="top-left">Anything you like</Panel>
</BloodFlow>
```

The minimap is one canvas instead of an SVG element per node. Without React, `createBackground`, `createMiniMap` and `createControls` make the same things. For the look of React Flow's default theme, load `@grunewaldlabs/blood-flow/theme.css` too.

### Your own viewport, and things drawn over the diagram

```tsx
import { useState } from 'react';
import { BloodFlow, ViewportPortal } from '@grunewaldlabs/blood-flow';

const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });

<BloodFlow nodes={nodes} viewport={viewport} onViewportChange={setViewport} panOnScroll>
  <ViewportPortal><div style={{ position: 'absolute', left: 100, top: 40 }}>Moves with the nodes</div></ViewportPortal>
</BloodFlow>
```

### Without React

```ts
import { createHandle, Flow, renderNodes } from '@grunewaldlabs/blood-flow-core';
import '@grunewaldlabs/blood-flow-core/style.css';

let nodes = [{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } }, { id: 'b', position: { x: 200, y: 80 }, data: { label: 'B' } }];
const flow = await Flow.create(document.getElementById('diagram')!, {
  fitView: true,
  onNodesChange: (changes) => flow.setNodes((nodes = changes.applyTo(nodes))),
});
renderNodes(flow, (el, { node }) => {
  el.replaceChildren(createHandle({ type: 'target', position: 'left' }), node.data.label, createHandle({ type: 'source', position: 'right' }));
});
flow.setNodes(nodes);
flow.setEdges([{ id: 'ab', source: 'a', target: 'b' }]);
```

### On a server

`<BloodFlow>` renders to HTML with React's server functions: nodes and edges, your own types of both, arranged by `autoLayout` if you use it. In the browser the same picture stays up until the live diagram takes over.

```tsx
import { BloodFlow, ready } from '@grunewaldlabs/blood-flow';
import { renderToString } from 'react-dom/server';

await ready();   // once, before the first render: it loads the core that works out the edges

renderToString(<BloodFlow nodes={nodes} edges={edges} width={800} height={500} fitView />);
```

A server can't measure, so give nodes a `width` and `height`, and `handles` if their edges should show. `fitView` needs the diagram's own `width` and `height`. If your server code is bundled, tell `ready` where the core is: pass it the address of `@grunewaldlabs/blood-flow-core/core.wasm`. With `autoLayout`, every node that isn't a group needs a `width` and `height`, or the picture is left to the browser. Hooks such as `useInternalNode` and `useNodes` work in your nodes and edges there too.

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

[examples/native](examples/native) is a complete app, hosted in the browser by `ui.web`. Build it with `sh scripts/build-native.sh`, then serve `examples/native/dist`, for example with `pnpm --filter bench exec vite preview ../examples/native --open`. `canvas.arrange(bf.LayoutOptions { dir: bf.RIGHT })` arranges the nodes, and `arrow: .Closed` on an edge gives it an arrowhead. Edges then go around the nodes in their way, as in the browser.

![The same app in a desktop window on Linux](docs/native-window.png)

[examples/desktop](examples/desktop) opens the same app in a window of its own, with no browser. It has been run on Linux with Wayland. It needs [wgpu-native](https://github.com/gfx-rs/wgpu-native/releases) v29 in `/usr/local`; then `blood build bf.desktop -o blood-flow` in that folder makes the program.

## What works

- **Nodes:** dragging one, a selection or a group; resizing; snapping, limits and auto-pan; nesting; toolbars.
- **Edges:** five built-in types and your own; arrowheads and labels; connecting by dragging or clicking; reconnecting.
- **Around them:** automatic layout, background, minimap, controls, panels, portals.
- **Input:** mouse, wheel, touch and keyboard; box, Shift and Ctrl selection; holding Space to pan; reaching nodes and edges with Tab; every key can be changed.
- **From code:** `useReactFlow`, `ReactFlowProvider` and the hooks for nodes, edges, connections, selection, viewport and keys; React Flow's stores (`useNodesStore`, `useReactFlowStoreApi` and the others) with `useShallow`, and its experimental change middleware; `defaultNodes` and `defaultEdges`.

### Compared with React Flow

Every function, component, hook and type that React Flow 13.1.0 exports has the same name here, with the same props, parameters and fields. Handlers get the same kinds of events, `onError` the same numbers and messages, and elements carry the same classes and `data-testid`s. `node conformance/names.mjs` compares the names, and the interaction sequences the rest. What is different is meant to be:

- `onInit` and `useReactFlow` give an object with React Flow's methods, plus `flow` for what only blood-flow has.
- A problem goes to `onError` once, not on every render, and an edge or a child with a mistake is reported right away, not when it is first dragged.
- Dragging is reported with pointer events, which are mouse events with more in them.
- `onPaneScroll` and `onDoubleClick` are also called when the wheel or the double click zooms. React Flow keeps those to itself.
- With `connectionMode="loose"`, a line snaps to the handle under the pointer, also when the handles of a node have no ids.
- `<MiniMap>` passes attributes such as `id` and `title` on to its element. React Flow accepts them and drops them.
- With WebGPU or WebGL, edges have no elements of their own unless they need one, so an edge's event has the pane as its `currentTarget`.

## How it is tested

React Flow 13.1.0 is the reference. The same page runs once with each library, receives the same real mouse, wheel and keyboard input, and is compared after every step.

| Test | Result |
|---|---|
| **17 kinds of diagram**: fit, drag a node, drag a container, zoom, pan, click an edge, delete a node, delete a container | All equal: node places, sizes and stacking, edge paths, arrowheads, labels, viewport, selection |
| **Very detailed nodes**, 110 elements each, 12 steps: buttons, typing, lists, drag handles, sections that open, leaving the screen and coming back, tabbing | All equal |
| **71 interaction sequences**: dragging, selecting, connecting, deleting, touch | All equal, with edges in SVG, WebGPU and WebGL |
| **139 more** for your own edges, resizing, reconnecting, keys and focus, background, minimap, controls, toolbars, stores and the hooks | All equal, with edges in SVG, WebGPU and WebGL |
| **Names**: what React Flow exports, with its props, parameters and fields | All here |
| **`farView`**: opened from far away and zoomed in, for groups, a network and detailed nodes | Boxes and no elements far away, and then the same nodes and edges as without it |
| **Development warnings**: new node types on every render, a missing stylesheet, and silence in production | As in React Flow |
| **Server rendering**: what the server sends, and the browser taking over | Same nodes and edges, no blank frame |
| **53 checks of automatic layout** on screen: four directions, three edge types, groups, loops and labels | No overlaps, everything inside its group, and no edge crosses a node |
| **Random geometry**: 200,000 each of curves, straight lines, stepped lines, fits and resizes | All equal |

The kinds are flowchart, org chart, mind map, nested groups, groups eight deep, swimlanes, database schema, state machine, dependency graph, network, data pipeline, class diagram, family tree, timeline, detailed nodes, a single node, and a mix of odd cases (overlaps, hidden parts, parents listed after children, edges to nothing). To look at one, build the bench pages, run `pnpm --filter bench exec vite preview --open`, and add `?diagram=nested&lib=bf` to the address, or `lib=rf` for React Flow.

The diagrams are compared without a GPU, so that edges can be read as SVG. How WebGPU and WebGL edges look was compared in screenshots.

In a few places React Flow's own behaviour looks like a mistake, and blood-flow doesn't copy it. For example, tabbing to a node in a group that is off screen moves React Flow's view to the wrong place. The test files say where.

## Benchmarks

[![From one node out to a galaxy of 10,000, and back](docs/galaxy.webp)](https://cgrunewald.github.io/blood-flow/demos/?demo=galaxy)

10,000 nodes and as many edges, all in one `<BloodFlow>`. Close up the nodes are React components. From far away, [`farView`](#very-large-diagrams) has blood-flow draw them as boxes. The animation was recorded frame by frame, so it shows the diagram and not the speed. The speed is in the tables.

blood-flow against React Flow 13.1.0. Pan, zoom and drag are milliseconds of main-thread work per frame; load is the time from opening the page until nodes and edges are both on screen. Lower is better, and bold marks where blood-flow is ahead.

React Flow is measured both with and without `onlyRenderVisibleElements`, and **each cell uses whichever was faster**. blood-flow runs on its defaults.

| Diagram | Nodes | Pan | Zoom | Drag | Load |
|---|---|---|---|---|---|
| nested | 1,000 | **1.5** vs 2.1 | **2.1** vs 2.2 | **2.3** vs 3.2 | **115** vs 164 ms |
| deep | 1,000 | **1.5** vs 1.6 | **1.7** vs 1.8 | **2.5** vs 3.1 | **111** vs 138 ms |
| orgchart | 1,000 | **2.1** vs 2.8 | **2.3** vs 2.5 | **2.7** vs 3.6 | **122** vs 196 ms |
| mindmap | 1,000 | **2.2** vs 2.8 | **2.2** vs 2.4 | **2.6** vs 3.1 | **127** vs 195 ms |
| swimlanes | 1,000 | **1.4** vs 1.8 | **2** vs 2.2 | **2.5** vs 3.2 | **128** vs 185 ms |
| database | 1,000 | **1.6** vs 2.1 | **1.7** vs 2.1 | **1.9** vs 2.2 | **309** vs 340 ms |
| dependencies | 1,000 | **2** vs 3.1 | **2.2** vs 3.1 | **2.6** vs 3.3 | **125** vs 211 ms |
| network | 1,000 | **2** vs 3.5 | **2.5** vs 3.7 | **2.9** vs 4.2 | **125** vs 213 ms |
| grid | 100 | **1.9** vs 2.5 | 1.7 vs 1.7 | **2.5** vs 3.4 | 116 vs 99 ms |
| grid | 1,000 | **2** vs 2.7 | **2.2** vs 2.6 | **2.6** vs 4.1 | **117** vs 193 ms |
| grid | 10,000 | **2** vs 5.1 | **2.3** vs 4 | **3.1** vs 8.2 | **136** vs 1194 ms |

At 1,000 nodes and above blood-flow does less work in every row. The gap is widest at 10,000 nodes: it opens **8.8 times** as fast, and pans with less than half the work. Without `onlyRenderVisibleElements`, React Flow's own default, 10,000 nodes take it 45 ms a frame to pan and frames are dropped; blood-flow needs no setting.

Up to 1,000 nodes both libraries hold the display's 60 frames a second, so what you gain there is time left for your own code, not a visibly smoother picture. At 100 nodes React Flow opens faster (99 against 116 ms), probably because blood-flow also has a wasm file to load and a graphics device to start.

Without WebGPU, where WebGL draws the edges, the numbers are about the same: 10,000 nodes open in 121 ms against 1,089, and take 2.1 ms a frame to pan against 5.1. Without either, edges are SVG, which wasn't measured here.

At zoom 1, about 80 of the 10,000 nodes are in view. With all 10,000 in view, moving that many elements makes the browser drop frames whichever library placed them; that is what [`farView`](#very-large-diagrams) is for.

### Benchmark of very detailed nodes

200 nodes of about 110 elements each, with forms, lists and handles. Up to 500 nodes blood-flow keeps every node mounted, so that typed text and scroll positions survive. React Flow does the same unless told otherwise, so both ways are compared.

| | Pan | Zoom | Drag | Load |
|---|---|---|---|---|
| Every node kept: blood-flow (default) | **2.7** | **3.6** | **3.6** | **359 ms** |
| Every node kept: React Flow (default) | 11.0 | 6.9 | 9.2 | 478 ms |
| Only visible ones: blood-flow | **2.1** | 2.3 | **2.8** | 370 ms |
| Only visible ones: React Flow | 2.3 | 2.3 | 3.7 | 370 ms |

With only visible nodes mounted, the two are level on everything but dragging.

### Benchmark of automatic layout

React Flow has no layout of its own and points to [dagre](https://github.com/dagrejs/dagre) and [ELK](https://github.com/kieler/elkjs). The same graphs went to all three, with the same spacing. Fewer crossings are better.

| Graph | Nodes | blood-flow | dagre 3.1.5 | ELK 0.12.2 |
|---|--:|--:|--:|--:|
| Tree | 1,000 | **0.71 ms**, 0 crossings | 97 ms, 0 | 151 ms, 0 |
| Pipeline | 100 | **0.39 ms**, **55** crossings | 17 ms, 108 | 35 ms, 61 |
| Pipeline | 1,000 | **6.3 ms**, **775** crossings | 888 ms, 1,333 | 524 ms, 835 |
| With loops | 1,000 | **39 ms**, **1,032** crossings | 940 ms, 1,567 | 572 ms, 1,314 |
| In groups | 30 | **0.22 ms**, 9.5 crossings | 8.4 ms, 25 | 17 ms, **6.4** |
| In groups | 100 | **1.1 ms**, **74** crossings | 58 ms, 146 | 71 ms, 82 |
| In groups | 1,000 | **14 ms**, **880** crossings | 4,628 ms, 1,785 | 1,618 ms, 1,091 |
| Pipeline | 3,000 | **23 ms**, **2,160** crossings | 7,886 ms, 3,708 | 2,693 ms, 2,518 |

blood-flow is fastest everywhere and has the fewest crossings in every row but two: trees, where nobody has any, and small diagrams in groups, where **ELK draws the better picture**. With many loops at 3,000 nodes its edges are also longer than the others'. ELK has many more settings and kinds of layout; blood-flow has this one.

The graphs are random, with fixed seeds: 10 per size up to 100 nodes and one at 1,000 and above. Times are the fastest of several runs in Node, with each engine in a process of its own, and leave out drawing. dagre and ELK ran with their usual settings for layered graphs, on the main thread as blood-flow does; both can also run in a worker, and blood-flow's can't yet. All sizes, with areas and edge lengths, are in [bench/results/layout.md](bench/results/layout.md).

In a page with WebGPU, a pipeline of 1,000 nodes is loaded, measured, arranged and on screen after about 230 ms, and 3,000 nodes after about 760 ms. Panning then takes about 1 ms a frame at zoom 1. With all 1,000 nodes in view at once it takes 5 ms, and with 3,000 it takes 8 ms of the page's own work; the browser's painting comes on top.

### How it was measured

Production builds in Chromium with hardware WebGPU, a 1280×800 window on a 60 Hz display, at zoom 1. Each cell is the mean of 3 runs, with the libraries taking turns. Single runs typically land within 0.4 ms of their mean (1.5 ms at worst, leaving out React Flow's default setting at 10,000 nodes, which varies more), so treat differences of 0.4 ms or less, which includes most of the zoom cells, as close to a tie. Load times vary by some 20 ms. Loading ends when a node and an edge have both been drawn, by the same rule for both libraries. Raw numbers are in [bench/results](bench/results) (`q-*`; `q-webgl` is without WebGPU), and `node bench/run.mjs` repeats them.

## The film

[The film](https://cgrunewald.github.io/blood-flow/blood-flow.mp4) is written in Blood too, with [Bloodshot](https://github.com/anomalyco/bloodshot): the words, bars, light and music. **The diagrams are blood-flow itself, recorded in a browser.** The heart and the 10,000 nodes are the demos from this page, the 17 small diagrams are the ones that the tests compare, in one colour, and the node that gets grabbed is dragged by a real mouse. The right-hand window of the race is React Flow.

The recording is taken one picture at a time, so it shows what is drawn and not how fast. Speed is in the figures, which are the ones in the tables above. In the race the two windows are pictures of what each library has drawn, shown when its measured time is up, and both clocks run 2.1 times slower than life.

[film/shots](film/shots) has the pages that are recorded, and `film/make.sh <bloodshot checkout>` makes the film again. The headline typeface is Noto Serif Display (SIL Open Font License).

## Commands

```sh
pnpm install
pnpm build:wasm && pnpm typecheck
blood test bf && blood test bf.view
pnpm --filter bench exec vite build     # the pages that everything below uses

node conformance/diagrams.mjs           # kinds of diagram
node conformance/detailed.mjs           # very detailed nodes
node conformance/interact.mjs           # interaction sequences; --gpu for WebGPU edges, --webgl for WebGL
node conformance/farview.mjs            # nodes from far away; --webgl for WebGL
node conformance/features.mjs           # edges of your own, resizing, extras, hooks; --gpu
node conformance/autolayout.mjs         # automatic layout on screen; --gpu
node conformance/geometry.mjs           # paths and rectangles against @xyflow/system
node conformance/vanilla.mjs            # without React
node conformance/names.mjs              # everything that React Flow exports
node conformance/warnings.mjs           # what development builds warn about
node conformance/server.mjs             # rendering on a server, and taking over in the browser
sh scripts/build-native.sh && node conformance/native.mjs   # the all-Blood app

sh scripts/build-site.sh                # the website, to site/dist; --publish puts it online
scripts/publish-npm.sh 0.1.0             # the npm packages, to dist/npm, tried in a new app; --publish puts them on npm
node bench/run.mjs --diagrams nested,orgchart --sizes 1000 --zooms 1   # opens a Chromium window
node conformance/layout.mjs             # layout against dagre and ELK
node bench/auto.mjs                     # layout in a page
pnpm --filter gallery shoot             # the pictures in this file; needs ffmpeg
```

## Licence

[MIT](LICENSE). Parts come from React Flow and Blood, which are MIT too: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
