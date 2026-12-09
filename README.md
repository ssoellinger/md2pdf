# Markdown zu PDF

Eigenständige Windows-App (Electron), die Markdown-Dateien in PDF umwandelt – ohne VS Code.
Die Markdown-Engine stammt aus [vscode-markdown-pdf](https://github.com/yzane/vscode-markdown-pdf) (MIT, © yzane),
daher sieht das Ergebnis genauso aus wie mit der Erweiterung.

Unterstützt: GFM-Tabellen, Checkboxen, Syntax-Highlighting, Emoji, KaTeX-Formeln, Mermaid (offline), PlantUML, `:::`-Container, Includes, YAML-Front-Matter.

## Benutzung

- `.md`-Dateien ins Fenster ziehen oder klicken und auswählen
- Papierformat, Ausrichtung, Kopf-/Fußzeile und Speicherort einstellen (wird gemerkt)
- `.md`-Datei auf die `.exe` ziehen oder „Öffnen mit“ → wird direkt umgewandelt
- Kommandozeile: `MarkdownZuPDF.exe --convert datei.md [weitere.md ...]`

## Zwei Varianten

| | Kleine Version (empfohlen) | Electron-Version |
|---|---|---|
| Größe | ca. 3 MB | ca. 130 MB |
| Browser-Engine | in Windows eingebautes Edge (WebView2) | mitgeliefertes Chromium |
| Voraussetzung | Windows 10/11 (WebView2 + .NET Framework 4.8 sind vorinstalliert) | keine |
| Emoji | Windows-Emoji-Schrift | Bilder wie in der VS-Code-Erweiterung |

## Entwickeln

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
