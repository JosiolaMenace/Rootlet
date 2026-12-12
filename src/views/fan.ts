// Interactive fan chart (ancestors on concentric rings), rendered on canvas.
import type { Person, TreeData } from '../model/types';
import { parentsOf } from '../model/relations';
import { displayName } from '../model/settings';
import { yearOf } from '../model/dates';
import { birthEvent, deathEvent } from '../model/relations';
import { FONT, type Theme } from './canvas';

export interface FanSeg { g: number; i: number; a0: number; a1: number; r0: number; r1: number; p?: Person; childId?: string; role?: 'father' | 'mother' }

export const BRANCH_HUES = [212, 152, 28, 280, 190, 340, 95, 48];

export function fanGeometry(d: TreeData, rootId: string, gens: number, full: boolean) {
  const R0 = 78;
  const ringW = (g: number) => (g <= 3 ? 74 : g <= 5 ? 92 : g <= 7 ? 110 : 120);
  const radii: number[] = [0, R0];
  for (let g = 1; g <= gens; g++) radii.push(radii[g] + ringW(g));
  const span = full ? Math.PI * 2 : Math.PI * 1.22;
  const start = -Math.PI / 2 - span / 2;
  const segs: FanSeg[] = [];
  let level: (Person | undefined)[] = [d.persons.get(rootId)];
  let ids: (string | undefined)[] = [rootId];
  for (let g = 1; g <= gens; g++) {
    const next: (Person | undefined)[] = [];
    const nextIds: (string | undefined)[] = [];
    const n = 1 << g;
    for (let i = 0; i < n; i++) {
      const child = level[i >> 1];
      let p: Person | undefined;
      if (child) {
        const par = parentsOf(d, child);
        p = i % 2 === 0 ? par.father : par.mother;
      }
      next.push(p);
      nextIds.push(p?.id);
      const a0 = start + (span * i) / n; const a1 = start + (span * (i + 1)) / n;
      if (p || child) segs.push({ g, i, a0, a1, r0: radii[g], r1: radii[g + 1], p, childId: !p && child ? child.id : undefined, role: i % 2 === 0 ? 'father' : 'mother' });
    }
    level = next; ids = nextIds;
    if (!level.some(Boolean)) break;
  }
  void ids;
  return { segs, R0, radii, start, span };
}

export function segColor(seg: FanSeg, mode: 'branch' | 'sex' | 'mono', th: Theme, dark: boolean): string {
  if (!seg.p) return 'transparent';
  if (mode === 'sex') return seg.p.sex === 'M' ? th.maleBg : seg.p.sex === 'F' ? th.femaleBg : th.unknownBg;
  if (mode === 'mono') return th.accentSoft;
  // branch: grandparent quadrant (gen 2) defines hue; lightness increases with generation
  const branch = seg.g === 1 ? seg.i * 2 : seg.i >> (seg.g - 2);
  const hue = BRANCH_HUES[branch % 4];
  const l = dark ? 22 + Math.min(seg.g, 8) * 2.5 : 88 - Math.min(seg.g, 8) * 1.5;
  const s = dark ? 35 : 62 - seg.g * 3;
  return `hsl(${hue} ${s}% ${l}%)`;
}

export class FanRenderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1; private w = 0; private h = 0;
  cam = { x: 0, y: 0, k: 1 };
  segs: FanSeg[] = [];
  R0 = 78;
  root?: Person;
  theme!: Theme;
  dark = false;
  mode: 'branch' | 'sex' | 'mono' = 'branch';
  selected?: string;
  private hover?: FanSeg | 'root';
  private ro: ResizeObserver;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  private raf = 0;
  private radiusMax = 0;
  private appear = 0;
  private full = false;

  constructor(public canvas: HTMLCanvasElement, private cb: { onSelect(id: string): void; onActivate(id: string): void; onAdd(childId: string, role: 'father' | 'mother'): void }) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement!);
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); const p = this.local(e); this.drag = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y, moved: false }; });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.local(e);
      if (this.drag) {
        const dx = p.x - this.drag.x; const dy = p.y - this.drag.y;
        if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
        if (this.drag.moved) { this.cam.x = this.drag.cx + dx; this.cam.y = this.drag.cy + dy; this.invalidate(); }
        return;
      }
      const h = this.hit(p.x, p.y);
      if (h !== this.hover) { this.hover = h; canvas.style.cursor = h ? 'pointer' : 'grab'; this.invalidate(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = this.drag; this.drag = null;
      if (!d || d.moved) return;
      const p = this.local(e);
      const h = this.hit(p.x, p.y);
      if (!h) return;
      if (h === 'root') { if (this.root) this.cb.onSelect(this.root.id); return; }
      if (h.p) { if (this.selected === h.p.id) this.cb.onActivate(h.p.id); else this.cb.onSelect(h.p.id); }
      else if (h.childId && h.role) this.cb.onAdd(h.childId, h.role);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.local(e);
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
      const k = Math.max(0.1, Math.min(4, this.cam.k * f));
      const wx = (p.x - this.cam.x) / this.cam.k; const wy = (p.y - this.cam.y) / this.cam.k;
      this.cam = { k, x: p.x - wx * k, y: p.y - wy * k };
      this.invalidate();
    }, { passive: false });
    this.resize();
  }

  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); }
  private local(e: PointerEvent | WheelEvent) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr);
    this.canvas.style.width = r.width + 'px'; this.canvas.style.height = r.height + 'px';
    this.invalidate();
  }

  set(d: TreeData, rootId: string, gens: number, full: boolean, animate: boolean) {
    const geo = fanGeometry(d, rootId, gens, full);
    this.segs = geo.segs; this.R0 = geo.R0; this.root = d.persons.get(rootId);
    this.radiusMax = geo.radii[Math.min(geo.radii.length - 1, Math.max(...geo.segs.map((x) => x.g), 0) + 1)];
    this.full = full;
    this.appear = animate ? performance.now() : 0;
    this.invalidate();
  }

  fit() {
    const R = this.radiusMax || 300;
    const full = this.full;
    const below = full ? 1 : Math.sin(Math.PI * 0.11) + 0.02;
    const k = Math.min(1.2, (this.w - 40) / (2 * R), (this.h - 40) / ((1 + below) * R));
    const used = (1 + below) * R * k;
    this.cam = { k, x: this.w / 2, y: (this.h - used) / 2 + R * k };
    this.invalidate();
  }

  private hit(sx: number, sy: number): FanSeg | 'root' | undefined {
    const x = (sx - this.cam.x) / this.cam.k; const y = (sy - this.cam.y) / this.cam.k;
    const r = Math.hypot(x, y);
    if (r <= this.R0) return 'root';
    let a = Math.atan2(y, x);
    for (const s of this.segs) {
      if (r < s.r0 || r > s.r1) continue;
      let aa = a;
      while (aa < s.a0) aa += Math.PI * 2;
      while (aa > s.a0 + Math.PI * 2) aa -= Math.PI * 2;
      if (aa >= s.a0 && aa <= s.a1) return s;
    }
    return undefined;
  }

  invalidate() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  private draw() {
    const ctx = this.ctx; const th = this.theme; if (!th) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, this.w, this.h);
    ctx.setTransform(this.dpr * this.cam.k, 0, 0, this.dpr * this.cam.k, this.dpr * this.cam.x, this.dpr * this.cam.y);
    let prog = 1;
    if (this.appear) {
      prog = Math.min(1, (performance.now() - this.appear) / 600);
      if (prog < 1) this.invalidate(); else this.appear = 0;
    }
    const maxG = 1 + prog * 14;
    for (const s of this.segs) {
      if (s.g > maxG) continue;
      const hov = this.hover === s;
      ctx.beginPath();
      ctx.arc(0, 0, s.r1, s.a0, s.a1);
      ctx.arc(0, 0, s.r0, s.a1, s.a0, true);
      ctx.closePath();
      if (s.p) {
        ctx.fillStyle = this.selected === s.p.id ? th.accentSoft : segColor(s, this.mode, th, this.dark);
        ctx.fill();
        if (hov || this.selected === s.p.id) { ctx.fillStyle = 'rgba(127,127,127,0.12)'; ctx.fill(); }
      } else {
        ctx.fillStyle = hov ? th.accentSoft : th.bg;
        ctx.fill();
      }
      ctx.lineWidth = this.selected && s.p?.id === this.selected ? 2.5 : 1.2;
      ctx.strokeStyle = this.selected && s.p?.id === this.selected ? th.accent : th.card;
      if (!s.p) { ctx.setLineDash([4, 4]); ctx.strokeStyle = th.cardBorder; }
      ctx.stroke();
      ctx.setLineDash([]);
      this.label(s, hov);
    }
    // center
    ctx.beginPath(); ctx.arc(0, 0, this.R0 - 4, 0, Math.PI * 2);
    ctx.fillStyle = th.card; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = this.root?.sex === 'F' ? th.female : this.root?.sex === 'M' ? th.male : th.accent; ctx.stroke();
    if (this.root) {
      ctx.fillStyle = th.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const name = displayName(this.root);
      const parts = wrap(ctx, name, (this.R0 - 12) * 2 - 8, '600 14px ' + FONT, 3);
      const yrs = lifeYears(this.root);
      const total = parts.length * 17 + (yrs ? 16 : 0);
      let y = -total / 2 + 9;
      ctx.font = '600 14px ' + FONT;
      for (const p of parts) { ctx.fillText(p, 0, y); y += 17; }
      if (yrs) { ctx.font = '12px ' + FONT; ctx.fillStyle = th.sub; ctx.fillText(yrs, 0, y); }
    }
  }

  private label(s: FanSeg, hov: boolean) {
    const ctx = this.ctx; const th = this.theme;
    const mid = (s.a0 + s.a1) / 2;
    const rm = (s.r0 + s.r1) / 2;
    const arcLen = (s.a1 - s.a0) * rm;
    const depth = s.r1 - s.r0;
    ctx.save();
    if (!s.p) {
      if (arcLen < 18 || depth < 18) { ctx.restore(); return; }
      ctx.translate(Math.cos(mid) * rm, Math.sin(mid) * rm);
      ctx.fillStyle = hov ? th.accent : th.placeholder;
      ctx.font = '600 16px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('+', 0, 0);
      ctx.restore();
      return;
    }
    const name = displayName(s.p);
    const yrs = lifeYears(s.p);
    ctx.fillStyle = th.text;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tangential = arcLen > depth * 1.1;
    ctx.translate(Math.cos(mid) * rm, Math.sin(mid) * rm);
    if (tangential) {
      let rot = mid + Math.PI / 2;
      if (Math.sin(mid) > 0.05) rot += Math.PI; // keep text upright on the lower half
      ctx.rotate(rot);
      const maxW = arcLen - 10;
      const fs = Math.max(8, Math.min(13, depth / 4.2));
      const lines = wrap(ctx, name, maxW, `600 ${fs}px ${FONT}`, 2);
      const total = lines.length * (fs + 2) + (yrs ? fs : 0);
      let y = -total / 2 + fs / 2;
      ctx.font = `600 ${fs}px ${FONT}`;
      for (const l of lines) { ctx.fillText(l, 0, y); y += fs + 2; }
      if (yrs) { ctx.font = `${fs - 1.5}px ${FONT}`; ctx.fillStyle = th.sub; ctx.fillText(yrs, 0, y); }
    } else {
      let rot = mid;
      if (Math.cos(mid) < 0) rot += Math.PI;
      ctx.rotate(rot);
      const maxW = depth - 10;
      const fs = Math.max(5, Math.min(12, arcLen / (yrs ? 2.6 : 1.6)));
      if (fs < 5.5) { ctx.restore(); return; }
      ctx.font = `600 ${fs}px ${FONT}`;
      const line = ellipsis(ctx, name, maxW);
      if (yrs && arcLen > fs * 2.4) {
        ctx.fillText(line, 0, -fs * 0.55);
        ctx.font = `${fs - 1}px ${FONT}`; ctx.fillStyle = th.sub;
        ctx.fillText(yrs, 0, fs * 0.6);
      } else ctx.fillText(line, 0, 0);
    }
    ctx.restore();
  }
}

function lifeYears(p: Person) {
  const b = yearOf(birthEvent(p)?.date); const d = yearOf(deathEvent(p)?.date);
  if (!b && !d) return '';
  return p.deceased || d ? `${b || '?'} – ${d || '?'}` : b;
}

function ellipsis(ctx: CanvasRenderingContext2D, s: string, maxW: number) {
  if (ctx.measureText(s).width <= maxW) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, font: string, maxLines: number): string[] {
  ctx.font = font;
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const rest = lines.slice(maxLines - 1).join(' '); lines.length = maxLines - 1; lines.push(rest); }
  return lines.map((l) => ellipsis(ctx, l, maxW));
}
