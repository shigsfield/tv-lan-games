import { build } from 'esbuild';

await build({
  entryPoints: ['src/server/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  minify: true,
  define: { 'import.meta.url': '""' },
  outfile: 'dist/server.cjs',
  external: ['vite', 'bufferutil', 'utf-8-validate'],
  logLevel: 'info',
});
