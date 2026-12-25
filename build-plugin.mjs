// Builds the generated part of the Claude Code plugin: lib/engine.cjs (readable, not minified)
// and assets/ (styles, template, mermaid). The output is committed, because plugins are
// installed straight from the repository.
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const root = 'plugins/markdown-to-pdf';
const lib = path.join(root, 'lib');
const assets = path.join(root, 'assets');
for (const d of [lib, assets]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }

await build({
  entryPoints: ['plugin-src/engine.ts'],
  outfile: path.join(lib, 'engine.cjs'),
  bundle: true, platform: 'node', target: 'node18', format: 'cjs',
  // One KaTeX copy: otherwise import and require() pull in both the .mjs and the .js build.
  alias: { katex: path.resolve('node_modules/katex/dist/katex.js') },
  minify: false, legalComments: 'inline', logLevel: 'info',
});

fs.cpSync('styles', path.join(assets, 'styles'), {
  recursive: true,
  filter: (f) => !/\.(ttf|woff)$/.test(f), // Chromium only needs woff2
});
fs.cpSync('template', path.join(assets, 'template'), { recursive: true });
fs.copyFileSync('node_modules/mermaid/dist/mermaid.min.js', path.join(assets, 'mermaid.min.js'));

// License: this project's (vscode-markdown-pdf, MIT) and those of the bundled packages.
fs.copyFileSync('LICENSE.txt', path.join(root, 'LICENSE'));
const packages = ['@vscode/markdown-it-katex', 'highlight.js', 'js-yaml', 'katex', 'markdown-it', 'markdown-it-container',
  'markdown-it-emoji', 'markdown-it-footnote', 'markdown-it-plantuml', 'mermaid', 'plantuml-encoder'];
fs.writeFileSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'), packages.map((p) => {
  const dir = path.join('node_modules', p);
  const { version } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  return `${'='.repeat(70)}\n${p} ${version}\n${'='.repeat(70)}\n\n${fs.readFileSync(path.join(dir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim()}\n`;
}).join('\n'));
