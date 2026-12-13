// Local "tree consistency checker", missing facts finder and duplicate detector.
import type { Person, TreeData } from './types';
import { ageBetween, daysBetween, parseDate, sortKey, yearNum } from './dates';
import { birthDate, deathDate, parentsOf, unionsOf, childrenOfFamily, birthEvent } from './relations';
import { norm } from './search';
import { displayName } from './settings';
import { tr } from '../i18n';

export type Severity = 'error' | 'warning' | 'notice';
export interface Issue { id: string; check: string; severity: Severity; persons: string[]; message: string }

export const CHECKS: { key: string; label: string; severity: Severity }[] = [
  { key: 'birth-after-death', label: tr('Naissance après le décès'), severity: 'error' },
  { key: 'burial-before-death', label: tr('Inhumation avant le décès'), severity: 'error' },
  { key: 'child-before-parent', label: tr('Enfant né avant son parent'), severity: 'error' },
  { key: 'child-after-mother-death', label: tr('Enfant né après le décès de la mère'), severity: 'error' },
  { key: 'child-after-father-death', label: tr('Enfant né longtemps après le décès du père'), severity: 'error' },
  { key: 'marriage-before-birth', label: tr('Mariage avant la naissance'), severity: 'error' },
  { key: 'marriage-after-death', label: tr('Mariage après le décès'), severity: 'error' },
  { key: 'own-ancestor', label: tr('Personne qui est son propre ancêtre'), severity: 'error' },
  { key: 'future-date', label: tr('Date dans le futur'), severity: 'error' },
  { key: 'parent-too-young', label: tr('Parent trop jeune à la naissance'), severity: 'warning' },
  { key: 'parent-too-old', label: tr('Parent trop âgé à la naissance'), severity: 'warning' },
  { key: 'too-old-at-death', label: tr('Âge au décès supérieur à 120 ans'), severity: 'warning' },
  { key: 'living-too-old', label: tr('Personne vivante née il y a plus de 110 ans'), severity: 'warning' },
  { key: 'married-too-young', label: tr('Marié(e) avant 14 ans'), severity: 'warning' },
  { key: 'siblings-too-close', label: tr('Frères et sœurs nés à moins de 8 mois d\'écart'), severity: 'warning' },
  { key: 'spouse-age-gap', label: tr('Écart d\'âge entre conjoints supérieur à 30 ans'), severity: 'warning' },
  { key: 'sex-mismatch', label: tr('Sexe incohérent avec le rôle de parent'), severity: 'warning' },
  { key: 'same-name-siblings', label: tr('Frères et sœurs portant le même prénom'), severity: 'notice' },
  { key: 'unknown-sex', label: tr('Sexe inconnu'), severity: 'notice' },
  { key: 'no-name', label: tr('Prénom ou nom manquant'), severity: 'notice' },
  { key: 'many-births', label: tr('Plusieurs naissances enregistrées'), severity: 'notice' },
];

export function runChecks(d: TreeData, disabled: Set<string> = new Set()): Issue[] {
  const issues: Issue[] = [];
  let n = 0;
  const add = (check: string, persons: string[], message: string) => {
    if (disabled.has(check)) return;
    const sev = CHECKS.find((c) => c.key === check)!.severity;
    issues.push({ id: String(n++), check, severity: sev, persons, message });
  };
  const now = new Date();
  const todayKey = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const name = (p?: Person) => (p ? displayName(p) : '?');

  for (const p of d.persons.values()) {
    const b = birthDate(p); const de = deathDate(p);
    const bk = sortKey(b); const dk = sortKey(de);
    if (bk !== undefined && dk !== undefined && bk > dk) add('birth-after-death', [p.id], tr('{0} : naissance ({1}) après le décès ({2}).', name(p), b, de));
    const bur = p.events.find((e) => e.type === 'BURI')?.date;
    const burk = sortKey(bur);
    if (burk !== undefined && dk !== undefined && burk < dk) add('burial-before-death', [p.id], tr('{0} : inhumation avant le décès.', name(p)));
    for (const e of p.events) {
      const k = sortKey(e.date);
      const pd = parseDate(e.date);
      if (k !== undefined && pd && pd.q !== 'BEF' && k > todayKey + 1) { add('future-date', [p.id], tr('{0} : date dans le futur ({1}).', name(p), e.date)); break; }
    }
    if (de && b) {
      const age = ageBetween(b, de);
      if (age !== undefined && age > 120) add('too-old-at-death', [p.id], tr('{0} : {1} ans au décès.', name(p), age));
    }
    if (!p.deceased && b) {
      const age = ageBetween(b);
      if (age !== undefined && age > 110) add('living-too-old', [p.id], tr('{0} est marqué(e) vivant(e) mais aurait {1} ans.', name(p), age));
    }
    if (p.sex === 'U') add('unknown-sex', [p.id], tr('{0} : sexe non renseigné.', name(p)));
    if (!p.given || !p.surname) add('no-name', [p.id], !p.given ? tr('{0} : prénom manquant.', name(p)) : tr('{0} : nom de famille manquant.', name(p)));
    if (p.events.filter((e) => e.type === 'BIRT').length > 1) add('many-births', [p.id], tr('{0} a plusieurs événements de naissance.', name(p)));

    // parents
    const { father, mother } = parentsOf(d, p);
    for (const [par, role] of [[father, 'père'], [mother, 'mère']] as const) {
      if (!par) continue;
      const pb = birthDate(par);
      const pbk = sortKey(pb);
      if (bk !== undefined && pbk !== undefined && bk < pbk) add('child-before-parent', [p.id, par.id], (role === 'mère' ? tr('{0} est né(e) avant sa mère {1}.', name(p), name(par)) : tr('{0} est né(e) avant son père {1}.', name(p), name(par))));
      else if (b && pb) {
        const age = ageBetween(pb, b);
        if (age !== undefined && age < 13 && age >= 0) add('parent-too-young', [par.id, p.id], tr('{0} avait {1} ans à la naissance de {2}.', name(par), age, name(p)));
        if (age !== undefined && ((role === 'mère' && age > 55) || (role === 'père' && age > 80))) add('parent-too-old', [par.id, p.id], tr('{0} avait {1} ans à la naissance de {2}.', name(par), age, name(p)));
      }
      const pd = deathDate(par);
      if (b && pd) {
        const days = daysBetween(pd, b);
        const bp = parseDate(b); const dp = parseDate(pd);
        const precise = bp?.q === 'exact' && dp?.q === 'exact' && bp.d1.month && dp.d1.month;
        if (days !== undefined && precise) {
          if (role === 'mère' && days > 1) add('child-after-mother-death', [p.id, par.id], tr('{0} est né(e) après le décès de sa mère {1}.', name(p), name(par)));
          if (role === 'père' && days > 300) add('child-after-father-death', [p.id, par.id], tr('{0} est né(e) plus de 10 mois après le décès de son père {1}.', name(p), name(par)));
        } else if (days !== undefined && days > 400) {
          add(role === 'mère' ? 'child-after-mother-death' : 'child-after-father-death', [p.id, par.id], (role === 'mère' ? tr('{0} est né(e) après le décès de sa mère {1}.', name(p), name(par)) : tr('{0} est né(e) après le décès de son père {1}.', name(p), name(par))));
        }
      }
    }

    // marriages
    for (const { fam, spouse } of unionsOf(d, p)) {
      const m = fam.events.find((e) => e.type === 'MARR')?.date;
      const mk = sortKey(m);
      if (mk !== undefined && bk !== undefined && mk < bk) add('marriage-before-birth', [p.id], tr('{0} : mariage avant la naissance.', name(p)));
      if (mk !== undefined && dk !== undefined && mk > dk) add('marriage-after-death', [p.id], tr('{0} : mariage après le décès.', name(p)));
      if (m && b) { const a = ageBetween(b, m); if (a !== undefined && a >= 0 && a < 14) add('married-too-young', [p.id], tr('{0} s\'est marié(e) à {1} ans.', name(p), a)); }
      if (spouse && p.id < spouse.id) {
        const y1 = yearNum(b); const y2 = yearNum(birthDate(spouse));
        if (y1 !== undefined && y2 !== undefined && Math.abs(y1 - y2) > 30) add('spouse-age-gap', [p.id, spouse.id], tr('{0} et {1} ont {2} ans d\'écart.', name(p), name(spouse), Math.abs(y1 - y2)));
      }
    }
  }

  for (const f of d.families.values()) {
    const h = f.husb ? d.persons.get(f.husb) : undefined; const w = f.wife ? d.persons.get(f.wife) : undefined;
    if (h?.sex === 'F' && w?.sex !== 'F' && f.children.length) add('sex-mismatch', [h.id], tr('{0} est une femme enregistrée comme père.', name(h)));
    if (w?.sex === 'M' && h?.sex !== 'M' && f.children.length) add('sex-mismatch', [w.id], tr('{0} est un homme enregistré comme mère.', name(w)));
    const kids = childrenOfFamily(d, f);
    const withDates = kids.map((k) => ({ k, d: birthDate(k), p: parseDate(birthDate(k)) })).filter((x) => x.p?.q === 'exact' && x.p.d1.day && x.p.d1.month);
    withDates.sort((a, b) => sortKey(a.d)! - sortKey(b.d)!);
    for (let i = 1; i < withDates.length; i++) {
      const days = daysBetween(withDates[i - 1].d, withDates[i].d)!;
      if (days > 2 && days < 240) add('siblings-too-close', [withDates[i - 1].k.id, withDates[i].k.id], tr('{0} et {1} sont nés à {2} jours d\'écart.', name(withDates[i - 1].k), name(withDates[i].k), Math.round(days)));
    }
    const byName = new Map<string, Person[]>();
    for (const k of kids) { const key = norm(k.given.split(' ')[0] ?? ''); if (key) byName.set(key, [...(byName.get(key) ?? []), k]); }
    for (const [, list] of byName) if (list.length > 1) {
      const allDeadYoung = list.slice(0, -1).every((k) => k.deceased);
      if (!allDeadYoung) add('same-name-siblings', list.map((k) => k.id), tr("Plusieurs enfants s'appellent {0}.", list[0].given.split(' ')[0]));
    }
  }

  // ancestor loops
  const state = new Map<string, number>(); // 1 visiting, 2 done
  const loopFound = new Set<string>();
  for (const start of d.persons.keys()) {
    if (state.get(start) === 2) continue;
    const stack: [string, number][] = [[start, 0]];
    while (stack.length) {
      const [id, phase] = stack.pop()!;
      if (phase === 1) { state.set(id, 2); continue; }
      const st = state.get(id);
      if (st === 2) continue;
      if (st === 1) continue;
      state.set(id, 1);
      stack.push([id, 1]);
      const p = d.persons.get(id);
      if (!p) continue;
      for (const fc of p.famc) {
        const f = d.families.get(fc.fam);
        for (const par of [f?.husb, f?.wife]) {
          if (!par) continue;
          if (state.get(par) === 1 && !loopFound.has(par)) { loopFound.add(par); add('own-ancestor', [par], tr('{0} apparaît parmi ses propres ancêtres.', name(d.persons.get(par)))); }
          else if (!state.get(par)) stack.push([par, 0]);
        }
      }
    }
  }
  const order: Record<Severity, number> = { error: 0, warning: 1, notice: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

export interface MissingFact { person: Person; missing: string[] }

/** People (optionally only ancestors of `rootId`) with missing key facts. */
export function missingFacts(d: TreeData, rootId?: string): MissingFact[] {
  let ids: Iterable<string> = d.persons.keys();
  if (rootId) {
    const set = new Set<string>();
    const q = [rootId];
    while (q.length) {
      const id = q.pop()!;
      if (set.has(id)) continue;
      set.add(id);
      const p = d.persons.get(id);
      if (!p) continue;
      const { father, mother } = parentsOf(d, p);
      if (father) q.push(father.id);
      if (mother) q.push(mother.id);
    }
    ids = set;
  }
  const out: MissingFact[] = [];
  for (const id of ids) {
    const p = d.persons.get(id);
    if (!p) continue;
    const m: string[] = [];
    const be = birthEvent(p);
    if (!be?.date) m.push(tr('date de naissance'));
    if (!be?.place) m.push(tr('lieu de naissance'));
    if (p.deceased && !deathDate(p)) m.push(tr('date de décès'));
    if (!p.given) m.push(tr('prénom'));
    if (!p.surname) m.push('nom');
    if (p.sex === 'U') m.push('sexe');
    const { father, mother } = parentsOf(d, p);
    if (!father) m.push(tr('père'));
    if (!mother) m.push(tr('mère'));
    if (m.length) out.push({ person: p, missing: m });
  }
  return out.sort((a, b) => b.missing.length - a.missing.length);
}

/** Possible duplicate people: same normalized name and compatible birth years. */
export function findDuplicates(d: TreeData): [Person, Person][] {
  const groups = new Map<string, Person[]>();
  for (const p of d.persons.values()) {
    const k = norm(`${p.given} ${p.surname}`);
    if (!p.given || !p.surname) continue;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const out: [Person, Person][] = [];
  for (const list of groups.values()) {
    if (list.length < 2 || list.length > 20) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i]; const b = list[j];
      if (a.sex !== 'U' && b.sex !== 'U' && a.sex !== b.sex) continue;
      const ya = yearNum(birthDate(a)); const yb = yearNum(birthDate(b));
      if (ya !== undefined && yb !== undefined && Math.abs(ya - yb) > 2) continue;
      // Not duplicates if they are siblings with distinct dates
      if (ya === undefined && yb === undefined) {
        const pa = parentsOf(d, a).fam?.id; const pb = parentsOf(d, b).fam?.id;
        if (!(pa && pa === pb)) continue;
      }
      out.push([a, b]);
    }
  }
  return out;
}
