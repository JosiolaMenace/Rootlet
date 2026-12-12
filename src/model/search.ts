// Fast accent-insensitive person search with prefix matching.
import type { Person, TreeData } from './types';
import { birthEvent, deathEvent } from './relations';
import { yearNum } from './dates';

export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[œ]/g, 'oe').replace(/[æ]/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
}

interface Entry { id: string; words: string[]; text: string; by?: number; dy?: number }

let cache: { data: TreeData; version: number; entries: Entry[] } | null = null;

function build(data: TreeData): Entry[] {
  const out: Entry[] = [];
  for (const p of data.persons.values()) {
    const names = [p.given, p.surname, p.marriedName, p.nickname, ...(p.altNames ?? []).map((a) => a.replace(/\//g, ' '))].filter(Boolean).join(' ');
    const text = norm(names);
    out.push({ id: p.id, words: text.split(' '), text, by: yearNum(birthEvent(p)?.date), dy: yearNum(deathEvent(p)?.date) });
  }
  return out;
}

export function searchPersons(data: TreeData, version: number, query: string, limit = 30): Person[] {
  if (!cache || cache.data !== data || cache.version !== version) cache = { data, version, entries: build(data) };
  const q = norm(query);
  if (!q) return [];
  const toks = q.split(' ');
  const years = toks.filter((t) => /^\d{3,4}$/.test(t)).map(Number);
  const words = toks.filter((t) => !/^\d{3,4}$/.test(t));
  const res: { e: Entry; s: number }[] = [];
  for (const e of cache.entries) {
    let score = 0;
    let ok = true;
    for (const t of words) {
      let best = 0;
      for (let i = 0; i < e.words.length; i++) {
        const w = e.words[i];
        if (w === t) best = Math.max(best, 3 - i * 0.01);
        else if (w.startsWith(t)) best = Math.max(best, 2 - i * 0.01);
      }
      if (!best && t.length >= 3 && e.text.includes(t)) best = 0.5;
      if (!best) { ok = false; break; }
      score += best;
    }
    if (!ok) continue;
    for (const y of years) {
      if (e.by === y || e.dy === y) score += 2;
      else if (e.by !== undefined && Math.abs(e.by - y) <= 2) score += 1;
      else { ok = false; break; }
    }
    if (!ok) continue;
    res.push({ e, s: score });
  }
  res.sort((a, b) => b.s - a.s || a.e.text.localeCompare(b.e.text));
  return res.slice(0, limit).map((r) => data.persons.get(r.e.id)!).filter(Boolean);
}

/** Collect distinct place names for autocompletion. */
export function allPlaces(data: TreeData): string[] {
  const set = new Map<string, number>();
  const add = (p?: string) => { if (p) set.set(p, (set.get(p) ?? 0) + 1); };
  for (const p of data.persons.values()) for (const e of p.events) add(e.place);
  for (const f of data.families.values()) for (const e of f.events) add(e.place);
  return [...set.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export function allSurnames(data: TreeData): { name: string; count: number }[] {
  const m = new Map<string, { name: string; count: number }>();
  for (const p of data.persons.values()) {
    if (!p.surname) continue;
    const k = norm(p.surname);
    const e = m.get(k);
    if (e) e.count++; else m.set(k, { name: p.surname, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}
