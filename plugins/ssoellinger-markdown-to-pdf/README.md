# Markdown to PDF for Claude Code

Ask Claude to turn a Markdown file into a PDF, for example "convert README.md to PDF" or "export docs/report.md as PDF, A5, landscape".

- **Mermaid diagrams and KaTeX math**, rendered on your computer, also offline
- **PlantUML diagrams**, tables, checkboxes, emoji, highlighted code, file includes and YAML front matter
- Paper sizes A3, A4, A5, Letter and Legal, portrait or landscape, optional header and footer
- No Python, Pandoc, LaTeX or npm install

## Install

```sh
claude plugin marketplace add ssoellinger/md2pdf
claude plugin install ssoellinger-markdown-to-pdf@ssoellinger-tools
```

## Requirements

Node.js 18 or later and an installed Chrome, Edge or Chromium. The plugin is developed and tested on Windows. It is written for macOS and Linux too, but has not been tested there yet.

## What the plugin runs, reads and sends

- It runs `scripts/md2pdf.mjs` with Node.js. The script starts your installed browser invisibly, with an empty temporary profile that is deleted afterwards. Your own browser profile is not used.
- It reads the Markdown file and the images and files it includes, and writes the PDF. An existing PDF with the same name is overwritten.
- **PlantUML:** the text of PlantUML diagrams is sent to `https://www.plantuml.com/plantuml`, which returns the image. Use `--plantuml-server` for your own server. Without PlantUML diagrams nothing is sent there.
- Images linked with an `http(s)` address are loaded from that address.
- The plugin itself downloads no code and collects no data.

## Source

`scripts/md2pdf.mjs` is written by hand. `lib/engine.cjs` is a readable bundle built from [`src/`](https://github.com/ssoellinger/md2pdf/tree/HEAD/src) with `npm run build:plugin`. `assets/mermaid.min.js` is the unchanged file from the `mermaid` npm package.

The Markdown engine comes from [vscode-markdown-pdf](https://github.com/yzane/vscode-markdown-pdf) (MIT, © yzane). Licenses of the bundled packages are in `THIRD-PARTY-NOTICES.txt`.

There is also a standalone [Windows app](https://github.com/ssoellinger/md2pdf/releases) that works without Claude Code.
