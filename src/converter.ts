// Markdown -> HTML conversion, ported from vscode-markdown-pdf's extension.ts
// with every VS Code API dependency replaced by a plain settings object.
import path from 'path';
import * as utils from './core/utils';
import { installSanitizeRules } from './core/markdown-it-sanitize';
import hljs from 'highlight.js';
import markdownIt from 'markdown-it';
import { markdownItCheckbox } from './core/markdown-it-checkbox';
import { full as markdownItEmojiFull } from 'markdown-it-emoji';
import { markdownItNamedHeaders } from './core/markdown-it-named-headers';
import markdownItContainer from 'markdown-it-container';
import markdownItPlantuml from 'markdown-it-plantuml';
import markdownItKatex from '@vscode/markdown-it-katex';
import { mathFencePlugin } from './core/markdown-it-math-fence';
import { mathBracketsPlugin } from './core/markdown-it-math-brackets';
import { renderMath } from './core/math-renderer';
import { markdownItInclude } from './core/markdown-it-include';
import markdownItFootnote from 'markdown-it-footnote';
import { tableLayoutPlugin, TABLE_STYLE } from './table-layout';
import { alertsPlugin, ALERT_STYLE } from './alerts';

export interface Settings {
  breaks: boolean;
  emoji: boolean;
  sanitize: utils.SanitizeMode;
  includeDefaultStyles: boolean;
  highlight: boolean;
  highlightStyle: string;
  styles: string[];
  plantumlOpenMarker: string;
  plantumlCloseMarker: string;
  plantumlServer: string;
  mathEnabled: boolean;
  mathMacros: Record<string, string>;
  include: boolean;
  // PDF page options
  format: string;
  orientation: 'portrait' | 'landscape';
  displayHeaderFooter: boolean;
  headerTemplate: string;
  footerTemplate: string;
  printBackground: boolean;
  scale: number;
  pageRanges: string;
  margin: { top: string; right: string; bottom: string; left: string };
}

// Defaults mirror the extension's contributes.configuration defaults.
export const DEFAULT_SETTINGS: Settings = {
  breaks: false,
  emoji: true,
  sanitize: 'gfm',
  includeDefaultStyles: true,
  highlight: true,
  highlightStyle: '',
  styles: [],
  plantumlOpenMarker: '@startuml',
  plantumlCloseMarker: '@enduml',
  plantumlServer: 'http://www.plantuml.com/plantuml',
  mathEnabled: true,
  mathMacros: {},
  include: true,
  format: 'A4',
  orientation: 'portrait',
  displayHeaderFooter: true,
  headerTemplate: "<div style=\"font-size: 9px; margin-left: 1cm;\"> <span class='title'></span></div> <div style=\"font-size: 9px; margin-left: auto; margin-right: 1cm; \">%%ISO-DATE%%</div>",
  footerTemplate: "<div style=\"font-size: 9px; margin: 0 auto;\"> <span class='pageNumber'></span> / <span class='totalPages'></span></div>",
  printBackground: true,
  scale: 1,
  pageRanges: '',
  margin: { top: '1.5cm', right: '1cm', bottom: '1cm', left: '1cm' },
};

function fmBool(data: Record<string, unknown>, key: string): boolean | null | undefined {
  const v = data[key];
  return typeof v === 'boolean' || v === null ? v : undefined;
}
function fmString(data: Record<string, unknown>, key: string): string | undefined {
  const v = data[key];
  return typeof v === 'string' ? v : undefined;
}
function fmRecord(data: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
  const v = data[key];
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

// file:// URL for a local path (avoids Node's 'url' so this also runs in the browser build).
function fileUrl(p: string): string {
  const fwd = p.replace(/\\/g, '/');
  return 'file://' + (fwd.startsWith('/') ? '' : '/') + encodeURI(fwd).replace(/#/g, '%23');
}

export interface ConvertOptions {
  // Browser build: no binary file reads, so emoji render as Unicode and KaTeX CSS is linked.
  browser?: boolean;
  // Path of mermaid.min.js, if it is not in appRoot/node_modules.
  mermaidFile?: string;
  // Language of the warnings (default: German, like the app).
  english?: boolean;
}

export interface ConvertResult {
  html: string;
  warnings: string[];
}

// Page breaks: keep boxes, images and table rows together. Boxes longer than a page
// still break, then with a closed frame on every page.
const PRINT_STYLE = '<style>@media print {' +
  'pre, blockquote, img, tr, .katex-display { break-inside: avoid; }' +
  'pre, blockquote { -webkit-box-decoration-break: clone; box-decoration-break: clone; }' +
  'h1, h2, h3, h4, h5, h6, p:has(+ pre), p:has(+ .table-box), p:has(+ ul), p:has(+ ol) { break-after: avoid; }' +
  'body { overflow-wrap: break-word; }' +
  // Darker than the extension's #C9AE75, which is hard to read on paper.
  'body :not(pre):not(.hljs) > code { color: #8a6914; }' +
  TABLE_STYLE +
  '}</style>\n';

// Links to local files: the browser resolves them against the temporary HTML file, so the PDF
// would contain a dead link and the name of the user's temp folder. Keep only their text.
const LOCAL_LINKS_SCRIPT = `<script>(() => {
  const clean = () => {
    for (const a of document.querySelectorAll('a')) {
      for (const name of ['href', 'xlink:href']) {
        const href = a.getAttribute(name);
        if (href === null || href.startsWith('#')) { continue; }
        let local = true;
        try { local = new URL(href, location.href).protocol === 'file:'; } catch { /* not a valid address */ }
        if (local) { a.removeAttribute(name); }
      }
    }
  };
  clean();
  addEventListener('beforeprint', clean); // links inside Mermaid diagrams
})();</script>
`;

const LINK_STYLE = '<style>a:not([href]) { color: inherit; text-decoration: none; } .footnotes { font-size: 0.9em; }</style>\n';

// PDF title: front matter, else the first heading, else the file name.
function documentTitle(data: Record<string, unknown>, tokens: ReturnType<markdownIt['parse']>, mdFile: string): string {
  const fromMatter = fmString(data, 'title')?.trim();
  if (fromMatter) { return fromMatter; }
  const heading = tokens.findIndex((t) => t.type === 'heading_open' && t.level === 0);
  const text = heading < 0 ? '' : (tokens[heading + 1].children || [])
    .map((t) => (['text', 'code_inline', 'emoji', 'math_inline'].includes(t.type) ? t.content : t.type === 'softbreak' ? ' ' : '')).join('').trim();
  return text || path.basename(mdFile);
}

/** Header or footer for printing. Its title is the file name, not the title of the document. */
export function pageTemplate(template: string, mdFile: string): string {
  const name = markdownIt().utils.escapeHtml(path.basename(mdFile));
  return utils.transformTemplate(template).replace(/<span class='title'><\/span>/g, () => '<span>' + name + '</span>');
}

// Width of the longest line in monospace columns (tab = 4, CJK and emoji = 2).
function textColumns(text: string): number {
  return Math.max(...text.split('\n').map((line) => {
    let n = 0;
    for (const ch of line.trimEnd()) {
      if (ch === '\t') { n += 4 - (n % 4); }
      else { n += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60\u{1f300}-\u{1faff}]/u.test(ch) ? 2 : 1; }
    }
    return n;
  }));
}

// Shrinks the font of wide code boxes until the longest line fits, so that ASCII drawings
// stay intact. Boxes that would need less than 9px keep the normal size and wrap.
function fitCodeStyle(columns: Set<number>): string {
  if (!columns.size) { return ''; }
  const charWidth = process.platform === 'win32' ? 0.552 : 0.604; // Consolas / Menlo, DejaVu Sans Mono
  const padding = 36;
  return '<style>@media print { pre:has(> code[data-cols]) { container-type: inline-size; }' +
    [...columns].map((n) => {
      const ems = (n * charWidth).toFixed(2);
      return '@container (min-width: ' + Math.ceil(n * charWidth * 9 + padding) + 'px) { pre > code[data-cols="' + n + '"] { ' +
        'display: block; font-size: min(14px, calc((100cqw - ' + padding + 'px) / ' + ems + ')); line-height: 1.357em; } }';
    }).join('') + '}</style>\n';
}

/**
 * Converts a markdown file's text to a complete, self-contained HTML document.
 * appRoot must contain styles/, template/, data/ and node_modules/.
 */
export function markdownToHtmlDocument(mdFile: string, text: string, settings: Settings, appRoot: string, opts: ConvertOptions = {}): ConvertResult {
  const type = 'pdf';
  const warnings: string[] = [];
  const matter = utils.parseFrontMatter(text);

  const md = markdownIt(utils.buildMarkdownItOptions({
    breaks: utils.setBooleanValue(fmBool(matter.data, 'breaks'), settings.breaks),
    hljs: hljs,
    escapeHtml: markdownIt().utils.escapeHtml,
  }) as markdownIt.Options);

  // Rewrite image src to absolute file URLs so they resolve from the temp HTML file.
  const defaultImage = md.renderer.rules.image;
  md.renderer.rules.image = function (tokens, idx, options, env, self) {
    const token = tokens[idx];
    const i = token.attrIndex('src');
    token.attrs![i][1] = utils.transformImageHref(token.attrs![i][1], type, mdFile);
    return defaultImage!(tokens, idx, options, env, self);
  };

  const sanitizeReport: utils.SanitizeReport = { removedElements: [], strippedAttributes: [] };
  installSanitizeRules(md, settings.sanitize, sanitizeReport, (h: string) => utils.transformHtmlBlock(h, mdFile));

  md.use(markdownItCheckbox);

  const emojiOn = utils.setBooleanValue(fmBool(matter.data, 'emoji'), settings.emoji);
  if (emojiOn && opts.browser) {
    md.use(markdownItEmojiFull);
    // Same 1.4em box as the extension's PNG emoji (.emoji { height: 1.4em }); overflow:hidden
    // puts the inline-block baseline at its bottom edge, exactly like an <img>.
    md.renderer.rules.emoji = function (token, idx) {
      return '<span class="emoji" style="display:inline-block;width:1.4em;height:1.4em;overflow:hidden;' +
        'text-align:center;vertical-align:baseline"><span style="font-family:&quot;Segoe UI Emoji&quot;;font-size:1.15em;line-height:1.22em">' +
        token[idx].content + '</span></span>';
    };
  } else if (emojiOn) {
    const defs = JSON.parse(utils.readFile(path.join(appRoot, 'data', 'emoji.json')) as string);
    md.use(markdownItEmojiFull, { defs });
    md.renderer.rules.emoji = function (token, idx) {
      const emoji = token[idx].markup;
      const p = path.join(appRoot, 'node_modules', 'emoji-images', 'pngs', emoji + '.png');
      return utils.buildEmojiTag(emoji, utils.readFile(p, null).toString('base64'));
    };
  }

  md.use(markdownItNamedHeaders, { slugify: utils.Slug });
  md.use(markdownItContainer, '', utils.buildContainerRenderer());

  const plantumlOptions = utils.buildPlantumlOptions({
    frontmatterOpenMarker: fmString(matter.data, 'plantumlOpenMarker'),
    frontmatterCloseMarker: fmString(matter.data, 'plantumlCloseMarker'),
    settingsOpenMarker: settings.plantumlOpenMarker,
    settingsCloseMarker: settings.plantumlCloseMarker,
    server: settings.plantumlServer,
  });
  // Without a server, PlantUML stays visible as source text.
  const plantumlOn = settings.plantumlServer !== '';
  if (plantumlOn) { md.use(markdownItPlantuml, plantumlOptions); }

  // Math (KaTeX)
  const mathFm = fmRecord(matter.data, 'math') || {};
  const mathFmKatex = fmRecord(mathFm, 'katex') || {};
  const mathEnabled = utils.setBooleanValue(
    typeof mathFm['enabled'] === 'boolean' ? (mathFm['enabled'] as boolean) : undefined,
    settings.mathEnabled,
  ) ?? true;
  const macros: Record<string, string> = { ...settings.mathMacros };
  for (const [k, v] of Object.entries(fmRecord(mathFmKatex, 'macros') || {})) {
    if (typeof v === 'string') { macros[k] = v; }
  }
  if (mathEnabled) {
    md.use(markdownItKatex, { enableBareBlocks: true, enableMathBlockInHtml: false });
    md.use(mathBracketsPlugin);
    md.renderer.rules.math_inline = (tokens, idx) =>
      renderMath(tokens[idx].content, tokens[idx].markup === '\\[', { macros });
    md.renderer.rules.math_block = (tokens, idx) => renderMath(tokens[idx].content, true, { macros });
    md.use(mathFencePlugin, { macros });
  }

  // ```plantuml fences
  const defaultFence = md.renderer.rules.fence;
  md.renderer.rules.fence = function (tokens, idx, options, env, self) {
    const token = tokens[idx];
    if (plantumlOn && token.info.trim().toLowerCase() === 'plantuml') {
      return utils.buildPlantumlImgTag(token.content, plantumlOptions.server);
    }
    return defaultFence ? defaultFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
  };

  // Mark wide code boxes with their width for fitCodeStyle(). Narrow ones fit on every paper size.
  const wideColumns = new Set<number>();
  for (const rule of ['fence', 'code_block'] as const) {
    const render = md.renderer.rules[rule]!;
    md.renderer.rules[rule] = function (tokens, idx, options, env, self) {
      const out = render(tokens, idx, options, env, self);
      const columns = textColumns(tokens[idx].content);
      if (columns <= 50 || !/^<pre[^>]*><code/.test(out)) { return out; }
      wideColumns.add(columns);
      return out.replace('<code', '<code data-cols="' + columns + '"');
    };
  }

  if (settings.include) {
    md.use(markdownItInclude, { root: path.dirname(mdFile), throwError: false });
  }

  md.use(alertsPlugin);
  md.use(markdownItFootnote);
  md.renderer.rules.footnote_caption = (tokens, idx) => '[' + (tokens[idx].meta.id + 1) + ']'; // not [1:1] when repeated
  md.inline.ruler.disable('footnote_inline'); // x^[1] is not a footnote on GitHub either
  md.use(tableLayoutPlugin);

  const env = {};
  const tokens = md.parse(matter.content, env);
  const body = md.renderer.render(tokens, md.options, env);

  const includeErrorRe = /INCLUDE ERROR: (.+?)(?=<\/h1>|<\/p>|\n)/g;
  let m;
  while ((m = includeErrorRe.exec(body)) !== null) { warnings.push(m[1]); }
  const removed = sanitizeReport.removedElements.length + sanitizeReport.strippedAttributes.length;
  if (removed > 0) {
    warnings.push((opts.english ? 'Unsafe HTML was removed: ' : 'Unsicheres HTML wurde entfernt: ') +
      [...sanitizeReport.removedElements, ...sanitizeReport.strippedAttributes].slice(0, 5).join(', '));
  }

  // Styles
  let style = PRINT_STYLE + fitCodeStyle(wideColumns) + LINK_STYLE + (utils.buildStyleTags({
    includeDefaultStyles: settings.includeDefaultStyles,
    highlight: settings.highlight,
    highlightStyle: settings.highlightStyle,
    markdownStyles: [],
    markdownPdfStyles: settings.styles,
    baseDir: appRoot,
    onMissingHighlightStyle: (req: string, res: string) => {
      warnings.push('Highlight-Stil "' + req + '" nicht gefunden, verwende "' + res + '".');
    },
    resolveHrefFn: (href: string) => {
      if (/^https?:/i.test(href)) { return href; }
      return utils.resolveHref(href, mdFile, true, undefined) || '';
    },
  }) || '');
  if (body.includes('class="alert-title"')) { style += ALERT_STYLE; }
  if (body.includes('class="katex')) {
    style += opts.browser
      ? '<link rel="stylesheet" href="' + fileUrl(path.join(appRoot, 'styles', 'katex', 'katex.min.css')) + '">'
      : utils.buildKatexStyleTag(appRoot);
  }

  // Mermaid is served locally so conversion also works offline.
  const mermaidUrl = fileUrl(opts.mermaidFile || path.join(appRoot, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'));
  const template = utils.readFile(path.join(appRoot, 'template', 'template.html')) as string;
  const view = utils.buildHtmlViewData({
    content: body + LOCAL_LINKS_SCRIPT,
    title: md.utils.escapeHtml(documentTitle(matter.data, tokens, mdFile)),
    style,
    mermaidServer: mermaidUrl,
  });
  return { html: utils.renderTemplate(template, view), warnings };
}

// Converts CSS length strings ("1.5cm", "10mm", "0.5in", "20px") to inches for Electron.
export function toInches(value: string): number {
  const m = /^\s*([\d.]+)\s*(cm|mm|in|px)?\s*$/i.exec(value || '');
  if (!m) { return 0; }
  const n = parseFloat(m[1]);
  switch ((m[2] || 'px').toLowerCase()) {
    case 'cm': return n / 2.54;
    case 'mm': return n / 25.4;
    case 'in': return n;
    default: return n / 96;
  }
}

// Puppeteer (used by the VS Code extension) defines ISO sizes in exact millimeters;
// Electron's named sizes are rounded inches, so pass explicit dimensions instead.
const PAPER_INCHES: Record<string, { width: number; height: number }> = {
  A3: { width: 297 / 25.4, height: 420 / 25.4 },
  A4: { width: 210 / 25.4, height: 297 / 25.4 },
  A5: { width: 148 / 25.4, height: 210 / 25.4 },
};

/** Builds Electron webContents.printToPDF() options from settings. */
export function buildElectronPdfOptions(s: Settings, mdFile: string): import('electron').PrintToPDFOptions {
  return {
    landscape: s.orientation === 'landscape',
    displayHeaderFooter: s.displayHeaderFooter,
    headerTemplate: pageTemplate(s.headerTemplate, mdFile),
    footerTemplate: pageTemplate(s.footerTemplate, mdFile),
    printBackground: s.printBackground,
    generateTaggedPDF: true,
    generateDocumentOutline: true,
    scale: s.scale,
    pageRanges: s.pageRanges || undefined,
    pageSize: PAPER_INCHES[s.format] || (s.format as import('electron').PrintToPDFOptions['pageSize']),
    margins: {
      top: toInches(s.margin.top),
      bottom: toInches(s.margin.bottom),
      left: toInches(s.margin.left),
      right: toInches(s.margin.right),
    },
  };
}
