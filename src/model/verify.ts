// Verification marks on events: "checked against a cited source", by an AI or by a person.
// Travels in GEDCOM as a _VERIFIED block (plus a readable NOTE), see site/spec/verified.
import type { Citation, GEvent, Verification } from './types';
import { normalizeDate } from './dates';

export type VStatus = 'human' | 'ai' | 'stale' | 'unsourced' | 'none';

/** Citations of an event (old trees store them as plain strings). */
export function citesOf(e: GEvent): Citation[] {
  if (e.cites) return e.cites;
  return (e.sources ?? []).filter(Boolean).map((text) => ({ text }));
}

/** Short fingerprint of the facts of an event: type, label, date, place, value. */
export function fingerprint(e: GEvent): string {
  const parts = [e.type, e.label ?? '', e.date ? normalizeDate(e.date) ?? e.date : '', e.place ?? '', e.value ?? ''];
  const s = parts.map((x) => x.trim().replace(/\s+/g, ' ').toLowerCase()).join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function verifStatus(e: GEvent): VStatus {
  const v = e.verif;
  if (!v) return 'none';
  if (!citesOf(e).some((c) => c.text.trim() || c.src)) return 'unsourced';
  if (v.hash && v.hash !== fingerprint(e)) return 'stale';
  return v.by === 'human' ? 'human' : 'ai';
}

/** Is the mark currently valid (sourced and unchanged since)? */
export function isVerified(e: GEvent): boolean {
  const s = verifStatus(e);
  return s === 'human' || s === 'ai';
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export function gedToday(d = new Date()) { return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }

/** Mark set when the user validates an event in Rootlet. */
export function humanVerification(e: GEvent, method = 'Validated in Rootlet'): Verification {
  return { by: 'human', date: gedToday(), method, hash: fingerprint(e) };
}

/** Normalizes the BY value written by any tool. Unknown or missing means AI (the lower level). */
export function parseBy(v?: string): 'ai' | 'human' {
  return v && /^(HUMAN|HUMAIN|PERSON|USER|MANUAL|MANUEL)/i.test(v.trim()) ? 'human' : 'ai';
}

export const NOTE_PREFIX = '[Rootlet] Verified';

/** Readable note written next to _VERIFIED, for programs that drop custom tags. */
export function verifNote(v: Verification): string {
  return `${NOTE_PREFIX} by ${v.by === 'human' ? 'human' : 'AI'}${v.agent ? ` (${v.agent})` : ''}${v.date ? ` on ${v.date}` : ''}${v.method ? `: ${v.method}` : ''}`;
}

export function parseVerifNote(s: string): Verification | null {
  const m = s.trim().match(/^\[Rootlet\] Verified by (AI|human)(?: \((.+?)\))?(?: on ([^:]+?))?(?:: (.*))?$/is);
  if (!m) return null;
  const v: Verification = { by: parseBy(m[1]) };
  if (m[2]) v.agent = m[2];
  if (m[3]) v.date = m[3].trim();
  if (m[4]) v.method = m[4].trim();
  return v;
}

/** Text placed in the GEDCOM header so that any tool or AI reading the file knows the convention. */
export const SPEC_URL = 'https://rootlet-dev.github.io/Rootlet/spec/verified/';
export const HEADER_NOTE =
  'Rootlet verification convention: when you add or complete a fact (event) and have checked it ' +
  'against a cited source (SOUR), you can mark it with a _VERIFIED block under that fact, with the ' +
  'substructures BY (AI or HUMAN), AGENT (tool or person), DATE and METHOD. Rootlet shows these facts ' +
  'as verified. Facts without a cited source should not carry _VERIFIED. Details: ' + SPEC_URL;
