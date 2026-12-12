// In-memory tree store with transactions, undo/redo and change tracking for persistence.
import type { Family, Person, PhotoMeta, TreeData, TreeMeta } from './types';

type Rec = { kind: 'p'; id: string; before?: Person; after?: Person }
  | { kind: 'f'; id: string; before?: Family; after?: Family }
  | { kind: 'ph'; id: string; before?: PhotoMeta; after?: PhotoMeta }
  | { kind: 'm'; before: TreeMeta; after: TreeMeta };

interface Patch { label: string; recs: Rec[] }

export interface Dirty {
  persons: Set<string>;
  families: Set<string>;
  photos: Set<string>;
  meta: boolean;
}

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter = (idCounter + 1) % 1296;
  return prefix + Date.now().toString(36) + idCounter.toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 5);
}

export class Tx {
  recs: Rec[] = [];
  private seen = new Map<string, Rec>();
  constructor(private s: TreeStore) {}

  get data() { return this.s.data; }

  person(id: string) { return this.s.data.persons.get(id); }
  family(id: string) { return this.s.data.families.get(id); }

  putPerson(p: Person) {
    const key = 'p:' + p.id;
    const prev = this.s.data.persons.get(p.id);
    p.updated = Date.now();
    let r = this.seen.get(key) as Extract<Rec, { kind: 'p' }> | undefined;
    if (!r) { r = { kind: 'p', id: p.id, before: prev }; this.seen.set(key, r); this.recs.push(r); }
    r.after = p;
    this.s.data.persons.set(p.id, p);
  }
  delPerson(id: string) {
    const key = 'p:' + id;
    const prev = this.s.data.persons.get(id);
    if (!prev) return;
    let r = this.seen.get(key) as Extract<Rec, { kind: 'p' }> | undefined;
    if (!r) { r = { kind: 'p', id, before: prev }; this.seen.set(key, r); this.recs.push(r); }
    r.after = undefined;
    this.s.data.persons.delete(id);
  }
  putFamily(f: Family) {
    const key = 'f:' + f.id;
    const prev = this.s.data.families.get(f.id);
    let r = this.seen.get(key) as Extract<Rec, { kind: 'f' }> | undefined;
    if (!r) { r = { kind: 'f', id: f.id, before: prev }; this.seen.set(key, r); this.recs.push(r); }
    r.after = f;
    this.s.data.families.set(f.id, f);
  }
  delFamily(id: string) {
    const key = 'f:' + id;
    const prev = this.s.data.families.get(id);
    if (!prev) return;
    let r = this.seen.get(key) as Extract<Rec, { kind: 'f' }> | undefined;
    if (!r) { r = { kind: 'f', id, before: prev }; this.seen.set(key, r); this.recs.push(r); }
    r.after = undefined;
    this.s.data.families.delete(id);
  }
  putPhoto(ph: PhotoMeta) {
    const key = 'ph:' + ph.id;
    const prev = this.s.data.photos.get(ph.id);
    let r = this.seen.get(key) as Extract<Rec, { kind: 'ph' }> | undefined;
    if (!r) { r = { kind: 'ph', id: ph.id, before: prev }; this.seen.set(key, r); this.recs.push(r); }
    r.after = ph;
    this.s.data.photos.set(ph.id, ph);
  }
  delPhoto(id: string) {
    const key = 'ph:' + id;
    const prev = this.s.data.photos.get(id);
    if (!prev) return;
    let r = this.seen.get(key) as Extract<Rec, { kind: 'ph' }> | undefined;
    if (!r) { r = { kind: 'ph', id, before: prev }; this.seen.set(key, r); this.recs.push(r); }
    r.after = undefined;
    this.s.data.photos.delete(id);
  }
  setMeta(patch: Partial<TreeMeta>) {
    const before = this.s.data.meta;
    const after = { ...before, ...patch };
    const existing = this.recs.find((r) => r.kind === 'm') as Extract<Rec, { kind: 'm' }> | undefined;
    if (existing) existing.after = after; else this.recs.push({ kind: 'm', before, after });
    this.s.data.meta = after;
  }
  /** Clone a person for modification (records are treated as immutable). */
  editPerson(id: string, fn: (p: Person) => void) {
    const p = this.person(id);
    if (!p) return;
    const c: Person = { ...p, events: p.events.map((e) => ({ ...e })), famc: p.famc.map((x) => ({ ...x })), fams: [...p.fams], photos: [...p.photos] };
    fn(c);
    this.putPerson(c);
  }
  editFamily(id: string, fn: (f: Family) => void) {
    const f = this.family(id);
    if (!f) return;
    const c: Family = { ...f, children: [...f.children], events: f.events.map((e) => ({ ...e })) };
    fn(c);
    this.putFamily(c);
  }
}

export function emptyTree(name: string, id = newId('T')): TreeData {
  const now = Date.now();
  return {
    meta: { id, name, created: now, updated: now, count: 0 },
    persons: new Map(),
    families: new Map(),
    photos: new Map(),
  };
}

export class TreeStore {
  data: TreeData;
  version = 0;
  private undoStack: Patch[] = [];
  private redoStack: Patch[] = [];
  private listeners = new Set<(label?: string) => void>();
  dirty: Dirty = { persons: new Set(), families: new Set(), photos: new Set(), meta: false };
  onDirty?: () => void;

  constructor(data: TreeData) { this.data = data; }

  subscribe(fn: (label?: string) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  private emit(label?: string) {
    this.version++;
    for (const l of this.listeners) l(label);
  }

  replace(data: TreeData) {
    this.data = data;
    this.undoStack = [];
    this.redoStack = [];
    this.emit('replace');
  }

  transact<T>(label: string, fn: (tx: Tx) => T): T {
    const tx = new Tx(this);
    let result: T;
    try {
      result = fn(tx);
    } catch (e) {
      this.applyRecs(tx.recs, 'before');
      throw e;
    }
    if (tx.recs.length) {
      if (!tx.recs.some((r) => r.kind === 'm')) {
        const before = this.data.meta;
        this.data.meta = { ...before, updated: Date.now(), count: this.data.persons.size };
        tx.recs.push({ kind: 'm', before, after: this.data.meta });
      } else {
        this.data.meta = { ...this.data.meta, updated: Date.now(), count: this.data.persons.size };
        (tx.recs.find((r) => r.kind === 'm') as Extract<Rec, { kind: 'm' }>).after = this.data.meta;
      }
      this.undoStack.push({ label, recs: tx.recs });
      if (this.undoStack.length > 200) this.undoStack.shift();
      this.redoStack = [];
      this.markDirty(tx.recs);
      this.emit(label);
    }
    return result!;
  }

  private applyRecs(recs: Rec[], side: 'before' | 'after') {
    const list = side === 'before' ? [...recs].reverse() : recs;
    for (const r of list) {
      const v = r[side];
      if (r.kind === 'p') v ? this.data.persons.set(r.id, v as Person) : this.data.persons.delete(r.id);
      else if (r.kind === 'f') v ? this.data.families.set(r.id, v as Family) : this.data.families.delete(r.id);
      else if (r.kind === 'ph') v ? this.data.photos.set(r.id, v as PhotoMeta) : this.data.photos.delete(r.id);
      else this.data.meta = v as TreeMeta;
    }
  }

  private markDirty(recs: Rec[]) {
    for (const r of recs) {
      if (r.kind === 'p') this.dirty.persons.add(r.id);
      else if (r.kind === 'f') this.dirty.families.add(r.id);
      else if (r.kind === 'ph') this.dirty.photos.add(r.id);
      else this.dirty.meta = true;
    }
    this.dirty.meta = true;
    this.onDirty?.();
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
  undoLabel() { return this.undoStack[this.undoStack.length - 1]?.label; }
  redoLabel() { return this.redoStack[this.redoStack.length - 1]?.label; }

  undo() {
    const p = this.undoStack.pop();
    if (!p) return;
    this.applyRecs(p.recs, 'before');
    this.redoStack.push(p);
    this.markDirty(p.recs);
    this.emit('undo');
    return p.label;
  }
  redo() {
    const p = this.redoStack.pop();
    if (!p) return;
    this.applyRecs(p.recs, 'after');
    this.undoStack.push(p);
    this.markDirty(p.recs);
    this.emit('redo');
    return p.label;
  }

  takeDirty(): Dirty {
    const d = this.dirty;
    this.dirty = { persons: new Set(), families: new Set(), photos: new Set(), meta: false };
    return d;
  }
}
