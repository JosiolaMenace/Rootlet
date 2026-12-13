// User preferences, persisted in localStorage.
import type { Person } from './types';
import { tr, currentLocale } from '../i18n';

export interface Settings {
  theme: 'light' | 'dark' | 'auto';
  nameOrder: 'given' | 'surname';
  surnameUpper: boolean;
  showDates: 'years' | 'full' | 'none';
  showPhotos: boolean;
  showAddButtons: boolean;
  showPlaceholders: boolean;
  colorBySex: boolean;
  deceasedRibbon: boolean;
  wheel: 'zoom' | 'scroll';
  genUp: number; // 0 = all
  genDown: number; // 0 = all
  showSiblings: boolean;
  /** siblings of ancestors shown up to this generation (0 = none, -1 = all) */
  ancestorSibGens: number;
  collateralDepth: number; // descendants of siblings (nephews)
  cousinDepth: number; // descendants of parents' siblings (cousins)
  fanGens: number;
  fanColor: 'branch' | 'sex' | 'mono';
  fanFull: boolean;
  pedigreeGens: number;
  listPageSize: number;
  animations: boolean;
  cardStyle: 'horizontal' | 'vertical';
}

export const DEFAULTS: Settings = {
  theme: 'auto',
  nameOrder: 'given',
  surnameUpper: false,
  showDates: 'years',
  showPhotos: true,
  showAddButtons: true,
  showPlaceholders: true,
  colorBySex: true,
  deceasedRibbon: false,
  wheel: 'zoom',
  genUp: 4,
  genDown: 3,
  showSiblings: true,
  ancestorSibGens: 1,
  collateralDepth: 1,
  cousinDepth: 0,
  fanGens: 6,
  fanColor: 'branch',
  fanFull: false,
  pedigreeGens: 6,
  listPageSize: 50,
  animations: true,
  cardStyle: 'horizontal',
};

const KEY = 'rootlet.settings.v1';
let current: Settings = load();
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULTS };
}

export function settings(): Settings { return current; }
export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* ignore */ }
  for (const l of listeners) l();
}
export function resetSettings() { updateSettings({ ...DEFAULTS }); }
export function onSettings(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export function surnameOf(p: Person): string {
  const s = p.surname || '';
  return current.surnameUpper ? s.toLocaleUpperCase(currentLocale()) : s;
}

export function displayName(p: Person | undefined): string {
  if (!p) return '';
  const g = [p.prefix, p.given].filter(Boolean).join(' ').trim();
  const s = surnameOf(p);
  let n = current.nameOrder === 'surname' ? [s, g].filter(Boolean).join(' ') : [g, s].filter(Boolean).join(' ');
  if (p.suffix) n += ' ' + p.suffix;
  return n.trim() || tr('Sans nom');
}

export function initials(p: Person): string {
  const a = (p.given || '').trim()[0] ?? '';
  const b = (p.surname || '').trim()[0] ?? '';
  return (a + b).toUpperCase() || '?';
}
