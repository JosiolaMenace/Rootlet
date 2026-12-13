// High-level mutations on the tree. All functions run inside a store transaction.
import { citesOf } from './verify';
import type { Family, GEvent, Person, RelType, Sex, Verification } from './types';
import { newId, type Tx } from './store';
import { spouseIn } from './relations';
import { tr } from '../i18n';

export interface PersonInput {
  sex?: Sex;
  given?: string;
  surname?: string;
  prefix?: string;
  suffix?: string;
  deceased?: boolean;
  birthDate?: string;
  birthPlace?: string;
  deathDate?: string;
  deathPlace?: string;
  email?: string;
}

export function makePerson(input: PersonInput): Person {
  const now = Date.now();
  const events: GEvent[] = [];
  if (input.birthDate || input.birthPlace) events.push({ id: newId('E'), type: 'BIRT', date: input.birthDate || undefined, place: input.birthPlace || undefined });
  if (input.deceased && (input.deathDate || input.deathPlace)) events.push({ id: newId('E'), type: 'DEAT', date: input.deathDate || undefined, place: input.deathPlace || undefined });
  return {
    id: newId('I'),
    sex: input.sex ?? 'U',
    given: (input.given ?? '').trim(),
    surname: (input.surname ?? '').trim(),
    prefix: input.prefix?.trim() || undefined,
    suffix: input.suffix?.trim() || undefined,
    deceased: !!input.deceased,
    email: input.email?.trim() || undefined,
    events,
    photos: [],
    famc: [],
    fams: [],
    created: now,
    updated: now,
  };
}

export function makeFamily(partial: Partial<Family> = {}): Family {
  return { id: newId('F'), children: [], rel: 'married', events: [], ...partial };
}

export function addPerson(tx: Tx, input: PersonInput): Person {
  const p = makePerson(input);
  tx.putPerson(p);
  return p;
}

/** Put a person into the right partner slot of a family according to sex. */
function placePartner(f: Family, p: Person) {
  if (p.sex === 'F') { if (!f.wife) f.wife = p.id; else if (!f.husb) f.husb = p.id; else throw new Error(tr('Cette famille a déjà deux partenaires.')); }
  else { if (!f.husb) f.husb = p.id; else if (!f.wife) f.wife = p.id; else throw new Error(tr('Cette famille a déjà deux partenaires.')); }
}

/** Returns the main parent family of a child, creating an empty one if needed. */
export function ensureParentFamily(tx: Tx, childId: string): Family {
  const c = tx.person(childId)!;
  const existing = c.famc.map((x) => tx.family(x.fam)).find(Boolean);
  if (existing) return existing;
  const f = makeFamily({ children: [childId], rel: 'married' });
  tx.putFamily(f);
  tx.editPerson(childId, (p) => p.famc.push({ fam: f.id }));
  return tx.family(f.id)!;
}

export function addParent(tx: Tx, childId: string, input: PersonInput): Person {
  const fam = ensureParentFamily(tx, childId);
  const sex = input.sex ?? 'M';
  const slot = sex === 'F' ? 'wife' : 'husb';
  if (fam[slot]) {
    const other = slot === 'wife' ? 'husb' : 'wife';
    if (fam[other]) throw new Error(tr('Cette personne a déjà deux parents.'));
  }
  const parent = addPerson(tx, { ...input, sex });
  tx.editFamily(fam.id, (f) => placePartner(f, parent));
  tx.editPerson(parent.id, (p) => p.fams.push(fam.id));
  return tx.person(parent.id)!;
}

export function linkParent(tx: Tx, childId: string, parentId: string) {
  const fam = ensureParentFamily(tx, childId);
  const parent = tx.person(parentId)!;
  if (fam.husb === parentId || fam.wife === parentId) return;
  // If the parent already has a family with the existing other parent, prefer merging into it.
  tx.editFamily(fam.id, (f) => placePartner(f, parent));
  tx.editPerson(parentId, (p) => { if (!p.fams.includes(fam.id)) p.fams.push(fam.id); });
}

export function addSpouse(tx: Tx, pid: string, input: PersonInput, rel: RelType = 'married'): { spouse: Person; fam: Family } {
  const p = tx.person(pid)!;
  const sex = input.sex ?? (p.sex === 'M' ? 'F' : p.sex === 'F' ? 'M' : 'U');
  // Reuse a union without a partner (e.g. children with unknown other parent).
  const lone = p.fams.map((id) => tx.family(id)!).find((f) => f && !spouseIn(f, pid));
  const spouse = addPerson(tx, { ...input, sex });
  let famId: string;
  if (lone) {
    famId = lone.id;
    tx.editFamily(lone.id, (f) => { placePartner(f, spouse); f.rel = rel; });
  } else {
    const f = makeFamily({ rel });
    placePartner(f, p);
    placePartner(f, spouse);
    tx.putFamily(f);
    famId = f.id;
    tx.editPerson(pid, (x) => x.fams.push(f.id));
  }
  tx.editPerson(spouse.id, (x) => x.fams.push(famId));
  return { spouse: tx.person(spouse.id)!, fam: tx.family(famId)! };
}

export function linkSpouse(tx: Tx, pid: string, spouseId: string, rel: RelType = 'married'): Family {
  const p = tx.person(pid)!;
  for (const fid of p.fams) {
    const f = tx.family(fid);
    if (f && spouseIn(f, pid) === spouseId) return f;
  }
  const lone = p.fams.map((id) => tx.family(id)!).find((f) => f && !spouseIn(f, pid));
  const s = tx.person(spouseId)!;
  if (lone) {
    tx.editFamily(lone.id, (f) => { placePartner(f, s); f.rel = rel; });
    tx.editPerson(spouseId, (x) => x.fams.push(lone.id));
    return tx.family(lone.id)!;
  }
  const f = makeFamily({ rel });
  placePartner(f, p);
  placePartner(f, s);
  tx.putFamily(f);
  tx.editPerson(pid, (x) => x.fams.push(f.id));
  tx.editPerson(spouseId, (x) => x.fams.push(f.id));
  return f;
}

/** Find or create the family into which a child of `pid` (with optional other parent) should go. */
export function familyForChild(tx: Tx, pid: string, famId?: string | 'new'): Family {
  const p = tx.person(pid)!;
  if (famId && famId !== 'new') return tx.family(famId)!;
  if (!famId && p.fams.length) return tx.family(p.fams[0])!;
  const f = makeFamily({ rel: 'married' });
  placePartner(f, p);
  tx.putFamily(f);
  tx.editPerson(pid, (x) => x.fams.push(f.id));
  return f;
}

export function addChild(tx: Tx, pid: string, input: PersonInput, famId?: string | 'new'): Person {
  const fam = familyForChild(tx, pid, famId);
  const parent = tx.person(pid)!;
  const otherId = spouseIn(fam, pid);
  const fatherSurname = fam.husb ? tx.person(fam.husb)?.surname : undefined;
  const child = addPerson(tx, { surname: input.surname ?? fatherSurname ?? parent.surname, ...input });
  tx.editFamily(fam.id, (f) => f.children.push(child.id));
  tx.editPerson(child.id, (c) => c.famc.push({ fam: fam.id }));
  void otherId;
  return tx.person(child.id)!;
}

export function linkChild(tx: Tx, pid: string, childId: string, famId?: string | 'new') {
  const fam = familyForChild(tx, pid, famId);
  if (fam.children.includes(childId)) return;
  tx.editFamily(fam.id, (f) => f.children.push(childId));
  tx.editPerson(childId, (c) => { if (!c.famc.some((x) => x.fam === fam.id)) c.famc.push({ fam: fam.id }); });
}

export function addSibling(tx: Tx, pid: string, input: PersonInput): Person {
  const fam = ensureParentFamily(tx, pid);
  const p = tx.person(pid)!;
  const fatherSurname = fam.husb ? tx.person(fam.husb)?.surname : undefined;
  const sib = addPerson(tx, { surname: input.surname ?? fatherSurname ?? p.surname, ...input });
  tx.editFamily(fam.id, (f) => f.children.push(sib.id));
  tx.editPerson(sib.id, (c) => c.famc.push({ fam: fam.id }));
  return tx.person(sib.id)!;
}

export function linkSibling(tx: Tx, pid: string, sibId: string) {
  const fam = ensureParentFamily(tx, pid);
  if (fam.children.includes(sibId)) return;
  tx.editFamily(fam.id, (f) => f.children.push(sibId));
  tx.editPerson(sibId, (c) => { if (!c.famc.some((x) => x.fam === fam.id)) c.famc.push({ fam: fam.id }); });
}

function cleanupFamily(tx: Tx, famId: string) {
  const f = tx.family(famId);
  if (!f) return;
  const members = (f.husb ? 1 : 0) + (f.wife ? 1 : 0) + f.children.length;
  // A family that no longer links two people is useless.
  if (members <= 1) {
    for (const pid of [f.husb, f.wife]) if (pid) tx.editPerson(pid, (p) => { p.fams = p.fams.filter((x) => x !== famId); });
    for (const cid of f.children) tx.editPerson(cid, (p) => { p.famc = p.famc.filter((x) => x.fam !== famId); });
    tx.delFamily(famId);
  }
}

/** Remove the parent-child link between `childId` and family `famId`. */
export function unlinkChild(tx: Tx, childId: string, famId: string) {
  tx.editFamily(famId, (f) => { f.children = f.children.filter((c) => c !== childId); });
  tx.editPerson(childId, (p) => { p.famc = p.famc.filter((x) => x.fam !== famId); });
  cleanupFamily(tx, famId);
}

/** Remove `pid` as a partner of family `famId`. */
export function unlinkPartner(tx: Tx, pid: string, famId: string) {
  tx.editFamily(famId, (f) => { if (f.husb === pid) f.husb = undefined; if (f.wife === pid) f.wife = undefined; });
  tx.editPerson(pid, (p) => { p.fams = p.fams.filter((x) => x !== famId); });
  cleanupFamily(tx, famId);
}

export function deletePerson(tx: Tx, pid: string) {
  const p = tx.person(pid);
  if (!p) return;
  for (const fc of [...p.famc]) unlinkChild(tx, pid, fc.fam);
  for (const fid of [...tx.person(pid)!.fams]) unlinkPartner(tx, pid, fid);
  tx.delPerson(pid);
  const meta = tx.data.meta;
  if (meta.rootId === pid || meta.homeId === pid) {
    const next = tx.data.persons.keys().next().value as string | undefined;
    tx.setMeta({ rootId: meta.rootId === pid ? next : meta.rootId, homeId: meta.homeId === pid ? next : meta.homeId });
  }
}

/** Merge `dropId` into `keepId`: fills empty fields, unions events, rewires families. */
export function mergePersons(tx: Tx, keepId: string, dropId: string) {
  if (keepId === dropId) return;
  const drop = tx.person(dropId)!;
  tx.editPerson(keepId, (k) => {
    for (const key of ['given', 'surname', 'prefix', 'suffix', 'nickname', 'marriedName', 'bio', 'note', 'email', 'photo'] as const) {
      if (!k[key] && drop[key]) (k as any)[key] = drop[key];
    }
    if (k.sex === 'U') k.sex = drop.sex;
    k.deceased = k.deceased || drop.deceased;
    for (const e of drop.events) {
      const same = k.events.find((x) => x.type === e.type && (x.type !== 'EVEN' && x.type !== 'OCCU' && x.type !== 'RESI'));
      if (same) {
        if (!same.date && e.date) same.date = e.date;
        if (!same.place && e.place) same.place = e.place;
      } else k.events.push({ ...e });
    }
    k.photos = [...new Set([...k.photos, ...drop.photos])];
    k.altNames = [...new Set([...(k.altNames ?? []), ...(drop.altNames ?? [])])];
    k.sources = [...new Set([...(k.sources ?? []), ...(drop.sources ?? [])])];
  });
  for (const fc of drop.famc) {
    tx.editFamily(fc.fam, (f) => { f.children = f.children.map((c) => (c === dropId ? keepId : c)); f.children = [...new Set(f.children)]; });
    tx.editPerson(keepId, (k) => { if (!k.famc.some((x) => x.fam === fc.fam)) k.famc.push(fc); });
  }
  for (const fid of drop.fams) {
    tx.editFamily(fid, (f) => { if (f.husb === dropId) f.husb = keepId; if (f.wife === dropId) f.wife = keepId; });
    tx.editPerson(keepId, (k) => { if (!k.fams.includes(fid)) k.fams.push(fid); });
  }
  tx.delPerson(dropId);
  // A family where keep is both partners (merging spouses) is broken: detach.
  for (const fid of tx.person(keepId)!.fams) {
    const f = tx.family(fid);
    if (f && f.husb === keepId && f.wife === keepId) tx.editFamily(fid, (x) => { x.wife = undefined; });
  }
  const meta = tx.data.meta;
  if (meta.rootId === dropId) tx.setMeta({ rootId: keepId });
  if (meta.homeId === dropId) tx.setMeta({ homeId: keepId });
}

/** Upsert the BIRT/DEAT style single event of a person. */
export function upsertEvent(p: Person, type: string, patch: Partial<GEvent>) {
  let e = p.events.find((x) => x.type === type);
  const empty = !patch.date && !patch.place && !patch.value && !patch.cause;
  if (!e) {
    if (empty) return;
    e = { id: newId('E'), type };
    p.events.push(e);
  }
  Object.assign(e, patch);
  if (!e.date && !e.place && !e.value && !e.cause && !e.note && !citesOf(e).length) p.events = p.events.filter((x) => x !== e);
}

/** Sets (or removes) the verification mark of an event of a person or a family. */
export function setVerification(tx: Tx, owner: { person?: string; family?: string }, eventId: string, v: Verification | undefined) {
  const apply = (events: GEvent[]) => {
    const e = events.find((x) => x.id === eventId);
    if (!e) return;
    if (v) e.verif = v; else delete e.verif;
  };
  if (owner.person) tx.editPerson(owner.person, (p) => apply(p.events));
  else if (owner.family) tx.editFamily(owner.family, (f) => apply(f.events));
}
