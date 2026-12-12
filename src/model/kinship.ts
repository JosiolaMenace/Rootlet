// French kinship naming between two people.
import type { Person, TreeData } from './types';
import { parentsOf, spouseIn, relationshipPath } from './relations';

function ancestorsWithDepth(d: TreeData, id: string, limit = 40): Map<string, number> {
  const m = new Map<string, number>();
  let frontier = [id];
  m.set(id, 0);
  for (let g = 1; g <= limit && frontier.length; g++) {
    const next: string[] = [];
    for (const cur of frontier) {
      const p = d.persons.get(cur);
      if (!p) continue;
      for (const fc of p.famc) {
        const f = d.families.get(fc.fam);
        for (const par of [f?.husb, f?.wife]) if (par && !m.has(par)) { m.set(par, g); next.push(par); }
      }
    }
    frontier = next;
  }
  return m;
}

const g = (p: Person, m: string, f: string, u = m) => (p.sex === 'F' ? f : p.sex === 'M' ? m : u);

function ordinal(n: number) { return n === 1 ? '1er' : `${n}e`; }

function bloodLabel(b: Person, da: number, db: number, half: boolean): string {
  // da: generations from A up to common ancestor; db: from B up to it. Label describes B relative to A.
  if (da === 0 && db === 0) return 'la même personne';
  if (da === 0) { // B is descendant of A
    if (db === 1) return g(b, 'fils', 'fille', 'enfant');
    if (db === 2) return g(b, 'petit-fils', 'petite-fille', 'petit-enfant');
    if (db === 3) return g(b, 'arrière-petit-fils', 'arrière-petite-fille', 'arrière-petit-enfant');
    if (db === 4) return g(b, 'arrière-arrière-petit-fils', 'arrière-arrière-petite-fille', 'arrière-arrière-petit-enfant');
    return `descendant${b.sex === 'F' ? 'e' : ''} à la ${ordinal(db)} génération`;
  }
  if (db === 0) { // B is ancestor of A
    if (da === 1) return g(b, 'père', 'mère', 'parent');
    if (da === 2) return g(b, 'grand-père', 'grand-mère', 'grand-parent');
    if (da === 3) return g(b, 'arrière-grand-père', 'arrière-grand-mère', 'arrière-grand-parent');
    if (da === 4) return g(b, 'arrière-arrière-grand-père', 'arrière-arrière-grand-mère', 'arrière-arrière-grand-parent');
    return `ancêtre à la ${ordinal(da)} génération`;
  }
  const demi = half ? 'demi-' : '';
  if (da === 1 && db === 1) return demi + g(b, 'frère', 'sœur', 'frère ou sœur');
  if (da === 1) { // B descends from A's sibling
    if (db === 2) return g(b, 'neveu', 'nièce');
    if (db === 3) return g(b, 'petit-neveu', 'petite-nièce');
    if (db === 4) return g(b, 'arrière-petit-neveu', 'arrière-petite-nièce');
    return `descendant${b.sex === 'F' ? 'e' : ''} d'un frère ou d'une sœur (${db - 1} générations)`;
  }
  if (db === 1) { // B is sibling of A's ancestor
    if (da === 2) return g(b, 'oncle', 'tante');
    if (da === 3) return g(b, 'grand-oncle', 'grand-tante');
    if (da === 4) return g(b, 'arrière-grand-oncle', 'arrière-grand-tante');
    return `${g(b, 'oncle', 'tante')} à la ${ordinal(da - 1)} génération`;
  }
  const cous = g(b, 'cousin', 'cousine');
  const deg = Math.min(da, db) - 1;
  const base = deg === 1 ? `${cous} germain${b.sex === 'F' ? 'e' : ''}` : deg === 2 ? `${cous} issu${b.sex === 'F' ? 'e' : ''} de germains` : `${cous} au ${ordinal(deg)} degré`;
  if (da === db) return base;
  const diff = Math.abs(da - db);
  if (deg === 1 && db === da + 1) return `petit${b.sex === 'F' ? 'e' : ''}-${cous} (enfant d'un cousin germain)`;
  return `${base}, ${diff} génération${diff > 1 ? 's' : ''} ${db > da ? 'en dessous' : 'au-dessus'}`;
}

export interface Kinship { label: string; path: string[] | null; common?: string[] }

export function kinship(d: TreeData, aId: string, bId: string): Kinship {
  const a = d.persons.get(aId); const b = d.persons.get(bId);
  if (!a || !b) return { label: 'inconnu', path: null };
  if (aId === bId) return { label: 'la même personne', path: [aId] };
  // spouse
  for (const fid of a.fams) { const f = d.families.get(fid); if (f && spouseIn(f, aId) === bId) return { label: g(b, 'mari', 'femme', 'conjoint(e)'), path: [aId, bId] }; }
  const A = ancestorsWithDepth(d, aId); const B = ancestorsWithDepth(d, bId);
  let best: { id: string; da: number; db: number } | null = null;
  for (const [id, da] of A) {
    const db = B.get(id);
    if (db === undefined) continue;
    if (!best || da + db < best.da + best.db) best = { id, da, db };
  }
  if (best) {
    // all common ancestors at this level (usually a couple)
    const common = [...A.entries()].filter(([id, da]) => B.get(id) !== undefined && da === best!.da && B.get(id) === best!.db).map(([id]) => id);
    const half = common.length === 1 && best.da > 0 && best.db > 0;
    return { label: bloodLabel(b, best.da, best.db, half), path: relationshipPath(d, aId, bId), common };
  }
  // in-laws (one marriage step)
  const spouses = a.fams.map((fid) => { const f = d.families.get(fid); return f ? spouseIn(f, aId) : undefined; }).filter(Boolean) as string[];
  for (const sid of spouses) {
    const S = ancestorsWithDepth(d, sid, 2);
    if (S.get(bId) === 1) return { label: g(b, 'beau-père', 'belle-mère', 'beau-parent'), path: relationshipPath(d, aId, bId) };
    const sp = d.persons.get(sid)!;
    const { fam } = parentsOf(d, sp);
    if (fam && fam.children.includes(bId)) return { label: g(b, 'beau-frère', 'belle-sœur'), path: relationshipPath(d, aId, bId) };
  }
  for (const fid of b.fams) {
    const f = d.families.get(fid);
    const bs = f ? spouseIn(f, bId) : undefined;
    if (!bs) continue;
    const BS = ancestorsWithDepth(d, bs, 1);
    if (BS.get(aId) === 1) return { label: g(b, 'gendre', 'belle-fille', 'bel-enfant'), path: relationshipPath(d, aId, bId) };
    const ap = parentsOf(d, a).fam;
    if (ap && ap.children.includes(bs)) return { label: g(b, 'beau-frère', 'belle-sœur'), path: relationshipPath(d, aId, bId) };
  }
  const path = relationshipPath(d, aId, bId);
  return { label: path ? 'apparenté(e) par alliance' : 'aucun lien trouvé', path };
}
