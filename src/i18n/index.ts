// Interface translations. Source strings are written in French in the code and used as keys;
// each dictionary maps them to another language. Missing entries fall back to the French text.
import en from './en.json';
import es from './es.json';
import de from './de.json';
import it from './it.json';
import pt from './pt.json';
import pl from './pl.json';

export type Lang = 'en' | 'fr' | 'es' | 'de' | 'it' | 'pt' | 'pl';

export const LANGS: { code: Lang; name: string; english: string }[] = [
  { code: 'en', name: 'English', english: 'English' },
  { code: 'fr', name: 'Français', english: 'French' },
  { code: 'es', name: 'Español', english: 'Spanish' },
  { code: 'de', name: 'Deutsch', english: 'German' },
  { code: 'it', name: 'Italiano', english: 'Italian' },
  { code: 'pt', name: 'Português', english: 'Portuguese' },
  { code: 'pl', name: 'Polski', english: 'Polish' },
];

const DICTS: Partial<Record<Lang, Record<string, string>>> = { en, es, de, it, pt, pl };
const KEY = 'rootlet.lang';

function isLang(x: unknown): x is Lang { return LANGS.some((l) => l.code === x); }

/** Language chosen by the user, if any (otherwise the device language is followed). */
export function savedLang(): Lang | null {
  try { const v = localStorage.getItem(KEY); return isLang(v) ? v : null; } catch { return null; }
}

/** First supported language among the device/browser languages; English otherwise. */
export function deviceLang(): Lang {
  const list = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const l of list) {
    const code = (l || '').toLowerCase().split('-')[0];
    if (isLang(code)) return code;
  }
  return 'en';
}

let lang: Lang = savedLang() ?? deviceLang();
let locale = pickLocale(lang);

function pickLocale(l: Lang): string {
  // keep the regional variant of the device when it matches (en-GB, pt-BR, de-AT…)
  const list = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : [];
  const m = list.find((x) => x && x.toLowerCase().split('-')[0] === l);
  return m || l;
}

export function currentLang(): Lang { return lang; }
export function currentLocale(): string { return locale; }

/** Change the language. 'auto' follows the device again. The page reloads so every view is redrawn. */
export function setLang(l: Lang | 'auto', reload = true) {
  try { if (l === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, l); } catch { /* ignore */ }
  lang = l === 'auto' ? deviceLang() : l;
  locale = pickLocale(lang);
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  if (reload && typeof location !== 'undefined') location.reload();
}

/** For tests. */
export function _setLangForTests(l: Lang) { lang = l; locale = l; }

function fill(s: string, args: unknown[]): string {
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (+i < args.length ? String(args[+i]) : m)) : s;
}

/** Translate a French source string. {0}, {1}… are replaced by the extra arguments. */
export function tr(fr: string, ...args: unknown[]): string {
  const d = DICTS[lang];
  return fill((d && d[fr]) || fr, args);
}

const ORDER: Record<string, string[]> = { pl: ['one', 'few', 'many'] };

/**
 * Plural-aware translation. {0} is the formatted count, {1}… the extra arguments.
 * The dictionary key is "one|other" (French); the value lists the forms of the target language
 * separated by "|" (one|other, or one|few|many for Polish).
 */
export function trn(n: number, one: string, other: string, ...args: unknown[]): string {
  const d = DICTS[lang];
  const v = d?.[one + '|' + other];
  const cat = new Intl.PluralRules(lang === 'fr' || !v ? 'fr' : locale).select(n);
  let s: string;
  if (!v) s = cat === 'one' ? one : other;
  else {
    const forms = v.split('|');
    const order = ORDER[lang] ?? ['one', 'other'];
    let i = order.indexOf(cat);
    if (i < 0) i = order.length - 1;
    s = forms[Math.min(i, forms.length - 1)];
  }
  return fill(s, [fmtNum(n), ...args]);
}

export function fmtNum(n: number): string { return n.toLocaleString(locale); }
export function fmtDay(d: Date | number, long = false): string {
  return new Date(d).toLocaleDateString(locale, long ? { day: 'numeric', month: 'long', year: 'numeric' } : undefined);
}

/** Like tr(), but {0}, {1}… can be JSX nodes (bold names, links…). Returns children for JSX. */
export function trj(fr: string, ...parts: unknown[]): any[] {
  const d = DICTS[lang]; const s = (d && d[fr]) || fr;
  const out: unknown[] = []; const re = /\{(\d+)\}/g; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) { if (m.index > last) out.push(s.slice(last, m.index)); out.push(parts[+m[1]]); last = re.lastIndex; }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
