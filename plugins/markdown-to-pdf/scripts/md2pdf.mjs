#!/usr/bin/env node
// Converts Markdown files to PDF with an installed Chrome, Edge or Chromium.
// No npm packages needed: the browser is controlled over a private pipe (Chrome DevTools Protocol).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { render, PAPER } = createRequire(import.meta.url)(path.join(ROOT, 'lib', 'engine.cjs'));

const HELP = `Usage: node md2pdf.mjs [options] <file.md> [more.md ...]

Options:
  -o, --output <file.pdf>   Output file (only with a single input file)
  --output-dir <dir>        Output folder (default: next to the Markdown file)
  --format <size>           ${Object.keys(PAPER).join(', ')} (default: A4)
  --landscape               Landscape instead of portrait
  --no-header-footer        No file name, date and page numbers
  --plantuml-server <url>   Render PlantUML with this server (default: off, shown as source)
  --browser <path>          Browser to use (default: installed Chrome, Edge or Chromium)
  -h, --help                Show this help

An existing PDF with the same name is overwritten.`;

function parseArgs(argv) {
  const o = { files: [], output: '', outputDir: '', format: 'A4', landscape: false, headerFooter: true,
    plantumlServer: '', browser: '', help: false };
  const args = [...argv];
  const value = (name) => {
    const v = args.shift();
    if (!v || v.startsWith('-')) { throw new Error(`${name} needs a value`); }
    return v;
  };
  while (args.length) {
    const a = args.shift();
    switch (a) {
      case '-h': case '--help': o.help = true; break;
      case '-o': case '--output': o.output = value(a); break;
      case '--output-dir': o.outputDir = value(a); break;
      case '--format': {
        const v = value(a);
        const known = Object.keys(PAPER).find((k) => k.toLowerCase() === v.toLowerCase());
        if (!known) { throw new Error(`Unknown format "${v}". Use ${Object.keys(PAPER).join(', ')}`); }
        o.format = known;
        break;
      }
      case '--landscape': o.landscape = true; break;
      case '--no-header-footer': o.headerFooter = false; break;
      case '--plantuml-server': {
        o.plantumlServer = value(a).replace(/\/+$/, '');
        if (!/^https?:\/\//i.test(o.plantumlServer)) { throw new Error('--plantuml-server needs an http(s) address'); }
        break;
      }
      case '--browser': o.browser = value(a); break;
      default:
        if (a.startsWith('-')) { throw new Error(`Unknown option ${a}`); }
        o.files.push(a);
    }
  }
  if (!o.help && !o.files.length) { throw new Error('No Markdown file given'); }
  if (o.output && o.files.length > 1) { throw new Error('--output works with a single file only, use --output-dir'); }
  if (o.output && o.outputDir) { throw new Error('Use either --output or --output-dir'); }
  return o;
}

function findBrowser(custom) {
  if (custom) {
    if (!fs.existsSync(custom)) { throw new Error(`Browser not found: ${custom}`); }
    return custom;
  }
  let candidates;
  if (process.platform === 'win32') {
    const dirs = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const apps = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe'];
    candidates = apps.flatMap((a) => dirs.map((d) => path.join(d, a)));
  } else if (process.platform === 'darwin') {
    const apps = ['Google Chrome', 'Microsoft Edge', 'Chromium'].map((n) => `Applications/${n}.app/Contents/MacOS/${n}`);
    candidates = apps.flatMap((a) => [path.join('/', a), path.join(os.homedir(), a)]);
  } else {
    const names = ['google-chrome-stable', 'google-chrome', 'microsoft-edge-stable', 'microsoft-edge', 'chromium', 'chromium-browser'];
    const dirs = [...(process.env.PATH || '').split(path.delimiter).filter(Boolean), '/usr/bin'];
    candidates = names.flatMap((n) => dirs.map((d) => path.join(d, n)));
  }
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) { throw new Error('No Chrome, Edge or Chromium found. Install one of them or pass --browser <path>.'); }
  return found;
}

/** Starts a headless browser with an empty temporary profile. */
class Browser {
  constructor(executable, profileDir) {
    this.nextId = 1;
    this.pending = new Map();
    this.stderr = '';
    this.child = spawn(executable, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profileDir}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
      '--disable-background-networking', '--hide-scrollbars', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
    this.exited = new Promise((resolve) => {
      this.child.once('error', (e) => { this.fail(e); resolve(); });
      this.child.once('exit', (code) => { this.fail(new Error(`Browser exited (code ${code}). ${this.stderr.trim().slice(-600)}`)); resolve(); });
    });
    this.child.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-4000); });
    this.child.stdio[3].on('error', (e) => this.fail(e));
    this.child.stdio[4].on('error', (e) => this.fail(e));
    let chunks = [];
    this.child.stdio[4].on('data', (data) => {
      // Messages are JSON, separated by a zero byte.
      let start = 0;
      for (let end; (end = data.indexOf(0, start)) !== -1; start = end + 1) {
        chunks.push(data.subarray(start, end));
        this.receive(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        chunks = [];
      }
      if (start < data.length) { chunks.push(data.subarray(start)); }
    });
  }

  receive(msg) {
    const p = this.pending.get(msg.id);
    if (!p) { return; }
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) { p.reject(new Error(`${p.method}: ${msg.error.message}`)); } else { p.resolve(msg.result); }
  }

  fail(error) {
    this.failure ??= error;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(error); }
    this.pending.clear();
  }

  send(method, params = {}, sessionId) {
    if (this.failure) { return Promise.reject(this.failure); }
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method}: no answer from the browser`)); }, 60000);
      this.pending.set(id, { resolve, reject, method, timer });
      this.child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }

  async close() {
    this.send('Browser.close').catch(() => undefined);
    const timer = setTimeout(() => this.child.kill(), 5000);
    await this.exited;
    clearTimeout(timer);
  }
}

// Runs in the page: are the page, all images and all Mermaid diagrams ready?
const READY = `(() => location.protocol === 'file:' && document.readyState === 'complete' && document.fonts.status === 'loaded'
  && Array.from(document.images).every((i) => i.complete)
  && Array.from(document.querySelectorAll('.mermaid')).every((m) => m.querySelector('svg')))()`;
const BROKEN_IMAGES = `Array.from(document.images).filter((i) => i.complete && !i.naturalWidth).map((i) => i.src.slice(0, 200))`;
const BROKEN_DIAGRAMS = `Array.from(document.querySelectorAll('.mermaid')).filter((m) => m.querySelector('.error-icon')).length`;

async function convert(browser, file, options, tmpDir, index) {
  const mdFile = path.resolve(file);
  const text = fs.readFileSync(mdFile, 'utf8').replace(/^\uFEFF/, '');
  const { html, pdf, warnings } = render(mdFile, text, path.join(ROOT, 'assets'), options);
  const htmlFile = path.join(tmpDir, `page-${index}.html`);
  fs.writeFileSync(htmlFile, html);

  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const evaluate = async (expression) =>
    (await browser.send('Runtime.evaluate', { expression, returnByValue: true }, sessionId)).result.value;

  const nav = await browser.send('Page.navigate', { url: pathToFileURL(htmlFile).href }, sessionId);
  if (nav.errorText) { throw new Error(`Page could not be loaded: ${nav.errorText}`); }
  const deadline = Date.now() + 30000;
  let ready = false;
  while (!ready && Date.now() < deadline) {
    ready = await evaluate(READY);
    if (!ready) { await new Promise((r) => setTimeout(r, 100)); }
  }
  if (!ready) { warnings.push('Some images or diagrams were not ready after 30 seconds'); }
  for (const src of await evaluate(BROKEN_IMAGES)) { warnings.push(`Image could not be loaded: ${src}`); }
  const broken = await evaluate(BROKEN_DIAGRAMS);
  if (broken) { warnings.push(`${broken} Mermaid diagram(s) contain a syntax error`); }

  const { data } = await browser.send('Page.printToPDF', pdf, sessionId);
  await browser.send('Target.closeTarget', { targetId });

  const name = path.basename(mdFile).replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') + '.pdf';
  const output = options.output ? path.resolve(options.output) : path.join(path.resolve(options.outputDir || path.dirname(mdFile)), name);
  if (output === mdFile) { throw new Error('Output would overwrite the Markdown file'); }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, Buffer.from(data, 'base64'));
  return { output, warnings };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { console.log(HELP); return; }
  const executable = findBrowser(options.browser);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-'));
  let browser;
  try {
    browser = new Browser(executable, path.join(tmpDir, 'profile'));
    for (const [i, file] of options.files.entries()) {
      try {
        const { output, warnings } = await convert(browser, file, options, tmpDir, i);
        console.log(`OK ${output}`);
        for (const w of warnings) { console.log(`  WARNING ${w}`); }
      } catch (e) {
        process.exitCode = 1;
        const hint = ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? ' (Is the PDF still open in another program?)' : '';
        console.error(`ERROR ${file}: ${e.message}${hint}`);
      }
    }
  } finally {
    if (browser) { await browser.close(); }
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the system cleans its temp folder */ }
  }
}

main().catch((e) => { console.error(`ERROR ${e.message}`); process.exitCode = 1; });
