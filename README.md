# blood-state

A React Flow replacement with its core in Blood (WebAssembly) and edges drawn by WebGPU. Early work: see [PLAN.md](PLAN.md) for the design, progress and results.

```sh
export PATH="$PWD/.tools/node/bin:$PWD/.tools/pnpm/node_modules/.bin:$PATH"
pnpm install
(cd core && blood test)            # Blood tests
pnpm build:wasm && pnpm typecheck
node conformance/geometry.mjs      # comparison with @xyflow/system
pnpm --filter bench exec vite build
node bench/run.mjs --sizes 1000 --zooms 1   # opens a Chromium window
```
