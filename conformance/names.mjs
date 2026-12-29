// Whether everything that React Flow exports has the same name here: functions, components and types, and the fields of the
// types that people fill in or read. Usage: node conformance/names.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ts = createRequire(import.meta.url)('typescript');

// Zustand's stores hold these for React Flow's own components.
const INTERNAL = { ReactFlowState: ['fitViewQueued', 'fitViewResolver', 'onError', 'onViewportChangeStart', 'onViewportChangeEnd', 'onSelectionChangeHandlers', 'onNodesChangeMiddlewareMap', 'onEdgesChangeMiddlewareMap'] };
const bench = fileURLToPath(new URL('../bench/src/', import.meta.url));
const texts = { [`${bench}names-rf.ts`]: "export * from '@xyflow/react';", [`${bench}names-bf.ts`]: "export * from '@blood-flow/react';" };
const options = { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX, skipLibCheck: true, strict: true, noEmit: true, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'] };
const host = ts.createCompilerHost(options);
const { fileExists, readFile, getSourceFile } = host;
host.fileExists = (f) => f in texts || fileExists(f);
host.readFile = (f) => texts[f] ?? readFile(f);
host.getSourceFile = (f, v, ...rest) => (f in texts ? ts.createSourceFile(f, texts[f], v) : getSourceFile(f, v, ...rest));
const program = ts.createProgram(Object.keys(texts), options, host);
const checker = program.getTypeChecker();
const real = (s) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s);
const [theirs, ours] = Object.keys(texts).map((f) => new Map(checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(f).statements[0].moduleSpecifier)).map((s) => [s.name, real(s)])));
const isValue = (s) => !!(s.flags & ts.SymbolFlags.Value);
let missing = [...theirs].filter(([name, s]) => !ours.has(name) || (isValue(s) && !isValue(ours.get(name)))).map(([name]) => name);
const fields = (all, name) => checker.getDeclaredTypeOfSymbol(all.get(name)).getProperties().map((p) => p.name);
// The minimap here takes no other attributes of a `div`.
const DIV = new Set(fields(ours, 'NodeToolbarProps'));
for (const name of ['ReactFlowProps', 'ReactFlowState', 'ReactFlowInstance', 'Node', 'Edge', 'NodeProps', 'EdgeProps', 'HandleProps', 'MiniMapProps', 'BackgroundProps', 'NodeToolbarProps', 'EdgeToolbarProps', 'NodeResizerProps', 'ConnectionLineComponentProps']) {
  if (!ours.has(name)) { missing.push(name); continue; }
  const have = new Set(fields(ours, name));
  missing = missing.concat(fields(theirs, name).filter((f) => !have.has(f) && !(name === 'MiniMapProps' && DIV.has(f)) && !INTERNAL[name]?.includes(f)).map((f) => `${name}.${f}`));
}
if (theirs.size < 100) missing.push('(React Flow could not be read)');
console.log(missing.length ? `missing: ${missing.join(', ')}` : `all ${theirs.size} names are here`);
process.exit(missing.length ? 1 : 0);
