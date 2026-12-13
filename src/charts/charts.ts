// Printable SVG charts: ancestors, descendants, hourglass, solar (radial descendants) and circular (ancestor wheel).
import type { Person, TreeData } from '../model/types';
import { birthEvent, byBirth, childrenOfFamily, deathEvent, parentsOf, unionsOf } from '../model/relations';
import { formatDate, yearOf } from '../model/dates';
import { displayName, initials } from '../model/settings';
import { tr, fmtDay } from '../i18n';

export type ChartType = 'ancestors' | 'descendants' | 'hourglass' | 'solar' | 'circular';
export type Facts = 'none' | 'years' | 'dates' | 'full';

export interface ChartOptions {
  type: ChartType;
  rootId: string;
  gens: number;
  title: string;
  subtitle?: string;
  facts: Facts;
  photos: boolean;
  orientation: 'vertical' | 'horizontal';
  palette: keyof typeof PALETTES;
  spouses: boolean;
}

export const PALETTES = {
  sauge: { name: tr('Sauge'), accent: '#2c7a63', m: '#3f7fc9', f: '#d65f86', u: '#8c938f', mBg: '#eef4fb', fBg: '#fcf0f4', uBg: '#f2f3f2', line: '#b9c0bb', text: '#1d211f', sub: '#6b726e', bg: '#ffffff', ring: ['#e7f2ee', '#d4e9e1', '#c0dfd3', '#acd5c6', '#98cab8'], branches: ['#dbeee6', '#e1eaf7', '#f7e4ea', '#f4ecd9'] },
  ocean: { name: tr('Océan'), accent: '#1f5f99', m: '#1f5f99', f: '#b54a7a', u: '#7b8794', mBg: '#e9f1f9', fBg: '#f8ecf2', uBg: '#eff2f5', line: '#b3c2d1', text: '#14212e', sub: '#5d6b79', bg: '#ffffff', ring: ['#e6eff8', '#d3e3f2', '#bfd6ec', '#abc9e6', '#97bce0'], branches: ['#dde9f6', '#e2f0ee', '#f3e3ec', '#ece8f6'] },
  terre: { name: tr('Terre'), accent: '#9a5b2e', m: '#6e7f3a', f: '#b0563b', u: '#8d8478', mBg: '#f3f4ea', fBg: '#f8ece7', uBg: '#f3f1ee', line: '#cdbfae', text: '#2a2119', sub: '#7a6b5c', bg: '#fffdf9', ring: ['#f6efe4', '#efe3d1', '#e7d6be', '#dfcaab', '#d7bd98'], branches: ['#eef0dc', '#f6e3da', '#f3ead6', '#e9e4dc'] },
  encre: { name: tr('Encre'), accent: '#222222', m: '#333333', f: '#333333', u: '#666666', mBg: '#f4f4f4', fBg: '#f4f4f4', uBg: '#f4f4f4', line: '#bdbdbd', text: '#111111', sub: '#666666', bg: '#ffffff', ring: ['#f5f5f5', '#ebebeb', '#e0e0e0', '#d6d6d6', '#cccccc'], branches: ['#f2f2f2', '#e8e8e8', '#f2f2f2', '#e8e8e8'] },
};
type Pal = (typeof PALETTES)[keyof typeof PALETTES];

const FONT = "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function factLines(p: Person, facts: Facts): string[] {
  if (facts === 'none') return [];
  const b = birthEvent(p); const d = deathEvent(p);
  if (facts === 'years') {
    const by = yearOf(b?.date); const dy = yearOf(d?.date);
    if (!by && !dy) return [];
    return [p.deceased || dy ? `${by || '?'} – ${dy || '?'}` : by];
  }
  const out: string[] = [];
  const fmt = (e?: { date?: string; place?: string }, sym = '') => {
    if (!e) return '';
    const parts = [formatDate(e.date)];
    if (facts === 'full' && e.place) parts.push(e.place.split(',')[0]);
    const t = parts.filter(Boolean).join(', ');
    return t ? sym + ' ' + t : '';
  };
  const bl = fmt(b, '✱'); const dl = fmt(d, '✝');
  if (bl) out.push(bl);
  if (dl) out.push(dl);
  return out;
}

/** Rough text width estimate (no DOM available in exports). */
function tw(s: string, size: number, bold = false) {
  let w = 0;
  for (const ch of s) w += /[mwMW@]/.test(ch) ? 0.85 : /[il.,'’!|]/.test(ch) ? 0.3 : /[A-Z]/.test(ch) ? 0.68 : 0.54;
  return w * size * (bold ? 1.06 : 1);
}
function fit(s: string, max: number, size: number, bold = false) {
  if (tw(s, size, bold) <= max) return s;
  let t = s;
  while (t.length > 1 && tw(t + '…', size, bold) > max) t = t.slice(0, -1);
  return t + '…';
}
function wrap2(s: string, max: number, size: number): string[] {
  if (tw(s, size, true) <= max) return [s];
  const words = s.split(' ');
  let a = '';
  for (let i = 0; i < words.length; i++) {
    const t = a ? a + ' ' + words[i] : words[i];
    if (tw(t, size, true) > max && a) return [a, fit(words.slice(i).join(' '), max, size, true)];
    a = t;
  }
  return [fit(a, max, size, true)];
}

// ---------------- generic tidy tree ----------------
interface TNode { id: string; persons: Person[]; children: TNode[]; breadth: number; depth: number; pos?: number }

function tidy(root: TNode, gap: number) {
  // returns contour per depth level: [min, max] relative to root pos 0
  const rec = (n: TNode): Map<number, [number, number]> => {
    const half = n.breadth / 2;
    if (!n.children.length) { n.pos = 0; return new Map([[n.depth, [-half, half]]]); }
    const conts: Map<number, [number, number]>[] = [];
    const offs: number[] = [];
    let acc: Map<number, [number, number]> | null = null;
    for (const c of n.children) {
      const ct = rec(c);
      let off = 0;
      if (acc) {
        off = -Infinity;
        for (const [d, [, r]] of acc) { const o = ct.get(d); if (o) off = Math.max(off, r + gap - o[0]); }
        if (!Number.isFinite(off)) off = 0;
      }
      shiftT(c, off);
      offs.push(off);
      const sh = new Map<number, [number, number]>();
      for (const [d, [l, r]] of ct) sh.set(d, [l + off, r + off]);
      conts.push(sh);
      if (!acc) acc = sh; else for (const [d, [l, r]] of sh) { const a = acc.get(d); acc.set(d, a ? [Math.min(a[0], l), Math.max(a[1], r)] : [l, r]); }
    }
    const center = (offs[0] + offs[offs.length - 1]) / 2;
    for (const c of n.children) shiftT(c, -center);
    const res = new Map<number, [number, number]>();
    for (const [d, [l, r]] of acc!) res.set(d, [l - center, r - center]);
    n.pos = 0;
    const own = res.get(n.depth);
    res.set(n.depth, own ? [Math.min(own[0], -half), Math.max(own[1], half)] : [-half, half]);
    return res;
  };
  const shiftT = (n: TNode, d: number) => { n.pos = (n.pos ?? 0) + d; for (const c of n.children) shiftT(c, d); };
  // shiftT applied after child layout: positions are relative and accumulate
  rec(root);
}

function allNodes(n: TNode, out: TNode[] = []) { out.push(n); for (const c of n.children) allNodes(c, out); return out; }

// ---------------- box drawing ----------------
interface BoxStyle { w: number; h: number; pal: Pal; o: ChartOptions }

function personBlock(p: Person, x: number, y: number, w: number, st: BoxStyle, opts: { main?: boolean; compact?: boolean } = {}): string {
  const { pal, o } = st;
  const c = p.sex === 'M' ? pal.m : p.sex === 'F' ? pal.f : pal.u;
  const bg = p.sex === 'M' ? pal.mBg : p.sex === 'F' ? pal.fBg : pal.uBg;
  const lines = factLines(p, o.facts);
  const av = o.photos ? 30 : 0;
  const tx = x + (av ? av + 16 : 12);
  const maxW = w - (av ? av + 24 : 22);
  let s = '';
  if (av) {
    s += `<circle cx="${x + 10 + av / 2}" cy="${y}" r="${av / 2}" fill="${bg}" stroke="${c}" stroke-width="1"/>`;
    s += `<text x="${x + 10 + av / 2}" y="${y + 4}" font-size="11" font-weight="600" fill="${c}" text-anchor="middle">${esc(initials(p))}</text>`;
  }
  const name = wrap2(displayName(p), maxW, 12.5);
  const total = name.length * 15 + lines.length * 13;
  let ty = y - total / 2 + 11;
  for (const n of name) { s += `<text x="${tx}" y="${ty}" font-size="12.5" font-weight="${opts.main ? 700 : 600}" fill="${pal.text}">${esc(n)}</text>`; ty += 15; }
  for (const l of lines) { s += `<text x="${tx}" y="${ty}" font-size="10.5" fill="${pal.sub}">${esc(fit(l, maxW, 10.5))}</text>`; ty += 13; }
  return s;
}

function boxHeight(n: TNode, o: ChartOptions) {
  const per = 24 + (o.facts === 'none' ? 0 : o.facts === 'years' ? 13 : 26);
  return Math.max(52, n.persons.length * per + 14);
}

function drawBox(n: TNode, cx: number, cy: number, w: number, h: number, st: BoxStyle, main: boolean): string {
  const { pal } = st;
  const x = cx - w / 2; const y = cy - h / 2;
  const p0 = n.persons[0];
  const c = p0.sex === 'M' ? pal.m : p0.sex === 'F' ? pal.f : pal.u;
  let s = `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${pal.bg}" stroke="${main ? pal.accent : pal.line}" stroke-width="${main ? 2 : 1}"/>`;
  s += `<rect x="${x}" y="${y + 8}" width="3" height="${h - 16}" rx="1.5" fill="${c}"/>`;
  const per = h / n.persons.length;
  n.persons.forEach((p, i) => {
    const py = y + per * i + per / 2;
    if (i > 0) s += `<line x1="${x + 12}" x2="${x + w - 12}" y1="${y + per * i}" y2="${y + per * i}" stroke="${pal.line}" stroke-dasharray="2 3"/>`;
    s += personBlock(p, x, py, w, st, { main: main && i === 0 });
  });
  return s + '</g>';
}

// ---------------- tree builders ----------------
function ancestorTree(d: TreeData, p: Person, gens: number, depth = 0, seen = new Set<string>()): TNode {
  const n: TNode = { id: p.id + ':' + depth, persons: [p], children: [], breadth: 0, depth };
  if (depth >= gens - 1 || seen.has(p.id)) return n;
  const s2 = new Set(seen); s2.add(p.id);
  const { father, mother } = parentsOf(d, p);
  if (father) n.children.push(ancestorTree(d, father, gens, depth + 1, s2));
  if (mother) n.children.push(ancestorTree(d, mother, gens, depth + 1, s2));
  return n;
}

function descendantTree(d: TreeData, p: Person, gens: number, spouses: boolean, depth = 0, seen = new Set<string>()): TNode {
  const unions = unionsOf(d, p);
  const persons = [p, ...(spouses ? unions.map((u) => u.spouse).filter((x): x is Person => !!x) : [])];
  const n: TNode = { id: p.id + ':' + depth, persons, children: [], breadth: 0, depth };
  if (depth >= gens - 1 || seen.has(p.id)) return n;
  const s2 = new Set(seen); s2.add(p.id);
  for (const u of unions) for (const c of childrenOfFamily(d, u.fam).sort(byBirth)) n.children.push(descendantTree(d, c, gens, spouses, depth + 1, s2));
  return n;
}

function frame(content: string, w: number, h: number, o: ChartOptions, pal: Pal, pad = 50): string {
  const titleH = o.title ? 70 : 20;
  const W = Math.ceil(w + pad * 2); const H = Math.ceil(h + pad * 2 + titleH + 30);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">`;
  s += `<rect width="${W}" height="${H}" fill="${pal.bg}"/>`;
  if (o.title) {
    s += `<text x="${W / 2}" y="${pad + 14}" font-size="28" font-weight="700" fill="${pal.text}" text-anchor="middle" letter-spacing="-0.5">${esc(o.title)}</text>`;
    if (o.subtitle) s += `<text x="${W / 2}" y="${pad + 40}" font-size="13" fill="${pal.sub}" text-anchor="middle">${esc(o.subtitle)}</text>`;
    s += `<line x1="${W / 2 - 30}" x2="${W / 2 + 30}" y1="${pad + 54}" y2="${pad + 54}" stroke="${pal.accent}" stroke-width="2" stroke-linecap="round"/>`;
  }
  s += `<g transform="translate(${pad},${pad + titleH})">${content}</g>`;
  s += `<text x="${W - pad}" y="${H - 18}" font-size="10" fill="${pal.sub}" text-anchor="end">Rootlet · ${fmtDay(Date.now())}</text>`;
  return s + '</svg>';
}

function treeChart(nodes: TNode[], roots: { node: TNode; dir: 1 | -1 }[], o: ChartOptions, pal: Pal): string {
  const horiz = o.orientation === 'horizontal';
  const W = 200;
  const levelGap = horiz ? W + 70 : 0;
  // sizes
  for (const n of nodes) {
    const h = boxHeight(n, o);
    n.breadth = horiz ? h : W;
  }
  const maxH = Math.max(...nodes.map((n) => boxHeight(n, o)));
  const vGap = maxH + 50;
  for (const r of roots) tidy(r.node, horiz ? 14 : 22);
  // positions
  type P = { n: TNode; x: number; y: number; w: number; h: number };
  const placed: P[] = [];
  const edges: string[] = [];
  const st: BoxStyle = { w: W, h: 0, pal, o };
  const walk = (n: TNode, dir: 1 | -1, parent?: P) => {
    const along = (n.depth) * (horiz ? levelGap : vGap) * dir;
    const h = boxHeight(n, o);
    const x = horiz ? along : n.pos!;
    const y = horiz ? n.pos! : along;
    const me: P = { n, x, y, w: W, h };
    placed.push(me);
    if (parent) {
      if (horiz) {
        const x0 = parent.x + (dir * W) / 2; const x1 = x - (dir * W) / 2; const xm = (x0 + x1) / 2;
        edges.push(`M${x0} ${parent.y}H${xm}V${y}H${x1}`);
      } else {
        const y0 = parent.y + (dir * parent.h) / 2; const y1 = y - (dir * h) / 2; const ym = y0 + (dir * (vGap - (parent.h + h) / 2)) / 2;
        edges.push(`M${parent.x} ${y0}V${ym}H${x}V${y1}`);
      }
    }
    for (const c of n.children) walk(c, dir, me);
  };
  for (const r of roots) walk(r.node, r.dir);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of placed) { minX = Math.min(minX, p.x - p.w / 2); maxX = Math.max(maxX, p.x + p.w / 2); minY = Math.min(minY, p.y - p.h / 2); maxY = Math.max(maxY, p.y + p.h / 2); }
  let s = `<g transform="translate(${-minX},${-minY})">`;
  s += `<path d="${edges.join('')}" fill="none" stroke="${pal.line}" stroke-width="1.3" stroke-linejoin="round"/>`;
  const seen = new Set<string>();
  for (const p of placed) {
    if (seen.has(p.n.id) && p.n.depth === 0) continue;
    seen.add(p.n.id);
    s += drawBox(p.n, p.x, p.y, p.w, p.h, st, p.n.depth === 0);
  }
  s += '</g>';
  return frame(s, maxX - minX, maxY - minY, o, pal);
}

export function buildChart(d: TreeData, o: ChartOptions): string {
  const pal = PALETTES[o.palette] ?? PALETTES.sauge;
  const root = d.persons.get(o.rootId);
  if (!root) return frame('', 400, 200, o, pal);
  if (o.type === 'ancestors') {
    const t = ancestorTree(d, root, o.gens);
    return treeChart(allNodes(t), [{ node: t, dir: -1 }], o, pal);
  }
  if (o.type === 'descendants') {
    const t = descendantTree(d, root, o.gens, o.spouses);
    return treeChart(allNodes(t), [{ node: t, dir: 1 }], o, pal);
  }
  if (o.type === 'hourglass') {
    const up = ancestorTree(d, root, Math.max(2, Math.ceil(o.gens / 2) + 1));
    const down = descendantTree(d, root, Math.max(2, Math.ceil(o.gens / 2) + 1), o.spouses);
    // both trees share the root box: give the root the larger of the two boxes
    up.persons = down.persons;
    return treeChart([...allNodes(up), ...allNodes(down)], [{ node: up, dir: -1 }, { node: down, dir: 1 }], o, pal);
  }
  if (o.type === 'solar') return solarChart(d, root, o, pal);
  return circularChart(d, root, o, pal);
}

// ---------------- solar: descendants on concentric rings ----------------
function solarChart(d: TreeData, root: Person, o: ChartOptions, pal: Pal): string {
  interface S { p: Person; g: number; kids: S[]; leaves: number; a0?: number; a1?: number }
  const build = (p: Person, g: number, seen: Set<string>): S => {
    const n: S = { p, g, kids: [], leaves: 1 };
    if (g < o.gens - 1 && !seen.has(p.id)) {
      const s2 = new Set(seen); s2.add(p.id);
      for (const u of unionsOf(d, p)) for (const c of childrenOfFamily(d, u.fam).sort(byBirth)) n.kids.push(build(c, g + 1, s2));
      if (n.kids.length) n.leaves = n.kids.reduce((a, k) => a + k.leaves, 0);
    }
    return n;
  };
  const t = build(root, 0, new Set());
  const ring = 150;
  const assign = (n: S, a0: number, a1: number) => {
    n.a0 = a0; n.a1 = a1;
    let a = a0;
    for (const k of n.kids) { const span = ((a1 - a0) * k.leaves) / n.leaves; assign(k, a, a + span); a += span; }
  };
  assign(t, -Math.PI / 2, Math.PI * 1.5);
  const all: S[] = [];
  const walk = (n: S) => { all.push(n); n.kids.forEach(walk); };
  walk(t);
  const maxG = Math.max(...all.map((n) => n.g));
  const R = ring * (maxG + 1) + 40;
  let s = `<g transform="translate(${R},${R})">`;
  for (let g = maxG; g >= 1; g--) s += `<circle r="${ring * (g + 0.5)}" fill="${g % 2 ? pal.ring[0] : pal.bg}" opacity="0.7"/>`;
  s += `<circle r="${ring * 0.5}" fill="${pal.bg}"/>`;
  for (let g = 1; g <= maxG; g++) s += `<circle r="${ring * g}" fill="none" stroke="${pal.line}" stroke-width="0.6" stroke-dasharray="2 4"/>`;
  // links
  let path = '';
  const pos = (n: S) => { const a = (n.a0! + n.a1!) / 2; const r = n.g * ring; return [Math.cos(a) * r, Math.sin(a) * r]; };
  for (const n of all) for (const k of n.kids) {
    const [x0, y0] = pos(n); const [x1, y1] = pos(k);
    const rm = (n.g + 0.5) * ring; const am = (k.a0! + k.a1!) / 2;
    path += `M${x0} ${y0}Q${Math.cos(am) * rm} ${Math.sin(am) * rm} ${x1} ${y1}`;
  }
  s += `<path d="${path}" fill="none" stroke="${pal.line}" stroke-width="1.1"/>`;
  for (const n of all) {
    const [x, y] = pos(n);
    const c = n.p.sex === 'M' ? pal.m : n.p.sex === 'F' ? pal.f : pal.u;
    const bg = n.p.sex === 'M' ? pal.mBg : n.p.sex === 'F' ? pal.fBg : pal.uBg;
    const rr = n.g === 0 ? 46 : Math.max(9, 20 - n.g * 2);
    s += `<circle cx="${x}" cy="${y}" r="${rr}" fill="${bg}" stroke="${c}" stroke-width="${n.g === 0 ? 2.5 : 1.2}"/>`;
    if (n.g === 0) {
      const lines = wrap2(displayName(n.p), 84, 13);
      let ty = y - (lines.length - 1) * 8 + 4;
      for (const l of lines) { s += `<text x="${x}" y="${ty}" font-size="13" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(l)}</text>`; ty += 16; }
      continue;
    }
    if (rr >= 12) s += `<text x="${x}" y="${y + 3.5}" font-size="${rr * 0.7}" font-weight="600" fill="${c}" text-anchor="middle">${esc(initials(n.p))}</text>`;
    const a = (n.a0! + n.a1!) / 2;
    const deg = (a * 180) / Math.PI;
    const flip = Math.cos(a) < 0;
    const lx = x + Math.cos(a) * (rr + 5); const ly = y + Math.sin(a) * (rr + 5);
    const span = (n.a1! - n.a0!) * n.g * ring;
    const fs = Math.max(6, Math.min(11, span * 0.42));
    const maxLen = ring * 0.62;
    const name = fit(displayName(n.p), maxLen, fs, true);
    const facts = factLines(n.p, o.facts === 'full' ? 'dates' : o.facts)[0];
    s += `<g transform="translate(${lx},${ly}) rotate(${flip ? deg + 180 : deg})">`;
    s += `<text x="0" y="${facts ? -1 : 3}" font-size="${fs}" font-weight="600" fill="${pal.text}" text-anchor="${flip ? 'end' : 'start'}">${esc(name)}</text>`;
    if (facts && fs >= 7) s += `<text x="0" y="${fs + 1}" font-size="${fs - 1.5}" fill="${pal.sub}" text-anchor="${flip ? 'end' : 'start'}">${esc(fit(facts, maxLen, fs - 1.5))}</text>`;
    s += '</g>';
  }
  s += '</g>';
  return frame(s, R * 2, R * 2, o, pal);
}

// ---------------- circular: ancestor wheel (360°) ----------------
function circularChart(d: TreeData, root: Person, o: ChartOptions, pal: Pal): string {
  const gens = Math.min(o.gens, 10);
  const R0 = 70;
  const widths = [0, 80, 80, 84, 90, 100, 110, 120, 125, 130, 130];
  const radii = [0, R0];
  for (let g = 1; g < gens; g++) radii.push(radii[g] + widths[Math.min(g, 10)]);
  const R = radii[radii.length - 1];
  let s = `<g transform="translate(${R + 10},${R + 10})">`;
  let defs = '';
  let level: (Person | undefined)[] = [root];
  const hues = pal.branches;
  for (let g = 1; g < gens; g++) {
    const n = 1 << g;
    const next: (Person | undefined)[] = [];
    for (let i = 0; i < n; i++) {
      const child = level[i >> 1];
      const par = child ? parentsOf(d, child) : {};
      const p = i % 2 === 0 ? par.father : par.mother;
      next.push(p);
      const a0 = -Math.PI / 2 + (2 * Math.PI * i) / n; const a1 = -Math.PI / 2 + (2 * Math.PI * (i + 1)) / n;
      const r0 = radii[g]; const r1 = radii[g + 1];
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const pt = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
      const d0 = `M${pt(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${pt(r0, a0)}Z`;
      const branch = g === 1 ? i * 2 : i >> (g - 2);
      const fill = p ? hues[branch % 4] : pal.bg;
      s += `<path d="${d0}" fill="${fill}" stroke="${pal.bg}" stroke-width="1.5"/>`;
      if (!p) { s += `<path d="${d0}" fill="none" stroke="${pal.line}" stroke-width="0.6" stroke-dasharray="2 3"/>`; continue; }
      const mid = (a0 + a1) / 2; const rm = (r0 + r1) / 2;
      const arcLen = (a1 - a0) * rm; const depth = r1 - r0;
      const name = displayName(p);
      const facts = factLines(p, o.facts === 'full' ? 'dates' : o.facts);
      if (arcLen > depth * 1.05) {
        // tangential text on arc path
        const id = `c${g}_${i}`;
        const lower = Math.sin(mid) > 0.1;
        const fs = Math.min(13, depth / 4);
        const lines = wrap2(name, arcLen - 14, fs);
        const all = [...lines.map((l) => ({ t: l, b: true })), ...facts.slice(0, 1).map((t) => ({ t, b: false }))];
        all.forEach((ln, k) => {
          const off = (k - (all.length - 1) / 2) * (fs + 3);
          const rr = lower ? rm - off - fs / 3 : rm - off - fs / 3 + 0;
          const r2 = lower ? rr + fs * 0.66 : rr;
          defs += `<path id="${id}_${k}" d="${lower ? `M${pt(r2, a1)}A${r2} ${r2} 0 0 0 ${pt(r2, a0)}` : `M${pt(r2, a0)}A${r2} ${r2} 0 0 1 ${pt(r2, a1)}`}"/>`;
          s += `<text font-size="${ln.b ? fs : fs - 2}" font-weight="${ln.b ? 600 : 400}" fill="${ln.b ? pal.text : pal.sub}"><textPath href="#${id}_${k}" startOffset="50%" text-anchor="middle">${esc(fit(ln.t, arcLen - 14, fs))}</textPath></text>`;
        });
      } else {
        const fs = Math.max(5, Math.min(11, arcLen / (facts.length ? 2.6 : 1.7)));
        if (fs < 5.2) continue;
        let deg = (mid * 180) / Math.PI;
        const flip = Math.cos(mid) < 0;
        if (flip) deg += 180;
        const x = Math.cos(mid) * rm; const y = Math.sin(mid) * rm;
        s += `<g transform="translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${deg.toFixed(2)})">`;
        s += `<text y="${facts.length ? -fs * 0.25 : fs * 0.35}" font-size="${fs}" font-weight="600" fill="${pal.text}" text-anchor="middle">${esc(fit(name, depth - 12, fs, true))}</text>`;
        if (facts.length) s += `<text y="${fs * 0.95}" font-size="${fs - 1}" fill="${pal.sub}" text-anchor="middle">${esc(fit(facts[0], depth - 12, fs - 1))}</text>`;
        s += '</g>';
      }
    }
    level = next;
    if (!next.some(Boolean)) break;
  }
  s += `<circle r="${R0 - 3}" fill="${pal.bg}" stroke="${pal.accent}" stroke-width="2.5"/>`;
  const lines = wrap2(displayName(root), (R0 - 10) * 2 - 10, 14);
  const yrs = factLines(root, 'years')[0];
  let ty = -((lines.length - 1) * 17 + (yrs ? 15 : 0)) / 2 + 5;
  for (const l of lines) { s += `<text y="${ty}" font-size="14" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(l)}</text>`; ty += 17; }
  if (yrs) s += `<text y="${ty}" font-size="11" fill="${pal.sub}" text-anchor="middle">${esc(yrs)}</text>`;
  s += '</g>';
  return frame(`<defs>${defs}</defs>` + s, R * 2 + 20, R * 2 + 20, o, pal);
}
