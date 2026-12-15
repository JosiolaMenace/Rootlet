// Global application state & actions.
import { signal } from '@preact/signals';
import type { TreeData, TreeMeta } from './model/types';
import { TreeStore, emptyTree, newId } from './model/store';
import * as db from './model/db';
import { importGedcom } from './gedcom/import';
import { exportGedcom, type ExportOptions } from './gedcom/export';
import { exportCsv } from './gedcom/csv';
import { generateTree } from './model/sample';
import { onSettings } from './model/settings';
import * as desk from './desktop';
import { currentLang, tr, trn } from './i18n';

export type View = 'family' | 'pedigree' | 'descendants' | 'fan' | 'list' | 'map' | 'charts' | 'tools';
export type Relation = 'father' | 'mother' | 'brother' | 'sister' | 'spouse' | 'son' | 'daughter' | 'sibling' | 'child' | 'parent' | 'person';

export type ModalSpec =
  | { type: 'person'; pid: string; tab?: string }
  | { type: 'quickAdd'; relation: Relation; anchor?: string; famId?: string }
  | { type: 'link'; relation: Relation; anchor: string }
  | { type: 'trees' }
  | { type: 'import'; file?: File }
  | { type: 'export' }
  | { type: 'confirm'; title: string; message: string; ok: string; danger?: boolean; onOk: () => void }
  | { type: 'merge'; a: string; b?: string }
  | { type: 'photo'; photoId: string }
  | { type: 'help' }
  | { type: 'relationship'; a: string; b?: string }
  | { type: 'parents'; pid: string }
  | { type: 'newTree' }
  | { type: 'pick'; title: string; onPick: (id: string) => void }
  | { type: 'placeEdit'; place: string }
  | { type: 'mapPrint' };

export interface Toast { id: number; text: string; kind?: 'err'; action?: { label: string; run: () => void } }

export const trees = signal<TreeMeta[]>([]);
export const store = signal<TreeStore | null>(null);
export const version = signal(0);
export const view = signal<View>('family');
export const selected = signal<string | undefined>(undefined);
export const rootId = signal<string | undefined>(undefined);
export const saveState = signal<'saved' | 'saving' | 'error'>('saved');
export const toasts = signal<Toast[]>([]);
export const modals = signal<ModalSpec[]>([]);
export const panelOpen = signal(typeof window !== 'undefined' ? window.innerWidth > 820 : true);
export const settingsOpen = signal(false);
export const settingsVer = signal(0);
export const addOverlay = signal<{ pid: string; rect: DOMRect } | null>(null);
export const loading = signal<string | null>(null);
export const booted = signal(false);

onSettings(() => { settingsVer.value++; });

export function openModal(m: ModalSpec) { modals.value = [...modals.value, m]; }
export function closeModal() { modals.value = modals.value.slice(0, -1); }
export function closeAllModals() { modals.value = []; }

let toastId = 0;
export function toast(text: string, opts: { kind?: 'err'; action?: Toast['action']; ms?: number } = {}) {
  const t: Toast = { id: ++toastId, text, kind: opts.kind, action: opts.action };
  toasts.value = [...toasts.value.slice(-1), t];
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== t.id); }, opts.ms ?? (opts.action ? 6000 : 3200));
}

export function confirmDialog(title: string, message: string, ok: string, onOk: () => void, danger = true) {
  openModal({ type: 'confirm', title, message, ok, onOk, danger });
}

// ---------------- persistence ----------------
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let firstDirtyAt = 0;
let saving: Promise<void> | null = null;

async function flush() {
  const s = store.value;
  if (!s) return;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (saving) await saving;
  const d = s.takeDirty();
  if (!d.meta && !d.persons.size && !d.families.size && !d.photos.size) { saveState.value = 'saved'; return; }
  firstDirtyAt = 0;
  saving = db.saveDirty(s.data, d).then(() => {
    saveState.value = 'saved';
    refreshTreeList();
    scheduleMirror();
  }).catch((e) => {
    console.error(e);
    saveState.value = 'error';
    // put items back so they get saved next time
    for (const id of d.persons) s.dirty.persons.add(id);
    for (const id of d.families) s.dirty.families.add(id);
    for (const id of d.photos) s.dirty.photos.add(id);
    s.dirty.meta = true;
    toast(tr('L\'enregistrement a échoué. Vos données restent en mémoire, exportez une sauvegarde.'), { kind: 'err' });
  }).finally(() => { saving = null; });
  await saving;
}
export { flush as flushSave };

function scheduleSave() {
  saveState.value = 'saving';
  const now = Date.now();
  if (!firstDirtyAt) firstDirtyAt = now;
  if (saveTimer) clearTimeout(saveTimer);
  const wait = now - firstDirtyAt > 2000 ? 0 : 350;
  saveTimer = setTimeout(() => { void flush(); }, wait);
}

// ---------------- desktop: trees mirrored as files in Documents/Rootlet/Arbres ----------------
export const libraryPath = signal<string | null>(null);
const photoCache = new Map<string, Map<string, string>>();
let mirrorTimer: ReturnType<typeof setTimeout> | null = null;
let mirrorFirst = 0;
let mirroring: Promise<void> | null = null;

async function serializeTree(data: TreeData): Promise<string> {
  let cache = photoCache.get(data.meta.id);
  if (!cache) { cache = new Map(); photoCache.set(data.meta.id, cache); }
  if ([...data.photos.keys()].some((id) => !cache!.has(id))) {
    for (const b of await db.allBlobs(data.meta.id)) if (!cache.has(b.id)) cache.set(b.id, await blobToDataUrl(b.blob));
  }
  const photos: Record<string, string> = {};
  for (const id of data.photos.keys()) { const u = cache.get(id); if (u) photos[id] = u; }
  return JSON.stringify({
    format: 'rootlet-backup', version: 1, meta: data.meta, exported: new Date().toISOString(),
    persons: [...data.persons.values()], families: [...data.families.values()], photoMeta: [...data.photos.values()], photos,
  });
}

async function rememberFile(id: string, path: string) {
  await db.kvSet('libpath:' + id, path);
  try {
    const f = (await desk.listLibrary()).find((x) => x.path === path);
    if (f) await db.kvSet('libmtime:' + path, f.modified);
  } catch { /* ignore */ }
}

async function mirrorTree(data: TreeData) {
  const prev = await db.kvGet<string>('libpath:' + data.meta.id);
  const bytes = new TextEncoder().encode(await serializeTree(data));
  const path = await desk.writeLibraryFile(data.meta.name, data.meta.id, bytes, prev);
  await rememberFile(data.meta.id, path);
}

function scheduleMirror() {
  if (!desk.isDesktop) return;
  const now = Date.now();
  if (!mirrorFirst) mirrorFirst = now;
  if (mirrorTimer) clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(() => { void mirrorNow(); }, now - mirrorFirst > 12000 ? 0 : 2500);
}

/** Writes the open tree to its file right away (desktop). */
export async function mirrorNow() {
  const s = store.value;
  if (!desk.isDesktop || !s) return;
  if (mirrorTimer) { clearTimeout(mirrorTimer); mirrorTimer = null; }
  mirrorFirst = 0;
  if (mirroring) await mirroring;
  mirroring = mirrorTree(s.data).catch((e) => {
    console.error(e);
    toast(tr('Impossible d\'écrire le fichier de l\'arbre dans Documents/Rootlet.'), { kind: 'err' });
  }).finally(() => { mirroring = null; });
  await mirroring;
}

async function mirrorById(id: string) {
  if (!desk.isDesktop) return;
  if (store.value?.data.meta.id === id) return mirrorNow();
  const data = await db.loadTree(id);
  if (data) await mirrorTree(data).catch((e) => console.error(e));
}

/** Rebuilds a tree from a .rootlet payload and stores it (photos included). */
async function restoreData(json: any, id: string, name?: string): Promise<TreeData> {
  const meta: TreeMeta = { ...json.meta, id, name: name ?? json.meta.name };
  const data: TreeData = {
    meta,
    persons: new Map(json.persons.map((p: any) => [p.id, p])),
    families: new Map(json.families.map((f: any) => [f.id, f])),
    photos: new Map((json.photoMeta ?? []).map((p: any) => [p.id, p])),
  };
  await db.saveTreeFull(data);
  const cache = new Map<string, string>();
  for (const [pid, url] of Object.entries(json.photos ?? {})) {
    const blob = await (await fetch(url as string)).blob();
    await db.putBlob(id, pid, blob);
    cache.set(pid, url as string);
  }
  photoCache.set(id, cache);
  return data;
}

/** At startup: load trees found in Documents/Rootlet/Arbres, and write the ones missing there. */
async function syncLibrary() {
  libraryPath.value = await desk.libraryDir();
  const files = await desk.listLibrary();
  const known = new Map(trees.value.map((t) => [t.id, t]));
  const seen = new Set<string>();
  for (const f of files) {
    try {
      const lastSeen = await db.kvGet<number>('libmtime:' + f.path);
      const json = lastSeen === f.modified ? null : JSON.parse(new TextDecoder().decode(await desk.readFile(f.path)));
      if (!json) {
        // unchanged since we last wrote or read it: no need to parse it again
        for (const [id] of known) if ((await db.kvGet<string>('libpath:' + id)) === f.path) seen.add(id);
        continue;
      }
      if (json.format !== 'rootlet-backup' || !json.meta?.id) continue;
      const id = json.meta.id as string;
      if (seen.has(id)) continue;
      seen.add(id);
      const cur = known.get(id);
      if (!cur || (json.meta.updated ?? 0) > cur.updated) await restoreData(json, id);
      await rememberFile(id, f.path);
    } catch (e) { console.warn('Fichier ignoré', f.path, e); }
  }
  await refreshTreeList();
  for (const t of trees.value) if (!seen.has(t.id)) await mirrorById(t.id);
}

async function openPath(path: string) {
  const bytes = await desk.readFile(path);
  const file = new File([bytes as Uint8Array<ArrayBuffer>], desk.fileNameOf(path));
  if (/\.rootlet$/i.test(path)) await importBackup(file);
  else await importGedcomFile(file);
}

if (typeof window !== 'undefined') {
  window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
  window.addEventListener('pagehide', () => { void flush(); });
  window.addEventListener('beforeunload', (e) => { if (saveState.value === 'saving') { void flush(); e.preventDefault(); } });
}

export async function refreshTreeList() {
  trees.value = await db.listTrees();
}

function viewKey(id: string) { return `rootlet.view.${id}`; }

function attach(data: TreeData) {
  const s = new TreeStore(data);
  s.onDirty = scheduleSave;
  s.subscribe(() => {
    version.value = s.version;
    const sel = selected.value;
    if (sel && !s.data.persons.has(sel)) selected.value = rootId.value && s.data.persons.has(rootId.value) ? rootId.value : undefined;
    if (rootId.value && !s.data.persons.has(rootId.value)) setRoot(s.data.meta.homeId ?? s.data.persons.keys().next().value);
  });
  store.value = s;
  version.value = 0;
  let saved: { root?: string; view?: View; sel?: string } = {};
  try { saved = JSON.parse(localStorage.getItem(viewKey(data.meta.id)) ?? '{}'); } catch { /* ignore */ }
  const first = data.meta.homeId ?? data.meta.rootId ?? data.persons.keys().next().value;
  const r = saved.root && data.persons.has(saved.root) ? saved.root : first;
  rootId.value = r;
  selected.value = saved.sel && data.persons.has(saved.sel) ? saved.sel : r;
  if (saved.view) view.value = saved.view;
  try { localStorage.setItem('rootlet.last', data.meta.id); } catch { /* ignore */ }
}

export function rememberView() {
  const s = store.value;
  if (!s) return;
  try { localStorage.setItem(viewKey(s.data.meta.id), JSON.stringify({ root: rootId.value, view: view.value, sel: selected.value })); } catch { /* ignore */ }
}

export function setRoot(pid?: string) {
  rootId.value = pid;
  if (pid) selected.value = pid;
  rememberView();
}
export function select(pid?: string) {
  selected.value = pid;
  rememberView();
}
export function setView(v: View) {
  view.value = v;
  addOverlay.value = null;
  rememberView();
}

/** Writes pending changes (database, and the tree file on desktop). */
export async function saveAll() {
  await flush();
  if (desk.isDesktop) await mirrorNow();
}

export async function boot() {
  try {
    await refreshTreeList();
    if (desk.isDesktop) {
      try { await syncLibrary(); } catch (e) { console.error(e); }
      desk.beforeClose(async () => { await flush(); await mirrorNow(); });
      desk.onOpenFile((p) => { void openPath(p); });
      const initial = await desk.startupFile().catch(() => null);
      if (initial) { await openPath(initial); return; }
    }
    const last = localStorage.getItem('rootlet.last');
    const target = trees.value.find((t) => t.id === last) ?? trees.value[0];
    if (target) await openTree(target.id);
    void db.requestPersistence();
  } catch (e) {
    console.error(e);
    toast(tr('Le stockage local du navigateur est indisponible : les modifications ne seront pas conservées. Pensez à exporter.'), { kind: 'err', ms: 9000 });
  } finally {
    booted.value = true;
  }
}

export async function openTree(id: string) {
  await flush();
  loading.value = tr('Ouverture de l’arbre…');
  try {
    const data = await db.loadTree(id);
    if (!data) { toast(tr('Arbre introuvable.'), { kind: 'err' }); return; }
    attach(data);
  } finally { loading.value = null; }
}

export function closeTree() {
  void flush();
  store.value = null;
  try { localStorage.removeItem('rootlet.last'); } catch { /* ignore */ }
}

export async function createTree(name: string): Promise<void> {
  await flush();
  const t = emptyTree(name.trim() || tr('Mon arbre'));
  await db.saveTreeFull(t);
  attach(t);
  await refreshTreeList();
  void mirrorNow();
}

export async function createSampleTree() {
  await flush();
  loading.value = tr('Création de l’arbre d’exemple…');
  await new Promise((r) => setTimeout(r, 30));
  const t = generateTree(320, Math.floor(Math.random() * 1000), tr('Famille Exemple'));
  await db.saveTreeFull(t);
  attach(t);
  await refreshTreeList();
  loading.value = null;
  view.value = 'family';
  void mirrorNow();
}

export async function importGedcomFile(file: File, mode: 'new' | 'replace' = 'new') {
  await flush();
  loading.value = tr('Import du fichier GEDCOM…');
  await new Promise((r) => setTimeout(r, 30));
  try {
    const buf = await file.arrayBuffer();
    const { tree, report } = importGedcom(buf, file.name.replace(/\.(ged|gedcom|txt)$/i, ''));
    if (mode === 'replace' && store.value) {
      tree.meta.id = store.value.data.meta.id;
      tree.meta.name = store.value.data.meta.name;
    }
    if (!tree.persons.size) { toast(tr('Aucune personne trouvée dans ce fichier.'), { kind: 'err' }); return; }
    await db.saveTreeFull(tree);
    attach(tree);
    view.value = 'family';
    await refreshTreeList();
    void mirrorNow();
    toast(trn(report.persons, '{0} personne importée', '{0} personnes importées') + ', ' + trn(report.families, '{0} famille', '{0} familles') + (report.warnings.length ? ' (' + trn(report.warnings.length, '{0} avertissement', '{0} avertissements') + ')' : '') + '.');
    if (report.warnings.length) console.warn(report.warnings);
  } catch (e) {
    console.error(e);
    toast(tr('Impossible de lire ce fichier GEDCOM.'), { kind: 'err' });
  } finally { loading.value = null; }
}

/** Saves a file: native "Enregistrer sous" dialog on desktop, browser download otherwise. */
export async function download(name: string, content: BlobPart, type: string, done?: string): Promise<boolean> {
  const blob = new Blob([content], { type });
  if (desk.isDesktop) {
    try {
      const path = await desk.saveFileDialog(name, new Uint8Array(await blob.arrayBuffer()));
      if (!path) return false;
      toast(`${done ?? tr('Fichier enregistré')} : ${desk.fileNameOf(path)}`, { action: { label: tr('Afficher'), run: () => { void desk.reveal(path); } } });
      return true;
    } catch (e) {
      console.error(e);
      toast(tr('L\'enregistrement du fichier a échoué.'), { kind: 'err' });
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  if (done) toast(done + '.');
  return true;
}

function safeName(s: string) { return s.replace(/[\\/:*?"<>|&#']+/g, ' ').replace(/\s+/g, ' ').trim() || 'arbre'; }

export function exportCurrentGedcom(opts: ExportOptions = {}) {
  const s = store.value;
  if (!s) return;
  const txt = exportGedcom(s.data, opts);
  download(`${safeName(s.data.meta.name)}.ged`, '﻿' + txt, 'text/plain;charset=utf-8');
  toast(tr('Fichier GEDCOM exporté.'));
}

/** Same GEDCOM content in a .txt file, for tools (AI assistants…) that refuse the .ged extension. */
export function exportCurrentGedcomTxt(opts: ExportOptions = {}) {
  const s = store.value;
  if (!s) return;
  void download(`${safeName(s.data.meta.name)} GEDCOM.txt`, '\ufeff' + exportGedcom(s.data, opts), 'text/plain;charset=utf-8', tr('Fichier texte exporté'));
}

/** One row per person. ";" outside English so that Excel opens it in columns directly. */
export function exportCurrentCsv(opts: ExportOptions = {}) {
  const s = store.value;
  if (!s) return;
  const csv = exportCsv(s.data, { privatizeLiving: opts.privatizeLiving, sep: currentLang() === 'en' ? ',' : ';' });
  void download(`${safeName(s.data.meta.name)}.csv`, '\ufeff' + csv, 'text/csv;charset=utf-8', tr('Fichier CSV exporté'));
}

// ---------- full backup (.rootlet = JSON + photos) ----------
async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });
}

export async function exportBackup() {
  const s = store.value;
  if (!s) return;
  await flush();
  loading.value = tr('Préparation de la sauvegarde…');
  let json: string;
  try { json = await serializeTree(s.data); } finally { loading.value = null; }
  const d = new Date();
  await download(`${safeName(s.data.meta.name)} ${d.toISOString().slice(0, 10)}.rootlet`, json, 'application/json', tr('Sauvegarde complète enregistrée (photos incluses)'));
}

export async function importBackup(file: File) {
  await flush();
  loading.value = tr('Ouverture de l’arbre…');
  try {
    const json = JSON.parse(await file.text());
    if (json.format !== 'rootlet-backup') throw new Error('format');
    const existing = trees.value.find((t) => t.id === json.meta.id);
    let data: TreeData;
    if (desk.isDesktop && existing) {
      // Opening a file of a tree we already have: keep the most recent version.
      if ((json.meta.updated ?? 0) > existing.updated) data = await restoreData(json, existing.id);
      else { const d = await db.loadTree(existing.id); if (!d) throw new Error('load'); data = d; }
    } else if (existing) {
      data = await restoreData(json, newId('T'), json.meta.name + (trees.value.some((t) => t.name === json.meta.name) ? tr(' (restauré)') : ''));
    } else {
      data = await restoreData(json, json.meta.id ?? newId('T'));
    }
    attach(data);
    await refreshTreeList();
    void mirrorNow();
    toast(`${data.meta.name} : ${trn(data.persons.size, '{0} personne', '{0} personnes')}.`);
  } catch (e) {
    console.error(e);
    toast(tr('Ce fichier n\'est pas une sauvegarde Rootlet valide.'), { kind: 'err' });
  } finally { loading.value = null; }
}

export async function deleteTreeById(id: string) {
  if (store.value?.data.meta.id === id) { store.value = null; try { localStorage.removeItem('rootlet.last'); } catch { /* */ } }
  await db.deleteTree(id);
  if (desk.isDesktop) {
    const path = await db.kvGet<string>('libpath:' + id);
    if (path) await desk.trashLibraryFile(path).catch((e) => console.error(e));
  }
  await refreshTreeList();
}

export async function duplicateTree(id: string) {
  const data = await db.loadTree(id);
  if (!data) return;
  const nid = newId('T');
  const copy: TreeData = { ...data, meta: { ...data.meta, id: nid, name: data.meta.name + ' (copie)', created: Date.now(), updated: Date.now() } };
  await db.saveTreeFull(copy);
  for (const b of await db.allBlobs(id)) await db.putBlob(nid, b.id, b.blob);
  await refreshTreeList();
  await mirrorById(nid);
  toast(tr('Arbre dupliqué.'));
}

export async function renameCurrent(name: string) {
  const s = store.value;
  if (!s || !name.trim()) return;
  s.transact(tr('Renommer l’arbre'), (tx) => tx.setMeta({ name: name.trim() }));
}

export { mirrorById };

/** Where trees are stored, for user-facing texts. */
export function storageWhere() {
  return desk.isDesktop ? tr('sur cet ordinateur, dans Documents/Rootlet') : tr('dans ce navigateur');
}

export function revealLibrary() {
  if (libraryPath.value) void desk.reveal(libraryPath.value);
}

export function undo() {
  const s = store.value;
  if (!s?.canUndo()) return;
  const l = s.undo();
  toast(tr('Annulé : {0}', l), { action: { label: tr('Rétablir'), run: redo } });
}
export function redo() {
  const s = store.value;
  if (!s?.canRedo()) return;
  const l = s.redo();
  toast(tr('Rétabli : {0}', l));
}
