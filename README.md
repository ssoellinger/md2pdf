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

## Entwickeln

```sh
npm install
npm start        # App starten
npm run dist     # portable exe nach release/MarkdownZuPDF.exe
```

`src/core/` enthält unveränderte Kopien der Konvertierungsmodule aus vscode-markdown-pdf,
`src/converter.ts` ist die Portierung der Pipeline ohne VS-Code-API.
