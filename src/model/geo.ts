// Places, coordinates and online geocoding (OpenStreetMap Nominatim, Photon as fallback).
import type { PlaceGeo, TreeData } from './types';
import { norm } from './search';
import { tr } from '../i18n';

export function placeGeo(d: TreeData, place?: string): PlaceGeo | undefined {
  if (!place) return undefined;
  return d.meta.places?.[place];
}

export function hasCoords(g?: PlaceGeo): g is PlaceGeo & { lat: number; lon: number } {
  return !!g && g.src !== 'none' && typeof g.lat === 'number' && typeof g.lon === 'number';
}

/** Every distinct place text used in the tree, with its number of uses. */
export function usedPlaces(d: TreeData): Map<string, number> {
  const m = new Map<string, number>();
  const add = (p?: string) => { if (p) m.set(p, (m.get(p) ?? 0) + 1); };
  for (const p of d.persons.values()) for (const e of p.events) add(e.place);
  for (const f of d.families.values()) for (const e of f.events) add(e.place);
  return m;
}

export function countryOf(place: string, g?: PlaceGeo): string {
  if (g?.country) return g.country;
  const parts = place.split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : tr('Autres lieux');
}

/** Short display name: the first component ("Arleux, Nord, Hauts-de-France, France" → "Arleux"). */
export function shortPlace(place: string): string {
  return place.split(',')[0].trim() || place;
}

const ADMIN_NOISE = /^(nord-pas-de-calais|nord pas de calais|picardie|nord-pas-de-calais picardie|hauts-de-france|hauts de france|ile-de-france|île-de-france|grand est|auvergne-rhône-alpes|nouvelle-aquitaine|occitanie|bretagne|normandie|centre-val de loire|bourgogne-franche-comté|pays de la loire|provence-alpes-côte d'azur|corse)$/i;

/** Candidate queries, from most to least precise. */
export function queryVariants(place: string): string[] {
  const parts = place.split(',').map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  const push = (q: string) => { const k = q.trim(); if (k && !out.includes(k)) out.push(k); };
  push(parts.join(', '));
  push(parts.filter((p) => !ADMIN_NOISE.test(p)).join(', '));
  if (parts.length > 2) push(`${parts[0]}, ${parts[1]}, ${parts[parts.length - 1]}`);
  if (parts.length > 1) push(`${parts[0]}, ${parts[parts.length - 1]}`);
  push(parts[0]);
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

async function nominatim(q: string, signal?: AbortSignal): Promise<PlaceGeo | null> {
  // Usage policy: at most one request per second.
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=fr&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('nominatim ' + r.status);
  const j = await r.json();
  if (!j.length) return null;
  const it = j[0];
  return { lat: +it.lat, lon: +it.lon, label: it.display_name, country: it.address?.country, src: 'auto' };
}

async function photon(q: string, signal?: AbortSignal): Promise<PlaceGeo | null> {
  const r = await fetch(`https://photon.komoot.io/api/?limit=1&lang=fr&q=${encodeURIComponent(q)}`, { signal });
  if (!r.ok) throw new Error('photon ' + r.status);
  const j = await r.json();
  const f = j.features?.[0];
  if (!f) return null;
  const [lon, lat] = f.geometry.coordinates;
  const p = f.properties ?? {};
  return { lat, lon, label: [p.name, p.county ?? p.state, p.country].filter(Boolean).join(', '), country: p.country, src: 'auto' };
}

/** Geocodes one place text. Returns null if nothing was found. Throws when offline. */
export async function geocode(place: string, signal?: AbortSignal): Promise<PlaceGeo | null> {
  let usePhoton = false;
  for (const q of queryVariants(place)) {
    let res: PlaceGeo | null = null;
    if (!usePhoton) {
      try { res = await nominatim(q, signal); } catch (e) { if ((e as Error).name === 'AbortError') throw e; usePhoton = true; }
    }
    if (usePhoton) res = await photon(q, signal);
    if (res) return res;
  }
  return null;
}

/** Free text search for the manual "correct this place" dialog (several results). */
export async function searchPlaces(q: string, signal?: AbortSignal): Promise<PlaceGeo[]> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&accept-language=fr&q=${encodeURIComponent(q)}`, { signal });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    return j.map((it: any) => ({ lat: +it.lat, lon: +it.lon, label: it.display_name, country: it.address?.country, src: 'manual' as const }));
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    const r = await fetch(`https://photon.komoot.io/api/?limit=6&lang=fr&q=${encodeURIComponent(q)}`, { signal });
    const j = await r.json();
    return (j.features ?? []).map((f: any) => ({ lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], label: [f.properties.name, f.properties.county ?? f.properties.state, f.properties.country].filter(Boolean).join(', '), country: f.properties.country, src: 'manual' as const }));
  }
}

/** Groups place texts that point to (almost) the same spot, e.g. "Lille" and "Lille, Nord, France". */
export function sameSpotKey(lat: number, lon: number) {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

export { norm };
