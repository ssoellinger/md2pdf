// Builds the small WebView2/.NET Framework app: bundles the renderer, packs the
// runtime assets into win/obj/assets.zip and publishes a single exe to release-win/.
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });
run('node build-web.mjs');

const stage = path.resolve('win/obj/assets');
fs.rmSync(stage, { recursive: true, force: true });
const copy = (from, to) => fs.cpSync(from, path.join(stage, to), { recursive: true });
copy('dist-web/renderer.js', 'renderer.js');
copy('web/render.html', 'render.html');
copy('ui', 'ui');
copy('template', 'template');
for (const f of ['markdown.css', 'markdown-pdf.css', 'tomorrow.css']) { copy('styles/' + f, 'styles/' + f); }
copy('styles/katex/katex.min.css', 'styles/katex/katex.min.css');
// Chromium picks woff2 first; the woff/ttf fallbacks are not needed.
for (const f of fs.readdirSync('styles/katex/fonts').filter((f) => f.endsWith('.woff2'))) {
  copy('styles/katex/fonts/' + f, 'styles/katex/fonts/' + f);
}
copy('node_modules/mermaid/dist/mermaid.min.js', 'node_modules/mermaid/dist/mermaid.min.js');

const zip = path.resolve('win/obj/assets.zip');
fs.rmSync(zip, { force: true });
run(`powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${stage}', '${zip}', 'Optimal', $false)"`);

fs.rmSync('release-win', { recursive: true, force: true });
run('dotnet publish win/MarkdownZuPDF.csproj -c Release -o release-win --nologo -v minimal');
for (const f of fs.readdirSync('release-win')) {
  if (f !== 'MarkdownZuPDF.exe') { fs.rmSync(path.join('release-win', f), { recursive: true, force: true }); }
}
const size = fs.statSync('release-win/MarkdownZuPDF.exe').size;
console.log(`\nrelease-win/MarkdownZuPDF.exe  ${(size / 1024 / 1024).toFixed(2)} MB`);
