import { defineConfig } from 'vite';
export default defineConfig({ esbuild: undefined, build: { target: 'esnext', assetsInlineLimit: 0 }, assetsInclude: ['**/*.wasm'] });
