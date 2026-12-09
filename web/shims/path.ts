// Minimal Windows path implementation for the browser bundle (replaces Node's 'path').
const isSep = (c: string) => c === '\\' || c === '/';

function splitRoot(p: string): { root: string; rest: string } {
  const m = /^([a-zA-Z]:)?([\\/]*)/.exec(p)!;
  const drive = m[1] || '';
  const slash = m[2] ? '\\' : '';
  // UNC paths (\\server\share) keep their double leading separator.
  const root = !drive && m[2].length >= 2 ? '\\\\' : drive + slash;
  return { root, rest: p.slice(m[0].length) };
}

export function normalize(p: string): string {
  if (!p) { return '.'; }
  const { root, rest } = splitRoot(p);
  const out: string[] = [];
  for (const part of rest.split(/[\\/]+/)) {
    if (!part || part === '.') { continue; }
    if (part === '..') {
      if (out.length && out[out.length - 1] !== '..') { out.pop(); }
      else if (!root) { out.push('..'); }
    } else { out.push(part); }
  }
  const body = out.join('\\');
  return root + body || (root ? root : '.');
}

export function isAbsolute(p: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(p) || (p.length > 0 && isSep(p[0]));
}

export function join(...parts: string[]): string {
  const filtered = parts.filter((x) => x && x.length);
  return filtered.length ? normalize(filtered.join('\\')) : '.';
}

export function resolve(...parts: string[]): string {
  let acc = '';
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (!p) { continue; }
    acc = acc ? p + '\\' + acc : p;
    if (/^[a-zA-Z]:[\\/]/.test(p) || /^[\\/]{2}/.test(p)) { break; }
  }
  return normalize(acc);
}

export function dirname(p: string): string {
  const { root, rest } = splitRoot(p);
  const trimmed = rest.replace(/[\\/]+$/, '');
  const i = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  if (i < 0) { return root || '.'; }
  return root + trimmed.slice(0, i);
}

export function basename(p: string, ext?: string): string {
  const trimmed = p.replace(/[\\/]+$/, '');
  let base = trimmed.slice(Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/')) + 1);
  base = base.replace(/^[a-zA-Z]:/, '');
  if (ext && base.endsWith(ext) && base !== ext) { base = base.slice(0, -ext.length); }
  return base;
}

export function extname(p: string): string {
  const base = basename(p);
  const i = base.lastIndexOf('.');
  return i <= 0 ? '' : base.slice(i);
}

export function parse(p: string): { root: string; dir: string; base: string; ext: string; name: string } {
  const ext = extname(p);
  const base = basename(p);
  return { root: splitRoot(p).root, dir: dirname(p), base, ext, name: ext ? base.slice(0, -ext.length) : base };
}

export function relative(from: string, to: string): string {
  const a = resolve(from).split('\\').filter(Boolean);
  const b = resolve(to).split('\\').filter(Boolean);
  if (a[0]?.toLowerCase() !== b[0]?.toLowerCase()) { return resolve(to); }
  let i = 0;
  while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) { i++; }
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('\\');
}

export const sep = '\\';
export const delimiter = ';';
const api = { normalize, isAbsolute, join, resolve, dirname, basename, extname, parse, relative, sep, delimiter } as Record<string, unknown>;
api.win32 = api;
api.posix = api;
export const win32 = api;
export const posix = api;
export default api;
