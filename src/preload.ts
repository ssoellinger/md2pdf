// Exposes a minimal, typed bridge from the UI to the main process.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('md2pdf', {
  getOptions: () => ipcRenderer.invoke('get-options'),
  setOptions: (o: unknown) => ipcRenderer.invoke('set-options', o),
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  convert: (file: string) => ipcRenderer.invoke('convert', file),
  showInFolder: (p: string) => ipcRenderer.invoke('show-in-folder', p),
  openFile: (p: string) => ipcRenderer.invoke('open-file', p),
  pathsForFiles: async (files: File[]) => files.map((f) => webUtils.getPathForFile(f)),
  onFilesFromOs: (cb: (files: string[]) => void) => ipcRenderer.on('files-from-os', (_e, files) => cb(files)),
});
