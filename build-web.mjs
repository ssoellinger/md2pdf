// Bundles the converter for the browser (WebView2 host), replacing Node built-ins with shims.
import { build } from 'esbuild';
import path from 'path';

const shim = (n) => path.resolve('web/shims/' + n + '.ts');
await build({
  entryPoints: ['web/renderer.ts'],
  outfile: 'dist-web/renderer.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'chrome120',
  minify: true,
  alias: { fs: shim('fs'), path: shim('path'), os: shim('os') },
  define: { 'process.platform': '"win32"', 'process.env.NODE_ENV': '"production"' },
  external: ['electron'],
  logLevel: 'info',
});
