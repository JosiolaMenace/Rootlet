// High-resolution static map rendering for printing / PNG export (tiles + pins + heatmap + legend).
import type { MapSpot, Migration, Cat } from '../model/mapdata';
import { CATS, CAT_COLOR } from '../model/mapdata';
import { tr, trn, fmtDay, currentLang } from '../i18n';
import { loadVectorBase, type VectorBase, type VLabel } from './vectorbase';

export type BaseStyle = 'epure' | 'satellite' | 'plan' | 'aucun';

export interface TileSource { url: (z: number, x: number, y: number) => string; attribution: string; overlay?: (z: number, x: number, y: number) => string; max: number }

export function tileSource(style: BaseStyle, dark = false): TileSource | null {
  switch (style) {
    case 'epure': return {
      url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${dark ? 'Dark' : 'Light'}_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
      overlay: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${dark ? 'Dark' : 'Light'}_Gray_Reference/MapServer/tile/${z}/${y}/${x}`,
      attribution: tr('Fond © Esri, HERE, Garmin · © OpenStreetMap contributors'), max: 16,
    };
    case 'satellite': return {
      url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
      overlay: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`,
      attribution: tr('Imagerie © Esri, Maxar, Earthstar Geographics · © OpenStreetMap contributors'), max: 18,
    };
    case 'plan': return { url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, attribution: '© OpenStreetMap contributors', max: 19 };
    default: return null;
  }
}

const TILE = 256;
const lonToX = (lon: number, z: number) => ((lon + 180) / 360) * TILE * 2 ** z;
const latToY = (lat: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};

function loadImg(url: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

export interface PrintOptions {
  width: number; height: number;
  bounds: { north: number; south: number; east: number; west: number };
  style: BaseStyle; dark?: boolean;
  spots: MapSpot[]; migrations: Migration[];
  pins: boolean; heat: boolean; showMigrations: boolean;
  title?: string; subtitle?: string; legend: boolean;
  cats: Cat[];
  onProgress?: (done: number, total: number) => void;
}

const FONT = 'Inter, Segoe UI, Arial, sans-serif';

/** Everything needed to draw the map once, whatever the output (canvas or SVG). */
interface Scene {
  o: PrintOptions; W: number; H: number; titleH: number; mapH: number; unit: number;
  bg: string; src: TileSource | null;
  /** Background tiles composited at output size (null without background). */
  base: HTMLCanvasElement | null;
  /** Vector background (clean style): editable shapes instead of an image. */
  vector: VectorBase | null;
  toPx: (lat: number, lon: number) => [number, number];
}

async function prepare(o: PrintOptions): Promise<Scene> {
  const W = o.width; const H = o.height;
  const titleH = o.title ? Math.round(H * 0.09) : 0;
  const mapH = H - titleH;
  // choose a zoom level so that tiles are close to 1:1 on paper
  let { north, south, east, west } = o.bounds;
  if (east < west) east += 360;
  const bw0 = lonToX(east, 0) - lonToX(west, 0);
  const bh0 = latToY(south, 0) - latToY(north, 0);
  const src = tileSource(o.style, o.dark);
  const z = Math.max(1, Math.min(src?.max ?? 18, Math.floor(Math.log2(Math.min(W / Math.max(bw0, 1e-9), mapH / Math.max(bh0, 1e-9))) + 0.35)));
  // fit bounds into the output aspect ratio
  const cx = (lonToX(west, z) + lonToX(east, z)) / 2; const cy = (latToY(north, z) + latToY(south, z)) / 2;
  const bwz = lonToX(east, z) - lonToX(west, z); const bhz = latToY(south, z) - latToY(north, z);
  const scale = Math.min(W / Math.max(bwz, 1), mapH / Math.max(bhz, 1));
  const viewW = W / scale; const viewH = mapH / scale;
  const x0 = cx - viewW / 2; const y0 = cy - viewH / 2;
  const toPx = (lat: number, lon: number): [number, number] => [(lonToX(lon, z) - x0) * scale, (latToY(lat, z) - y0) * scale];
  let base: HTMLCanvasElement | null = null;
  let vector: VectorBase | null = null;
  if (o.style === 'epure' && !o.dark) {
    vector = await loadVectorBase({ z, x0, y0, viewW, viewH, scale, width: W, height: mapH, unit: W / 1600, lang: currentLang(), onProgress: o.onProgress });
  }
  if (src && !vector) {
    const n = 2 ** z;
    const tx0 = Math.floor(x0 / TILE); const tx1 = Math.floor((x0 + viewW) / TILE);
    const ty0 = Math.max(0, Math.floor(y0 / TILE)); const ty1 = Math.min(n - 1, Math.floor((y0 + viewH) / TILE));
    const jobs: { x: number; y: number; url: string }[] = [];
    for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
      const wx = ((tx % n) + n) % n;
      jobs.push({ x: tx, y: ty, url: src.url(z, wx, ty) });
      if (src.overlay) jobs.push({ x: tx, y: ty, url: src.overlay(z, wx, ty) });
    }
    let done = 0;
    const imgs = new Map<string, HTMLImageElement | null>();
    await pool(jobs, 8, async (j) => { imgs.set(j.url, await loadImg(j.url)); o.onProgress?.(++done, jobs.length); });
    base = document.createElement('canvas');
    base.width = W; base.height = mapH;
    const bctx = base.getContext('2d')!;
    bctx.imageSmoothingQuality = 'high';
    for (const j of jobs) {
      const img = imgs.get(j.url);
      if (!img) continue;
      bctx.drawImage(img, Math.floor((j.x * TILE - x0) * scale), Math.floor((j.y * TILE - y0) * scale), Math.ceil(TILE * scale) + 1, Math.ceil(TILE * scale) + 1);
    }
  }
  return {
    o, W, H, titleH, mapH, unit: W / 1600, src, base, vector, toPx,
    bg: o.style === 'satellite' ? '#0b1a2a' : o.dark ? '#1b1f1d' : '#f2f1ec',
  };
}

const pinRadius = (sc: Scene, total: number) => (7 + Math.sqrt(total) * 2.6) * sc.unit;

function migrationCurves(sc: Scene) {
  return sc.o.migrations.map((m) => {
    const [ax, ay] = sc.toPx(m.from[0], m.from[1]); const [bx, by] = sc.toPx(m.to[0], m.to[1]);
    return { ax, ay, bx, by, mx: (ax + bx) / 2 - (by - ay) * 0.18, my: (ay + by) / 2 + (bx - ax) * 0.18 };
  });
}

/** Place labels of the most important places without overlaps. */
function labelBoxes(sc: Scene, measure: (t: string) => number) {
  const u = sc.unit;
  const placed: { x: number; y: number; w: number; h: number; ty: number; name: string }[] = [];
  for (const s of sc.o.spots.slice(0, 40)) {
    const [x, y] = sc.toPx(s.lat, s.lon);
    const r = pinRadius(sc, s.total);
    const box = { x: x + r + 4 * u, y: y - 9 * u, w: measure(s.name) + 8 * u, h: 18 * u, ty: y, name: s.name };
    if (placed.some((p) => !(box.x > p.x + p.w || box.x + box.w < p.x || box.y > p.y + p.h || box.y + box.h < p.y))) continue;
    placed.push(box);
  }
  return placed;
}

function legendInfo(sc: Scene, measure: (t: string, size: number, weight: number) => number) {
  const o = sc.o; const u = sc.unit;
  const items = CATS.filter((c) => o.cats.includes(c.key));
  const total = o.spots.reduce((a, s) => a + s.total, 0);
  const foot = trn(o.spots.length, '{0} lieu', '{0} lieux') + ' · ' + trn(total, '{0} événement', '{0} événements');
  const pad = 14 * u; const lh = 22 * u;
  const w = Math.max(...items.map((i) => measure(i.label, 13 * u, 600)), measure(foot, 13 * u, 600)) + pad * 2 + 22 * u;
  const h = pad * 2 + lh * (items.length + 1);
  return { items, foot, pad, lh, w, h, x: 20 * u, y: sc.H - h - 20 * u };
}

const attribution = (sc: Scene) => {
  const a = sc.vector ? sc.vector.attribution : sc.src?.attribution;
  return (a ? a + ' · ' : '') + tr('Rootlet · {0}', fmtDay(Date.now()));
};

/** Names of the vector background that do not collide with pins, place labels or each other. */
function mapLabels(sc: Scene): VLabel[] {
  if (!sc.vector) return [];
  const u = sc.unit;
  const taken: { x: number; y: number; w: number; h: number }[] = [];
  const ours = new Set(sc.o.spots.map((s) => s.name.split(',')[0].trim().toLowerCase()));
  if (sc.o.pins) {
    for (const s of sc.o.spots) { const [x, y] = sc.toPx(s.lat, s.lon); const r = pinRadius(sc, s.total); taken.push({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }); }
    for (const b of labelBoxes(sc, (t) => measureText(t, 13 * u, 600))) taken.push(b);
  }
  const res: VLabel[] = [];
  for (const l of sc.vector.labels) {
    if (res.length >= 60) break;
    if (sc.o.pins && (l.kind === 'city' || l.kind === 'town') && ours.has(l.text.toLowerCase())) continue;
    const w = measureText(l.text, l.size, l.weight) + (l.spacing ?? 0) * l.text.length;
    const box = { x: l.x - w / 2 - 3 * u, y: l.y - l.size * 0.7, w: w + 6 * u, h: l.size * 1.4 };
    if (box.x < 4 * u || box.y < 4 * u || box.x + box.w > sc.W - 4 * u || box.y + box.h > sc.mapH - 4 * u) continue;
    if (taken.some((p) => !(box.x > p.x + p.w || box.x + box.w < p.x || box.y > p.y + p.h || box.y + box.h < p.y))) continue;
    taken.push(box); res.push(l);
  }
  return res;
}

/** Heatmap layer as a separate transparent canvas (map area size). */
function heatLayer(sc: Scene): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = sc.W; c.height = sc.mapH;
  drawHeat(c.getContext('2d')!, sc.o.spots.map((s) => [...sc.toPx(s.lat, s.lon), s.total]), sc.W, sc.mapH, 34 * sc.unit);
  return c;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measureText(t: string, size: number, weight = 400) {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = `${weight} ${Math.round(size)}px ${FONT}`;
  return measureCtx.measureText(t).width;
}

/** Raster rendering (preview, PNG). */
export async function renderMap(o: PrintOptions): Promise<HTMLCanvasElement> {
  return drawCanvas(await prepare(o));
}

function drawCanvas(sc: Scene): HTMLCanvasElement {
  const { o, W, H, titleH, mapH, unit } = sc;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = sc.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(0, titleH);
  ctx.beginPath(); ctx.rect(0, 0, W, mapH); ctx.clip();
  if (sc.base) ctx.drawImage(sc.base, 0, 0);
  if (sc.vector) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const l of sc.vector.layers) {
      const path = new Path2D(l.d);
      if (l.fill) { ctx.fillStyle = l.fill; ctx.fill(path); }
      if (l.stroke) {
        ctx.strokeStyle = l.stroke; ctx.lineWidth = l.width ?? 1;
        ctx.setLineDash(l.dash ? l.dash.split(' ').map(Number) : []);
        ctx.stroke(path);
      }
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const l of mapLabels(sc)) {
      ctx.font = `${l.italic ? 'italic ' : ''}${l.weight} ${Math.round(l.size)}px ${FONT}`;
      ctx.fillStyle = l.color;
      if (l.spacing) (ctx as any).letterSpacing = `${l.spacing}px`;
      ctx.fillText(l.text, l.x, l.y);
      if (l.spacing) (ctx as any).letterSpacing = '0px';
    }
  }
  if (o.showMigrations && o.migrations.length) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = o.style === 'satellite' ? 'rgba(255,255,255,.75)' : 'rgba(44,122,99,.6)';
    ctx.lineWidth = Math.max(1.5, 2.2 * unit);
    for (const m of migrationCurves(sc)) { ctx.beginPath(); ctx.moveTo(m.ax, m.ay); ctx.quadraticCurveTo(m.mx, m.my, m.bx, m.by); ctx.stroke(); }
  }
  if (o.heat && o.spots.length) ctx.drawImage(heatLayer(sc), 0, 0);
  if (o.pins) {
    for (const s of [...o.spots].sort((a, b) => a.total - b.total)) {
      const [x, y] = sc.toPx(s.lat, s.lon);
      if (x < -50 || y < -50 || x > W + 50 || y > mapH + 50) continue;
      const r = pinRadius(sc, s.total);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = CAT_COLOR[s.main]; ctx.fill();
      ctx.lineWidth = 2 * unit; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (s.total > 1 && r > 9 * unit) {
        ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(r * 0.95)}px ${FONT}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(s.total), x, y + r * 0.05);
      }
    }
    ctx.font = `600 ${Math.round(13 * unit)}px ${FONT}`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const b of labelBoxes(sc, (t) => ctx.measureText(t).width)) {
      ctx.fillStyle = o.style === 'satellite' ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.85)';
      roundRect(ctx, b.x, b.y, b.w, b.h, 5 * unit); ctx.fill();
      ctx.fillStyle = o.style === 'satellite' ? '#fff' : '#1d211f';
      ctx.fillText(b.name, b.x + 4 * unit, b.ty);
    }
  }
  ctx.restore();
  if (o.title) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, titleH);
    ctx.fillStyle = '#1d211f';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(titleH * 0.36)}px ${FONT}`;
    ctx.fillText(o.title, W / 2, titleH * (o.subtitle ? 0.4 : 0.5));
    if (o.subtitle) {
      ctx.fillStyle = '#646b67';
      ctx.font = `${Math.round(titleH * 0.18)}px ${FONT}`;
      ctx.fillText(o.subtitle, W / 2, titleH * 0.76);
    }
    ctx.fillStyle = '#2c7a63';
    ctx.fillRect(W / 2 - 30 * unit, titleH - 4 * unit, 60 * unit, 3 * unit);
  }
  if (o.legend && (o.pins || o.heat)) {
    const L = legendInfo(sc, measureText);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    roundRect(ctx, L.x, L.y, L.w, L.h, 10 * unit); ctx.fill();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(13 * unit)}px ${FONT}`;
    L.items.forEach((it, i) => {
      const y = L.y + L.pad + L.lh * i + L.lh / 2;
      ctx.beginPath(); ctx.arc(L.x + L.pad + 7 * unit, y, 7 * unit, 0, Math.PI * 2); ctx.fillStyle = it.color; ctx.fill();
      ctx.fillStyle = '#1d211f'; ctx.fillText(it.label, L.x + L.pad + 22 * unit, y);
    });
    ctx.fillStyle = '#646b67'; ctx.font = `${Math.round(12 * unit)}px ${FONT}`;
    ctx.fillText(L.foot, L.x + L.pad, L.y + L.pad + L.lh * L.items.length + L.lh / 2);
  }
  // attribution (required by the tile providers)
  const attr = attribution(sc);
  ctx.font = `${Math.round(11 * unit)}px ${FONT}`;
  const aw = ctx.measureText(attr).width + 14 * unit;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillRect(W - aw, H - 20 * unit, aw, 20 * unit);
  ctx.fillStyle = '#444'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText(attr, W - 7 * unit, H - 10 * unit);
  return c;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v: number) => Math.round(v * 100) / 100;
/** Baseline that visually centres a line of text on y (design tools ignore dominant-baseline). */
const mid = (y: number, size: number) => n2(y + size * 0.36);

/**
 * Vector rendering for design tools (Illustrator, Figma, Inkscape…). Every element is grouped in a named
 * layer. With the clean style the map itself is vector (water, rivers, borders, roads, names), so colours
 * can be changed; satellite and street backgrounds and the heatmap are images embedded in the file.
 * `size` gives the physical size (e.g. ['297mm', '210mm']) so that the file prints at the right scale.
 */
export async function renderMapSvg(o: PrintOptions, size?: [string, string]): Promise<string> {
  const sc = await prepare(o);
  const { W, H, titleH, mapH, unit } = sc;
  const out: string[] = [];
  const font = (sz: number, weight = 400, italic = false) =>
    `font-family="Inter, Helvetica Neue, Arial, sans-serif" font-size="${n2(sz)}"${weight !== 400 ? ` font-weight="${weight}"` : ''}${italic ? ' font-style="italic"' : ''}`;
  const image = (id: string, w: number, h: number, data: string) =>
    `<image id="${id}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="${data}"/>`;
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${size ? size[0] : W}" height="${size ? size[1] : H}" viewBox="0 0 ${W} ${H}">`);
  out.push(`<title>${esc(o.title || 'Rootlet')}</title>`);
  out.push(`<defs><clipPath id="map-area"><rect x="0" y="0" width="${W}" height="${mapH}"/></clipPath></defs>`);
  out.push(`<rect id="background" width="${W}" height="${H}" fill="${sc.bg}"/>`);
  out.push(`<g id="map" transform="translate(0 ${titleH})" clip-path="url(#map-area)">`);
  if (sc.base) out.push(image('map-image', W, mapH, sc.base.toDataURL('image/jpeg', 0.9)));
  if (sc.vector) {
    for (const l of sc.vector.layers) {
      const attrs = l.fill ? `fill="${l.fill}" stroke="none"` : `fill="none" stroke="${l.stroke}" stroke-width="${n2(l.width ?? 1)}" stroke-linejoin="round" stroke-linecap="round"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''}`;
      out.push(`<path id="${l.id}" ${attrs} d="${l.d}"/>`);
    }
    const labels = mapLabels(sc);
    if (labels.length) {
      out.push('<g id="map-names">');
      for (const l of labels) {
        out.push(`<text x="${n2(l.x)}" y="${mid(l.y, l.size)}" text-anchor="middle" fill="${l.color}" ${font(Math.round(l.size), l.weight, l.italic)}${l.spacing ? ` letter-spacing="${n2(l.spacing)}"` : ''}>${esc(l.text)}</text>`);
      }
      out.push('</g>');
    }
  }
  if (o.showMigrations && o.migrations.length) {
    const stroke = o.style === 'satellite' ? '#ffffff' : '#2c7a63';
    out.push(`<g id="migrations" fill="none" stroke="${stroke}" stroke-opacity="${o.style === 'satellite' ? 0.75 : 0.6}" stroke-width="${n2(Math.max(1.5, 2.2 * unit))}" stroke-linecap="round">`);
    for (const m of migrationCurves(sc)) out.push(`<path d="M${n2(m.ax)} ${n2(m.ay)}Q${n2(m.mx)} ${n2(m.my)} ${n2(m.bx)} ${n2(m.by)}"/>`);
    out.push('</g>');
  }
  if (o.heat && o.spots.length) out.push(image('heatmap', W, mapH, heatLayer(sc).toDataURL('image/png')));
  if (o.pins) {
    out.push('<g id="pins">');
    for (const s of [...o.spots].sort((a, b) => a.total - b.total)) {
      const [x, y] = sc.toPx(s.lat, s.lon);
      if (x < -50 || y < -50 || x > W + 50 || y > mapH + 50) continue;
      const r = pinRadius(sc, s.total);
      out.push(`<g><circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}" fill="${CAT_COLOR[s.main]}" stroke="#ffffff" stroke-width="${n2(2 * unit)}"/>`);
      if (s.total > 1 && r > 9 * unit) out.push(`<text x="${n2(x)}" y="${mid(y + r * 0.05, Math.round(r * 0.95))}" text-anchor="middle" fill="#ffffff" ${font(Math.round(r * 0.95), 700)}>${s.total}</text>`);
      out.push('</g>');
    }
    out.push('</g><g id="place-names">');
    const sat = o.style === 'satellite';
    for (const b of labelBoxes(sc, (t) => measureText(t, 13 * unit, 600))) {
      out.push(`<g><rect x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.w)}" height="${n2(b.h)}" rx="${n2(5 * unit)}" fill="${sat ? '#000000' : '#ffffff'}" fill-opacity="${sat ? 0.55 : 0.85}"/>`);
      out.push(`<text x="${n2(b.x + 4 * unit)}" y="${mid(b.ty, Math.round(13 * unit))}" fill="${sat ? '#ffffff' : '#1d211f'}" ${font(Math.round(13 * unit), 600)}>${esc(b.name)}</text></g>`);
    }
    out.push('</g>');
  }
  out.push('</g>');
  if (o.title) {
    out.push('<g id="title">');
    out.push(`<rect width="${W}" height="${titleH}" fill="#ffffff"/>`);
    const ts = Math.round(titleH * 0.36);
    out.push(`<text x="${W / 2}" y="${mid(titleH * (o.subtitle ? 0.4 : 0.5), ts)}" text-anchor="middle" fill="#1d211f" ${font(ts, 700)}>${esc(o.title)}</text>`);
    if (o.subtitle) { const ss = Math.round(titleH * 0.18); out.push(`<text x="${W / 2}" y="${mid(titleH * 0.76, ss)}" text-anchor="middle" fill="#646b67" ${font(ss)}>${esc(o.subtitle)}</text>`); }
    out.push(`<rect x="${n2(W / 2 - 30 * unit)}" y="${n2(titleH - 4 * unit)}" width="${n2(60 * unit)}" height="${n2(3 * unit)}" fill="#2c7a63"/>`);
    out.push('</g>');
  }
  if (o.legend && (o.pins || o.heat)) {
    const L = legendInfo(sc, measureText);
    out.push(`<g id="legend"><rect x="${n2(L.x)}" y="${n2(L.y)}" width="${n2(L.w)}" height="${n2(L.h)}" rx="${n2(10 * unit)}" fill="#ffffff" fill-opacity="0.92"/>`);
    const ls = Math.round(13 * unit);
    L.items.forEach((it, i) => {
      const y = L.y + L.pad + L.lh * i + L.lh / 2;
      out.push(`<circle cx="${n2(L.x + L.pad + 7 * unit)}" cy="${n2(y)}" r="${n2(7 * unit)}" fill="${it.color}"/>`);
      out.push(`<text x="${n2(L.x + L.pad + 22 * unit)}" y="${mid(y, ls)}" fill="#1d211f" ${font(ls, 600)}>${esc(it.label)}</text>`);
    });
    const fs = Math.round(12 * unit);
    out.push(`<text x="${n2(L.x + L.pad)}" y="${mid(L.y + L.pad + L.lh * L.items.length + L.lh / 2, fs)}" fill="#646b67" ${font(fs)}>${esc(L.foot)}</text></g>`);
  }
  const attr = attribution(sc);
  const as = Math.round(11 * unit);
  const aw = measureText(attr, as) + 14 * unit;
  out.push(`<g id="attribution"><rect x="${n2(W - aw)}" y="${n2(H - 20 * unit)}" width="${n2(aw)}" height="${n2(20 * unit)}" fill="#ffffff" fill-opacity="0.85"/>`);
  out.push(`<text x="${n2(W - 7 * unit)}" y="${mid(H - 10 * unit, as)}" text-anchor="end" fill="#444444" ${font(as)}>${esc(attr)}</text></g>`);
  out.push('</svg>');
  return out.join('\n');
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Simple heatmap: accumulate blurred points in alpha, then colorize with a gradient. */
export function drawHeat(ctx: CanvasRenderingContext2D, pts: number[][], W: number, H: number, radius: number) {
  const max = Math.max(...pts.map((p) => p[2]), 1);
  const shadow = document.createElement('canvas');
  shadow.width = W; shadow.height = H;
  const s = shadow.getContext('2d')!;
  const r2 = radius * 2;
  const brush = document.createElement('canvas');
  brush.width = brush.height = Math.ceil(r2 * 2);
  const b = brush.getContext('2d')!;
  const g = b.createRadialGradient(r2, r2, 0, r2, r2, r2);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  b.fillStyle = g; b.fillRect(0, 0, r2 * 2, r2 * 2);
  for (const [x, y, v] of pts) {
    s.globalAlpha = Math.min(1, 0.15 + (0.85 * Math.sqrt(v)) / Math.sqrt(max));
    s.drawImage(brush, x - r2, y - r2);
  }
  const grad = document.createElement('canvas');
  grad.width = 256; grad.height = 1;
  const gg = grad.getContext('2d')!;
  const lg = gg.createLinearGradient(0, 0, 256, 0);
  lg.addColorStop(0.25, '#2b83ba'); lg.addColorStop(0.5, '#abdda4'); lg.addColorStop(0.7, '#ffffbf'); lg.addColorStop(0.85, '#fdae61'); lg.addColorStop(1, '#d7191c');
  gg.fillStyle = lg; gg.fillRect(0, 0, 256, 1);
  const pal = gg.getImageData(0, 0, 256, 1).data;
  const img = s.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    const j = a * 4;
    d[i] = pal[j]; d[i + 1] = pal[j + 1]; d[i + 2] = pal[j + 2]; d[i + 3] = Math.min(230, a * 1.4);
  }
  s.putImageData(img, 0, 0);
  ctx.drawImage(shadow, 0, 0);
}
