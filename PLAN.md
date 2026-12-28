# blood-flow: a React Flow replacement in Blood, WebAssembly and WebGPU

Status, 2026-12-28: milestones 0 and 1 are done and milestone 2 has started. See [Progress](#12-progress).

"React state" means **React Flow** (`@xyflow/react`), confirmed 2026-12-28.

## 1. Goal

Build a node-graph editor that:

1. can replace `@xyflow/react` 13.1.0 with an import change, for the features in section 7
2. works without React, through a plain JavaScript API and a custom element
3. keeps graph state, geometry, interaction and layout in Blood, compiled to wasm
4. draws with WebGPU at sizes where DOM and SVG rendering is too slow
5. includes high-quality auto layout, which React Flow leaves to dagre or ELK
6. is measured against React Flow for correctness and performance

"Entirely in Blood" has one hard limit: wasm can't call the DOM, WebGPU or React directly. A TypeScript layer has to make those calls. The rule is that **TypeScript makes browser calls and Blood makes decisions**.

## 2. What was checked on this machine

| Check | Result |
|---|---|
| Blood | v0.0.25 installed in `~/.blood`, checksum verified. `blood test` and `blood run` pass on a new project |
| Blood to wasm | A test module with persistent state is 16,162 bytes and has no imports |
| wasm speed | Moving 100,000 nodes and writing their positions for JS took 0.14 ms per pass in headless Chromium. This is simple arithmetic, not a full frame |
| WebGPU, Firefox 162 headless | A compute shader ran and returned the right answer. The adapter is not marked as a fallback, but Firefox hides its name |
| WebGPU, Chromium 159 headless | No adapter by default. With extra flags, only SwiftShader (software) worked |
| WebGPU, Chromium with a window | Hardware WebGPU works (AMD RDNA 3) with `--enable-unsafe-webgpu --enable-features=Vulkan`. Without those flags, no adapter |
| JS tooling | Node 26.15.1 and pnpm 12.21.0, installed in `.tools/` |

React Flow, at commit `69efc8e`:

| Part | Size |
|---|---|
| `packages/react/src` | 11,871 lines |
| `packages/system/src` | 8,944 lines, including tests |
| `<ReactFlow>` type file | about 120 props |
| Playwright tests | 166 `test(` calls in the shared e2e folder |
| Unit tests | 34 |

## 3. Main design decisions

### 3.1 Draw with both the GPU and the DOM

Custom nodes are arbitrary React components with inputs, menus and text. WebGPU can't draw those, so a GPU-only version would not be a replacement.

| Element | Drawn by |
|---|---|
| Background, large edge sets, minimap, selection box | WebGPU |
| Custom nodes that are on screen and readable | DOM |
| Nodes too small to read when zoomed out | WebGPU boxes, opt-in, because this changes how a custom node looks |
| Edges with custom React components, or styles the GPU can't reproduce | SVG |
| The edge being hovered, focused or edited | SVG, over the GPU copy |

Two renderers share one core:

- **`dom`**: the same element structure and class names as React Flow. It is the compatibility reference and the fallback when WebGPU is missing.
- **`webgpu`**: the hybrid above.
- **`auto`** (default): uses `dom` for small graphs and `webgpu` above a size set by benchmark data.

A third renderer, such as WebGL, is out of scope. Chromium has an API for drawing HTML into a 2D canvas (`drawElementImage` is present here), but I haven't confirmed a WebGPU version, so the design does not depend on it.

### 3.2 The user's objects stay in JavaScript

Users own the `nodes` and `edges` arrays, and `data` can hold anything. Copying those into wasm would be slow and would break object identity.

- JS maps each string ID to a small integer slot.
- Blood stores only what it computes with: position, size, parent, flags, handles, z-order and edge endpoints. Each field gets its own array.
- `getNode()` returns the user's own object.
- When `nodes` changes, JS skips objects with the same reference, as React Flow does, and sends only the differences.
- Because JS holds the source data, the wasm state can be rebuilt after a trap.

### 3.3 Controlled mode stays controlled

In controlled mode, a drag reports changes through `onNodesChange`, and the node moves only when the new `nodes` prop arrives. The app may reject or modify the change. Moving the node early on the GPU would be faster but wrong.

The app's own array update therefore stays in the drag cost. Uncontrolled mode avoids it, and the benchmarks will report the two separately.

### 3.4 Precision

React Flow uses 64-bit numbers. Blood keeps positions as `f64` and converts to `f32` only for the GPU, relative to the camera. This keeps results comparable and avoids jitter far from the origin.

### 3.5 One wasm call per frame

1. JS writes pointer, wheel, key and resize events into a shared input buffer.
2. JS calls `frame(handle, time)` once per animation frame.
3. Blood updates state and returns the changed ranges, DOM operations and callback events.
4. JS uploads the changed ranges straight from wasm memory, applies the DOM operations and fires the callbacks.

Some calls can't wait for a frame, such as `screenToFlowPosition`, `getIntersectingNodes`, and connection checks that call `isValidConnection`. Those get their own exports.

After warm-up, a frame should allocate nothing. Blood can enforce this in tests with `@budget(max_heap_allocs: 0)`. JS must refresh its memory views whenever wasm memory grows.

## 4. Structure

```
blood-flow/
  workspace.blood          compiler pinned to 0.0.25
  core/                    Blood, no imports or capabilities
    graph/                 slots, columns, parents, connections
    geometry/              edge paths, bounds, intersections
    spatial/               grid index for culling and hit testing
    interact/              pan, zoom, drag, connect, resize, select
    changes/               change records
    layout/                layered, tree, force, packing, routing
    scene/                 GPU instance data and dirty ranges
    abi/                   exports and shared struct layouts
  packages/
    core/                  TS: wasm loader, DOM host, WebGPU host, plain JS API
    react/                 React components and hooks
    element/               <blood-flow> custom element
  conformance/             comparison with React Flow
  bench/                   benchmark scenarios and results
```

Struct layouts used by JS are generated from the Blood definitions, so the two sides can't drift apart.

## 5. The React layer

To its parent, `<ReactFlow>` behaves like a normal React component. Inside, the Blood core owns the DOM container and the frame loop.

- **Custom nodes** render through a single React portal into the core's node layer. React creates each node's wrapper and the core moves it. One portal per node would make React attach its full set of event listeners to every node. Context, error boundaries, Suspense, event bubbling and DevTools keep working.
- **Panning and zooming** change one container transform and cause no React renders.
- **Moving a node** re-renders its component only if its props changed. React Flow passes `positionAbsoluteX/Y` as props, so matching it means a render per moved node. An opt-in setting will skip that.
- **Hooks** use `useSyncExternalStore` with subscriptions per node, edge or field.
- **Lifecycle** covers StrictMode, unmounting, several flows on a page, shadow DOM and server rendering. The server outputs `dom` markup, and wasm loads in the browser.
- **Internal store hooks**, such as `useNodesStore`, get a read-only compatible view. Code that writes to React Flow's internal stores won't be supported.

### Without React

```ts
const flow = await createFlow(element, {
  nodes, edges,
  nodeTypes: { task: { mount(el, node) {}, update(node) {}, unmount() {} } },
  onConnect(connection) {},
})
await flow.layout({ algorithm: 'layered', direction: 'RIGHT' })
```

The React package is built on this same API, so the version without React can't fall behind. I don't plan to write a replacement for React's own hooks and reconciler. It would add a large correctness burden, and people who want JSX without React can already use Preact.

## 6. Core components

### 6.1 Rendering

- **Edges:** one instance per edge, expanded into a strip in the vertex shader. It covers bezier, smooth-step, step and straight edges, with antialiasing, dashes, animation and markers. Segment count depends on size on screen.
- **Custom paths:** `BaseEdge` accepts an SVG path string. Blood parses and flattens it, so many custom edges can still use the GPU.
- **Culling:** done in Blood with a grid index. The CPU needs the visible set anyway to mount DOM nodes, so GPU culling is deferred until profiling shows a need.
- **Synchronization:** the DOM transform and the canvas must update in the same frame, or edges will visibly detach from nodes. This is tested in milestone 1.
- **Device loss:** rebuild GPU resources from core state, or fall back to `dom`.

Known gap: GPU edges have no DOM elements, so app CSS or tests that target `.react-flow__edge` won't see them. The `edgeRenderer: 'svg'` option restores them. Keyboard and screen-reader access to edges uses focusable proxy elements.

### 6.2 Interaction

Pan and zoom currently come from d3-zoom and d3-drag. The Blood version has to match wheel scaling, pinch, double-click zoom, extents, thresholds, auto-pan, snapping, multi-select, subflows and `expandParent`. This is where most subtle bugs are likely, so it gets recorded-event tests (section 7).

### 6.3 Auto layout

| Algorithm | Use | Method |
|---|---|---|
| `layered` | Workflows and dependency graphs; the main one | Cycle removal, network-simplex ranking, crossing reduction, Brandes-Köpf placement |
| `tree` | Hierarchies | Linear-time tidy tree |
| `force` | Networks | Barnes-Hut, with a fixed seed |
| `pack` | Disconnected parts | Rectangle packing |

What should make it better than wiring up dagre:

- uses real measured node sizes, handle positions and edge labels
- supports nested groups and edges that cross group borders
- routes orthogonal edges around nodes
- **stays stable:** adding one node should not rearrange the graph, and nodes can be pinned
- animates to the new positions
- runs in a Web Worker with its own wasm instance, so large layouts don't block the page. Blood wasm has one thread

Blood's `mermaid` package already has a layered layout, but it is capped at 1,500 nodes and 3,000 dummy nodes and is tied to diagram parsing. I'll use it as a reference, not a dependency. Blood's `graph` package may supply basic algorithms.

## 7. Correctness against React Flow

React Flow 13.1.0 is pinned as the reference. Each layer catches a different kind of error:

1. **Geometry:** run random inputs through `@xyflow/system` and Blood, and compare paths, bounds, intersections, viewport fitting and changes. Target exact `f64` equality; any tolerance is listed with its reason.
2. **Unit tests:** port the 34 upstream tests.
3. **Browser tests:** run the upstream Playwright React suite against our package through an import alias. It must pass in `dom` mode. Tests that can't apply in `webgpu` mode are listed by name.
4. **Recorded interactions:** replay the same pointer and key sequences in both libraries. Compare callback order, callback data and the final `toObject()`.
5. **Types:** compile the upstream examples against our type definitions.
6. **Images:** compare screenshots of the two renderers with React Flow.
7. **Blood property tests:** for example, undoing a change restores the state, and the spatial index matches a brute-force search.

Layout has no single right answer, so it is checked for validity (no overlaps, children inside parents, deterministic output) and scored against dagre 3.1.5 and elkjs 0.12.2 on crossings, edge length, bends, area, stability and time.

**First release scope:** all `<ReactFlow>` props, the public hooks and utilities, Handle, Background, Controls, MiniMap, NodeResizer, NodeToolbar and EdgeToolbar. The Svelte and Vue packages are out of scope.

## 8. Performance against React Flow

**Sizes:** 100, 1,000, 10,000 and 100,000 nodes, with about 1.5 edges per node.

**Scenarios:** first render, pan, zoom, drag one node, drag 100 selected nodes, box select, connect, update one node's data, replace all nodes, and layout.

**Measures:** frame time (median, p95, p99), input delay, dropped frames, script time, memory, and compressed download size.

Rules that keep it fair:

- production builds, the same React version, memoized custom nodes
- React Flow is tested with `onlyRenderVisibleElements` both off and on, and compared at its better result
- simple and heavy custom nodes, controlled and uncontrolled
- alternating run order, with raw results saved
- hardware GPU only; SwiftShader results never count as performance data
- cases where we lose are published too

Targets, which are goals and not predictions:

| Case | Target |
|---|---|
| 100 nodes | no slower than React Flow in any scenario |
| 10,000 nodes, pan and zoom | p95 frame at or below 8.3 ms |
| 100,000 nodes, pan and zoom, zoomed out | p95 frame at or below 16.7 ms |
| 10,000 nodes, drag one, uncontrolled | p95 frame at or below 8.3 ms |
| Layered layout, 1,000 nodes | faster than dagre, with no more crossings |
| Download size | no larger than React Flow plus dagre |

With many heavy custom nodes on screen, the browser's own DOM work dominates and we may gain little. The benchmarks will show that case separately.

## 9. Milestones

Each one ends with a check that must pass.

| # | Work | Done when |
|---|---|---|
| 0 | JS tooling, workspace, reference React Flow build, benchmark and conformance runners | React Flow passes its own suite here, and its baseline numbers are saved |
| 1 | **Risk test:** 10,000 nodes, GPU bezier edges, React custom nodes in portals, pan and drag | Edges stay attached to nodes, and pan and drag clearly beat the baseline. Otherwise, revisit section 3 |
| 2 | Core state, changes, geometry, spatial index | Geometry comparison and ported unit tests pass |
| 3 | Pan, zoom, drag, connect, select, resize, keyboard | Recorded interactions match |
| 4 | React package and `dom` renderer | Upstream Playwright React suite passes |
| 5 | Complete `webgpu` renderer: all edge types, markers, minimap, accessibility, device loss | Image tests pass, and performance targets are met or the misses explained |
| 6 | Auto layout | Validity tests pass, and scores against dagre and ELK are published |
| 7 | Plain JS API, custom element, docs, examples, packaging | A demo runs with no React installed |

Layout (6) depends only on the core state from 2, so it can run in parallel with 3 to 5.

## 10. Risks

| Risk | Response |
|---|---|
| Blood is pre-alpha, changes often, and warns against production use | Pin 0.0.25. Upgrade on purpose, with the full suite. Keep the core free of capabilities and unusual features |
| DOM and canvas drift apart by a frame | Tested in milestone 1, before most of the work |
| Small behavior differences in pan, zoom and drag | Recorded-event comparison, not manual checking |
| A wasm trap leaves state half-updated | Discard the instance and rebuild from the JS data |
| WebGPU missing or on a blocklist | `dom` renderer |
| React Flow keeps changing | Stay on 13.1.0 until parity, then update deliberately |
| Licensing and naming | React Flow is MIT: keep its notice for ported code, and don't use its name as our brand |

## 11. Decisions made

1. The library is React Flow.
2. Node and pnpm are installed inside this project.
3. Benchmarks may open a Chromium window on the desktop.

## 12. Progress

### Milestone 0: done

React Flow at `69efc8e` passes its own suites here: 184 Chromium browser tests (2 more are skipped upstream) and 43 unit tests.

### Milestone 1: passed

- **Edges stay attached.** Over about 130 displayed frames of panning and zooming, the largest gap between a DOM node and its GPU edge was 0.5 px, the same as React Flow. Run `node bench/sync.mjs`.
- **It is faster.** Main-thread milliseconds per frame, against React Flow's better setting (`onlyRenderVisibleElements` on, except at 100 nodes, where the lower of the two is shown):

| Nodes | Zoom | Pan | Zoom | Drag | Load |
|---|---|---|---|---|---|
| 100 | 1 | 1.7 vs 2.0 | 1.0 vs 1.2 | 2.0 vs 2.9 | 128 ms vs 92 ms (slower) |
| 1,000 | 1 | 1.7 vs 2.7 | 1.5 vs 1.9 | 2.1 vs 3.5 | 127 ms vs 189 ms |
| 10,000 | 1 | 1.6 vs 4.5 | 1.5 vs 2.9 | 2.0 vs 7.7 | 135 ms vs 1,172 ms |
| 10,000 | 0.2 | 12.8 vs 14.8 | 14.3 vs 23.3 | 12.1 vs 17.7 | 274 ms vs 1,876 ms |
| 100,000 | 1 | 1.7 | 1.6 | 4.3 | 236 ms |

The 10,000-node row at zoom 1 is the mean of 2 runs; the others are single runs. Our build has far fewer features so far, so these numbers must be repeated at milestone 5. GPU time is not measured. The display is 60 Hz, so the 8.3 ms frame target can't be confirmed by frame timing here.

### Milestone 2: mostly done

- **Geometry:** bezier, straight and smooth-step paths, fit-view and nodes-in-rectangle match `@xyflow/system` 1.0.2 exactly on random inputs. Run `node conformance/geometry.mjs`.
- **Interaction:** 71 recorded mouse, key and touch sequences are played into both libraries. The reports and the final nodes, edges, viewport and stacking are equal. They cover dragging (single, selection, groups, extents, snapping, origins, parent growth, handles, thresholds, auto-pan, touch), selection, connections, deletion, panning and zooming. Run `node conformance/interact.mjs`, or add `--gpu` for a visible window with WebGPU edges.
- **Without React:** `node conformance/vanilla.mjs`.
- **Without WebGPU:** edges are drawn as SVG. The headless runs above use this path.
- **Left:** connection lookup, a spatial index, edge reconnection, custom edge components, markers, resizing, and the ported unit tests.

Main-thread milliseconds per frame, ours against React Flow's better setting:

| Nodes | Zoom | Pan | Zoom | Drag | Load | Runs |
|---|---|---|---|---|---|---|
| 100 | 1 | 1.9 vs 2.2 | 1.5 vs 1.2 (slower) | 2.4 vs 2.8 | 84 ms vs 101 ms | 3 |
| 1,000 | 1 | 1.8 vs 2.5 | 1.7 vs 2.3 | 2.1 vs 3.4 | 101 ms vs 193 ms | 2 |
| 10,000 | 1 | 1.9 vs 4.8 | 1.7 vs 3.4 | 2.6 vs 7.8 | 132 ms vs 1,148 ms | 2 |
| 10,000 | 0.2 | 11.3 vs 13.4 | 12.9 vs 18.2 | 14.3 vs 18.2 | 264 ms vs 1,312 ms | 1 |

The zoom 1 rows for 1,000 and 10,000 nodes were measured before edges of selected nodes moved to SVG; a single run afterwards gave 2.9 vs 5.9 for dragging at 10,000. Load ends when nodes appear; our edges follow once the GPU has started.

Deliberate differences from React Flow:

- Nodes with a given width and height don't report a `dimensions` change on load.
- When a parent grows on load, its child moves with it instead of staying outside.
- During such a drag, `onNodeDrag` reports the position the node really gets.
- Pointer events keep fractions of a pixel, which mouse events drop.
- A handle is found under the pointer even when the pointer is over an icon inside it.

Known weak spots:

- At zoom 0.2, zooming and dragging still drop frames (p95 33 ms, against 50 and 33 ms) because about 2,000 DOM nodes are on screen. GPU boxes for tiny nodes should fix this.
- Raised edges are SVG. Selecting thousands of nodes while zoomed far out puts every visible edge in SVG.

### Many kinds of diagram: done

- **17 kinds compared with React Flow** (`conformance/diagrams.mjs`): trees, nested groups, lanes, tables, dense graphs and more, over 136 steps and 9,776 values. All equal.
- **Very detailed nodes** (`conformance/detailed.mjs`): forms, lists, drag handles and sections that open. All equal.
- **Added on the way:** arrowheads on the GPU, clickable label boxes, a controlled viewport, `ViewportPortal`, and `useViewport` with a selector.
- **Diagrams of up to 500 nodes stay mounted,** and the browser skips painting nodes that are off screen. Larger ones unmount them.
- **Faster than React Flow's better setting in every row at 1,000 nodes and above;** the tables are in the README. Slower: zooming 200 very detailed nodes with only visible ones mounted, and opening 100 nodes.
- **One deliberate difference:** an edge can be clicked across its full width. In Chromium, React Flow's clickable strip is lopsided.

### Blood's own UI framework: working

`native/` is a widget for `ui`, and `examples/native` is an all-Blood app hosted by `ui.web`. It pans, zooms, drags (selections, children, extents, parent growth, auto-pan), box-selects, connects, deletes and nudges. Edges are bezier, straight, step or smooth, and can be animated.

- **One input handler.** The pane takes all events and asks `bf` what was hit, so nodes need no handlers of their own. Controls inside a node still get their clicks first.
- **The canvas owns the graph.** Unlike under React it applies drags and selection itself and returns an `Outcome`; the app applies connections and deletions.
- **Node sizes are given, not measured,** because `ui` lays out after `draw`.
- **Below zoom 0.3** (`detail_zoom`) nodes are plain rectangles.
- **Checked** by 12 headless tests in Blood and `conformance/native.mjs`, which uses a real mouse in Chromium. It has not been run in a native window.
- **Speed at 10,000 nodes** (hardware WebGPU, one run): panning and dragging never took longer than 17 ms between frames, which is the display's 60 Hz. Zooming in and out across zoom 0.3 dropped frames (longest 67 ms). Most of that time is `ui.web` copying WebGPU layers through a 2D canvas. The test needs Chromium's slow software 2D canvas on this machine, so these are upper bounds and not comparable with the React numbers above.

Limits of the `ui.web` host in Blood 0.0.25, not of the widget:

- It reports no modifier keys with the pointer, so Shift-drag and Ctrl-click only work in native windows. `select_on_drag` is the alternative.
- It forwards Escape and printable keys, but not Delete, Backspace or arrows. The example binds X to delete.
- It ignores the wheel while Ctrl or Cmd is held, so trackpad pinch doesn't zoom.
- It follows one pointer, so there is no two-finger zoom on touch screens.
