// High-resolution static map rendering for printing / PNG export (tiles + pins + heatmap + legend).
import type { MapSpot, Migration, Cat } from '../model/mapdata';
import { CATS, CAT_COLOR } from '../model/mapdata';
import { tr, trn, fmtDay } from '../i18n';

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

export async function renderMap(o: PrintOptions): Promise<HTMLCanvasElement> {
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
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = o.style === 'satellite' ? '#0b1a2a' : o.dark ? '#1b1f1d' : '#f2f1ec';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(0, titleH);
  ctx.beginPath(); ctx.rect(0, 0, W, mapH); ctx.clip();
  const toPx = (lat: number, lon: number): [number, number] => [(lonToX(lon, z) - x0) * scale, (latToY(lat, z) - y0) * scale];

  if (src) {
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
    ctx.imageSmoothingQuality = 'high';
    for (const j of jobs) {
      const img = imgs.get(j.url);
      if (!img) continue;
      ctx.drawImage(img, Math.floor((j.x * TILE - x0) * scale), Math.floor((j.y * TILE - y0) * scale), Math.ceil(TILE * scale) + 1, Math.ceil(TILE * scale) + 1);
    }
  }
  const unit = W / 1600; // visual scale for markers and text

  if (o.showMigrations && o.migrations.length) {
    ctx.lineCap = 'round';
    for (const m of o.migrations) {
      const [ax, ay] = toPx(m.from[0], m.from[1]); const [bx, by] = toPx(m.to[0], m.to[1]);
      const mx = (ax + bx) / 2 - (by - ay) * 0.18; const my = (ay + by) / 2 + (bx - ax) * 0.18;
      ctx.strokeStyle = o.style === 'satellite' ? 'rgba(255,255,255,.75)' : 'rgba(44,122,99,.6)';
      ctx.lineWidth = Math.max(1.5, 2.2 * unit);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke();
    }
  }
  if (o.heat && o.spots.length) drawHeat(ctx, o.spots.map((s) => [...toPx(s.lat, s.lon), s.total]), W, mapH, 34 * unit);
  if (o.pins) {
    const sorted = [...o.spots].sort((a, b) => a.total - b.total);
    for (const s of sorted) {
      const [x, y] = toPx(s.lat, s.lon);
      if (x < -50 || y < -50 || x > W + 50 || y > mapH + 50) continue;
      const r = (7 + Math.sqrt(s.total) * 2.6) * unit;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = CAT_COLOR[s.main]; ctx.fill();
      ctx.lineWidth = 2 * unit; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (s.total > 1 && r > 9 * unit) {
        ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(r * 0.95)}px Inter, Segoe UI, Arial, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(s.total), x, y + r * 0.05);
      }
    }
    // labels of the most important places
    ctx.font = `600 ${Math.round(13 * unit)}px Inter, Segoe UI, Arial, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const placed: [number, number, number, number][] = [];
    for (const s of o.spots.slice(0, 40)) {
      const [x, y] = toPx(s.lat, s.lon);
      const r = (7 + Math.sqrt(s.total) * 2.6) * unit;
      const tw = ctx.measureText(s.name).width;
      const box: [number, number, number, number] = [x + r + 4 * unit, y - 9 * unit, tw + 8 * unit, 18 * unit];
      if (placed.some((p) => !(box[0] > p[0] + p[2] || box[0] + box[2] < p[0] || box[1] > p[1] + p[3] || box[1] + box[3] < p[1]))) continue;
      placed.push(box);
      ctx.fillStyle = o.style === 'satellite' ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.85)';
      roundRect(ctx, box[0], box[1], box[2], box[3], 5 * unit); ctx.fill();
      ctx.fillStyle = o.style === 'satellite' ? '#fff' : '#1d211f';
      ctx.fillText(s.name, box[0] + 4 * unit, y);
    }
  }
  ctx.restore();

  // title band
  if (o.title) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, titleH);
    ctx.fillStyle = '#1d211f';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(titleH * 0.36)}px Inter, Segoe UI, Arial, sans-serif`;
    ctx.fillText(o.title, W / 2, titleH * (o.subtitle ? 0.4 : 0.5));
    if (o.subtitle) {
      ctx.fillStyle = '#646b67';
      ctx.font = `${Math.round(titleH * 0.18)}px Inter, Segoe UI, Arial, sans-serif`;
      ctx.fillText(o.subtitle, W / 2, titleH * 0.76);
    }
    ctx.fillStyle = '#2c7a63';
    ctx.fillRect(W / 2 - 30 * unit, titleH - 4 * unit, 60 * unit, 3 * unit);
  }
  // legend
  if (o.legend && (o.pins || o.heat)) {
    const items = CATS.filter((c) => o.cats.includes(c.key));
    const total = o.spots.reduce((a, s) => a + s.total, 0);
    const pad = 14 * unit; const lh = 22 * unit;
    ctx.font = `600 ${Math.round(13 * unit)}px Inter, Segoe UI, Arial, sans-serif`;
    const w = Math.max(...items.map((i) => ctx.measureText(i.label).width), ctx.measureText(trn(o.spots.length, '{0} lieu', '{0} lieux') + ' · ' + trn(total, '{0} événement', '{0} événements')).width) + pad * 2 + 22 * unit;
    const h = pad * 2 + lh * (items.length + 1);
    const lx = 20 * unit; const ly = H - h - 20 * unit;
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    roundRect(ctx, lx, ly, w, h, 10 * unit); ctx.fill();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    items.forEach((it, i) => {
      const y = ly + pad + lh * i + lh / 2;
      ctx.beginPath(); ctx.arc(lx + pad + 7 * unit, y, 7 * unit, 0, Math.PI * 2); ctx.fillStyle = it.color; ctx.fill();
      ctx.fillStyle = '#1d211f'; ctx.fillText(it.label, lx + pad + 22 * unit, y);
    });
    ctx.fillStyle = '#646b67'; ctx.font = `${Math.round(12 * unit)}px Inter, Segoe UI, Arial, sans-serif`;
    ctx.fillText(trn(o.spots.length, '{0} lieu', '{0} lieux') + ' · ' + trn(total, '{0} événement', '{0} événements'), lx + pad, ly + pad + lh * items.length + lh / 2);
  }
  // attribution (required by the tile providers)
  const attr = (src?.attribution ? src.attribution + ' · ' : '') + tr('Rootlet · {0}', fmtDay(Date.now()));
  ctx.font = `${Math.round(11 * unit)}px Inter, Segoe UI, Arial, sans-serif`;
  const aw = ctx.measureText(attr).width + 14 * unit;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillRect(W - aw, H - 20 * unit, aw, 20 * unit);
  ctx.fillStyle = '#444'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText(attr, W - 7 * unit, H - 10 * unit);
  return c;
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
