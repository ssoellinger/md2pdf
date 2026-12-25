---
name: markdown-to-pdf
description: Convert Markdown (.md) files to PDF, including Mermaid diagrams, KaTeX math, PlantUML, tables and highlighted code. Use when the user wants a PDF made from a Markdown file, e.g. "convert README.md to PDF", "export this as PDF" or "Markdown in PDF umwandeln".
---

# Markdown to PDF

Run the bundled script. It needs Node.js 18+ and an installed Chrome, Edge or Chromium, and no npm install:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/md2pdf.mjs" "path/to/file.md"
```

The PDF is written next to the Markdown file. Several files can be passed at once.

| Option | Effect |
|---|---|
| `-o <file.pdf>` | Output file (single input only) |
| `--output-dir <dir>` | Output folder |
| `--format <size>` | A3, A4 (default), A5, Letter, Legal |
| `--landscape` | Landscape |
| `--no-header-footer` | No file name, date and page numbers |
| `--plantuml-server <url>` | Use another PlantUML server |
| `--browser <path>` | Use a specific browser |

## Rules

- **Existing PDFs are overwritten.** If the target PDF exists and may not come from an earlier conversion of the same file, ask first.
- **PlantUML is sent to a server.** If the file contains `@startuml` or a `plantuml` code block, tell the user that the diagram text is sent to plantuml.com and ask before converting, unless they already agreed or gave a server. Mermaid and math are rendered locally.
- Convert the file as it is. Do not change the Markdown unless the user asks.
- Page break: `<div class="page"/>` on its own line.

## Result

The script prints `OK <path>` for each PDF and indented `WARNING` lines, for example for missing images or faulty Mermaid diagrams. Tell the user the path and every warning. On `ERROR` the exit code is 1. If no browser was found, ask the user to install Chrome, Edge or Chromium; do not install one yourself.
