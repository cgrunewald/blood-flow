// Whether everything that React Flow exports has the same name here: functions, components and types, with what their
// parameters and objects can hold. Usage: node conformance/names.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ts = createRequire(import.meta.url)('typescript');

// The props of components that React Flow itself doesn't export.
const INTERNAL = ['NodeWrapperProps', 'EdgeWrapperProps', 'FitViewParams'];
const bench = fileURLToPath(new URL('../bench/src/', import.meta.url));
const texts = { [`${bench}names-rf.ts`]: "export * from '@xyflow/react';", [`${bench}names-bf.ts`]: "export * from '@grunewaldlabs/blood-flow';" };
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
const simple = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter;
/** The names of what an object of this type can have. */
const fields = (type) => {
  const t = checker.getNonNullableType(type);
  return new Set((t.isUnion() ? t.types : [t]).filter((x) => !(x.flags & simple) && !checker.isArrayType(x) && !checker.isTupleType(x)).flatMap((x) => x.getProperties().filter((p) => !(ts.getDeclarationModifierFlagsFromSymbol(p) & ts.ModifierFlags.NonPublicAccessibilityModifier)).map((p) => p.name)));
};
const place = program.getSourceFile(Object.keys(texts)[0]);
const typeOf = (s) => checker.getTypeOfSymbolAtLocation(s, place);
const compare = (what, want, got) => {
  const have = fields(got);
  // React adds these to every component, and D3 its own way to listen to an event of its.
  for (const name of fields(want)) if (!have.has(name) && !['key', 'ref'].includes(name) && !(what === 'ResizeDragEvent' && name === 'on')) missing.push(`${what}.${name}`);
};
for (const [name, their] of theirs) {
  const our = ours.get(name);
  if (!our) continue;
  if (their.flags & ts.SymbolFlags.Type && !INTERNAL.includes(name)) compare(name, checker.getDeclaredTypeOfSymbol(their), checker.getDeclaredTypeOfSymbol(our));
  if (!isValue(their)) continue;
  const [a, b] = [typeOf(their), typeOf(our)].map((t) => t.getCallSignatures().at(-1));
  if (!a) continue;
  if (!b || b.parameters.length < a.parameters.length) { missing.push(`${name}()`); continue; }
  a.parameters.forEach((p, i) => compare(`${name}(${p.name})`, typeOf(p), typeOf(b.parameters[i])));
}
if (theirs.size < 100) missing.push('(React Flow could not be read)');
console.log(missing.length ? `missing: ${missing.join(', ')}` : `all ${theirs.size} names are here`);
process.exit(missing.length ? 1 : 0);
