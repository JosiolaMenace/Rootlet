// Global application state & actions.
import { signal } from '@preact/signals';
import type { TreeData, TreeMeta } from './model/types';
import { TreeStore, emptyTree, newId } from './model/store';
import * as db from './model/db';
import { importGedcom } from './gedcom/import';
import { exportGedcom, type ExportOptions } from './gedcom/export';
import { generateTree } from './model/sample';
import { onSettings } from './model/settings';

export type View = 'family' | 'pedigree' | 'descendants' | 'fan' | 'list' | 'charts' | 'tools';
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
  | { type: 'pick'; title: string; onPick: (id: string) => void };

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
  }).catch((e) => {
    console.error(e);
    saveState.value = 'error';
    // put items back so they get saved next time
    for (const id of d.persons) s.dirty.persons.add(id);
    for (const id of d.families) s.dirty.families.add(id);
    for (const id of d.photos) s.dirty.photos.add(id);
    s.dirty.meta = true;
    toast("L'enregistrement a échoué. Vos données restent en mémoire, exportez une sauvegarde.", { kind: 'err' });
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

export async function boot() {
  try {
    await refreshTreeList();
    const last = localStorage.getItem('rootlet.last');
    const target = trees.value.find((t) => t.id === last) ?? trees.value[0];
    if (target) await openTree(target.id);
    void db.requestPersistence();
  } catch (e) {
    console.error(e);
    toast("Le stockage local du navigateur est indisponible : les modifications ne seront pas conservées. Pensez à exporter.", { kind: 'err', ms: 9000 });
  } finally {
    booted.value = true;
  }
}

export async function openTree(id: string) {
  await flush();
  loading.value = 'Ouverture de l’arbre…';
  try {
    const data = await db.loadTree(id);
    if (!data) { toast('Arbre introuvable.', { kind: 'err' }); return; }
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
  const t = emptyTree(name.trim() || 'Mon arbre');
  await db.saveTreeFull(t);
  attach(t);
  await refreshTreeList();
}

export async function createSampleTree() {
  await flush();
  loading.value = 'Création de l’arbre d’exemple…';
  await new Promise((r) => setTimeout(r, 30));
  const t = generateTree(320, Math.floor(Math.random() * 1000), 'Famille Exemple');
  await db.saveTreeFull(t);
  attach(t);
  await refreshTreeList();
  loading.value = null;
  view.value = 'family';
}

export async function importGedcomFile(file: File, mode: 'new' | 'replace' = 'new') {
  await flush();
  loading.value = 'Import du fichier GEDCOM…';
  await new Promise((r) => setTimeout(r, 30));
  try {
    const buf = await file.arrayBuffer();
    const { tree, report } = importGedcom(buf, file.name.replace(/\.(ged|gedcom|txt)$/i, ''));
    if (mode === 'replace' && store.value) {
      tree.meta.id = store.value.data.meta.id;
      tree.meta.name = store.value.data.meta.name;
    }
    if (!tree.persons.size) { toast('Aucune personne trouvée dans ce fichier.', { kind: 'err' }); return; }
    await db.saveTreeFull(tree);
    attach(tree);
    view.value = 'family';
    await refreshTreeList();
    toast(`${report.persons.toLocaleString('fr')} personnes et ${report.families.toLocaleString('fr')} familles importées${report.warnings.length ? ` (${report.warnings.length} avertissements)` : ''}.`);
    if (report.warnings.length) console.warn(report.warnings);
  } catch (e) {
    console.error(e);
    toast("Impossible de lire ce fichier GEDCOM.", { kind: 'err' });
  } finally { loading.value = null; }
}

export function download(name: string, content: BlobPart, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function safeName(s: string) { return s.replace(/[\\/:*?"<>|&#']+/g, ' ').replace(/\s+/g, ' ').trim() || 'arbre'; }

export function exportCurrentGedcom(opts: ExportOptions = {}) {
  const s = store.value;
  if (!s) return;
  const txt = exportGedcom(s.data, opts);
  download(`${safeName(s.data.meta.name)}.ged`, '﻿' + txt, 'text/plain;charset=utf-8');
  toast('Fichier GEDCOM exporté.');
}

// ---------- full backup (.rootlet = JSON + photos) ----------
async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });
}

export async function exportBackup() {
  const s = store.value;
  if (!s) return;
  await flush();
  loading.value = 'Préparation de la sauvegarde…';
  try {
    const blobs = await db.allBlobs(s.data.meta.id);
    const photos: Record<string, string> = {};
    for (const b of blobs) photos[b.id] = await blobToDataUrl(b.blob);
    const payload = {
      format: 'rootlet-backup', version: 1, exported: new Date().toISOString(),
      meta: s.data.meta, persons: [...s.data.persons.values()], families: [...s.data.families.values()], photoMeta: [...s.data.photos.values()], photos,
    };
    const d = new Date();
    download(`${safeName(s.data.meta.name)} ${d.toISOString().slice(0, 10)}.rootlet`, JSON.stringify(payload), 'application/json');
    toast('Sauvegarde complète exportée (photos incluses).');
  } finally { loading.value = null; }
}

export async function importBackup(file: File) {
  await flush();
  loading.value = 'Restauration de la sauvegarde…';
  try {
    const json = JSON.parse(await file.text());
    if (json.format !== 'rootlet-backup') throw new Error('format');
    const id = newId('T');
    const meta: TreeMeta = { ...json.meta, id, name: json.meta.name + (trees.value.some((t) => t.name === json.meta.name) ? ' (restauré)' : '') };
    const data: TreeData = {
      meta,
      persons: new Map(json.persons.map((p: any) => [p.id, p])),
      families: new Map(json.families.map((f: any) => [f.id, f])),
      photos: new Map((json.photoMeta ?? []).map((p: any) => [p.id, p])),
    };
    await db.saveTreeFull(data);
    for (const [pid, url] of Object.entries(json.photos ?? {})) {
      const blob = await (await fetch(url as string)).blob();
      await db.putBlob(id, pid, blob);
    }
    attach(data);
    await refreshTreeList();
    toast(`Sauvegarde restaurée : ${data.persons.size.toLocaleString('fr')} personnes.`);
  } catch (e) {
    console.error(e);
    toast("Ce fichier n'est pas une sauvegarde Rootlet valide.", { kind: 'err' });
  } finally { loading.value = null; }
}

export async function deleteTreeById(id: string) {
  if (store.value?.data.meta.id === id) { store.value = null; try { localStorage.removeItem('rootlet.last'); } catch { /* */ } }
  await db.deleteTree(id);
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
  toast('Arbre dupliqué.');
}

export async function renameCurrent(name: string) {
  const s = store.value;
  if (!s || !name.trim()) return;
  s.transact('Renommer l’arbre', (tx) => tx.setMeta({ name: name.trim() }));
}

export function undo() {
  const s = store.value;
  if (!s?.canUndo()) return;
  const l = s.undo();
  toast(`Annulé : ${l}`, { action: { label: 'Rétablir', run: redo } });
}
export function redo() {
  const s = store.value;
  if (!s?.canRedo()) return;
  const l = s.redo();
  toast(`Rétabli : ${l}`);
}
