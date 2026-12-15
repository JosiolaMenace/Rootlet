// Builds the geographic view of the tree: which events happened where, according to filters.
import type { Person, TreeData } from './types';
import { childrenOf, parentsOf, siblingsOf, spousesOf, unionsOf } from './relations';
import { yearNum } from './dates';
import { countryOf, hasCoords, sameSpotKey, shortPlace } from './geo';
import { tr } from '../i18n';

export type Scope = 'ancestors' | 'direct' | 'extended' | 'all';
export type Cat = 'birth' | 'marriage' | 'death' | 'other';
export const CATS: { key: Cat; label: string; color: string }[] = [
  { key: 'birth', label: tr('Naissances'), color: '#2f9e6e' },
  { key: 'marriage', label: tr('Mariages'), color: '#d4892a' },
  { key: 'death', label: tr('Décès'), color: '#6b5bd6' },
  { key: 'other', label: tr('Autres (domicile, métier…)'), color: '#3f7fc9' },
];
export const CAT_COLOR: Record<Cat, string> = Object.fromEntries(CATS.map((c) => [c.key, c.color])) as Record<Cat, string>;

export const SCOPES: { key: Scope; label: string; hint: string }[] = [
  { key: 'ancestors', label: tr('Lignée directe (ancêtres)'), hint: tr('La personne et ses ancêtres directs, sans frères, sœurs, oncles ni tantes') },
  { key: 'direct', label: tr('Lignée directe et descendants'), hint: tr('Ancêtres directs, enfants, petits-enfants…') },
  { key: 'extended', label: tr('Famille élargie'), hint: tr('Avec frères et sœurs, oncles et tantes, conjoints') },
  { key: 'all', label: tr('Tout l\'arbre'), hint: tr('Toutes les personnes de l\'arbre') },
];

const BIRTH = new Set(['BIRT', 'CHR', 'BAPM']);
const DEATH = new Set(['DEAT', 'BURI', 'CREM']);
const MARRIAGE = new Set(['MARR', 'ENGA', 'MARB', 'MARC', 'MARL']);

export function catOf(type: string): Cat {
  if (BIRTH.has(type)) return 'birth';
  if (DEATH.has(type)) return 'death';
  if (MARRIAGE.has(type)) return 'marriage';
  return 'other';
}

export interface MapFilter {
  rootId?: string;
  scope: Scope;
  /** ancestor generations (0 = all) */
  gens: number;
  cats: Cat[];
  from?: number;
  to?: number;
  undated: boolean;
}

export interface MapRef { place: string; cat: Cat; type: string; label?: string; pids: string[]; date?: string; year?: number }
export interface MapSpot {
  key: string; lat: number; lon: number; name: string; country: string;
  places: string[]; refs: MapRef[]; counts: Record<Cat, number>; total: number; main: Cat; minGen: number;
}
export interface Migration { from: [number, number]; to: [number, number]; gen: number; child: string }
export interface MapResult {
  spots: MapSpot[];
  /** places of matching events that have no coordinates yet */
  missing: Map<string, number>;
  people: number;
  refs: number;
  migrations: Migration[];
  yearMin?: number;
  yearMax?: number;
}

/**
 * People included by the scope, with their generation (ancestors positive, descendants negative).
 * `gens` counts generations including the reference person, as in the printed charts:
 * 1 = the person only, 2 = with parents (or children), 3 = with grandparents… 0 = no limit.
 */
export function peopleInScope(d: TreeData, rootId: string | undefined, scope: Scope, gens: number): Map<string, number> {
  const out = new Map<string, number>();
  const steps = gens > 0 ? gens - 1 : 999;
  if (scope === 'all' || !rootId || !d.persons.has(rootId)) {
    for (const id of d.persons.keys()) out.set(id, 0);
    if (rootId && d.persons.has(rootId)) for (const [id, g] of ancestorsOf(d, rootId, steps)) out.set(id, g);
    return out;
  }
  const anc = ancestorsOf(d, rootId, steps);
  for (const [id, g] of anc) out.set(id, g);
  if (scope === 'direct' || scope === 'extended') {
    let frontier = [rootId];
    for (let g = 1; frontier.length && g <= steps; g++) {
      const next: string[] = [];
      for (const id of frontier) for (const c of childrenOf(d, d.persons.get(id)!)) if (!out.has(c.id)) { out.set(c.id, -g); next.push(c.id); }
      frontier = next;
    }
  }
  if (scope === 'extended') {
    const base = [...out.entries()];
    for (const [id, g] of base) {
      const p = d.persons.get(id)!;
      if (g >= 0) for (const s of siblingsOf(d, p, false)) if (!out.has(s.id)) out.set(s.id, g);
      for (const sp of spousesOf(d, p)) if (!out.has(sp.id)) out.set(sp.id, g);
    }
  }
  return out;
}

function ancestorsOf(d: TreeData, rootId: string, gens: number): Map<string, number> {
  const out = new Map<string, number>([[rootId, 0]]);
  let frontier = [rootId];
  for (let g = 1; frontier.length && g <= gens; g++) {
    const next: string[] = [];
    for (const id of frontier) {
      const { father, mother } = parentsOf(d, d.persons.get(id)!);
      for (const par of [father, mother]) if (par && !out.has(par.id)) { out.set(par.id, g); next.push(par.id); }
    }
    frontier = next;
  }
  return out;
}

export function computeMap(d: TreeData, f: MapFilter): MapResult {
  const people = peopleInScope(d, f.rootId, f.scope, f.gens);
  const cats = new Set(f.cats);
  const refs: MapRef[] = [];
  let yearMin: number | undefined; let yearMax: number | undefined;
  const inPeriod = (y?: number) => {
    if (y === undefined) return f.undated;
    if (f.from !== undefined && y < f.from) return false;
    if (f.to !== undefined && y > f.to) return false;
    return true;
  };
  const seenFam = new Set<string>();
  for (const pid of people.keys()) {
    const p = d.persons.get(pid)!;
    for (const e of p.events) {
      if (!e.place) continue;
      const cat = catOf(e.type);
      const y = yearNum(e.date);
      if (y !== undefined) { yearMin = Math.min(yearMin ?? y, y); yearMax = Math.max(yearMax ?? y, y); }
      if (!cats.has(cat) || !inPeriod(y)) continue;
      refs.push({ place: e.place, cat, type: e.type, label: e.label ?? e.value, pids: [pid], date: e.date, year: y });
    }
    for (const { fam } of unionsOf(d, p)) {
      if (seenFam.has(fam.id)) continue;
      seenFam.add(fam.id);
      for (const e of fam.events) {
        if (!e.place) continue;
        const cat = catOf(e.type);
        const y = yearNum(e.date);
        if (y !== undefined) { yearMin = Math.min(yearMin ?? y, y); yearMax = Math.max(yearMax ?? y, y); }
        if (!cats.has(cat) || !inPeriod(y)) continue;
        refs.push({ place: e.place, cat, type: e.type, pids: [fam.husb, fam.wife].filter(Boolean) as string[], date: e.date, year: y });
      }
    }
  }
  const spots = new Map<string, MapSpot>();
  const missing = new Map<string, number>();
  const places = d.meta.places ?? {};
  for (const r of refs) {
    const g = places[r.place];
    if (!hasCoords(g)) { missing.set(r.place, (missing.get(r.place) ?? 0) + 1); continue; }
    const key = sameSpotKey(g.lat, g.lon);
    let s = spots.get(key);
    if (!s) {
      s = { key, lat: g.lat, lon: g.lon, name: shortPlace(r.place), country: countryOf(r.place, g), places: [], refs: [], counts: { birth: 0, marriage: 0, death: 0, other: 0 }, total: 0, main: r.cat, minGen: 999 };
      spots.set(key, s);
    }
    if (!s.places.includes(r.place)) s.places.push(r.place);
    s.refs.push(r);
    s.counts[r.cat]++;
    s.total++;
    for (const pid of r.pids) { const gen = people.get(pid); if (gen !== undefined) s.minGen = Math.min(s.minGen, Math.abs(gen)); }
  }
  for (const s of spots.values()) {
    s.main = (Object.keys(s.counts) as Cat[]).reduce((a, b) => (s.counts[b] > s.counts[a] ? b : a));
    s.refs.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  }
  // Migrations: parent's birth place → child's birth place, for people in scope.
  const birthSpot = (p: Person) => {
    const e = p.events.find((x) => BIRTH.has(x.type) && x.place);
    const g = e ? places[e.place!] : undefined;
    return hasCoords(g) ? [g.lat, g.lon] as [number, number] : undefined;
  };
  const migrations: Migration[] = [];
  for (const [pid, gen] of people) {
    if (gen < 0 && f.scope !== 'all') continue;
    const p = d.persons.get(pid)!;
    const to = birthSpot(p);
    if (!to) continue;
    const { father, mother } = parentsOf(d, p);
    for (const par of [father, mother]) {
      if (!par || !people.has(par.id)) continue;
      const from = birthSpot(par);
      if (from && (Math.abs(from[0] - to[0]) > 0.01 || Math.abs(from[1] - to[1]) > 0.01)) migrations.push({ from, to, gen: Math.max(0, gen), child: pid });
    }
  }
  return { spots: [...spots.values()].sort((a, b) => b.total - a.total), missing, people: people.size, refs: refs.length, migrations, yearMin, yearMax };
}
