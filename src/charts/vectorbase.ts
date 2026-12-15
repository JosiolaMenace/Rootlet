// Vector map background for printing: water, rivers, borders, main roads and place names drawn as
// real shapes (from OpenStreetMap vector tiles served by OpenFreeMap), so that an exported SVG can be
// recoloured and edited in Illustrator, Figma, Inkscape…
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

export interface VLayer {
  /** Layer name, used as the group id in the SVG (shows up as a layer in design tools). */
  id: string;
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  dash?: string;
}
export interface VLabel {
  x: number; y: number; text: string; size: number; weight: number; color: string;
  italic?: boolean; spacing?: number; kind: 'country' | 'sea' | 'city' | 'town';
}
export interface VectorBase { layers: VLayer[]; labels: VLabel[]; attribution: string }

export const VECTOR_COLORS = { land: '#f2f1ec', water: '#d3dde3', country: '#a6a8a2', region: '#c9c9c2', road: '#ffffff', countryLabel: '#8b8f8b', cityLabel: '#666b68', seaLabel: '#88a1ae' };

let template: Promise<string | null> | null = null;
function tileTemplate(): Promise<string | null> {
  template ??= fetch('https://tiles.openfreemap.org/planet')
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j?.tiles?.[0] as string) ?? null)
    .catch(() => null);
  return template.then((t) => { if (!t) template = null; return t; });
}

const TILE = 256;

interface View {
  /** zoom used for the 256-px world coordinates of the print */
  z: number; x0: number; y0: number; viewW: number; viewH: number; scale: number;
  width: number; height: number; unit: number; lang: string;
  onProgress?: (done: number, total: number) => void;
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** Loads the vector tiles covering the view and turns them into SVG path data in output pixels. Returns null when offline. */
export async function loadVectorBase(v: View): Promise<VectorBase | null> {
  const tpl = await tileTemplate();
  if (!tpl) return null;
  const zt = Math.max(0, Math.min(14, v.z - 1));
  const span = TILE * 2 ** (v.z - zt); // size of one vector tile in print-zoom pixels
  const n = 2 ** zt;
  const tx0 = Math.floor(v.x0 / span); const tx1 = Math.floor((v.x0 + v.viewW) / span);
  const ty0 = Math.max(0, Math.floor(v.y0 / span)); const ty1 = Math.min(n - 1, Math.floor((v.y0 + v.viewH) / span));
  const jobs: { tx: number; ty: number }[] = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) jobs.push({ tx, ty });
  if (jobs.length > 120) return null; // far too wide for a vector background: keep the image background
  const tiles: { tx: number; ty: number; t: VectorTile }[] = [];
  let done = 0; let failed = 0;
  await pool(jobs, 6, async (j) => {
    try {
      const url = tpl.replace('{z}', String(zt)).replace('{x}', String(((j.tx % n) + n) % n)).replace('{y}', String(j.ty));
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      tiles.push({ ...j, t: new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))) });
    } catch { failed++; }
    v.onProgress?.(++done, jobs.length);
  });
  if (!tiles.length || failed > jobs.length / 3) return null;

  const W = v.width; const H = v.height; const M = 40;
  const out: Record<string, string[]> = { water: [], rivers: [], countries: [], regions: [], roads: [] };
  const labels: VLabel[] = [];
  const seen = new Set<string>();
  const nameOf = (p: Record<string, unknown>) => String(p[`name:${v.lang}`] ?? p.name_int ?? p['name:latin'] ?? p.name ?? '');

  for (const { tx, ty, t } of tiles) {
    const px = (x: number, e: number) => ((tx + x / e) * span - v.x0) * v.scale;
    const py = (y: number, e: number) => ((ty + y / e) * span - v.y0) * v.scale;
    const path = (rings: { x: number; y: number }[][], e: number, close: boolean, into: string[]) => {
      for (const ring of rings) {
        if (ring.length < 2) continue;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const pts: [number, number][] = [];
        for (const p of ring) {
          const x = px(p.x, e); const y = py(p.y, e);
          pts.push([x, y]);
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
        if (maxX < -M || maxY < -M || minX > W + M || minY > H + M) continue;
        let s = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
        let lx = pts[0][0], ly = pts[0][1];
        for (let i = 1; i < pts.length; i++) {
          const [x, y] = pts[i];
          if (i < pts.length - 1 && Math.abs(x - lx) + Math.abs(y - ly) < 0.8) continue; // drop sub-pixel detail
          s += `L${f1(x)} ${f1(y)}`; lx = x; ly = y;
        }
        into.push(close ? s + 'Z' : s);
      }
    };
    const layer = (name: string) => t.layers[name];
    const each = (name: string, fn: (props: Record<string, unknown>, geom: () => { x: number; y: number }[][], type: number, e: number) => void) => {
      const l = layer(name);
      if (!l) return;
      for (let i = 0; i < l.length; i++) { const ft = l.feature(i); fn(ft.properties, () => ft.loadGeometry(), ft.type, ft.extent); }
    };
    each('water', (p, g, type, e) => { if (type === 3) path(g(), e, true, out.water); });
    each('waterway', (p, g, type, e) => { if (type === 2 && p.class === 'river') path(g(), e, false, out.rivers); });
    each('boundary', (p, g, type, e) => {
      if (type !== 2 || p.maritime === 1 || p.disputed === 1) return;
      const lvl = Number(p.admin_level);
      if (lvl === 2) path(g(), e, false, out.countries);
      else if (lvl === 4 && zt >= 4) path(g(), e, false, out.regions);
    });
    each('transportation', (p, g, type, e) => {
      if (type !== 2) return;
      const c = String(p.class);
      if (c === 'motorway' || (c === 'trunk' && zt >= 6) || (c === 'primary' && zt >= 8)) path(g(), e, false, out.roads);
    });
    const label = (p: Record<string, unknown>, g: () => { x: number; y: number }[][], e: number, kind: VLabel['kind']) => {
      const name = nameOf(p).trim();
      const pt = g()[0]?.[0];
      if (!name || !pt) return;
      const x = px(pt.x, e); const y = py(pt.y, e);
      if (x < 0 || y < 0 || x > W || y > H) return;
      const key = kind + '|' + name;
      if (seen.has(key)) return;
      seen.add(key);
      const u = v.unit;
      if (kind === 'country') labels.push({ x, y, text: name.toUpperCase(), size: 12 * u, weight: 600, color: VECTOR_COLORS.countryLabel, spacing: 1.6 * u, kind });
      else if (kind === 'sea') labels.push({ x, y, text: name, size: 12 * u, weight: 400, color: VECTOR_COLORS.seaLabel, italic: true, kind });
      else labels.push({ x, y, text: name, size: (kind === 'city' ? 11.5 : 10.5) * u, weight: 500, color: VECTOR_COLORS.cityLabel, kind });
    };
    each('place', (p, g, type, e) => {
      if (type !== 1) return;
      const c = String(p.class); const rank = Number(p.rank ?? 99);
      if (c === 'country') label(p, g, e, 'country');
      else if (c === 'city' && rank <= (zt >= 7 ? 10 : zt >= 5 ? 6 : 4)) label(p, g, e, 'city');
      else if (c === 'town' && zt >= 8) label(p, g, e, 'town');
    });
    each('water_name', (p, g, type, e) => { if (type === 1 && (p.class === 'ocean' || p.class === 'sea')) label(p, g, e, 'sea'); });
  }
  const u = v.unit;
  const layers: VLayer[] = [
    { id: 'water', d: out.water.join(''), fill: VECTOR_COLORS.water },
    { id: 'rivers', d: out.rivers.join(''), stroke: VECTOR_COLORS.water, width: 1.3 * u },
    { id: 'roads', d: out.roads.join(''), stroke: VECTOR_COLORS.road, width: 1.4 * u },
    { id: 'regions', d: out.regions.join(''), stroke: VECTOR_COLORS.region, width: 0.9 * u, dash: `${f1(4 * u)} ${f1(3 * u)}` },
    { id: 'countries', d: out.countries.join(''), stroke: VECTOR_COLORS.country, width: 1.4 * u },
  ].filter((l) => l.d);
  const order = { country: 0, sea: 1, city: 2, town: 3 } as const;
  labels.sort((a, b) => order[a.kind] - order[b.kind]);
  return { layers, labels, attribution: '© OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors' };
}
