// window.md2pdf for the WebView2 (.NET) host: same API as the Electron preload,
// implemented over chrome.webview messages. Options live in localStorage.
(() => {
  if (!window.chrome || !window.chrome.webview) { return; }
  const wv = window.chrome.webview;
  const pending = new Map();
  const listeners = [];
  let seq = 0;
  wv.addEventListener('message', (e) => {
    const m = e.data;
    if (m.type === 'reply') {
      const done = pending.get(m.id);
      if (done) { pending.delete(m.id); done(m.result); }
    } else if (m.type === 'files') {
      listeners.forEach((cb) => cb(m.files));
    }
  });
  const call = (cmd, arg, objects) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    const msg = { id, cmd, arg: arg === undefined ? null : arg };
    if (objects) { wv.postMessageWithAdditionalObjects(msg, objects); } else { wv.postMessage(msg); }
  });
  const KEY = 'md2pdf-options';
  const DEFAULTS = { format: 'A4', orientation: 'portrait', headerFooter: true, openAfter: true, outputDir: '' };
  const getOptions = async () => {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
  };
  window.md2pdf = {
    getOptions,
    setOptions: async (o) => localStorage.setItem(KEY, JSON.stringify(o)),
    pickFiles: () => call('pickFiles'),
    pickFolder: () => call('pickFolder'),
    convert: async (file) => call('convert', { file, options: await getOptions() }),
    showInFolder: (p) => call('showInFolder', p),
    openFile: (p) => call('openFile', p),
    pathsForFiles: (files) => (files.length ? call('paths', null, files) : Promise.resolve([])),
    onFilesFromOs: (cb) => listeners.push(cb),
  };
})();
