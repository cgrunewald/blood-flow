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

```sh
export PATH="$PWD/.tools/node/bin:$PWD/.tools/pnpm/node_modules/.bin:$PATH"
pnpm install
(cd core && blood test)            # Blood tests
pnpm build:wasm && pnpm typecheck
node conformance/geometry.mjs      # comparison with @xyflow/system
pnpm --filter bench exec vite build
node conformance/interact.mjs      # same input into React Flow and blood-flow
node conformance/vanilla.mjs       # the core without React
node bench/run.mjs --sizes 1000 --zooms 1   # opens a Chromium window
```
