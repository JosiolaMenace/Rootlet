// Read-only helpers to navigate family relationships.
import type { Family, Person, TreeData, GEvent } from './types';
import { sortKey, yearOf, ageBetween, formatDate } from './dates';

export function birthEvent(p: Person): GEvent | undefined {
  return p.events.find((e) => e.type === 'BIRT') ?? p.events.find((e) => e.type === 'CHR' || e.type === 'BAPM');
}
export function deathEvent(p: Person): GEvent | undefined {
  return p.events.find((e) => e.type === 'DEAT') ?? p.events.find((e) => e.type === 'BURI' || e.type === 'CREM');
}
export function birthDate(p: Person) { return p.events.find((e) => e.type === 'BIRT')?.date; }
export function deathDate(p: Person) { return p.events.find((e) => e.type === 'DEAT')?.date; }
export function birthKey(p: Person) { return sortKey(birthEvent(p)?.date); }

/** Main parents family (first birth family). */
export function parentFamily(d: TreeData, p: Person): Family | undefined {
  if (!p.famc.length) return undefined;
  const pref = p.famc.find((x) => !x.pedi || x.pedi === 'birth') ?? p.famc[0];
  return d.families.get(pref.fam);
}

export function parentsOf(d: TreeData, p: Person): { father?: Person; mother?: Person; fam?: Family } {
  const fam = parentFamily(d, p);
  if (!fam) return {};
  return { father: fam.husb ? d.persons.get(fam.husb) : undefined, mother: fam.wife ? d.persons.get(fam.wife) : undefined, fam };
}

export function spouseIn(f: Family, pid: string): string | undefined {
  return f.husb === pid ? f.wife : f.wife === pid ? f.husb : undefined;
}

/** Families where p is a partner, with the other partner. */
export function unionsOf(d: TreeData, p: Person): { fam: Family; spouse?: Person }[] {
  const out: { fam: Family; spouse?: Person }[] = [];
  for (const fid of p.fams) {
    const fam = d.families.get(fid);
    if (!fam) continue;
    const sid = spouseIn(fam, p.id);
    out.push({ fam, spouse: sid ? d.persons.get(sid) : undefined });
  }
  return out;
}

export function spousesOf(d: TreeData, p: Person): Person[] {
  return unionsOf(d, p).map((u) => u.spouse).filter((x): x is Person => !!x);
}

export function byBirth(a: Person, b: Person) {
  const ka = birthKey(a); const kb = birthKey(b);
  if (ka === undefined && kb === undefined) return 0;
  if (ka === undefined) return 1;
  if (kb === undefined) return -1;
  return ka - kb;
}

export function childrenOfFamily(d: TreeData, f: Family): Person[] {
  return f.children.map((c) => d.persons.get(c)).filter((x): x is Person => !!x);
}

export function childrenOf(d: TreeData, p: Person): Person[] {
  const out: Person[] = [];
  const seen = new Set<string>();
  for (const { fam } of unionsOf(d, p)) {
    for (const c of childrenOfFamily(d, fam)) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
  }
  return out;
}

/** Siblings sharing the main parent family (full siblings), sorted by birth, including p. */
export function siblingGroup(d: TreeData, p: Person): Person[] {
  const fam = parentFamily(d, p);
  if (!fam) return [p];
  const kids = childrenOfFamily(d, fam);
  return kids.includes(p) ? kids : [...kids, p];
}

export function siblingsOf(d: TreeData, p: Person, includeHalf = true): Person[] {
  const out = new Map<string, Person>();
  for (const fc of p.famc) {
    const fam = d.families.get(fc.fam);
    if (!fam) continue;
    for (const c of childrenOfFamily(d, fam)) if (c.id !== p.id) out.set(c.id, c);
    if (includeHalf) {
      for (const parId of [fam.husb, fam.wife]) {
        const par = parId ? d.persons.get(parId) : undefined;
        if (!par) continue;
        for (const ofid of par.fams) {
          if (ofid === fam.id) continue;
          const of = d.families.get(ofid);
          if (of) for (const c of childrenOfFamily(d, of)) if (c.id !== p.id) out.set(c.id, c);
        }
      }
    }
  }
  return [...out.values()].sort(byBirth);
}

export function lifeSpan(p: Person): string {
  const b = yearOf(birthEvent(p)?.date);
  const de = deathEvent(p);
  const dd = yearOf(de?.date);
  if (!b && !dd) return p.deceased ? 'Décédé' + (p.sex === 'F' ? 'e' : '') : '';
  if (p.deceased || de) return `${b || '?'} – ${dd || (p.sex === 'F' ? 'Décédée' : 'Décédé')}`;
  return b;
}

export function ageText(p: Person): string {
  const b = birthDate(p);
  if (!b) return '';
  if (p.deceased) {
    const a = ageBetween(b, deathDate(p));
    return a !== undefined && a >= 0 ? `à l'âge de ${a} an${a > 1 ? 's' : ''}` : '';
  }
  const a = ageBetween(b);
  if (a === undefined || a < 0 || a > 120) return '';
  return `${a} an${a > 1 ? 's' : ''}`;
}

export function shortFacts(p: Person): string {
  const b = birthEvent(p); const de = deathEvent(p);
  const parts: string[] = [];
  if (b?.date) parts.push('n. ' + formatDate(b.date));
  if (de?.date) parts.push('d. ' + formatDate(de.date));
  return parts.join(' · ');
}

/** Relationship label of `other` relative to `p` for the immediate family list. */
export function immediateFamily(d: TreeData, p: Person) {
  const res: { person: Person; role: string; famId?: string }[] = [];
  const fem = (x: Person, m: string, f: string, u: string) => (x.sex === 'M' ? m : x.sex === 'F' ? f : u);
  for (const fc of p.famc) {
    const fam = d.families.get(fc.fam);
    if (!fam) continue;
    const pedi = fc.pedi && fc.pedi !== 'birth' ? fc.pedi : '';
    const sfxM = pedi === 'adopted' ? ' adoptif' : pedi === 'foster' ? ' nourricier' : pedi === 'step' ? ' (beau-père)' : '';
    const sfxF = pedi === 'adopted' ? ' adoptive' : pedi === 'foster' ? ' nourricière' : pedi === 'step' ? ' (belle-mère)' : '';
    if (fam.husb && d.persons.get(fam.husb)) res.push({ person: d.persons.get(fam.husb)!, role: 'Père' + sfxM, famId: fam.id });
    if (fam.wife && d.persons.get(fam.wife)) res.push({ person: d.persons.get(fam.wife)!, role: 'Mère' + sfxF, famId: fam.id });
  }
  for (const { fam, spouse } of unionsOf(d, p)) {
    if (spouse) {
      const rel = fam.rel === 'divorced' ? fem(spouse, 'Ex-mari', 'Ex-femme', 'Ex-conjoint') :
        fam.rel === 'partner' ? fem(spouse, 'Compagnon', 'Compagne', 'Partenaire') :
          fam.rel === 'engaged' ? fem(spouse, 'Fiancé', 'Fiancée', 'Fiancé(e)') :
            fem(spouse, 'Mari', 'Femme', 'Conjoint');
      res.push({ person: spouse, role: rel, famId: fam.id });
    }
    for (const c of childrenOfFamily(d, fam)) res.push({ person: c, role: fem(c, 'Fils', 'Fille', 'Enfant'), famId: fam.id });
  }
  const full = new Set(siblingsOf(d, p, false).map((s) => s.id));
  for (const s of siblingsOf(d, p, true)) {
    res.push({ person: s, role: full.has(s.id) ? fem(s, 'Frère', 'Sœur', 'Frère/sœur') : fem(s, 'Demi-frère', 'Demi-sœur', 'Demi-frère/sœur') });
  }
  return res;
}

/** BFS relationship path between two people (for "lien de parenté"). */
export function relationshipPath(d: TreeData, fromId: string, toId: string, maxNodes = 200000): string[] | null {
  if (fromId === toId) return [fromId];
  const prev = new Map<string, string>();
  prev.set(fromId, '');
  const q = [fromId];
  let qi = 0;
  while (qi < q.length && prev.size < maxNodes) {
    const cur = q[qi++];
    const p = d.persons.get(cur);
    if (!p) continue;
    const nbrs: string[] = [];
    for (const fc of p.famc) { const f = d.families.get(fc.fam); if (f) { if (f.husb) nbrs.push(f.husb); if (f.wife) nbrs.push(f.wife); } }
    for (const fid of p.fams) { const f = d.families.get(fid); if (f) { const s = spouseIn(f, cur); if (s) nbrs.push(s); nbrs.push(...f.children); } }
    for (const n of nbrs) {
      if (prev.has(n)) continue;
      prev.set(n, cur);
      if (n === toId) {
        const path = [n];
        let c = cur;
        while (c) { path.push(c); c = prev.get(c)!; }
        return path.reverse();
      }
      q.push(n);
    }
  }
  return null;
}

/** Count ancestors depth (max generations above). */
export function ancestorDepth(d: TreeData, id: string, limit = 60): number {
  let best = 0;
  const stack: [string, number][] = [[id, 0]];
  const seen = new Set<string>();
  while (stack.length) {
    const [cid, g] = stack.pop()!;
    if (seen.has(cid) || g > limit) continue;
    seen.add(cid);
    best = Math.max(best, g);
    const p = d.persons.get(cid);
    if (!p) continue;
    const { father, mother } = parentsOf(d, p);
    if (father) stack.push([father.id, g + 1]);
    if (mother) stack.push([mother.id, g + 1]);
  }
  return best;
}
