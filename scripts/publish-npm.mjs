// What scripts/publish-npm.sh runs. The packages in packages/ hold TypeScript; npm gets JavaScript, types and the core.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'dist/npm');
const ORG = 'grunewaldlabs', CORE = `@${ORG}/blood-flow-core`, REACT = `@${ORG}/blood-flow`;
const REPO = 'https://github.com/cgrunewald/blood-flow';
const args = process.argv.slice(2), publish = args.includes('--publish');
const version = args.find((a) => !a.startsWith('--'));
const stop = (why) => { console.error(`\nStopped: ${why}`); process.exit(1); };
const run = (cmd, a, options = {}) => execFileSync(cmd, a, { cwd: root, stdio: 'inherit', ...options });
const read = (cmd, a, options = {}) => { const r = spawnSync(cmd, a, { cwd: root, encoding: 'utf8', ...options }); return { ok: r.status === 0, text: (r.stdout ?? '').trim(), error: (r.stderr ?? '').trim() }; };
const step = (text) => console.log(`\n── ${text}`);

if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version ?? '')) stop('say which version, such as: scripts/publish-npm.sh 0.1.0 [--publish]');
const odd = args.filter((a) => a !== version && a !== '--publish');
if (odd.length) stop(`I don't know ${odd.join(' ')}`);
/** npm quits when it finds no browser to open. With this it shows the link, for the login and for confirming a publish, and waits. */
const NO_BROWSER = '--browser=false';
/** A version such as 0.2.0-beta.1 must not become what `npm install` picks. */
const channel = version.includes('-') ? 'next' : 'latest';

if (publish) {
  step('Checking the repository and npm');
  if (read('git', ['status', '--porcelain']).text) stop('there are changes that are not committed. What is on npm should be in the history.');
  run('git', ['fetch', '--quiet', 'origin', 'main']);
  if (!read('git', ['merge-base', '--is-ancestor', 'HEAD', 'origin/main']).ok) stop('this commit is not on origin/main yet. Push it first.');
  if (!read('npm', ['whoami']).ok) {
    console.log('Open the link below in any browser, on any device. This goes on by itself once you have logged in.');
    try { run('npm', ['login', NO_BROWSER]); } catch { stop('the npm login did not finish. Run the same command again for a new link.'); }
  }
  const who = read('npm', ['whoami']).text;
  const members = read('npm', ['org', 'ls', ORG, who, '--json']);
  if (!members.ok || !members.text.includes(`"${who}"`)) stop(`${who} is not in the npm organisation ${ORG}, or npm wouldn't say. ${members.error}`);
  console.log(`Logged in as ${who}, a member of ${ORG}`);
}

step('Building');
rmSync(out, { recursive: true, force: true });
run('sh', ['scripts/build-wasm.sh']);
run('pnpm', ['typecheck']);
const packages = [
  { name: CORE, from: 'packages/core', description: 'Node diagrams with a WebAssembly core and edges drawn on the GPU, for any framework or none',
    files: ['style.css', 'theme.css', 'core.wasm'], extra: {} },
  { name: REACT, from: 'packages/react', description: 'Node diagrams for React, with the API of React Flow, a WebAssembly core and edges drawn on the GPU',
    files: [], extra: { dependencies: { [CORE]: version }, peerDependencies: JSON.parse(readFileSync(join(root, 'packages/react/package.json'))).peerDependencies } },
];
for (const p of packages) {
  p.dir = join(out, p.from.split('/')[1]);
  mkdirSync(p.dir, { recursive: true });
  // The core finds ../core.wasm from its own file, so the JavaScript has to sit one folder down, as the source does.
  writeFileSync(join(p.dir, 'tsconfig.json'), JSON.stringify({ extends: join(root, 'tsconfig.json'), compilerOptions: { noEmit: false, declaration: true, rootDir: join(root, p.from, 'src'), outDir: join(p.dir, 'lib'), types: [join(root, 'node_modules/@webgpu/types')],
    ...(p.name === REACT && { paths: { [CORE]: [join(out, 'core/lib/index.d.ts')] } }) }, include: [join(root, p.from, 'src')] }));
  run('pnpm', ['exec', 'tsc', '-p', join(p.dir, 'tsconfig.json')]);
  rmSync(join(p.dir, 'tsconfig.json'));
  // Node and browsers want whole file names in imports.
  for (const file of readdirSync(join(p.dir, 'lib'))) {
    const path = join(p.dir, 'lib', file);
    writeFileSync(path, readFileSync(path, 'utf8').replace(/((?:from|import)\s*\(?\s*['"])(\.\.?\/[^'"]+?)(['"])/g, (all, a, to, b) => (/\.(js|css|wasm)$/.test(to) ? all : `${a}${to}.js${b}`)));
  }
  for (const f of p.files) cpSync(join(root, p.from, f), join(p.dir, f));
  if (p.name === REACT) for (const f of ['style.css', 'theme.css']) cpSync(join(root, 'packages/core', f), join(p.dir, f));
  cpSync(join(root, 'LICENSE'), join(p.dir, 'LICENSE'));
  const exported = { '.': { types: './lib/index.d.ts', default: './lib/index.js' }, './style.css': './style.css', './theme.css': './theme.css', ...(p.name === CORE && { './core.wasm': './core.wasm' }), './package.json': './package.json' };
  writeFileSync(join(p.dir, 'package.json'), `${JSON.stringify({ name: p.name, version, description: p.description, license: 'MIT', type: 'module', exports: exported, types: './lib/index.d.ts', ...p.extra,
    keywords: ['diagram', 'graph', 'node-based', 'flow', 'react-flow', 'webassembly', 'webgpu', ...(p.name === REACT ? ['react'] : [])],
    homepage: 'https://cgrunewald.github.io/blood-flow/', bugs: `${REPO}/issues`, repository: { type: 'git', url: `git+${REPO}.git`, directory: p.from }, publishConfig: { access: 'public' } }, null, 2)}\n`);
  const example = p.name === REACT
    ? `import { BloodFlow, useNodesState } from '${REACT}';\nimport '${REACT}/style.css';\n\nconst start = [\n  { id: 'a', position: { x: 0, y: 0 }, data: { label: 'Order received' } },\n  { id: 'b', position: { x: 0, y: 120 }, data: { label: 'Pack' } },\n];\nconst edges = [{ id: 'ab', source: 'a', target: 'b' }];\n\nexport function Diagram() {\n  const [nodes, , onNodesChange] = useNodesState(start);\n  return (\n    <div style={{ height: 500 }}>\n      <BloodFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} fitView />\n    </div>\n  );\n}`
    : `import { layout } from '${CORE}';\n\nconst { nodes } = await layout(\n  [{ id: 'a', position: { x: 0, y: 0 }, data: {} }, { id: 'b', position: { x: 0, y: 0 }, data: {} }],\n  [{ id: 'ab', source: 'a', target: 'b' }],\n);`;
  writeFileSync(join(p.dir, 'README.md'), `# ${p.name}\n\n${p.description}.\n\n**This is early work and will change.**\n\n\`\`\`sh\nnpm install ${p.name}\n\`\`\`\n\n\`\`\`${p.name === REACT ? 'tsx' : 'js'}\n${example}\n\`\`\`\n\n${p.name === REACT ? `Without React, use \`${CORE}\`.` : `For React, use \`${REACT}\`.`} [Demos](https://cgrunewald.github.io/blood-flow/) · [Documentation](${REPO}#readme) · MIT licence\n`);
  const [{ filename, integrity, size, files }] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', out], { cwd: p.dir, stdio: ['ignore', 'pipe', 'inherit'] }));
  Object.assign(p, { tarball: join(out, filename), integrity });
  console.log(`${p.name}@${version}: ${files.length} files, ${Math.round(size / 1024)} kB packed`);
}

step('Trying them in a new app');
const app = mkdtempSync(join(tmpdir(), 'blood-flow-npm-'));
try {
  const put = (name, text) => writeFileSync(join(app, name), text);
  const versions = JSON.parse(readFileSync(join(root, 'examples/gallery/package.json')));
  put('package.json', JSON.stringify({ private: true, type: 'module', dependencies: { [CORE]: `file:${packages[0].tarball}`, [REACT]: `file:${packages[1].tarball}`, react: versions.dependencies.react, 'react-dom': versions.dependencies['react-dom'] },
    devDependencies: { vite: versions.devDependencies.vite, typescript: '6.0.3', '@types/react': '^19.0.0', '@types/react-dom': '^19.0.0' } }));
  put('index.html', '<!doctype html><link rel="icon" href="data:,"><div id="root" style="height:500px"></div><script type="module" src="/app.tsx"></script>');
  put('app.tsx', `import { BloodFlow } from '${REACT}';\nimport '${REACT}/style.css';\nimport { createRoot } from 'react-dom/client';\nconst nodes = [{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } }, { id: 'b', position: { x: 0, y: 120 }, data: { label: 'B' } }];\nconst edges = [{ id: 'ab', source: 'a', target: 'b' }];\ncreateRoot(document.getElementById('root')!).render(<BloodFlow nodes={nodes} edges={edges} fitView webgpu={false} />);\n`);
  put('tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', jsx: 'react-jsx', strict: true, noEmit: true, types: [], lib: ['ES2023', 'DOM', 'DOM.Iterable'] }, include: ['app.tsx', 'css.d.ts'] }));
  put('css.d.ts', "declare module '*.css';\n");
  put('node.mjs', `import { layout } from '${CORE}';\nimport * as all from '${REACT}';\nconst { nodes } = await layout([{ id: 'a', position: { x: 0, y: 0 }, data: {} }, { id: 'b', position: { x: 0, y: 0 }, data: {} }], [{ id: 'ab', source: 'a', target: 'b' }]);\nif (nodes[0].position.y === nodes[1].position.y && nodes[0].position.x === nodes[1].position.x) throw new Error('the layout did nothing');\nif (!all.BloodFlow) throw new Error('no BloodFlow');\n`);
  const here = { cwd: app };
  run('npm', ['install', '--silent', '--no-audit', '--no-fund'], here);
  run('node', ['node.mjs'], here); console.log('Node: loads and arranges');
  run('npx', ['tsc'], here); console.log('TypeScript: types are right');
  run('npx', ['vite', 'build', '--logLevel', 'warn', '--target', 'esnext'], here);
  // Both of Vite's ways to serve a package move the code around, and the core has to be found in each.
  const { chromium } = await import(new URL('../bench/node_modules/playwright-core/index.mjs', import.meta.url));
  const { createServer, preview } = await import(join(app, 'node_modules/vite/dist/node/index.js'));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
  try {
    for (const [name, start] of [['built app', () => preview({ root: app, logLevel: 'error', preview: { port: 0 } })], ['development server', async () => (await createServer({ root: app, logLevel: 'error', server: { port: 0 } })).listen()]]) {
      const server = await start(), page = await browser.newPage(), errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(server.resolvedUrls.local[0]);
      try { await page.waitForFunction(() => document.querySelectorAll('.react-flow__node').length === 2 && document.querySelector('.react-flow__edge-path')?.getTotalLength() > 10, null, { timeout: 15_000 }); }
      catch { throw new Error(`the diagram didn't show in the ${name}. ${errors.join('\n')}`); }
      if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`);
      console.log(`Vite, ${name}: two nodes and their edge are drawn`);
      await page.close(); await server.close();
    }
  } finally { await browser.close(); }
} catch (e) { stop(e.message); } finally { rmSync(app, { recursive: true, force: true }); }

if (!publish) {
  console.log(`\nReady in dist/npm. Nothing was published. To do that: scripts/publish-npm.sh ${version} --publish`);
  process.exit(0);
}
step(`Publishing ${version} as ${channel}`);
// The core goes first, because the React package needs it. After a failure in between, run the same command again.
for (const p of packages) {
  const there = read('npm', ['view', `${p.name}@${version}`, 'dist.integrity']);
  if (there.text === p.integrity) { console.log(`${p.name}@${version} is there already`); continue; }
  if (there.text) stop(`${p.name}@${version} is on npm with other contents. A version can't be replaced, so choose a new one.`);
  if (!there.ok && !there.error.includes('E404')) stop(`npm can't be asked about ${p.name}: ${there.error}`);
  try { run('npm', ['publish', p.tarball, '--access', 'public', '--tag', channel, NO_BROWSER]); }
  catch { stop(`npm did not take ${p.name}@${version}; its reason is above. The same command again goes on from here.`); }
}
console.log(`\nPublished: https://www.npmjs.com/package/${REACT}\nTo mark the commit: git tag v${version} && git push origin v${version}`);
