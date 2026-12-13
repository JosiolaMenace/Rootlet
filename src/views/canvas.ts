// High-performance canvas renderer for tree layouts: pan/zoom, culling, LOD, tweened transitions.
import type { Layout, LNode } from './layout';
import type { Person, TreeData } from '../model/types';
import { displayName, initials, settings } from '../model/settings';
import { birthEvent, deathEvent } from '../model/relations';
import { formatDate, yearOf } from '../model/dates';
import { tr } from '../i18n';

export interface Theme {
  bg: string; card: string; cardBorder: string; text: string; sub: string; line: string;
  male: string; female: string; unknown: string; maleBg: string; femaleBg: string; unknownBg: string;
  accent: string; accentSoft: string; shadow: string; placeholder: string; dot: string;
}

export function readTheme(el: HTMLElement): Theme {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    bg: v('--canvas'), card: v('--card'), cardBorder: v('--border'), text: v('--text'), sub: v('--text-2'), line: v('--line'),
    male: v('--male'), female: v('--female'), unknown: v('--unknown'), maleBg: v('--male-bg'), femaleBg: v('--female-bg'), unknownBg: v('--unknown-bg'),
    accent: v('--accent'), accentSoft: v('--accent-soft'), shadow: v('--shadow-c'), placeholder: v('--text-3'), dot: v('--dot'),
  };
}

export type HitZone = 'card' | 'plus' | 'edit' | 'up' | 'down' | 'add';
export interface Hit { node: LNode; zone: HitZone }

export interface RendererCallbacks {
  onSelect(pid: string, node: LNode): void;
  onActivate(pid: string, node: LNode): void; // second click / double click -> recentre
  onPlus(node: LNode, rect: DOMRect): void;
  onEdit(pid: string): void;
  onPlaceholder(node: LNode): void;
  onMore(pid: string, dir: 'up' | 'down'): void;
  onBackground?(): void;
  onCamera?(k: number): void;
}

interface Cam { x: number; y: number; k: number }

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export class TreeRenderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0;
  private h = 0;
  cam: Cam = { x: 0, y: 0, k: 1 };
  private camAnim: { from: Cam; to: Cam; t0: number; dur: number } | null = null;
  layout: Layout = { nodes: [], edges: [], minX: 0, maxX: 0, minY: 0, maxY: 0 };
  private fromPos = new Map<string, { x: number; y: number }>();
  private layoutAnimT0 = 0;
  private layoutAnimDur = 0;
  private hover: Hit | null = null;
  selected?: string;
  data!: TreeData;
  theme!: Theme;
  private images = new Map<string, HTMLImageElement>();
  private textCache = new Map<string, { lines: string[]; sub: string }>();
  private raf = 0;
  private ro: ResizeObserver;
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean; hit: Hit | null; pinch?: { d: number; k: number; mx: number; my: number } } | null = null;
  private lastClick = { t: 0, key: '' };
  private destroyed = false;

  constructor(public canvas: HTMLCanvasElement, private cb: RendererCallbacks) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement!);
    this.resize();
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('pointerleave', () => { if (!this.drag) this.setHover(null); });
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
  }

  resize() {
    const parent = this.canvas.parentElement!;
    const r = parent.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    this.invalidate();
  }

  setTheme(t: Theme) { this.theme = t; this.invalidate(); }

  clearTextCache() { this.textCache.clear(); }

  /** Replace layout, animating nodes from their previous positions. */
  setLayout(l: Layout, animate: boolean) {
    const now = performance.now();
    const prev = new Map<string, { x: number; y: number }>();
    if (animate && settings().animations) {
      for (const n of this.layout.nodes) {
        const p = this.nodePos(n, now);
        const id = n.pid ?? n.key;
        if (!prev.has(id) || !n.key.includes('#')) prev.set(id, p);
      }
      this.fromPos = prev;
      this.layoutAnimT0 = now;
      this.layoutAnimDur = 420;
    } else {
      this.fromPos = new Map();
      this.layoutAnimDur = 0;
    }
    this.layout = l;
    this.hover = null;
    this.invalidate();
  }

  private animT(now: number) {
    if (!this.layoutAnimDur) return 1;
    return Math.min(1, (now - this.layoutAnimT0) / this.layoutAnimDur);
  }

  private nodePos(n: LNode, now: number) {
    const t = this.animT(now);
    if (t >= 1) return { x: n.x, y: n.y };
    const f = this.fromPos.get(n.pid ?? n.key);
    if (!f || n.key.includes('#')) return { x: n.x, y: n.y };
    const e = ease(t);
    return { x: f.x + (n.x - f.x) * e, y: f.y + (n.y - f.y) * e };
  }

  /** Move camera so that world point (x,y) is at screen center. */
  centerOn(x: number, y: number, animate = true, k = this.cam.k) {
    const to: Cam = { k, x: this.w / 2 - x * k, y: this.h / 2 - y * k };
    this.animateCam(to, animate ? 480 : 0);
  }

  animateCam(to: Cam, dur: number) {
    if (!dur || !settings().animations) { this.cam = to; this.camAnim = null; this.cb.onCamera?.(to.k); this.invalidate(); return; }
    this.camAnim = { from: { ...this.cam }, to, t0: performance.now(), dur };
    this.invalidate();
  }

  focusKey(key: string | undefined, animate = true, k?: number) {
    const n = this.layout.nodes.find((x) => x.key === key) ?? this.layout.nodes.find((x) => x.pid === key);
    if (!n) return;
    this.centerOn(n.x, n.y, animate, k ?? this.cam.k);
  }

  fit(animate = true, maxK = 1) {
    const l = this.layout;
    if (!l.nodes.length) return;
    const pad = 60;
    const k = Math.min(maxK, (this.w - pad * 2) / Math.max(1, l.maxX - l.minX), (this.h - pad * 2) / Math.max(1, l.maxY - l.minY));
    const kk = Math.max(0.04, k);
    this.centerOn((l.minX + l.maxX) / 2, (l.minY + l.maxY) / 2, animate, kk);
  }

  zoomAt(factor: number, sx = this.w / 2, sy = this.h / 2, animate = false) {
    const c = this.camAnim ? this.camAnim.to : this.cam;
    const k = Math.max(0.03, Math.min(2.5, c.k * factor));
    const wx = (sx - c.x) / c.k; const wy = (sy - c.y) / c.k;
    const to = { k, x: sx - wx * k, y: sy - wy * k };
    this.animateCam(to, animate ? 220 : 0);
  }

  panBy(dx: number, dy: number) {
    this.camAnim = null;
    this.cam = { ...this.cam, x: this.cam.x + dx, y: this.cam.y + dy };
    this.invalidate();
  }

  screenRectOf(n: LNode): DOMRect {
    const r = this.canvas.getBoundingClientRect();
    const k = this.cam.k;
    return new DOMRect(r.left + this.cam.x + (n.x - n.w / 2) * k, r.top + this.cam.y + (n.y - n.h / 2) * k, n.w * k, n.h * k);
  }

  invalidate() {
    if (this.raf || this.destroyed) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); });
  }

  // ---------------- interaction ----------------
  private toWorld(sx: number, sy: number) {
    return { x: (sx - this.cam.x) / this.cam.k, y: (sy - this.cam.y) / this.cam.k };
  }

  hitTest(sx: number, sy: number): Hit | null {
    const { x, y } = this.toWorld(sx, sy);
    const k = this.cam.k;
    const nodes = this.layout.nodes;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const hw = n.w / 2; const hh = n.h / 2;
      if (n.kind === 'person' && k > 0.3) {
        // "+" button below the card
        if (settings().showAddButtons && Math.abs(x - n.x) <= 14 && y >= n.y + hh - 2 && y <= n.y + hh + 22) return { node: n, zone: 'plus' };
        if (n.moreUp && Math.abs(x - n.x) <= 18 && y >= n.y - hh - 22 && y <= n.y - hh) return { node: n, zone: 'up' };
        if (n.moreDown && Math.abs(x - n.x - 40) <= 18 && y >= n.y + hh && y <= n.y + hh + 22) return { node: n, zone: 'down' };
      }
      if (x >= n.x - hw && x <= n.x + hw && y >= n.y - hh && y <= n.y + hh) {
        if (n.kind === 'add') return { node: n, zone: 'add' };
        if (k > 0.3 && x >= n.x + hw - 28 && y >= n.y + hh - 26) return { node: n, zone: 'edit' };
        return { node: n, zone: 'card' };
      }
    }
    return null;
  }

  private setHover(h: Hit | null) {
    const same = h?.node.key === this.hover?.node.key && h?.zone === this.hover?.zone;
    if (same) return;
    this.hover = h;
    this.canvas.style.cursor = h ? 'pointer' : 'grab';
    this.invalidate();
  }

  private local(e: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    this.camAnim = null;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dd = Math.hypot(a.x - b.x, a.y - b.y);
      this.drag = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y, moved: true, hit: null, pinch: { d: dd, k: this.cam.k, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 } };
      return;
    }
    this.drag = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y, moved: false, hit: this.hitTest(p.x, p.y) };
    this.canvas.style.cursor = 'grabbing';
  };

  private onMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    const d = this.drag;
    if (d?.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dd = Math.hypot(a.x - b.x, a.y - b.y);
      const k = Math.max(0.03, Math.min(2.5, d.pinch.k * dd / d.pinch.d));
      const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
      const wx = (d.pinch.mx - d.cx) / d.pinch.k; const wy = (d.pinch.my - d.cy) / d.pinch.k;
      this.cam = { k, x: mx - wx * k, y: my - wy * k };
      this.cb.onCamera?.(k);
      this.invalidate();
      return;
    }
    if (d) {
      const dx = p.x - d.x; const dy = p.y - d.y;
      if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true;
      if (d.moved) {
        this.cam = { ...this.cam, x: d.cx + dx, y: d.cy + dy };
        this.invalidate();
      }
      return;
    }
    this.setHover(this.hitTest(p.x, p.y));
  };

  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (this.pointers.size) { if (d?.pinch) this.drag = null; return; }
    this.drag = null;
    const p = this.local(e);
    this.setHover(this.hitTest(p.x, p.y));
    if (!d || d.moved || e.type === 'pointercancel') { this.canvas.style.cursor = this.hover ? 'pointer' : 'grab'; return; }
    const hit = d.hit;
    if (!hit) { this.cb.onBackground?.(); return; }
    const n = hit.node;
    if (hit.zone === 'add') { this.cb.onPlaceholder(n); return; }
    if (!n.pid) return;
    if (hit.zone === 'plus') { this.cb.onPlus(n, this.screenRectOf(n)); return; }
    if (hit.zone === 'edit') { this.cb.onEdit(n.pid); return; }
    if (hit.zone === 'up') { this.cb.onMore(n.pid, 'up'); return; }
    if (hit.zone === 'down') { this.cb.onMore(n.pid, 'down'); return; }
    const now = performance.now();
    const again = this.lastClick.key === n.key && now - this.lastClick.t < 400;
    this.lastClick = { t: now, key: n.key };
    if (again || (this.selected === n.pid && !n.root)) this.cb.onActivate(n.pid, n);
    else this.cb.onSelect(n.pid, n);
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    const zoomMode = settings().wheel === 'zoom';
    if (e.ctrlKey || (zoomMode && !e.shiftKey)) {
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
    } else {
      this.panBy(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), e.shiftKey && !e.deltaX ? 0 : -e.deltaY);
    }
  };

  // ---------------- drawing ----------------
  private image(id: string): HTMLImageElement | null {
    let img = this.images.get(id);
    if (!img) {
      const ph = this.data.photos.get(id);
      if (!ph) return null;
      img = new Image();
      img.onload = () => this.invalidate();
      img.src = ph.thumb;
      this.images.set(id, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  private personText(p: Person, maxW: number) {
    const s = settings();
    const key = `${p.id}|${p.updated}|${maxW}|${s.showDates}|${s.nameOrder}|${s.surnameUpper}`;
    let t = this.textCache.get(key);
    if (t) return t;
    const ctx = this.ctx;
    ctx.font = '600 13px ' + FONT;
    const name = displayName(p);
    const words = name.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW || !cur) cur = test;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length > 2) {
      let l2 = lines.slice(1).join(' ');
      while (l2.length > 1 && ctx.measureText(l2 + '…').width > maxW) l2 = l2.slice(0, -1);
      lines.splice(1, lines.length - 1, l2 + '…');
    }
    for (let i = 0; i < lines.length; i++) {
      let l = lines[i];
      if (ctx.measureText(l).width > maxW) { while (l.length > 1 && ctx.measureText(l + '…').width > maxW) l = l.slice(0, -1); lines[i] = l + '…'; }
    }
    let sub = '';
    if (s.showDates !== 'none') {
      const b = birthEvent(p); const d = deathEvent(p);
      if (s.showDates === 'years') {
        const by = yearOf(b?.date); const dy = yearOf(d?.date);
        sub = p.deceased || d ? `${by || '?'} – ${dy || '?'}` : by;
        if (sub === '? – ?') sub = p.sex === 'F' ? tr('Décédée') : tr('Décédé');
      } else {
        const bd = formatDate(b?.date); const dd = formatDate(d?.date);
        sub = [bd && tr('n. {0}', bd), dd && tr('d. {0}', dd)].filter(Boolean).join('  ');
        if (!sub && p.deceased) sub = p.sex === 'F' ? tr('Décédée') : tr('Décédé');
      }
    }
    ctx.font = '12px ' + FONT;
    while (sub.length > 1 && ctx.measureText(sub).width > maxW) sub = sub.slice(0, -2) + '…';
    t = { lines, sub };
    this.textCache.set(key, t);
    if (this.textCache.size > 20000) this.textCache.clear();
    return t;
  }

  private frame() {
    const now = performance.now();
    let again = false;
    if (this.camAnim) {
      const a = this.camAnim;
      const t = Math.min(1, (now - a.t0) / a.dur);
      const e = ease(t);
      // zoom-aware interpolation keeps the focus stable
      const k = a.from.k * Math.pow(a.to.k / a.from.k, e);
      const fx = (this.w / 2 - a.from.x) / a.from.k; const fy = (this.h / 2 - a.from.y) / a.from.k;
      const tx = (this.w / 2 - a.to.x) / a.to.k; const ty = (this.h / 2 - a.to.y) / a.to.k;
      const wx = fx + (tx - fx) * e; const wy = fy + (ty - fy) * e;
      this.cam = { k, x: this.w / 2 - wx * k, y: this.h / 2 - wy * k };
      this.cb.onCamera?.(k);
      if (t < 1) again = true; else this.camAnim = null;
    }
    if (this.animT(now) < 1) again = true;
    this.draw(now);
    if (again) this.invalidate();
  }

  private draw(now: number) {
    const ctx = this.ctx;
    const th = this.theme;
    if (!th) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, this.w, this.h);
    const { x: cx, y: cy, k } = this.cam;
    // dotted background grid
    if (k > 0.25) {
      const step = 28 * k;
      ctx.fillStyle = th.dot;
      const ox = ((cx % step) + step) % step; const oy = ((cy % step) + step) % step;
      const r = Math.max(0.6, 1 * Math.min(1, k));
      for (let x = ox; x < this.w; x += step) for (let y = oy; y < this.h; y += step) ctx.fillRect(x - r / 2, y - r / 2, r, r);
    }
    ctx.setTransform(this.dpr * k, 0, 0, this.dpr * k, this.dpr * cx, this.dpr * cy);
    const vx0 = -cx / k - 40; const vy0 = -cy / k - 40; const vx1 = (this.w - cx) / k + 40; const vy1 = (this.h - cy) / k + 40;
    const t = this.animT(now);
    const animating = t < 1;
    const alpha = animating ? ease(t) : 1;

    // edges
    ctx.lineWidth = Math.max(1.4, 1 / k);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!animating) {
      ctx.strokeStyle = th.line;
      ctx.beginPath();
      for (const e of this.layout.edges) {
        if (e.kind === 'dashed') continue;
        const p = e.pts;
        let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
        for (let i = 0; i < p.length; i += 2) { bx0 = Math.min(bx0, p[i]); bx1 = Math.max(bx1, p[i]); by0 = Math.min(by0, p[i + 1]); by1 = Math.max(by1, p[i + 1]); }
        if (bx1 < vx0 || bx0 > vx1 || by1 < vy0 || by0 > vy1) continue;
        this.poly(p, e.kind === 'couple' ? 0 : 10);
      }
      ctx.stroke();
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      for (const e of this.layout.edges) if (e.kind === 'dashed') this.poly(e.pts, 10);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.globalAlpha = alpha * alpha;
      ctx.strokeStyle = th.line;
      ctx.beginPath();
      for (const e of this.layout.edges) this.poly(e.pts, 10);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // nodes
    const lod = k < 0.32 ? 2 : k < 0.55 ? 1 : 0;
    const s = settings();
    for (const n of this.layout.nodes) {
      const pos = this.nodePos(n, now);
      if (pos.x + n.w / 2 < vx0 || pos.x - n.w / 2 > vx1 || pos.y + n.h / 2 < vy0 || pos.y - n.h / 2 > vy1) continue;
      const isNew = animating && !this.fromPos.has(n.pid ?? n.key);
      if (isNew) ctx.globalAlpha = alpha;
      if (n.kind === 'add') this.drawPlaceholder(n, pos.x, pos.y, lod);
      else {
        const p = this.data.persons.get(n.pid!);
        if (p) this.drawCard(n, p, pos.x, pos.y, lod, s);
      }
      ctx.globalAlpha = 1;
    }
  }

  private poly(p: number[], radius: number) {
    const ctx = this.ctx;
    ctx.moveTo(p[0], p[1]);
    if (p.length === 4 || !radius) { for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); return; }
    for (let i = 2; i < p.length - 2; i += 2) {
      const len1 = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const len2 = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      ctx.arcTo(p[i], p[i + 1], p[i + 2], p[i + 3], Math.min(radius, len1 / 2, len2 / 2));
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  }

  private rr(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private drawPlaceholder(n: LNode, cx: number, cy: number, lod: number) {
    const ctx = this.ctx; const th = this.theme;
    const x = cx - n.w / 2; const y = cy - n.h / 2;
    const hov = this.hover?.node.key === n.key;
    this.rr(x, y, n.w, n.h, 14);
    ctx.fillStyle = hov ? th.accentSoft : th.bg;
    ctx.fill();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = hov ? th.accent : th.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    if (lod >= 2) return;
    ctx.fillStyle = hov ? th.accent : th.placeholder;
    ctx.font = '500 13px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n.role === 'father' ? tr('+  Ajouter le père') : tr('+  Ajouter la mère'), cx, cy);
    ctx.textAlign = 'left';
  }

  private drawCard(n: LNode, p: Person, cx: number, cy: number, lod: number, s: ReturnType<typeof settings>) {
    const ctx = this.ctx; const th = this.theme;
    const x = cx - n.w / 2; const y = cy - n.h / 2;
    const sexC = !s.colorBySex ? th.accent : p.sex === 'M' ? th.male : p.sex === 'F' ? th.female : th.unknown;
    const sexBg = !s.colorBySex ? th.accentSoft : p.sex === 'M' ? th.maleBg : p.sex === 'F' ? th.femaleBg : th.unknownBg;
    const hov = this.hover?.node.key === n.key;
    const sel = this.selected === p.id;
    if (lod === 2) {
      ctx.fillStyle = sel ? th.accent : sexBg;
      ctx.fillRect(x, y, n.w, n.h);
      ctx.fillStyle = sexC;
      ctx.fillRect(x, y, 8, n.h);
      return;
    }
    // shadow
    ctx.fillStyle = th.shadow;
    this.rr(x, y + (hov ? 4 : 2), n.w, n.h, 14);
    ctx.fill();
    this.rr(x, y - (hov ? 1.5 : 0), n.w, n.h, 14);
    ctx.fillStyle = th.card;
    ctx.fill();
    ctx.lineWidth = sel ? 2.5 : n.root ? 2 : 1.2;
    ctx.strokeStyle = sel ? th.accent : n.root ? sexC : hov ? sexC : th.cardBorder;
    ctx.stroke();
    const yy = y - (hov ? 1.5 : 0);
    // sex accent bar
    ctx.save();
    this.rr(x, yy, n.w, n.h, 14);
    ctx.clip();
    ctx.fillStyle = sexC;
    ctx.fillRect(x, yy, 4, n.h);
    if (s.deceasedRibbon && p.deceased) {
      ctx.fillStyle = th.text;
      ctx.beginPath(); ctx.moveTo(x + n.w - 22, yy); ctx.lineTo(x + n.w, yy); ctx.lineTo(x + n.w, yy + 22); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // avatar
    const av = n.h - 22;
    const ax = x + 12; const ay = yy + (n.h - av) / 2;
    const img = s.showPhotos && p.photo ? this.image(p.photo) : null;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2);
    ctx.fillStyle = sexBg;
    ctx.fill();
    if (img) {
      ctx.clip();
      const sc = Math.max(av / img.naturalWidth, av / img.naturalHeight);
      const iw = img.naturalWidth * sc; const ih = img.naturalHeight * sc;
      ctx.drawImage(img, ax + (av - iw) / 2, ay + (av - ih) / 2, iw, ih);
    } else if (lod === 0) {
      ctx.fillStyle = sexC;
      ctx.font = '600 14px ' + FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(initials(p), ax + av / 2, ay + av / 2 + 0.5);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    // text
    const tx = ax + av + 11;
    const maxW = x + n.w - tx - 10;
    const t = this.personText(p, maxW);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = th.text;
    if (lod === 1) {
      ctx.font = '600 13px ' + FONT;
      ctx.fillText(t.lines[0], tx, cy + 5);
      return;
    }
    const lh = 16;
    const total = t.lines.length * lh + (t.sub ? 16 : 0);
    let ty = yy + n.h / 2 - total / 2 + 12;
    ctx.font = '600 13px ' + FONT;
    for (const l of t.lines) { ctx.fillText(l, tx, ty); ty += lh; }
    if (t.sub) {
      ctx.font = '12px ' + FONT;
      ctx.fillStyle = th.sub;
      ctx.fillText(t.sub, tx, ty + 1);
    }
    // affordances
    if (hov || sel) {
      if (s.showAddButtons) {
        const bx = cx; const by = yy + n.h + 10;
        const hp = this.hover?.node.key === n.key && this.hover.zone === 'plus';
        ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2);
        ctx.fillStyle = hp ? th.accent : th.card; ctx.fill();
        ctx.lineWidth = 1.2; ctx.strokeStyle = hp ? th.accent : th.cardBorder; ctx.stroke();
        ctx.strokeStyle = hp ? '#fff' : th.text; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(bx - 5, by); ctx.lineTo(bx + 5, by); ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 5); ctx.stroke();
      }
      // pencil
      const he = this.hover?.node.key === n.key && this.hover.zone === 'edit';
      const px = x + n.w - 16; const py = yy + n.h - 14;
      ctx.strokeStyle = he ? th.accent : th.sub; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(px - 5, py + 5); ctx.lineTo(px + 4, py - 4); ctx.lineTo(px + 6, py - 2); ctx.lineTo(px - 3, py + 7); ctx.lineTo(px - 6, py + 7); ctx.closePath(); ctx.stroke();
    }
    if (n.moreUp) this.chevron(cx, yy - 11, 'up', this.hover?.node.key === n.key && this.hover.zone === 'up');
    if (n.moreDown) this.chevron(cx + 40, yy + n.h + 10, 'down', this.hover?.node.key === n.key && this.hover.zone === 'down');
  }

  private chevron(x: number, y: number, dir: 'up' | 'down', hov: boolean) {
    const ctx = this.ctx; const th = this.theme;
    this.rr(x - 16, y - 9, 32, 18, 9);
    ctx.fillStyle = hov ? th.accent : th.card; ctx.fill();
    ctx.strokeStyle = hov ? th.accent : th.cardBorder; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = hov ? '#fff' : th.sub; ctx.lineWidth = 1.6;
    ctx.beginPath();
    const s = dir === 'up' ? -1 : 1;
    ctx.moveTo(x - 5, y - 2 * s); ctx.lineTo(x, y + 3 * s); ctx.lineTo(x + 5, y - 2 * s);
    ctx.stroke();
  }

  /** Nearest node in a direction for keyboard navigation. */
  neighbor(pid: string, dir: 'left' | 'right' | 'up' | 'down'): LNode | undefined {
    const cur = this.layout.nodes.find((n) => n.pid === pid && !n.key.includes('#'));
    if (!cur) return undefined;
    let best: LNode | undefined; let bestD = Infinity;
    for (const n of this.layout.nodes) {
      if (n === cur || n.kind !== 'person') continue;
      const dx = n.x - cur.x; const dy = n.y - cur.y;
      let ok = false; let dist = 0;
      if (dir === 'left' || dir === 'right') { ok = Math.abs(dy) < 5 && (dir === 'left' ? dx < 0 : dx > 0); dist = Math.abs(dx); }
      else { ok = dir === 'up' ? dy < -5 : dy > 5; dist = Math.abs(dy) * 4 + Math.abs(dx); }
      if (ok && dist < bestD) { bestD = dist; best = n; }
    }
    return best;
  }

  /** Make sure node is visible; pan gently if outside the viewport. */
  ensureVisible(key: string) {
    const n = this.layout.nodes.find((x) => x.key === key);
    if (!n) return;
    const k = this.cam.k;
    const sx = this.cam.x + n.x * k; const sy = this.cam.y + n.y * k;
    const m = 80;
    if (sx < m || sx > this.w - m || sy < m || sy > this.h - m) this.centerOn(n.x, n.y, true);
  }
}

export const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
