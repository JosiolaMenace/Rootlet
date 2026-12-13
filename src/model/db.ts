// IndexedDB persistence: every tree lives locally in the browser, saved incrementally.
import type { Dirty } from './store';
import type { Family, Person, PhotoMeta, TreeData, TreeMeta } from './types';
import { tr } from '../i18n';

const DB_NAME = 'rootlet';
const VERSION = 1;
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('trees', { keyPath: 'id' });
      for (const s of ['persons', 'families', 'photos', 'blobs']) {
        const os = db.createObjectStore(s, { keyPath: ['tree', 'id'] });
        os.createIndex('tree', 'tree');
      }
      db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(tr('Base de données bloquée par un autre onglet.')));
  });
  return dbp;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new Error(tr('Transaction annulée')));
  });
}
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export async function listTrees(): Promise<TreeMeta[]> {
  const db = await open();
  const all = await req(db.transaction('trees').objectStore('trees').getAll()) as TreeMeta[];
  return all.sort((a, b) => b.updated - a.updated);
}

export async function loadTree(id: string): Promise<TreeData | null> {
  const db = await open();
  const tx = db.transaction(['trees', 'persons', 'families', 'photos']);
  const meta = await req(tx.objectStore('trees').get(id)) as TreeMeta | undefined;
  if (!meta) return null;
  const range = IDBKeyRange.only(id);
  const [ps, fs, phs] = await Promise.all([
    req(tx.objectStore('persons').index('tree').getAll(range)),
    req(tx.objectStore('families').index('tree').getAll(range)),
    req(tx.objectStore('photos').index('tree').getAll(range)),
  ]);
  const strip = <T>(o: any): T => { delete o.tree; return o as T; };
  return {
    meta,
    persons: new Map((ps as any[]).map((p) => [p.id, strip<Person>(p)])),
    families: new Map((fs as any[]).map((f) => [f.id, strip<Family>(f)])),
    photos: new Map((phs as any[]).map((f) => [f.id, strip<PhotoMeta>(f)])),
  };
}

export async function saveTreeFull(t: TreeData): Promise<void> {
  const db = await open();
  await clearTreeRecords(t.meta.id, false);
  const tx = db.transaction(['trees', 'persons', 'families', 'photos'], 'readwrite');
  tx.objectStore('trees').put(t.meta);
  const ps = tx.objectStore('persons');
  for (const p of t.persons.values()) ps.put({ ...p, tree: t.meta.id });
  const fs = tx.objectStore('families');
  for (const f of t.families.values()) fs.put({ ...f, tree: t.meta.id });
  const phs = tx.objectStore('photos');
  for (const f of t.photos.values()) phs.put({ ...f, tree: t.meta.id });
  await done(tx);
}

export async function saveDirty(t: TreeData, d: Dirty): Promise<void> {
  const db = await open();
  const tx = db.transaction(['trees', 'persons', 'families', 'photos', 'blobs'], 'readwrite');
  const tid = t.meta.id;
  if (d.meta) tx.objectStore('trees').put(t.meta);
  const ps = tx.objectStore('persons');
  for (const id of d.persons) {
    const p = t.persons.get(id);
    if (p) ps.put({ ...p, tree: tid }); else ps.delete([tid, id]);
  }
  const fs = tx.objectStore('families');
  for (const id of d.families) {
    const f = t.families.get(id);
    if (f) fs.put({ ...f, tree: tid }); else fs.delete([tid, id]);
  }
  const phs = tx.objectStore('photos');
  for (const id of d.photos) {
    const f = t.photos.get(id);
    if (f) phs.put({ ...f, tree: tid }); else { phs.delete([tid, id]); tx.objectStore('blobs').delete([tid, id]); }
  }
  await done(tx);
}

async function clearTreeRecords(id: string, removeMeta: boolean) {
  const db = await open();
  const tx = db.transaction(['trees', 'persons', 'families', 'photos', 'blobs'], 'readwrite');
  const range = IDBKeyRange.bound([id, ''], [id, '￿']);
  for (const s of ['persons', 'families', 'photos'] as const) tx.objectStore(s).delete(range);
  if (removeMeta) { tx.objectStore('blobs').delete(range); tx.objectStore('trees').delete(id); }
  await done(tx);
}

export async function deleteTree(id: string) { await clearTreeRecords(id, true); }

export async function renameTree(meta: TreeMeta) {
  const db = await open();
  const tx = db.transaction('trees', 'readwrite');
  tx.objectStore('trees').put(meta);
  await done(tx);
}

export async function putBlob(tree: string, id: string, blob: Blob) {
  const db = await open();
  const tx = db.transaction('blobs', 'readwrite');
  tx.objectStore('blobs').put({ tree, id, blob });
  await done(tx);
}
export async function getBlob(tree: string, id: string): Promise<Blob | undefined> {
  const db = await open();
  const r = await req(db.transaction('blobs').objectStore('blobs').get([tree, id])) as { blob: Blob } | undefined;
  return r?.blob;
}
export async function allBlobs(tree: string): Promise<{ id: string; blob: Blob }[]> {
  const db = await open();
  return await req(db.transaction('blobs').objectStore('blobs').index('tree').getAll(IDBKeyRange.only(tree))) as any;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return await req(db.transaction('kv').objectStore('kv').get(key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown) {
  const db = await open();
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  await done(tx);
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && await navigator.storage.persisted()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch { return false; }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
  } catch { return null; }
}
