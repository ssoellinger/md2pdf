// Converts the fixtures with the plugin and an installed browser, then checks the PDFs.
// MD2PDF_SCRIPT can point to another version of the script.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

const here = import.meta.dirname;
const script = process.env.MD2PDF_SCRIPT || path.join(here, '../plugins/markdown-to-pdf/scripts/md2pdf.mjs');
const fixture = (name) => path.join(here, 'fixtures', name + '.md');
const MARGIN = 72 / 2.54; // 1 cm in points
let out;
const pdfs = {};

function convert(folder, ...args) {
  return execFileSync(process.execPath, [script, '--output-dir', path.join(out, folder), ...args], { encoding: 'utf8' });
}

async function read(file) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: VerbosityLevel.ERRORS }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const items = (await page.getTextContent()).items.filter((i) => i.str?.trim());
    pages.push({ width: page.view[2], items, text: items.map((i) => i.str).join(' '), links: await page.getAnnotations() });
  }
  const outline = [];
  const walk = (list, level) => list?.forEach((o) => { outline.push([level, o.title]); walk(o.items, level + 1); });
  walk(await doc.getOutline(), 1);
  const { info } = await doc.getMetadata();
  return { pages, outline, title: info.Title, text: pages.map((p) => p.text).join(' ') };
}

before(async () => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-test-'));
  const names = ['features', 'title', 'breaks'];
  const log = convert('a4', ...names.map(fixture));
  assert.doesNotMatch(log, /WARNING/);
  // No header and footer: they would interrupt words that continue on the next page.
  convert('a4', '--no-header-footer', fixture('wide'));
  convert('a5', '--no-header-footer', '--format', 'A5', fixture('wide'));
  for (const n of names) { pdfs[n] = await read(path.join(out, 'a4', n + '.pdf')); }
  pdfs.wide = await read(path.join(out, 'a4', 'wide.pdf'));
  pdfs.wideA5 = await read(path.join(out, 'a5', 'wide.pdf'));
});
after(() => fs.rmSync(out, { recursive: true, force: true }));

for (const name of ['wide', 'wideA5']) {
  test(`${name}: nothing is cut off and the page is not shrunk`, () => {
    for (const { width, items } of pdfs[name].pages) {
      for (const i of items) {
        const right = i.transform[4] + i.width;
        assert.ok(right <= width - MARGIN + 1, `"${i.str}" ends at ${right.toFixed(1)} of ${width}`);
      }
    }
    const body = pdfs[name].pages[0].items.find((i) => i.str.startsWith('Body text'));
    assert.ok(Math.abs(body.height - 10.5) < 0.1, `body text is ${body.height} pt`);
  });

  test(`${name}: all words are in the PDF`, () => {
    const squash = (s) => s.replace(/\s+/g, '');
    const text = squash(pdfs[name].text);
    const source = fs.readFileSync(fixture('wide'), 'utf8').replace(/^```.*$|^\|[-:|]+\|$/gm, '').replace(/[`|#]/g, ' ');
    for (const word of source.split(/\s+/)) { assert.ok(text.includes(word), `missing: ${word}`); }
  });
}

test('dates and percentages in tables stay on one line', () => {
  const lines = pdfs.wide.pages.flatMap((p) => p.items.map((i) => i.str)).join('\n');
  assert.equal(lines.match(/2026-11-21/g).length, 7);
  assert.equal(lines.match(/100 %/g).length, 7);
});

test('boxes are not split and keep their label', () => {
  for (let i = 1; i <= 30; i++) {
    const id = String(i).padStart(2, '0');
    const on = pdfs.breaks.pages.filter((p) => p.text.includes(`box${id} `) || p.text.includes(`Label ${id}:`));
    assert.equal(on.length, 1, `box ${id} is on ${on.length} pages`);
  }
});

test('links: web and in-document links work, local files are plain text', () => {
  const links = pdfs.features.pages.flatMap((p) => p.links);
  const urls = links.map((l) => l.url || l.unsafeUrl).filter(Boolean).sort();
  assert.deepEqual(urls, ['https://example.com/diagram', 'https://example.com/page']);
  assert.ok(links.some((l) => l.dest), 'jump inside the document');
  const raw = fs.readFileSync(path.join(out, 'a4', 'features.pdf'), 'latin1');
  assert.doesNotMatch(raw, /file:\/\//);
});

test('headings become bookmarks', () => {
  assert.deepEqual(pdfs.features.outline, [[1, 'Features & code'], [2, 'Second'], [3, 'Third']]);
});

test('title comes from front matter or the first heading, the header shows the file name', () => {
  assert.equal(pdfs.title.title, 'Title from <front> & matter');
  assert.equal(pdfs.features.title, 'Features & code');
  assert.match(pdfs.title.text, /title\.md/);
});

test('alerts and footnotes', () => {
  const { text } = pdfs.features;
  assert.match(text, /Note\s+Useful information/);
  assert.match(text, /Warning/);
  assert.doesNotMatch(text, /\[!(NOTE|warning)\]/);
  assert.match(text, /\[!CAUTION\] with text/);
  assert.equal(text.match(/\[1\]/g).length, 2);
  assert.match(text, /x\^\[2\] stays/);
  assert.match(text, /The note with a/);
});
