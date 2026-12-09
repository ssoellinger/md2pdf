// UI logic for the drop window. Talks to the main process via window.md2pdf (preload).
const api = window.md2pdf;
const $ = (id) => document.getElementById(id);
const drop = $('drop');
const list = $('list');
let options = {};
let queue = Promise.resolve();

function renderFolder() {
  $('folderText').textContent = options.outputDir || 'Neben der Markdown-Datei';
  $('folderReset').hidden = !options.outputDir;
}

async function init() {
  options = await api.getOptions();
  $('format').value = options.format;
  $('orientation').value = options.orientation;
  $('headerFooter').checked = options.headerFooter;
  $('openAfter').checked = options.openAfter;
  renderFolder();
}

function save() {
  options.format = $('format').value;
  options.orientation = $('orientation').value;
  options.headerFooter = $('headerFooter').checked;
  options.openAfter = $('openAfter').checked;
  api.setOptions(options);
}
['format', 'orientation', 'headerFooter', 'openAfter'].forEach((id) => $(id).addEventListener('change', save));

$('folder').addEventListener('click', async (e) => {
  if (e.target.id === 'folderReset') { options.outputDir = ''; renderFolder(); save(); return; }
  const dir = await api.pickFolder();
  if (dir) { options.outputDir = dir; renderFolder(); save(); }
});

function addItem(file) {
  $('empty')?.remove();
  const li = document.createElement('li');
  li.className = 'busy';
  const name = file.split(/[\\/]/).pop();
  li.innerHTML = '<span class="dot"></span><span class="name"><b></b><small>Wird umgewandelt …</small></span>';
  li.querySelector('b').textContent = name;
  list.prepend(li);
  return li;
}

function enqueue(files) {
  for (const file of files) {
    const li = addItem(file);
    queue = queue.then(async () => {
      const r = await api.convert(file);
      const small = li.querySelector('small');
      if (r.error) {
        li.className = 'err';
        small.textContent = 'Fehler: ' + r.error;
        return;
      }
      li.className = 'ok';
      small.textContent = r.output + (r.warnings.length ? '  ·  Hinweis: ' + r.warnings.join('; ') : '');
      small.title = small.textContent;
      const open = document.createElement('a');
      open.textContent = 'Öffnen';
      open.onclick = () => api.openFile(r.output);
      const show = document.createElement('a');
      show.textContent = 'Ordner';
      show.onclick = () => api.showInFolder(r.output);
      li.append(open, show);
    });
  }
}

drop.addEventListener('click', async () => enqueue(await api.pickFiles()));
drop.addEventListener('keydown', async (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enqueue(await api.pickFiles()); }
});

// Accept drops anywhere in the window; highlight the zone while dragging.
let depth = 0;
document.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
document.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  depth = 0;
  drop.classList.remove('over');
  const paths = await api.pathsForFiles(Array.from(e.dataTransfer.files));
  const files = paths.filter((p) => p && /\.(md|markdown|mdown|mkd|txt)$/i.test(p));
  if (files.length) { enqueue(files); }
});

api.onFilesFromOs((files) => enqueue(files));
init();
