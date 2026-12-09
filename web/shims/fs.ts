// Synchronous file access for the browser bundle, backed by the .NET host object
// registered as chrome.webview.hostObjects.fs (see win/HostFs.cs).
interface HostFs {
  ReadText(path: string): string;
  Exists(path: string): boolean;
  IsDirectory(path: string): boolean;
}

function host(): HostFs {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (window as any).chrome.webview.hostObjects.sync.fs as HostFs;
}

function enoent(p: string): Error {
  const e = new Error("ENOENT: no such file or directory, '" + p + "'") as Error & { code: string };
  e.code = 'ENOENT';
  return e;
}

export function existsSync(p: string): boolean {
  try { return !!host().Exists(String(p)); } catch { return false; }
}

export function accessSync(p: string): void {
  if (!existsSync(p)) { throw enoent(p); }
}

export function statSync(p: string): { isDirectory(): boolean; isFile(): boolean } {
  if (!existsSync(p)) { throw enoent(p); }
  const dir = !!host().IsDirectory(String(p));
  return { isDirectory: () => dir, isFile: () => !dir };
}

export function readFileSync(p: string, encoding?: string | null | { encoding?: string }): string {
  const enc = typeof encoding === 'object' && encoding !== null ? encoding.encoding : encoding;
  if (!enc) { throw new Error('Binary reads are not supported in the browser build: ' + p); }
  if (!existsSync(p)) { throw enoent(p); }
  return host().ReadText(String(p));
}

export default { existsSync, accessSync, statSync, readFileSync };
