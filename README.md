# blood-flow

A React Flow replacement with its core in Blood (WebAssembly) and edges drawn by WebGPU. Early work: see [PLAN.md](PLAN.md) for the design, progress and results.

```tsx
import { addEdge, BloodFlow, Handle, useEdgesState, useNodesState } from '@blood-flow/react';
import '@blood-flow/core/style.css';

const [nodes, , onNodesChange] = useNodesState(initialNodes);
const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
<BloodFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
  onConnect={(c) => setEdges((es) => addEdge(c, es))} fitView />
```

Props, node fields and CSS classes use React Flow's names. Without React, see [bench/src/vanilla.ts](bench/src/vanilla.ts).

## In Blood's own UI

`native/` (package `bf.view`) is the same core as a widget for `ui`, Blood's UI framework. It has no JavaScript or React; node bodies are ordinary `ui` views, and their buttons work.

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

[examples/native](examples/native) is a complete app, hosted in the browser by `ui.web`. Build it with `sh scripts/build-native.sh`, then serve `examples/native/dist`, for example with `pnpm --filter bench exec vite preview ../examples/native --open`.

## Commands

```sh
export PATH="$PWD/.tools/node/bin:$PWD/.tools/pnpm/node_modules/.bin:$PATH"
pnpm install
blood test bf                      # core tests, and the widget's, which depend on it
sh scripts/build-native.sh && node conformance/native.mjs   # the all-Blood app, with a real mouse
pnpm build:wasm && pnpm typecheck
node conformance/geometry.mjs      # comparison with @xyflow/system
pnpm --filter bench exec vite build
node conformance/interact.mjs      # same input into React Flow and blood-flow
node conformance/vanilla.mjs       # the core without React
node bench/run.mjs --sizes 1000 --zooms 1   # opens a Chromium window
```
