import { preview } from 'vite';
/** Serves the built bench pages. */
export async function serve(root) {
  const server = await preview({ root, preview: { port: 4198, strictPort: false } });
  return { url: server.resolvedUrls.local[0].replace(/\/$/, ''), close: () => server.close() };
}
