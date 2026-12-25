# Markdown zu PDF – Markdown to PDF Converter for Windows

**Convert Markdown (`.md`) files to PDF on Windows with drag & drop – no VS Code, Pandoc or LaTeX required.**
Small standalone desktop app (about 3 MB) with Mermaid diagrams, KaTeX math, PlantUML, syntax highlighting and a command line mode.

[⬇ Download / Herunterladen](https://github.com/ssoellinger/md2pdf/releases) · [English](#english) · [Deutsch](#deutsch)

## English

### Features

- **Drag & drop:** drop one or more `.md` files into the window and get PDFs
- **Mermaid diagrams**, rendered offline
- **Math formulas** with KaTeX (LaTeX syntax)
- **PlantUML diagrams** (rendered by a PlantUML server, needs internet access)
- **GitHub Flavored Markdown tables**, checkboxes, emoji and code syntax highlighting
- `:::` containers, file includes and YAML front matter
- Paper size (A3, A4, A5, Letter, Legal), portrait or landscape, optional header and footer
- **Command line** for scripts and batch conversion

The app's user interface is in German.

### Usage

1. Download `MarkdownZuPDF.exe` from the [releases page](https://github.com/ssoellinger/md2pdf/releases).
2. Start it and drop your Markdown files into the window, or drop them directly onto the `.exe`.

Convert Markdown to PDF from the command line:

```sh
MarkdownZuPDF.exe --convert file.md [more.md ...]
```

Requires Windows 10 or 11. The small version uses the built-in Edge WebView2; a larger Electron version bundles its own Chromium.

The Markdown engine comes from the VS Code extension [Markdown PDF (vscode-markdown-pdf)](https://github.com/yzane/vscode-markdown-pdf) (MIT, © yzane).

### Claude Code plugin

Convert Markdown to PDF right from [Claude Code](https://code.claude.com). The plugin uses your installed Chrome, Edge or Chromium and needs Node.js 18+. It is tested on Windows; macOS and Linux should work but are untested.

```sh
claude plugin marketplace add ssoellinger/md2pdf
claude plugin install markdown-to-pdf@ssoellinger-tools
```

Then ask Claude, for example: "convert README.md to PDF". [More about the plugin](plugins/markdown-to-pdf/README.md)

## Deutsch

Eigenständige Windows-App, die **Markdown-Dateien in PDF umwandelt** – ohne VS Code, Pandoc oder LaTeX.
Die Markdown-Engine stammt aus [vscode-markdown-pdf](https://github.com/yzane/vscode-markdown-pdf) (MIT, © yzane),
daher sieht das Ergebnis genauso aus wie mit der Erweiterung.

Unterstützt: Lesezeichen aus den Überschriften, GitHub-Hinweisboxen (`> [!NOTE]`), Fußnoten, GFM-Tabellen, Checkboxen, Syntax-Highlighting, Emoji, KaTeX-Formeln, Mermaid (offline), PlantUML (über einen PlantUML-Server, braucht Internet), `:::`-Container, Includes, YAML-Front-Matter.

### Benutzung

- `.md`-Dateien ins Fenster ziehen oder klicken und auswählen
- Papierformat, Ausrichtung, Kopf-/Fußzeile und Speicherort einstellen (wird gemerkt)
- `.md`-Datei auf die `.exe` ziehen oder „Öffnen mit“ → wird direkt umgewandelt
- Kommandozeile: `MarkdownZuPDF.exe --convert datei.md [weitere.md ...]`

### Plugin für Claude Code

Mit dem [Plugin](plugins/markdown-to-pdf/README.md) wandelt Claude Code Markdown direkt in PDF um, zum Beispiel mit „mach aus README.md ein PDF“. Die Installationsbefehle stehen oben unter [Claude Code plugin](#claude-code-plugin).

### Zwei Varianten

| | Kleine Version (empfohlen) | Electron-Version |
|---|---|---|
| Größe | ca. 3 MB | ca. 130 MB |
| Browser-Engine | in Windows eingebautes Edge (WebView2) | mitgeliefertes Chromium |
| Voraussetzung | Windows 10/11 (WebView2 + .NET Framework 4.8 sind vorinstalliert) | keine |
| Emoji | Windows-Emoji-Schrift | Bilder wie in der VS-Code-Erweiterung |

### Entwickeln

```sh
npm install
npm run dist:win # kleine exe nach release-win/MarkdownZuPDF.exe (braucht .NET SDK)
npm start        # Electron-Version starten
npm run dist     # Electron-exe nach release/MarkdownZuPDF.exe
```

Aufbau der kleinen Version: `web/renderer.ts` bündelt die Konvertierung für den Browser
(`web/shims/` ersetzen `fs`/`path`/`os`), `win/` ist eine dünne .NET-Hülle, die das Fenster,
Dateizugriff, Dialoge und den PDF-Druck (`Page.printToPDF`) übernimmt. Alle Dateien sind in der exe
eingebettet und werden beim ersten Start nach `%LOCALAPPDATA%\MarkdownZuPDF` entpackt.

`src/core/` enthält unveränderte Kopien der Konvertierungsmodule aus vscode-markdown-pdf,
`src/converter.ts` ist die Portierung der Pipeline ohne VS-Code-API.
