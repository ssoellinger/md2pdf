// Browser replacement for Node's 'os' (only homedir is referenced by the core).
export function homedir(): string { return ''; }
export function tmpdir(): string { return ''; }
export default { homedir, tmpdir };
