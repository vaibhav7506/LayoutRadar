import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

await build({
  root,
  configFile: false,
  plugins: [react()],
  build: {
    outDir: dist,
    emptyOutDir: true,
    rollupOptions: { input: resolve(root, 'sidepanel.html') },
  },
});

for (const entry of [
  { name: 'background', file: 'src/background/index.ts', format: 'es' },
  { name: 'content', file: 'src/content/index.ts', format: 'iife' },
]) {
  await build({
    root,
    configFile: false,
    publicDir: false,
    build: {
      outDir: resolve(dist, 'assets'),
      emptyOutDir: false,
      lib: {
        entry: resolve(root, entry.file),
        name: `LayoutRadar${entry.name}`,
        formats: [entry.format],
        fileName: () => `${entry.name}.js`,
      },
      minify: true,
    },
  });
}

await mkdir(dist, { recursive: true });
await cp(resolve(root, 'manifest.json'), resolve(dist, 'manifest.json'));

const htmlPath = resolve(dist, 'sidepanel.html');
const html = await readFile(htmlPath, 'utf8');
await writeFile(htmlPath, html.replaceAll(' crossorigin', ''));
