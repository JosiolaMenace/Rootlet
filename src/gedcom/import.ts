// GEDCOM -> Rootlet tree conversion.
import type { Citation, Family, GEvent, GedNode, Person, PlaceGeo, RelType, TreeData, Verification } from '../model/types';
import { fingerprint, parseBy, parseVerifNote, NOTE_PREFIX } from '../model/verify';
import { emptyTree, newId } from '../model/store';
import { normalizeDate, yearNum } from '../model/dates';
import { FAMILY_EVENT_TAGS, PERSON_EVENT_TAGS } from '../model/events';
import { child, childVal, children, decodeGedcom, parseGedcom, type GedRecord } from './parse';
import { tr } from '../i18n';

export interface ImportReport {
  persons: number;
  families: number;
  warnings: string[];
  source?: string;
}

const xid = (x?: string) => (x ? x.replace(/@/g, '').replace(/[^A-Za-z0-9_-]/g, '_') : '');

const PERSON_KNOWN = new Set(['NAME', 'SEX', 'FAMC', 'FAMS', 'NOTE', 'SOUR', 'EMAIL', '_EMAIL', '_MARNM', 'CHAN', '_UPD']);
const EVENT_KNOWN = new Set(['DATE', 'PLAC', 'TYPE', 'CAUS', 'NOTE', 'SOUR', '_VERIFIED']);

function parseName(n: GedNode) {
  const v = n.value ?? '';
  const m = v.match(/^(.*?)\/(.*?)\/(.*)$/);
  let given = m ? m[1].trim() : v.trim();
  let surname = m ? m[2].trim() : '';
  let suffix = m ? m[3].trim() : '';
  const givn = childVal(n, 'GIVN'); const surn = childVal(n, 'SURN');
  const spfx = childVal(n, 'SPFX');
  if (givn && !given) given = givn;
  if (surn && !surname) surname = surn;
  if (spfx && surname && !surname.toLowerCase().startsWith(spfx.toLowerCase())) surname = `${spfx} ${surname}`;
  const nsfx = childVal(n, 'NSFX');
  if (nsfx && !suffix) suffix = nsfx;
  return { given, surname, suffix: suffix || undefined, prefix: childVal(n, 'NPFX'), nick: childVal(n, 'NICK'), type: childVal(n, 'TYPE')?.toLowerCase() };
}

export function importGedcom(input: ArrayBuffer | Uint8Array | string, treeName?: string): { tree: TreeData; report: ReportWithRoot } {
  const text = typeof input === 'string' ? input : decodeGedcom(input);
  const recs = parseGedcom(text);
  return buildTree(recs, treeName);
}

export interface ReportWithRoot extends ImportReport { rootId?: string }

export function buildTree(recs: GedRecord[], treeName?: string): { tree: TreeData; report: ReportWithRoot } {
  const tree = emptyTree(treeName || tr('Arbre importé'));
  const warnings: string[] = [];
  const notes = new Map<string, string>();
  const sources = new Map<string, string>();
  const objects = new Map<string, GedNode>();
  const head = recs.find((r) => r.tag === 'HEAD');
  for (const r of recs) {
    if (r.tag === 'NOTE' && r.xref) notes.set(r.xref, r.value ?? '');
    if (r.tag === 'SOUR' && r.xref) sources.set(r.xref, childVal(r, 'TITL') || childVal(r, 'ABBR') || r.value || r.xref);
    if (r.tag === 'OBJE' && r.xref) objects.set(r.xref, r);
  }
  const noteText = (n: GedNode) => (n.value && /^@.+@$/.test(n.value) ? notes.get(n.value) ?? '' : n.value ?? '');
  const citation = (s: GedNode) => {
    const base = s.value && /^@.+@$/.test(s.value) ? sources.get(s.value) ?? s.value : s.value ?? '';
    const page = childVal(s, 'PAGE');
    const txt = child(child(s, 'DATA'), 'TEXT')?.value;
    return [base, page, txt].filter(Boolean).join(' — ');
  };

  const readCite = (s: GedNode): Citation | null => {
    const text = citation(s);
    if (!text) return null;
    const c: Citation = { text };
    const ptr = s.value && /^@.+@$/.test(s.value) ? s.value : undefined;
    if (ptr) c.src = ptr.slice(1, -1);
    else if (s.value && s.value !== text) c.raw = s.value;
    const page = childVal(s, 'PAGE'); if (page) c.page = page;
    const q = childVal(s, 'QUAY')?.trim();
    if (q && /^[0-3]$/.test(q)) c.quay = +q as 0 | 1 | 2 | 3;
    const ex = (s.children ?? []).filter((x) => x.tag !== 'PAGE' && x.tag !== 'QUAY');
    if (ex.length) c.extra = ex;
    return c;
  };

  const places: Record<string, PlaceGeo> = {};
  const coord = (v?: string) => {
    if (!v) return undefined;
    const m = v.trim().match(/^([NSEW])?\s*(-?[\d.]+)/i);
    if (!m) return undefined;
    let x = parseFloat(m[2]);
    if (m[1] && /[SW]/i.test(m[1])) x = -Math.abs(x);
    return Number.isFinite(x) ? x : undefined;
  };
  const readEvent = (n: GedNode): GEvent => {
    const e: GEvent = { id: newId('E'), type: n.tag };
    const date = childVal(n, 'DATE');
    if (date) e.date = normalizeDate(date) ?? date;
    const placNode = child(n, 'PLAC');
    const plac = placNode?.value?.trim();
    if (plac) {
      e.place = plac.split(',').map((s) => s.trim()).filter(Boolean).join(', ');
      const map = child(placNode, 'MAP');
      const lat = coord(childVal(map, 'LATI')); const lon = coord(childVal(map, 'LONG'));
      if (lat !== undefined && lon !== undefined && !places[e.place]) places[e.place] = { lat, lon, src: 'ged' };
    }
    const type = childVal(n, 'TYPE');
    if (type) e.label = type;
    if (n.value && n.value !== 'Y' && !/^@.+@$/.test(n.value)) e.value = n.value.trim();
    const caus = childVal(n, 'CAUS');
    if (caus) e.cause = caus;
    let verif: Verification | undefined;
    const vn = child(n, '_VERIFIED');
    if (vn) {
      verif = { by: parseBy(childVal(vn, 'BY') ?? vn.value) };
      const agent = childVal(vn, 'AGENT'); if (agent) verif.agent = agent;
      const vdate = childVal(vn, 'DATE'); if (vdate) verif.date = vdate;
      const method = childVal(vn, 'METHOD'); if (method) verif.method = method;
      const hash = childVal(vn, '_HASH'); if (hash) verif.hash = hash;
    }
    const ns = children(n, 'NOTE').map(noteText).filter(Boolean).filter((t) => {
      if (!t.startsWith(NOTE_PREFIX)) return true;
      if (!verif) verif = parseVerifNote(t) ?? undefined;
      return false;
    });
    if (ns.length) e.note = ns.join('\n');
    const cs = children(n, 'SOUR').map(readCite).filter((c): c is Citation => !!c);
    if (cs.length) e.cites = cs;
    const extra = (n.children ?? []).filter((c) => !EVENT_KNOWN.has(c.tag));
    if (extra.length) e.extra = extra;
    // A mark written by another tool without fingerprint applies to the fact as it is in the file.
    if (verif) { verif.hash ??= fingerprint(e); e.verif = verif; }
    return e;
  };

  const famcPedi = new Map<string, string>();
  const nowYear = new Date().getFullYear();
  let rootId: string | undefined;

  for (const r of recs) {
    if (r.tag !== 'INDI' || !r.xref) continue;
    const id = xid(r.xref);
    const now = Date.now();
    const p: Person = { id, sex: 'U', given: '', surname: '', deceased: false, events: [], photos: [], famc: [], fams: [], created: now, updated: now };
    const extra: GedNode[] = [];
    let firstName = true;
    const pnotes: string[] = [];
    for (const c of r.children) {
      if (c.tag === 'NAME') {
        const nm = parseName(c);
        if (firstName && nm.type !== 'married' && nm.type !== 'aka') {
          firstName = false;
          p.given = nm.given; p.surname = nm.surname; p.suffix = nm.suffix; p.prefix = nm.prefix; p.nickname = nm.nick;
          const m = child(c, '_MARNM')?.value;
          if (m) p.marriedName = m.replace(/\//g, '').trim();
        } else if (nm.type === 'married') {
          p.marriedName = nm.surname || nm.given;
        } else {
          (p.altNames ??= []).push(`${nm.given} /${nm.surname}/`.trim());
        }
      } else if (c.tag === 'SEX') {
        const s = (c.value ?? '').trim().toUpperCase();
        p.sex = s === 'M' ? 'M' : s === 'F' ? 'F' : 'U';
      } else if (c.tag === 'FAMC') {
        const pedi = childVal(c, 'PEDI')?.toLowerCase();
        if (c.value) famcPedi.set(id + '|' + xid(c.value), pedi ?? '');
      } else if (c.tag === 'FAMS') {
        /* rebuilt from FAM records */
      } else if (c.tag === 'NOTE') {
        const t = noteText(c);
        if (childVal(c, '_TYPE') === 'BIOGRAPHY') p.bio = t; else if (t) pnotes.push(t);
      } else if (c.tag === 'SOUR') {
        const t = citation(c);
        if (t) (p.sources ??= []).push(t);
      } else if (c.tag === 'EMAIL' || c.tag === '_EMAIL') {
        p.email = c.value;
      } else if (c.tag === '_MARNM') {
        p.marriedName = (c.value ?? '').replace(/\//g, '').trim();
      } else if (PERSON_EVENT_TAGS.has(c.tag) || c.tag === 'EVEN' || c.tag === 'FACT') {
        p.events.push(readEvent(c));
        if (c.tag === 'DEAT' || c.tag === 'BURI' || c.tag === 'CREM') p.deceased = true;
      } else if (c.tag === 'CHAN' || c.tag === '_UPD') {
        /* regenerated on export */
      } else {
        extra.push(c);
      }
    }
    if (pnotes.length) p.note = pnotes.join('\n\n');
    if (extra.length) p.extra = extra;
    if (!p.deceased) {
      const by = yearNum(p.events.find((e) => e.type === 'BIRT' || e.type === 'CHR' || e.type === 'BAPM')?.date);
      if (by !== undefined && nowYear - by > 110) p.deceased = true;
    }
    tree.persons.set(id, p);
    if (!rootId) rootId = id;
  }

  for (const r of recs) {
    if (r.tag !== 'FAM' || !r.xref) continue;
    const id = xid(r.xref);
    const f: Family = { id, children: [], rel: 'married', events: [] };
    const extra: GedNode[] = [];
    let hasMarr = false; let hasDiv = false;
    for (const c of r.children) {
      if (c.tag === 'HUSB' && c.value) f.husb = xid(c.value);
      else if (c.tag === 'WIFE' && c.value) f.wife = xid(c.value);
      else if (c.tag === 'CHIL' && c.value) { const cid = xid(c.value); if (!f.children.includes(cid)) f.children.push(cid); }
      else if (FAMILY_EVENT_TAGS.has(c.tag) || c.tag === 'EVEN') {
        const e = readEvent(c);
        f.events.push(e);
        if (c.tag === 'MARR') hasMarr = true;
        if (c.tag === 'DIV') hasDiv = true;
        if (c.tag === '_SEPR') f.rel = 'separated';
      } else if (c.tag === '_STAT' || c.tag === '_MSTAT') {
        const v = (c.value ?? '').toUpperCase();
        if (v.includes('DIVORC')) f.rel = 'divorced';
        else if (v.includes('SEPAR')) f.rel = 'separated';
        else if (v.includes('PARTNER') || v.includes('NEVER') || v.includes('UNMARR') || v.includes('FRIEND')) f.rel = 'partner';
        else if (v.includes('ENGAG')) f.rel = 'engaged';
        else if (v.includes('WIDOW')) f.rel = 'widowed';
        else if (v.includes('UNKNOWN')) f.rel = 'unknown';
      } else if (c.tag === 'NOTE') {
        f.note = [f.note, noteText(c)].filter(Boolean).join('\n');
      } else if (c.tag === 'CHAN' || c.tag === 'NCHI') {
        /* drop */
      } else extra.push(c);
    }
    if (hasDiv) f.rel = 'divorced';
    else if (!hasMarr && f.rel === 'married' && r.children.some((c) => c.tag === 'ENGA')) f.rel = 'engaged';
    if (extra.length) f.extra = extra;
    // drop dangling references
    if (f.husb && !tree.persons.has(f.husb)) { warnings.push(tr('Famille {0} : conjoint {1} introuvable', id, f.husb)); f.husb = undefined; }
    if (f.wife && !tree.persons.has(f.wife)) { warnings.push(tr('Famille {0} : conjointe {1} introuvable', id, f.wife)); f.wife = undefined; }
    f.children = f.children.filter((c) => { const ok = tree.persons.has(c); if (!ok) warnings.push(tr('Famille {0} : enfant {1} introuvable', id, c)); return ok; });
    tree.families.set(id, f);
  }

  // Rebuild person -> family links from family records (source of truth) + FAMC pointers.
  for (const f of tree.families.values()) {
    for (const pid of [f.husb, f.wife]) if (pid) { const p = tree.persons.get(pid)!; if (!p.fams.includes(f.id)) p.fams.push(f.id); }
    for (const cid of f.children) {
      const p = tree.persons.get(cid)!;
      const pedi = famcPedi.get(cid + '|' + f.id);
      const norm = pedi === 'adopted' ? 'adopted' : pedi === 'foster' ? 'foster' : pedi === 'step' ? 'step' : undefined;
      if (!p.famc.some((x) => x.fam === f.id)) p.famc.push(norm ? { fam: f.id, pedi: norm } : { fam: f.id });
    }
  }
  for (const [key] of famcPedi) {
    const [pid, fid] = key.split('|');
    const f = tree.families.get(fid); const p = tree.persons.get(pid);
    if (f && p && !f.children.includes(pid)) { f.children.push(pid); p.famc.push({ fam: fid }); }
  }
  // Order FAMS by the order given in INDI records when possible.
  for (const r of recs) {
    if (r.tag !== 'INDI' || !r.xref) continue;
    const p = tree.persons.get(xid(r.xref))!;
    const order = children(r, 'FAMS').map((c) => xid(c.value));
    p.fams.sort((a, b) => {
      const ia = order.indexOf(a); const ib = order.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
  }
  // Families without any member are useless.
  for (const f of [...tree.families.values()]) {
    if (!f.husb && !f.wife && f.children.length === 0) tree.families.delete(f.id);
  }

  const headRoot = child(head, '_ROOT')?.value ?? child(head, '_HME')?.value;
  if (headRoot && tree.persons.has(xid(headRoot))) rootId = xid(headRoot);

  tree.meta.headerExtra = head?.children.filter((c) => !['SOUR', 'DATE', 'GEDC', 'CHAR', 'FILE', 'DEST', '_ROOT', 'SUBM', 'LANG', 'PLAC', 'NOTE', 'COPR'].includes(c.tag));
  tree.meta.otherRecords = recs.filter((r) => !['HEAD', 'INDI', 'FAM', 'TRLR', 'SUBN'].includes(r.tag) && !(r.tag === 'NOTE' && r.xref));
  tree.meta.rootId = rootId;
  tree.meta.homeId = rootId;
  if (Object.keys(places).length) tree.meta.places = places;
  tree.meta.count = tree.persons.size;
  const srcName = childVal(child(head, 'SOUR'), 'NAME') ?? childVal(head, 'SOUR');
  const fileName = childVal(head, 'FILE');
  if (!treeName && fileName) tree.meta.name = fileName.replace(/\.ged$/i, '');
  if (!tree.persons.size) warnings.push(tr('Aucune personne trouvée dans ce fichier.'));
  return { tree, report: { persons: tree.persons.size, families: tree.families.size, warnings, source: srcName, rootId } };
}

export type { RelType };
