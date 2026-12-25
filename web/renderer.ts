// Browser build of the converter for the WebView2 host. Exposes window.md2pdfRender(),
// which the host calls with the markdown text; returns the HTML document and the
// Chrome DevTools Page.printToPDF parameters.
import { markdownToHtmlDocument, DEFAULT_SETTINGS, Settings, toInches, pageTemplate } from '../src/converter';

// Paper sizes in inches (DevTools printToPDF takes explicit dimensions).
const PAPER: Record<string, [number, number]> = {
  // Same values as Puppeteer (used by the VS Code extension): ISO sizes in exact millimeters.
  A3: [297 / 25.4, 420 / 25.4], A4: [210 / 25.4, 297 / 25.4], A5: [148 / 25.4, 210 / 25.4], Letter: [8.5, 11], Legal: [8.5, 14],
};

interface RenderRequest {
  mdFile: string;
  text: string;
  appRoot: string;
  format: string;
  orientation: 'portrait' | 'landscape';
  headerFooter: boolean;
}

function render(req: RenderRequest): string {
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    format: req.format,
    orientation: req.orientation,
    displayHeaderFooter: req.headerFooter,
  };
  const { html, warnings } = markdownToHtmlDocument(req.mdFile, req.text, s, req.appRoot, { browser: true });
  const [w, h] = PAPER[s.format] || PAPER.A4;
  const landscape = s.orientation === 'landscape';
  const pdf = {
    landscape,
    displayHeaderFooter: s.displayHeaderFooter,
    headerTemplate: pageTemplate(s.headerTemplate, req.mdFile),
    footerTemplate: pageTemplate(s.footerTemplate, req.mdFile),
    printBackground: s.printBackground,
    generateTaggedPDF: true,
    generateDocumentOutline: true, // headings as bookmarks
    scale: s.scale,
    paperWidth: w,
    paperHeight: h,
    marginTop: toInches(s.margin.top),
    marginBottom: toInches(s.margin.bottom),
    marginLeft: toInches(s.margin.left),
    marginRight: toInches(s.margin.right),
    pageRanges: s.pageRanges,
  };
  return JSON.stringify({ html, pdf, warnings });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).md2pdfRender = (req: RenderRequest) => {
  try {
    return render(req);
  } catch (e) {
    return JSON.stringify({ error: e instanceof Error ? e.message : String(e) });
  }
};
