// Electron main process: drag & drop window that converts Markdown files to PDF.
import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { markdownToHtmlDocument, buildElectronPdfOptions, DEFAULT_SETTINGS, Settings } from './converter';

const APP_ROOT = app.getAppPath();
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');

export interface UiOptions {
  format: string;
  orientation: 'portrait' | 'landscape';
  headerFooter: boolean;
  openAfter: boolean;
  outputDir: string; // empty = next to the source file
}

const DEFAULT_UI: UiOptions = { format: 'A4', orientation: 'portrait', headerFooter: true, openAfter: true, outputDir: '' };

function loadUiOptions(): UiOptions {
  try {
    return { ...DEFAULT_UI, ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')) };
  } catch {
    return { ...DEFAULT_UI };
  }
}

function saveUiOptions(o: UiOptions): void {
  try { fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(o, null, 2)); } catch { /* non-fatal */ }
}

// Waits until mermaid diagrams are rendered and all images are loaded (or timeout).
const WAIT_SCRIPT = `new Promise((resolve) => {
  const start = Date.now();
  const check = () => {
    const pendingMermaid = Array.from(document.querySelectorAll('.mermaid'))
      .some((el) => !el.querySelector('svg') && !el.getAttribute('data-processed'));
    const pendingImages = Array.from(document.images).some((img) => !img.complete);
    if ((!pendingMermaid && !pendingImages) || Date.now() - start > 20000) { resolve(true); }
    else { setTimeout(check, 100); }
  };
  check();
})`;

async function convertFile(mdFile: string, ui: UiOptions): Promise<{ file: string; output?: string; error?: string; warnings: string[] }> {
  let tmpHtml = '';
  let win: BrowserWindow | null = null;
  try {
    const text = fs.readFileSync(mdFile, 'utf8');
    const settings: Settings = {
      ...DEFAULT_SETTINGS,
      format: ui.format,
      orientation: ui.orientation,
      displayHeaderFooter: ui.headerFooter,
    };
    const { html, warnings } = markdownToHtmlDocument(mdFile, text, settings, APP_ROOT);

    tmpHtml = path.join(os.tmpdir(), 'md2pdf-' + process.pid + '-' + Date.now() + '.html');
    fs.writeFileSync(tmpHtml, html, 'utf8');

    win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: false },
    });
    // The rendered document must never navigate away or open windows.
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    await win.loadFile(tmpHtml);
    await win.webContents.executeJavaScript(WAIT_SCRIPT);
    const pdf = await win.webContents.printToPDF(buildElectronPdfOptions(settings, mdFile));

    const outDir = ui.outputDir && fs.existsSync(ui.outputDir) ? ui.outputDir : path.dirname(mdFile);
    const output = path.join(outDir, path.basename(mdFile).replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') + '.pdf');
    fs.writeFileSync(output, pdf);
    return { file: mdFile, output, warnings };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const hint = /EBUSY|EPERM/.test(msg) ? ' (Ist die PDF noch in einem anderen Programm geöffnet?)' : '';
    return { file: mdFile, error: msg + hint, warnings: [] };
  } finally {
    if (win && !win.isDestroyed()) { win.destroy(); }
    if (tmpHtml) { fs.rm(tmpHtml, { force: true }, () => undefined); }
  }
}

let mainWindow: BrowserWindow | null = null;

function filesFromArgv(argv: string[]): string[] {
  return argv.slice(app.isPackaged ? 1 : 2)
    .filter((a) => !a.startsWith('-') && /\.(md|markdown|mdown|mkd)$/i.test(a) && fs.existsSync(a))
    .map((a) => path.resolve(a));
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 620,
    height: 640,
    minWidth: 480,
    minHeight: 520,
    title: 'Markdown zu PDF',
    backgroundColor: '#f6f4ef',
    autoHideMenuBar: true,
    icon: path.join(APP_ROOT, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.setMenu(null);
  mainWindow.loadFile(path.join(APP_ROOT, 'ui', 'index.html'));
  // Dropping a file outside the drop zone must not navigate the UI to it.
  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());

  const initial = filesFromArgv(process.argv);
  if (initial.length) {
    mainWindow.webContents.once('did-finish-load', () => mainWindow?.webContents.send('files-from-os', initial));
  }
}

// Single instance: files opened while running are forwarded to the open window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!mainWindow) { return; }
    if (mainWindow.isMinimized()) { mainWindow.restore(); }
    mainWindow.focus();
    const files = filesFromArgv(argv);
    if (files.length) { mainWindow.webContents.send('files-from-os', files); }
  });

  app.whenReady().then(async () => {
    // Headless mode: `--convert a.md [b.md ...]` converts and exits (exit code 1 on failure).
    if (process.argv.includes('--convert')) {
      let failed = false;
      for (const f of filesFromArgv(process.argv)) {
        const r = await convertFile(f, { ...loadUiOptions(), outputDir: '' });
        if (r.error) { failed = true; console.error('FEHLER ' + f + ': ' + r.error); }
        else { console.log('OK ' + r.output + (r.warnings.length ? ' (' + r.warnings.join('; ') + ')' : '')); }
      }
      app.exit(failed ? 1 : 0);
      return;
    }
    ipcMain.handle('get-options', () => loadUiOptions());
    ipcMain.handle('set-options', (_e, o: UiOptions) => saveUiOptions({ ...DEFAULT_UI, ...o }));
    ipcMain.handle('pick-files', async () => {
      const r = await dialog.showOpenDialog(mainWindow!, {
        title: 'Markdown-Dateien auswählen',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd'] }, { name: 'Alle Dateien', extensions: ['*'] }],
      });
      return r.canceled ? [] : r.filePaths;
    });
    ipcMain.handle('pick-folder', async () => {
      const r = await dialog.showOpenDialog(mainWindow!, { title: 'Zielordner wählen', properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? '' : r.filePaths[0];
    });
    ipcMain.handle('convert', async (_e, file: string) => {
      const ui = loadUiOptions();
      const result = await convertFile(file, ui);
      if (result.output && ui.openAfter) { shell.openPath(result.output); }
      return result;
    });
    ipcMain.handle('show-in-folder', (_e, p: string) => shell.showItemInFolder(p));
    ipcMain.handle('open-file', (_e, p: string) => shell.openPath(p));

    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}
