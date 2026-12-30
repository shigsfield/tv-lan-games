import { build } from 'esbuild';

await build({
  entryPoints: ['src/server/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: 'dist/server.cjs',
  external: ['vite', 'bufferutil', 'utf-8-validate'],
  define: { 'import.meta.url': '""' },
  logLevel: 'info',
});
