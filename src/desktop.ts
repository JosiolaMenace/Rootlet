// Bridge to the native desktop shell (Tauri). Everything here is a no-op in the browser build.

const T: any = typeof window !== 'undefined' ? (window as any).__TAURI__ : undefined;
export const isDesktop = !!T;

export interface LibraryFile { path: string; name: string; modified: number; size: number }

function invoke<R>(cmd: string, args?: unknown, options?: { headers?: Record<string, string> }): Promise<R> {
  return T.core.invoke(cmd, args, options);
}

const enc = (s: string) => encodeURIComponent(s);

export const libraryDir = () => invoke<string>('library_dir');
export const listLibrary = () => invoke<LibraryFile[]>('list_library');

export async function readFile(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const r = await invoke<ArrayBuffer | number[]>('read_file', { path });
  return r instanceof ArrayBuffer ? new Uint8Array(r) : new Uint8Array(r);
}

/** Writes a tree file into Documents/Rootlet/Arbres and returns its final path. */
export function writeLibraryFile(name: string, treeId: string, bytes: Uint8Array, previous?: string): Promise<string> {
  return invoke<string>('write_library_file', bytes, { headers: { 'x-file-name': enc(name), 'x-tree-id': enc(treeId), 'x-replace': enc(previous ?? '') } });
}

export const trashLibraryFile = (path: string) => invoke<void>('trash_library_file', { path });

const FILTERS: Record<string, string> = { ged: 'Fichier GEDCOM', rootlet: 'Arbre Rootlet', png: 'Image PNG', svg: 'Image SVG', pdf: 'Document PDF', json: 'JSON' };

/** Native "Enregistrer sous" dialog. Returns the chosen path, or null if cancelled. */
export function saveFileDialog(name: string, bytes: Uint8Array): Promise<string | null> {
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  return invoke<string | null>('save_file_dialog', bytes, {
    headers: { 'x-file-name': enc(name), 'x-filter-name': enc(FILTERS[ext] ?? 'Fichier'), 'x-filter-ext': enc(ext) },
  });
}

export const reveal = (path: string) => invoke<void>('reveal', { path });
export const startupFile = () => invoke<string | null>('startup_file');

export function onOpenFile(cb: (path: string) => void) {
  if (!isDesktop) return;
  void T.event.listen('open-file', (e: { payload: string }) => cb(e.payload));
}

/** Runs `fn` before the window closes (the close waits for the returned promise). */
export function beforeClose(fn: () => Promise<void>) {
  if (!isDesktop) return;
  try {
    const win = T.window.getCurrentWindow();
    void win.onCloseRequested(async () => { try { await fn(); } catch (e) { console.error(e); } });
  } catch (e) { console.error(e); }
}

export function fileNameOf(path: string) {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Opens a page of the Rootlet repository in the default browser. */
export const openUrl = (url: string) => invoke<void>('open_url', { url });

/** Downloads and installs the latest signed update, then restarts. Resolves false when the built-in updater is not available. */
export const updateInstall = () => invoke<boolean>('update_install');

export function onUpdateProgress(cb: (done: number, total: number) => void): () => void {
  if (!T) return () => {};
  let un: (() => void) | null = null; let stopped = false;
  void T.event.listen('update-progress', (e: { payload: [number, number | null] }) => cb(e.payload[0], e.payload[1] ?? 0)).then((f: () => void) => { if (stopped) f(); else un = f; });
  return () => { stopped = true; un?.(); };
}
