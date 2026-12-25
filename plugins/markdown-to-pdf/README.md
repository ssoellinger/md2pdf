# Markdown to PDF for Claude Code

Turn Markdown into PDFs with the same clean layout every time. Just ask Claude. The conversion runs on your computer.

Claude can improvise a PDF without a plugin, but then tools and layout differ from one time to the next. This plugin always uses the same tested converter.

- **Mermaid diagrams and KaTeX math**, rendered on your computer, also offline
- **Clean page breaks:** code boxes, diagrams and images are not cut in two if they fit on a page
- **Wide tables, code and ASCII drawings** are fitted to the page, so nothing is cut off at the edge
- **Bookmarks** from the headings, for quick navigation in the PDF reader
- GitHub alerts such as `> [!NOTE]`, footnotes, tables, checkboxes, emoji, highlighted code, file includes and YAML front matter
- **PlantUML diagrams** with a PlantUML server of your choice
- Paper sizes A3, A4, A5, Letter and Legal, portrait or landscape, optional header and footer
- No Python, Pandoc, LaTeX or npm install

## Install

```sh
claude plugin marketplace add ssoellinger/md2pdf
claude plugin install markdown-to-pdf@ssoellinger-tools
```

## Examples

- "Convert README.md to PDF."
- "Export docs/report.md as an A5 PDF in landscape."
- "Make PDFs from all Markdown files in docs and put them in the folder out, without header and footer."
- "Convert design.md to PDF and render the PlantUML diagrams with http://localhost:8080."

## Requirements

Node.js 18 or later and an installed Chrome, Edge or Chromium. The plugin is developed and tested on Windows. It is written for macOS and Linux too, but has not been tested there yet.

## What the plugin runs, reads and sends

- It runs `scripts/md2pdf.mjs` with Node.js. The script starts your installed browser invisibly, with an empty temporary profile that is deleted afterwards. Your own browser profile is not used.
- It reads the Markdown file and the images and files it includes, and writes the PDF. An existing PDF with the same name is overwritten.
- **PlantUML** is off by default and appears as source text. If you name a server, the text of the diagrams is sent to that server, which returns the image.
- Images linked with an `http(s)` address are loaded from that address.
- The plugin itself downloads no code.

## Privacy

The plugin collects no data, has no telemetry and sends nothing to its author. The conversion itself sends no file content anywhere, except diagram text to a PlantUML server you name. Claude may read the Markdown file while helping you, like any other file you work on with Claude.

## Troubleshooting

| Message or problem | What to do |
|---|---|
| `No Chrome, Edge or Chromium found` | Install one of them, or tell Claude the path of your browser |
| `Is the PDF still open in another program?` | Close the PDF and try again |
| `Image could not be loaded` | Check the image path. It is relative to the Markdown file |
| `Mermaid diagram(s) contain a syntax error` | Check the diagram, for example at [mermaid.live](https://mermaid.live) |
| A link to another file is plain text in the PDF | This is on purpose. Links to local files would not work on other computers and would reveal your folder names. Web links and links within the document work |
| `PlantUML diagrams are shown as source text` | Name a PlantUML server |
| `Unsafe HTML was removed` | Scripts, iframes and similar HTML are left out on purpose |
| `Browser exited` in a Linux container | Chrome needs its sandbox. Run as a normal user, not as root |

## Support

Questions, bugs and security concerns: [GitHub issues](https://github.com/ssoellinger/md2pdf/issues).

## Source

`scripts/md2pdf.mjs` is written by hand. `lib/engine.cjs` is a readable bundle built from [`src/`](https://github.com/ssoellinger/md2pdf/tree/HEAD/src) with `npm run build:plugin`. `assets/mermaid.min.js` is the unchanged file from the `mermaid` npm package.

The Markdown engine comes from [vscode-markdown-pdf](https://github.com/yzane/vscode-markdown-pdf) (MIT, © yzane). Licenses of the bundled packages are in `THIRD-PARTY-NOTICES.txt`.

There is also a standalone [Windows app](https://github.com/ssoellinger/md2pdf/releases) that works without Claude Code.
