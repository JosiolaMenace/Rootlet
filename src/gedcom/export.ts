// Rootlet tree -> GEDCOM 5.5.1 (UTF-8).
import type { GEvent, GedNode, Person, TreeData } from '../model/types';
import { normalizeDate } from '../model/dates';
import { writeNode } from './parse';
import { citesOf, isVerified, verifNote, HEADER_NOTE } from '../model/verify';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function gedToday(d = new Date()) { return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }

function xref(id: string) { return `@${id.replace(/[^A-Za-z0-9_-]/g, '_')}@`; }

let PLACES: Record<string, import('../model/types').PlaceGeo> = {};
const fmtCoord = (x: number, pos: string, neg: string) => `${x < 0 ? neg : pos}${Math.abs(x).toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`;

function eventNode(e: GEvent): GedNode {
  const n: GedNode = { tag: e.type, children: [] };
  if (e.value) n.value = e.value;
  if (e.label) n.children!.push({ tag: 'TYPE', value: e.label });
  if (e.date) n.children!.push({ tag: 'DATE', value: normalizeDate(e.date) ?? e.date });
  if (e.place) {
    const g = PLACES[e.place];
    const plac: GedNode = { tag: 'PLAC', value: e.place };
    if (g && g.lat !== undefined && g.lon !== undefined && g.src !== 'none') {
      plac.children = [{ tag: 'MAP', children: [{ tag: 'LATI', value: fmtCoord(g.lat, 'N', 'S') }, { tag: 'LONG', value: fmtCoord(g.lon, 'E', 'W') }] }];
    }
    n.children!.push(plac);
  }
  if (e.cause) n.children!.push({ tag: 'CAUS', value: e.cause });
  if (e.note) n.children!.push({ tag: 'NOTE', value: e.note });
  for (const c of citesOf(e)) {
    const kids: GedNode[] = [];
    if (c.page) kids.push({ tag: 'PAGE', value: c.page });
    if (c.quay !== undefined) kids.push({ tag: 'QUAY', value: String(c.quay) });
    if (c.extra) kids.push(...c.extra);
    n.children!.push({ tag: 'SOUR', value: c.src ? `@${c.src}@` : c.raw ?? c.text, children: kids.length ? kids : undefined });
  }
  if (isVerified(e)) {
    // Only marks that are still valid (sourced, fact unchanged) leave Rootlet.
    const v = e.verif!;
    const vk: GedNode[] = [{ tag: 'BY', value: v.by === 'human' ? 'HUMAN' : 'AI' }];
    if (v.agent) vk.push({ tag: 'AGENT', value: v.agent });
    if (v.date) vk.push({ tag: 'DATE', value: v.date });
    if (v.method) vk.push({ tag: 'METHOD', value: v.method });
    if (v.hash) vk.push({ tag: '_HASH', value: v.hash });
    n.children!.push({ tag: '_VERIFIED', children: vk });
    n.children!.push({ tag: 'NOTE', value: verifNote(v) });
  }
  if (e.extra) n.children!.push(...e.extra);
  if (!n.value && !n.children!.length && (e.type === 'DEAT' || e.type === 'BURI' || e.type === 'BIRT' || e.type === 'MARR' || e.type === 'DIV')) n.value = 'Y';
  return n;
}

function nameValue(p: Person) {
  return `${p.given ?? ''} /${p.surname ?? ''}/${p.suffix ? ' ' + p.suffix : ''}`.replace(/^ /, '').trim();
}

export interface ExportOptions {
  /** exclude details of living people */
  privatizeLiving?: boolean;
  /** only export these persons (others dropped) */
  only?: Set<string>;
}

export function exportGedcom(tree: TreeData, opts: ExportOptions = {}): string {
  const out: string[] = [];
  PLACES = tree.meta.places ?? {};
  const head: GedNode = {
    tag: 'HEAD', children: [
      { tag: 'SOUR', value: 'ROOTLET', children: [{ tag: 'NAME', value: 'Rootlet' }, { tag: 'VERS', value: '1.0' }] },
      { tag: 'DATE', value: gedToday() },
      { tag: 'GEDC', children: [{ tag: 'VERS', value: '5.5.1' }, { tag: 'FORM', value: 'LINEAGE-LINKED' }] },
      { tag: 'CHAR', value: 'UTF-8' },
      { tag: 'LANG', value: 'French' },
      { tag: 'SUBM', value: '@SUBM1@' },
      { tag: 'FILE', value: `${tree.meta.name}.ged` },
      { tag: 'NOTE', value: HEADER_NOTE },
    ],
  };
  if (tree.meta.rootId) head.children!.push({ tag: '_ROOT', value: xref(tree.meta.rootId) });
  if (tree.meta.headerExtra) head.children!.push(...tree.meta.headerExtra);
  writeNode(out, head, 0);
  writeNode(out, { tag: 'SUBM', xref: '@SUBM1@', children: [{ tag: 'NAME', value: 'Rootlet' }] }, 0);

  const include = (id?: string) => !!id && tree.persons.has(id) && (!opts.only || opts.only.has(id));

  for (const p of tree.persons.values()) {
    if (!include(p.id)) continue;
    const priv = opts.privatizeLiving && !p.deceased;
    const n: GedNode = { tag: 'INDI', xref: xref(p.id), children: [] };
    const c = n.children!;
    const name: GedNode = { tag: 'NAME', value: priv ? `${p.given.split(' ')[0] ?? ''} /${p.surname}/` : nameValue(p), children: [] };
    if (p.given) name.children!.push({ tag: 'GIVN', value: priv ? p.given.split(' ')[0] : p.given });
    if (p.surname) name.children!.push({ tag: 'SURN', value: p.surname });
    if (p.prefix && !priv) name.children!.push({ tag: 'NPFX', value: p.prefix });
    if (p.suffix && !priv) name.children!.push({ tag: 'NSFX', value: p.suffix });
    if (p.nickname && !priv) name.children!.push({ tag: 'NICK', value: p.nickname });
    c.push(name);
    if (p.marriedName && !priv) c.push({ tag: 'NAME', value: `${p.given} /${p.marriedName}/`, children: [{ tag: 'TYPE', value: 'married' }] });
    for (const a of p.altNames ?? []) if (!priv) c.push({ tag: 'NAME', value: a, children: [{ tag: 'TYPE', value: 'aka' }] });
    c.push({ tag: 'SEX', value: p.sex });
    if (!priv) {
      for (const e of p.events) c.push(eventNode(e));
      if (p.deceased && !p.events.some((e) => e.type === 'DEAT')) c.push({ tag: 'DEAT', value: 'Y' });
    }
    for (const fc of p.famc) {
      const f = tree.families.get(fc.fam);
      if (!f) continue;
      const fcN: GedNode = { tag: 'FAMC', value: xref(fc.fam) };
      if (fc.pedi && fc.pedi !== 'birth') fcN.children = [{ tag: 'PEDI', value: fc.pedi }];
      c.push(fcN);
    }
    for (const fid of p.fams) if (tree.families.has(fid)) c.push({ tag: 'FAMS', value: xref(fid) });
    if (!priv) {
      if (p.email) c.push({ tag: 'EMAIL', value: p.email });
      if (p.bio) c.push({ tag: 'NOTE', value: p.bio, children: [{ tag: '_TYPE', value: 'BIOGRAPHY' }] });
      if (p.note) c.push({ tag: 'NOTE', value: p.note });
      for (const s of p.sources ?? []) c.push({ tag: 'SOUR', value: s });
      for (const phId of p.photos) {
        const ph = tree.photos.get(phId);
        if (!ph) continue;
        const o: GedNode = { tag: 'OBJE', children: [{ tag: 'FILE', value: ph.name, children: [{ tag: 'FORM', value: (ph.name.split('.').pop() || 'jpg').toLowerCase() }] }] };
        if (ph.caption) o.children!.push({ tag: 'TITL', value: ph.caption });
        if (ph.id === p.photo) o.children!.push({ tag: '_PRIM', value: 'Y' });
        c.push(o);
      }
      if (p.extra) c.push(...p.extra);
    }
    c.push({ tag: 'CHAN', children: [{ tag: 'DATE', value: gedToday(new Date(p.updated)) }] });
    writeNode(out, n, 0);
  }

  const REL_STAT: Record<string, string> = { partner: 'PARTNERS', divorced: 'DIVORCED', separated: 'SEPARATED', engaged: 'ENGAGED', widowed: 'WIDOWED', unknown: 'UNKNOWN' };
  for (const f of tree.families.values()) {
    const members = [f.husb, f.wife, ...f.children].filter(include);
    if (members.length < 1) continue;
    const n: GedNode = { tag: 'FAM', xref: xref(f.id), children: [] };
    const c = n.children!;
    if (include(f.husb)) c.push({ tag: 'HUSB', value: xref(f.husb!) });
    if (include(f.wife)) c.push({ tag: 'WIFE', value: xref(f.wife!) });
    for (const ch of f.children) if (include(ch)) c.push({ tag: 'CHIL', value: xref(ch) });
    const privFam = opts.privatizeLiving && [f.husb, f.wife].some((x) => x && !tree.persons.get(x)?.deceased);
    if (!privFam) for (const e of f.events) c.push(eventNode(e));
    if (REL_STAT[f.rel]) c.push({ tag: '_STAT', value: REL_STAT[f.rel] });
    if (f.rel === 'divorced' && !f.events.some((e) => e.type === 'DIV')) c.push({ tag: 'DIV', value: 'Y' });
    if (f.note && !privFam) c.push({ tag: 'NOTE', value: f.note });
    if (f.extra) c.push(...f.extra);
    writeNode(out, n, 0);
  }
  for (const r of tree.meta.otherRecords ?? []) if (r.tag !== 'SUBM') writeNode(out, r, 0);
  out.push('0 TRLR');
  return out.join('\r\n') + '\r\n';
}
