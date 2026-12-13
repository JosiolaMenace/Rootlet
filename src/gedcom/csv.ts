// Tree -> CSV (one row per person), for spreadsheets and for tools that cannot read GEDCOM.
import type { GEvent, Person, TreeData } from '../model/types';
import { tr } from '../i18n';
import { eventLabel, REL_LABELS } from '../model/events';
import { parentsOf, unionsOf, childrenOf } from '../model/relations';
import { citesOf, isVerified } from '../model/verify';

export interface CsvOptions {
  /** exclude details of living people */
  privatizeLiving?: boolean;
  /** column separator (";" opens directly in Excel set to most European languages) */
  sep?: ',' | ';';
}

const MAIN = new Set(['BIRT', 'DEAT', 'OCCU']);

function cell(v: string | undefined, sep: string): string {
  const s = (v ?? '').replace(/\r\n?/g, '\n');
  return /["\n]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
}

function fullName(p: Person, priv: boolean): string {
  const given = priv ? (p.given.split(' ')[0] ?? '') : p.given;
  return [given, p.surname].filter(Boolean).join(' ').trim();
}

function eventText(e: GEvent): string {
  return [e.value, e.date, e.place].filter(Boolean).join(', ');
}

export function exportCsv(tree: TreeData, opts: CsvOptions = {}): string {
  const sep = opts.sep ?? ',';
  const isPriv = (p: Person) => !!opts.privatizeLiving && !p.deceased;
  const ref = (p?: Person) => (p ? `${fullName(p, isPriv(p))} (${p.id})` : '');
  const header = [
    'ID', tr('Prénom'), tr('Nom'), tr('Sexe'),
    tr('Naissance (date)'), tr('Naissance (lieu)'), tr('Décès (date)'), tr('Décès (lieu)'), tr('Profession'),
    tr('Père'), tr('Mère'), tr('Conjoints'), tr('Enfants'),
    tr('Autres événements'), tr('Sources'), tr('Faits vérifiés'), tr('Notes'),
  ];
  const rows: string[] = [header.map((h) => cell(h, sep)).join(sep)];

  for (const p of tree.persons.values()) {
    const priv = isPriv(p);
    const ev = (tag: string) => (priv ? undefined : p.events.find((e) => e.type === tag));
    const birth = ev('BIRT');
    const death = ev('DEAT');
    const occu = priv ? [] : p.events.filter((e) => e.type === 'OCCU');
    const { father, mother } = parentsOf(tree, p);
    const unions = unionsOf(tree, p).map(({ fam, spouse }) => {
      const marr = priv ? undefined : fam.events.find((e) => e.type === 'MARR');
      const parts = [spouse ? ref(spouse) : '?'];
      if (fam.rel && fam.rel !== 'married' && REL_LABELS[fam.rel]) parts.push(REL_LABELS[fam.rel]);
      if (marr && (marr.date || marr.place)) parts.push(`${eventLabel('MARR')} ${eventText(marr)}`);
      return parts.join(', ');
    });
    const others = priv ? [] : p.events.filter((e) => !MAIN.has(e.type)).map((e) => `${eventLabel(e.type, e.label)}: ${eventText(e)}`.replace(/: $/, ''));
    const sources = new Set<string>();
    const verified: string[] = [];
    if (!priv) {
      for (const e of p.events) {
        for (const c of citesOf(e)) if (c.text.trim()) sources.add(c.text.trim());
        if (isVerified(e)) {
          const v = e.verif!;
          verified.push(`${eventLabel(e.type, e.label)}: ${v.by === 'human' ? tr('validé') : tr('vérifié par IA')}${v.agent ? ` (${v.agent})` : ''}`);
        }
      }
      for (const s of p.sources ?? []) if (s.trim()) sources.add(s.trim());
    }
    const row = [
      p.id, priv ? (p.given.split(' ')[0] ?? '') : p.given, p.surname, p.sex === 'U' ? '' : p.sex,
      birth?.date, birth?.place, death?.date ?? (!priv && p.deceased && !death ? tr('décédé(e)') : ''), death?.place,
      occu.map((e) => e.value || e.date).filter(Boolean).join(' | '),
      ref(father), ref(mother), unions.join(' | '), childrenOf(tree, p).map(ref).join(' | '),
      others.join(' | '), [...sources].join(' | '), verified.join(' | '),
      priv ? '' : [p.note, p.bio].filter(Boolean).join('\n'),
    ];
    rows.push(row.map((v) => cell(v, sep)).join(sep));
  }
  return rows.join('\r\n') + '\r\n';
}
