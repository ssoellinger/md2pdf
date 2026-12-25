// GitHub alerts: a quote that starts with [!NOTE], [!TIP], [!IMPORTANT], [!WARNING] or [!CAUTION].
import type MarkdownIt from 'markdown-it';

const MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i;
const COLORS: Record<string, string> = {
  note: '#0969da', tip: '#1a7f37', important: '#8250df', warning: '#9a6700', caution: '#cf222e',
};

export function alertsPlugin(md: MarkdownIt): void {
  md.core.ruler.after('block', 'github_alerts', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i + 3 < tokens.length; i++) {
      if (tokens[i].type !== 'blockquote_open' || tokens[i + 1].type !== 'paragraph_open') { continue; }
      const inline = tokens[i + 2];
      const match = MARKER.exec(inline.content);
      if (!match) { continue; }
      const type = match[1].toLowerCase();
      tokens[i].attrJoin('class', 'alert alert-' + type);
      const title = new state.Token('html_block', '', 0);
      title.content = '<p class="alert-title">' + type[0].toUpperCase() + type.slice(1) + '</p>\n';
      inline.content = inline.content.slice(match[0].length);
      // A marker on a line of its own leaves an empty paragraph behind.
      if (inline.content.trim()) { tokens.splice(i + 1, 0, title); } else { tokens.splice(i + 1, 3, title); }
    }
  });
}

export const ALERT_STYLE = '<style>' +
  '.alert-title { font-weight: bold; margin-bottom: 0.3em; break-after: avoid; }' +
  Object.entries(COLORS).map(([type, color]) =>
    'blockquote.alert-' + type + ' { border-left-color: ' + color + '; } .alert-' + type + ' > .alert-title { color: ' + color + '; }').join('') +
  '</style>\n';
