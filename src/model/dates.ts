// GEDCOM date handling: parsing, sorting, localized display and structured editing.
import { tr, currentLang, currentLocale } from '../i18n';

export type Qualifier = 'exact' | 'ABT' | 'BEF' | 'AFT' | 'EST' | 'CAL' | 'BET' | 'FROM' | 'TO' | 'FROMTO' | 'PHRASE';

export interface SimpleDate { day?: number; month?: number; year?: number }

export interface ParsedDate {
  q: Qualifier;
  d1: SimpleDate;
  d2?: SimpleDate;
  phrase?: string;
}

const GED_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const FR_MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const FR_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const MONTH_ALIASES: Record<string, number> = {};
GED_MONTHS.forEach((m, i) => (MONTH_ALIASES[m] = i + 1));
FR_MONTHS.forEach((m, i) => (MONTH_ALIASES[strip(m).toUpperCase()] = i + 1));
FR_MONTHS_SHORT.forEach((m, i) => (MONTH_ALIASES[strip(m).replace('.', '').toUpperCase()] = i + 1));
Object.assign(MONTH_ALIASES, {
  JANV: 1, FEVR: 2, FEV: 2, AVR: 4, JUIL: 7, AOUT: 8, SEPT: 9, JANUARY: 1, FEBRUARY: 2, MARCH: 3, APRIL: 4,
  JUNE: 6, JULY: 7, AUGUST: 8, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12, MARS: 3, MAI: 5, JUIN: 6,
});
// month names typed in the other interface languages (ambiguous abbreviations are left out)
{
  const extra: Record<string, number> = {};
  const clash = new Set<string>();
  for (const loc of ['en', 'es', 'de', 'it', 'pt', 'pl']) {
    for (let i = 0; i < 12; i++) {
      const date = new Date(Date.UTC(2000, i, 15));
      const names = [
        new Intl.DateTimeFormat(loc, { month: 'long', timeZone: 'UTC' }).format(date),
        new Intl.DateTimeFormat(loc, { month: 'short', timeZone: 'UTC' }).format(date),
        new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' }).formatToParts(date).find((p) => p.type === 'month')?.value ?? '',
      ];
      for (const n of names) {
        const k = strip(n).replace(/\./g, '').toUpperCase().trim();
        if (!k || /\d/.test(k)) continue;
        if (extra[k] !== undefined && extra[k] !== i + 1) clash.add(k);
        extra[k] = i + 1;
      }
    }
  }
  for (const [k, m] of Object.entries(extra)) {
    if (clash.has(k)) continue;
    if (MONTH_ALIASES[k] === undefined) MONTH_ALIASES[k] = m;
  }
}

/** Month names in the interface language (long names used in a "day month year" date). */
export function monthNames(long = true): string[] {
  const lang = currentLang();
  if (lang === 'fr') return long ? FR_MONTHS : FR_MONTHS_SHORT;
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const date = new Date(Date.UTC(2000, i, 15));
    const f = new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC' });
    out.push(f.formatToParts(date).find((p) => p.type === 'month')?.value ?? String(i + 1));
  }
  return out;
}
let MONTHS_CACHE: { long: string[]; short: string[] } | null = null;
function months() { return (MONTHS_CACHE ??= { long: monthNames(true), short: monthNames(false) }); }

function strip(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function parseSimple(s: string): SimpleDate | null {
  s = s.trim().replace(/^@#DGREGORIAN@\s*/i, '').replace(/^@#D\w+@\s*/i, '');
  if (!s) return null;
  // numeric forms: 27/09/1863, 27.09.1863, 1863-09-27
  let m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{3,4})$/);
  if (m) return { day: +m[1], month: +m[2], year: +m[3] };
  m = s.match(/^(\d{3,4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return { year: +m[1], month: +m[2], day: +m[3] };
  m = s.match(/^(\d{1,2})[/.\-](\d{3,4})$/);
  if (m) return { month: +m[1], year: +m[2] };
  const parts = strip(s).toUpperCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  const out: SimpleDate = {};
  for (const p of parts) {
    if (/^\d+$/.test(p)) {
      const n = +p;
      if (out.month === undefined && out.day === undefined && n <= 31 && parts.length > 1 && p.length <= 2) out.day = n;
      else out.year = n;
    } else if (/^\d+\/\d+$/.test(p)) {
      // dual dating "1720/21"
      out.year = +p.split('/')[0];
    } else if (MONTH_ALIASES[p] !== undefined) {
      out.month = MONTH_ALIASES[p];
    } else if (p === 'BC' || p === 'B.C.') {
      if (out.year) out.year = -out.year;
    } else if (p === 'ER' || p === '1ER') {
      out.day = 1;
    } else return null;
  }
  if (out.day && !out.month) { out.year = out.year ?? out.day; out.day = undefined; }
  if (out.year === undefined && out.month === undefined && out.day === undefined) return null;
  return out;
}

const QUAL_WORDS: [RegExp, Qualifier][] = [
  [/^(ABT|ABOUT|VERS|ENV|ENVIRON|CIRCA|CA|C|HACIA|UM|ETWA|CIRCA|VERSO|CERCA DE|CERCA|OKOLO|OK)\b\.?\s*/i, 'ABT'],
  [/^(BEF|BEFORE|AVANT|AV|ANTES DE|ANTES|VOR|PRIMA DEL|PRIMA DI|PRIMA|PRZED)\b\.?\s*/i, 'BEF'],
  [/^(AFT|AFTER|APRES|APR|DESPUES DE|DESPUES|NACH|DOPO IL|DOPO|DEPOIS DE|DEPOIS|PO)\b\.?\s*/i, 'AFT'],
  [/^(EST|ESTIMATED|ESTIME|ESTIMADO|GESCHATZT|STIMATO|SZACOWANY)\b\.?\s*/i, 'EST'],
  [/^(CAL|CALCULATED|CALCULE|CALCULADO|BERECHNET|CALCOLATO|OBLICZONY)\b\.?\s*/i, 'CAL'],
];

export function parseDate(input?: string): ParsedDate | null {
  if (!input) return null;
  let s = input.trim();
  if (!s) return null;
  const sU = strip(s).toUpperCase();
  if (s.startsWith('(') && s.endsWith(')')) return { q: 'PHRASE', d1: {}, phrase: s.slice(1, -1) };
  let m = sU.match(/^(?:BET|BETWEEN|ENTRE|ZWISCHEN|TRA|FRA|MIEDZY)\s+(.+?)\s+(?:AND|ET|Y|UND|E|A)\s+(.+)$/);
  if (m) {
    const a = parseSimple(m[1]); const b = parseSimple(m[2]);
    if (a && b) return { q: 'BET', d1: a, d2: b };
  }
  m = sU.match(/^(?:FROM|DU|DE|VON|DAL|DA|DO|OD)\s+(.+?)\s+(?:TO|AU|A|BIS|AL|ATE|DO)\s+(.+)$/);
  if (m) {
    const a = parseSimple(m[1]); const b = parseSimple(m[2]);
    if (a && b) return { q: 'FROMTO', d1: a, d2: b };
  }
  m = sU.match(/^(?:FROM|DEPUIS|SINCE|DESDE|SEIT|AB|DAL|DA|OD)\s+(.+)$/);
  if (m) { const a = parseSimple(m[1]); if (a) return { q: 'FROM', d1: a }; }
  m = sU.match(/^(?:TO|JUSQU'?AU|AU|UNTIL|HASTA|BIS|FINO AL|FINO A|ATE|DO)\s+(.+)$/);
  if (m) { const a = parseSimple(m[1]); if (a) return { q: 'TO', d1: a }; }
  m = sU.match(/^INT\s+(.+?)\s*\((.*)\)$/);
  if (m) { const a = parseSimple(m[1]); if (a) return { q: 'exact', d1: a, phrase: m[2] }; }
  for (const [re, q] of QUAL_WORDS) {
    if (re.test(sU)) {
      const rest = sU.replace(re, '');
      const a = parseSimple(rest);
      if (a) return { q, d1: a };
    }
  }
  if (/^\?+$/.test(sU) || ['UNKNOWN', 'INCONNU', 'DESCONOCIDO', 'UNBEKANNT', 'SCONOSCIUTO', 'DESCONHECIDO', 'NIEZNANY'].includes(sU)) return null;
  const a = parseSimple(s);
  if (a) return { q: 'exact', d1: a };
  return { q: 'PHRASE', d1: {}, phrase: s };
}

function simpleToGed(d: SimpleDate): string {
  const parts: string[] = [];
  if (d.day && d.month) parts.push(String(d.day));
  if (d.month) parts.push(GED_MONTHS[d.month - 1]);
  if (d.year !== undefined) parts.push(d.year < 0 ? `${-d.year} B.C.` : String(d.year));
  return parts.join(' ');
}

/** Serialize a parsed date back to a normalized GEDCOM date string. */
export function toGed(p: ParsedDate | null): string {
  if (!p) return '';
  const a = simpleToGed(p.d1);
  switch (p.q) {
    case 'exact': return p.phrase ? `INT ${a} (${p.phrase})` : a;
    case 'BET': return `BET ${a} AND ${simpleToGed(p.d2!)}`;
    case 'FROMTO': return `FROM ${a} TO ${simpleToGed(p.d2!)}`;
    case 'PHRASE': return `(${p.phrase ?? ''})`;
    default: return `${p.q} ${a}`;
  }
}

/** Normalize any user/GEDCOM input into a GEDCOM date string (keeps unparseable text as a phrase). */
export function normalizeDate(input?: string): string | undefined {
  if (!input || !input.trim()) return undefined;
  const p = parseDate(input);
  if (!p) return undefined;
  return toGed(p);
}

function simpleFr(d: SimpleDate, long = false): string {
  const parts: string[] = [];
  const fr = currentLang() === 'fr';
  const de = currentLang() === 'de' || currentLang() === 'pl';
  if (d.day && d.month) parts.push(d.day === 1 && long && fr ? '1er' : de ? `${d.day}.` : String(d.day));
  if (d.month) parts.push((long ? months().long : months().short)[d.month - 1]);
  if (d.year !== undefined) parts.push(d.year < 0 ? tr('{0} av. J.-C.', -d.year) : String(d.year));
  return parts.join(currentLang() === 'es' || currentLang() === 'pt' ? (long ? ' de ' : ' ') : ' ');
}

export function formatDate(input?: string, long = false): string {
  const p = parseDate(input);
  if (!p) return '';
  const a = simpleFr(p.d1, long);
  switch (p.q) {
    case 'exact': return a;
    case 'ABT': return tr('vers {0}', a);
    case 'EST': return tr('env. {0}', a);
    case 'CAL': return tr('calc. {0}', a);
    case 'BEF': return tr('avant {0}', a);
    case 'AFT': return tr('après {0}', a);
    case 'BET': return tr('entre {0} et {1}', a, simpleFr(p.d2!, long));
    case 'FROM': return tr('depuis {0}', a);
    case 'TO': return tr("jusqu'à {0}", a);
    case 'FROMTO': return tr('du {0} au {1}', a, simpleFr(p.d2!, long));
    case 'PHRASE': return p.phrase ?? '';
  }
}

/** Year usable for display ("vers 1726" -> "~1726"). */
export function yearOf(input?: string): string {
  const p = parseDate(input);
  if (!p || p.d1.year === undefined) return '';
  const y = p.d1.year < 0 ? tr('{0} av. J.-C.', -p.d1.year) : String(p.d1.year);
  if (p.q === 'ABT' || p.q === 'EST' || p.q === 'CAL') return `~${y}`;
  if (p.q === 'BEF') return `<${y}`;
  if (p.q === 'AFT') return `>${y}`;
  return y;
}

export function yearNum(input?: string): number | undefined {
  const p = parseDate(input);
  return p?.d1.year;
}

/** Sortable numeric key; undefined when no usable date. */
export function sortKey(input?: string): number | undefined {
  const p = parseDate(input);
  if (!p || p.d1.year === undefined) return undefined;
  const d = p.d1;
  let k = d.year! * 10000 + (d.month ?? 6) * 100 + (d.day ?? 15);
  if (p.q === 'BEF') k -= 1;
  if (p.q === 'AFT') k += 1;
  return k;
}

/** Approximate julian-ish day count for age computation. */
function toDays(d: SimpleDate): number | undefined {
  if (d.year === undefined) return undefined;
  return d.year * 365.2425 + ((d.month ?? 7) - 1) * 30.44 + (d.day ?? 1);
}

/** Age in whole years between two date strings (or until today). */
export function ageBetween(from?: string, to?: string | Date): number | undefined {
  const a = parseDate(from);
  if (!a || a.d1.year === undefined) return undefined;
  let bd: SimpleDate;
  if (to instanceof Date || to === undefined) {
    const t = to instanceof Date ? to : new Date();
    bd = { year: t.getFullYear(), month: t.getMonth() + 1, day: t.getDate() };
  } else {
    const b = parseDate(to);
    if (!b || b.d1.year === undefined) return undefined;
    bd = b.d1;
  }
  const da = a.d1;
  if (da.month === undefined || bd.month === undefined) return bd.year! - da.year!;
  let age = bd.year! - da.year!;
  if (bd.month < da.month || (bd.month === da.month && (bd.day ?? 1) < (da.day ?? 1))) age--;
  return age;
}

export function daysBetween(from?: string, to?: string): number | undefined {
  const a = parseDate(from); const b = parseDate(to);
  if (!a || !b) return undefined;
  const x = toDays(a.d1); const y = toDays(b.d1);
  if (x === undefined || y === undefined) return undefined;
  return y - x;
}

/** Structured form used by the date editor UI. */
export interface DateParts { q: Qualifier; day: string; month: string; year: string; day2: string; month2: string; year2: string; phrase: string }

export function toParts(input?: string): DateParts {
  const p = parseDate(input);
  const e: DateParts = { q: 'exact', day: '', month: '', year: '', day2: '', month2: '', year2: '', phrase: '' };
  if (!p) return e;
  e.q = p.q;
  e.day = p.d1.day ? String(p.d1.day) : '';
  e.month = p.d1.month ? String(p.d1.month) : '';
  e.year = p.d1.year !== undefined ? String(p.d1.year) : '';
  if (p.d2) {
    e.day2 = p.d2.day ? String(p.d2.day) : '';
    e.month2 = p.d2.month ? String(p.d2.month) : '';
    e.year2 = p.d2.year !== undefined ? String(p.d2.year) : '';
  }
  e.phrase = p.phrase ?? '';
  return e;
}

export function fromParts(e: DateParts): string | undefined {
  if (e.q === 'PHRASE') return e.phrase.trim() ? `(${e.phrase.trim()})` : undefined;
  const mk = (d: string, m: string, y: string): SimpleDate | null => {
    if (!y.trim() && !m && !d) return null;
    return { day: d ? +d : undefined, month: m ? +m : undefined, year: y.trim() ? +y : undefined };
  };
  const a = mk(e.day, e.month, e.year);
  if (!a || a.year === undefined) return undefined;
  if (e.q === 'BET' || e.q === 'FROMTO') {
    const b = mk(e.day2, e.month2, e.year2);
    if (!b || b.year === undefined) return toGed({ q: 'exact', d1: a });
    return toGed({ q: e.q, d1: a, d2: b });
  }
  return toGed({ q: e.q, d1: a });
}

export const QUALIFIER_LABELS: [Qualifier, string][] = [
  ['exact', tr('Exacte')], ['ABT', tr('Environ')], ['BEF', tr('Avant')], ['AFT', tr('Après')], ['EST', tr('Estimée')],
  ['CAL', tr('Calculée')], ['BET', tr('Entre … et …')], ['FROMTO', tr('Du … au …')], ['FROM', tr('Depuis')], ['TO', tr("Jusqu'à")],
  ['PHRASE', tr('Texte libre')],
];
