// Keeps tables inside the page. Long words, URLs and code in cells get extra places to break,
// dates and percentages stay in one piece, and tables that are still too wide get a smaller font.
import type MarkdownIt from 'markdown-it';
import type { Token } from 'markdown-it';

const LONG_WORD = 14; // longer words may break after punctuation
const MAX_CHUNK = 24; // longer pieces may break anywhere
const FONT = 14;
const MIN_FONT = 8;
const CELL_PADDING = 20; // left + right
const TIGHT_PADDING = 10; // for tables that would not fit otherwise

// Splits a word at the places where the browser may break it.
function chunks(word: string): string[] {
  if (word.length <= LONG_WORD) { return [word]; }
  const out: string[] = [];
  for (const part of word.match(/[^/.?&=_,:;)\]}>+-]*[/.?&=_,:;)\]}>+-]+|[^/.?&=_,:;)\]}>+-]+/g) || [word]) {
    const last = out.length - 1;
    // Join very short pieces, so that no single characters end up on a line.
    if (last >= 0 && (out[last].length < 4 || part.length < 3) && out[last].length + part.length <= LONG_WORD) { out[last] += part; }
    else {
      const chars = Array.from(part);
      for (let i = 0; i < chars.length; i += MAX_CHUNK) { out.push(chars.slice(i, i + MAX_CHUNK).join('')); }
    }
  }
  return out;
}

// Dates and values such as "83 %" that must not be separated.
const KEEP = /\d{4}-\d{2}-\d{2}|\d+(?:[.,]\d+)?[ \u00a0]%/g;

function pieces(text: string): { text: string; keep: boolean }[] {
  const out: { text: string; keep: boolean }[] = [];
  let pos = 0;
  for (const m of text.matchAll(KEEP)) {
    const before = text[m.index! - 1] || ' ';
    const after = text[m.index! + m[0].length] || ' ';
    if (/[\w/.-]/.test(before) || /[\w/]/.test(after)) { continue; } // part of a file name or URL
    out.push({ text: text.slice(pos, m.index), keep: false }, { text: m[0], keep: true });
    pos = m.index! + m[0].length;
  }
  out.push({ text: text.slice(pos), keep: false });
  return out;
}

// Approximate width in em.
function width(text: string, code: boolean, bold: boolean): number {
  let w = 0;
  for (const c of text) {
    if (code) { w += 0.6; }
    else if (/[iljtfr.,:;'|!()[\]\- ]/.test(c)) { w += 0.34; }
    else if (/[mwMW%]/.test(c)) { w += 0.86; }
    else if (/[A-ZÄÖÜ]/.test(c)) { w += 0.66; }
    else if (c.codePointAt(0)! > 0x2e80) { w += 1.4; }
    else { w += 0.55; }
  }
  return bold ? w * 1.07 : w;
}

function cellWidth(inline: Token, header: boolean): number {
  let max = 0;
  let bold = header;
  for (const t of inline.children || []) {
    if (t.type === 'strong_open') { bold = true; }
    else if (t.type === 'strong_close') { bold = header; }
    else if (t.type === 'text' || t.type === 'code_inline') {
      const code = t.type === 'code_inline';
      for (const p of code ? [{ text: t.content, keep: false }] : pieces(t.content)) {
        const words = p.keep ? [p.text] : p.text.split(/\s+/).flatMap(chunks);
        for (const w of words) { max = Math.max(max, width(w, code, bold)); }
      }
    }
  }
  return max;
}

export function tableLayoutPlugin(md: MarkdownIt): void {
  const escape = md.utils.escapeHtml;
  const breakable = (text: string) => text.split(/(\s+)/).map((w) => chunks(w).map(escape).join('<wbr>')).join('');

  md.core.ruler.push('table_layout', (state) => {
    let table: Token | null = null;
    let columns: number[] = [];
    let column = 0;
    let header = false;
    for (const t of state.tokens) {
      if (t.type === 'table_open') { table = t; columns = []; }
      else if (t.type === 'tr_open') { column = 0; }
      else if (t.type === 'th_open') { header = true; }
      else if (t.type === 'td_open') { header = false; }
      else if (t.type === 'th_close' || t.type === 'td_close') { column++; }
      else if (t.type === 'inline' && table) {
        columns[column] = Math.max(columns[column] || 0, cellWidth(t, header));
        for (const c of t.children || []) { c.meta = { ...c.meta, inTable: true }; }
      } else if (t.type === 'table_close' && table) {
        table.meta = { ems: columns.reduce((a, b) => a + b, 0) * 1.03, columns: columns.length };
        table = null;
      }
    }
  });

  const text = md.renderer.rules.text!;
  md.renderer.rules.text = (tokens, idx, options, env, self) => {
    if (!tokens[idx].meta?.inTable) { return text(tokens, idx, options, env, self); }
    return pieces(tokens[idx].content)
      .map((p) => (p.keep ? '<span style="white-space:nowrap">' + escape(p.text) + '</span>' : breakable(p.text))).join('');
  };
  const code = md.renderer.rules.code_inline!;
  md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
    if (!tokens[idx].meta?.inTable) { return code(tokens, idx, options, env, self); }
    return '<code' + self.renderAttrs(tokens[idx]) + '>' + breakable(tokens[idx].content) + '</code>';
  };

  md.renderer.rules.table_open = (tokens, idx, options, _env, self) => {
    const { ems, columns } = tokens[idx].meta as { ems: number; columns: number };
    const padding = columns * TIGHT_PADDING + 4;
    const comfortable = Math.ceil(ems * FONT + columns * CELL_PADDING + 4);
    const smallest = Math.ceil(ems * MIN_FONT + padding);
    const box = '.table-box[data-min="' + smallest + '"] :is(td, th)';
    // Even the smallest font is too wide: allow breaks inside words.
    return '<style>@media print { @container (max-width: ' + comfortable + 'px) { ' + box + ' { padding-inline: ' + TIGHT_PADDING / 2 + 'px !important; } } ' +
      '@container (max-width: ' + smallest + 'px) { ' + box + ' { overflow-wrap: anywhere; } } }</style>\n' +
      '<div class="table-box" data-min="' + smallest + '" style="container-type:inline-size;--ems:' + ems.toFixed(2) + ';--pad:' + padding + 'px">\n' +
      self.renderToken(tokens, idx, options);
  };
  md.renderer.rules.table_close = (tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options) + '</div>\n';
}

export const TABLE_STYLE = '.table-box > table { font-size: clamp(' + MIN_FONT + 'px, calc((100cqw - var(--pad)) / var(--ems)), ' + FONT + 'px); }';
