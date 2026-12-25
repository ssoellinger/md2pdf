// Entry point of the engine bundled into the Claude Code plugin (see build-plugin.mjs).
// Reuses the app's converter and returns the HTML plus the DevTools Page.printToPDF parameters.
import path from 'path';
import { markdownToHtmlDocument, DEFAULT_SETTINGS, Settings, toInches, pageTemplate } from '../src/converter';

// Paper sizes in inches. ISO sizes in exact millimeters, like the VS Code extension.
export const PAPER: Record<string, [number, number]> = {
  A3: [297 / 25.4, 420 / 25.4],
  A4: [210 / 25.4, 297 / 25.4],
  A5: [148 / 25.4, 210 / 25.4],
  Letter: [8.5, 11],
  Legal: [8.5, 14],
};

export interface RenderOptions {
  format: string;
  landscape: boolean;
  headerFooter: boolean;
  plantumlServer: string; // empty = PlantUML is not rendered
}

/** assetsDir must contain styles/, template/ and mermaid.min.js. */
export function render(mdFile: string, text: string, assetsDir: string, o: RenderOptions) {
  const s: Settings = { ...DEFAULT_SETTINGS, plantumlServer: o.plantumlServer };
  const { html, warnings } = markdownToHtmlDocument(mdFile, text, s, assetsDir, {
    browser: true,
    english: true,
    mermaidFile: path.join(assetsDir, 'mermaid.min.js'),
  });
  if (!o.plantumlServer && /^\s*(@startuml|(`{3,}|~{3,})\s*plantuml)/im.test(text)) {
    warnings.push('PlantUML diagrams are shown as source text. Pass --plantuml-server <url> to render them');
  }
  const [paperWidth, paperHeight] = PAPER[o.format];
  return {
    html,
    warnings,
    pdf: {
      landscape: o.landscape,
      displayHeaderFooter: o.headerFooter,
      headerTemplate: pageTemplate(s.headerTemplate, mdFile),
      footerTemplate: pageTemplate(s.footerTemplate, mdFile),
      printBackground: s.printBackground,
      generateTaggedPDF: true,
      generateDocumentOutline: true, // headings as bookmarks
      scale: s.scale,
      paperWidth,
      paperHeight,
      marginTop: toInches(s.margin.top),
      marginBottom: toInches(s.margin.bottom),
      marginLeft: toInches(s.margin.left),
      marginRight: toInches(s.margin.right),
    },
  };
}
