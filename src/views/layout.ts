// Tree layouts (family / hourglass view, pedigree, descendants) using contour packing.
// Coordinates: x grows right, y grows down. Rows: 0 = root row, positive = ancestors (above).
import type { Person, TreeData } from '../model/types';
import { byBirth, childrenOfFamily, parentFamily, unionsOf } from '../model/relations';

export const CW = 196; // card width
export const CH = 66; // card height
export const GAP = 22; // gap between cards inside a group
export const COUPLE = 14; // gap between partners
export const SEP = 36; // gap between subtrees
export const ROWH = CH + 92; // vertical distance between generations

export interface LNode {
  key: string;
  pid?: string;
  kind: 'person' | 'add';
  role?: 'father' | 'mother';
  forId?: string;
  x: number; // center
  y: number; // center
  w: number;
  h: number;
  moreUp?: boolean;
  moreDown?: boolean;
  root?: boolean;
  /** generation relative to root (positive = ancestors) */
  gen: number;
}

export interface LEdge { pts: number[]; kind: 'couple' | 'child' | 'dashed' }

export interface Layout {
  nodes: LNode[];
  edges: LEdge[];
  minX: number; maxX: number; minY: number; maxY: number;
  rootKey?: string;
}

/** Subtree in local coordinates, with per-row horizontal contour. */
interface Sub {
  nodes: LNode[];
  edges: LEdge[];
  contour: Map<number, [number, number]>;
}

function emptySub(): Sub { return { nodes: [], edges: [], contour: new Map() }; }

function shiftSub(s: Sub, dx: number, drow = 0): Sub {
  if (!dx && !drow) return s;
  const dy = -drow * ROWH;
  for (const n of s.nodes) { n.x += dx; n.y += dy; n.gen += drow; }
  for (const e of s.edges) for (let i = 0; i < e.pts.length; i += 2) { e.pts[i] += dx; e.pts[i + 1] += dy; }
  const c = new Map<number, [number, number]>();
  for (const [r, [l, rr]] of s.contour) c.set(r + drow, [l + dx, rr + dx]);
  s.contour = c;
  return s;
}

function mergeInto(a: Sub, b: Sub) {
  for (const n of b.nodes) a.nodes.push(n);
  for (const e of b.edges) a.edges.push(e);
  for (const [r, [l, rr]] of b.contour) {
    const cur = a.contour.get(r);
    a.contour.set(r, cur ? [Math.min(cur[0], l), Math.max(cur[1], rr)] : [l, rr]);
  }
}

function extend(s: Sub, row: number, l: number, r: number) {
  const cur = s.contour.get(row);
  s.contour.set(row, cur ? [Math.min(cur[0], l), Math.max(cur[1], r)] : [l, r]);
}

/** Minimal offset so that `b` placed at offset is right of `a` (all shared rows). */
function minOffset(a: Map<number, [number, number]>, b: Map<number, [number, number]>, sep: number): number {
  let off = -Infinity;
  for (const [r, [, ar]] of a) {
    const bb = b.get(r);
    if (bb) off = Math.max(off, ar + sep - bb[0]);
  }
  return off;
}

class Ctx {
  seen = new Map<string, number>();
  constructor(public d: TreeData, public opts: LayoutOptions) {}
  key(pid: string) {
    const n = this.seen.get(pid) ?? 0;
    this.seen.set(pid, n + 1);
    return n ? `${pid}#${n}` : pid;
  }
  person(pid?: string) { return pid ? this.d.persons.get(pid) : undefined; }
}

export interface LayoutOptions {
  up: number; // generations up (Infinity = all)
  down: number;
  siblings: boolean;
  /** show siblings of ancestors up to this generation (1 = parents' siblings, Infinity = all) */
  ancestorSiblings: number;
  collateral: number; // descendant depth for the root's siblings (nephews, nieces…)
  cousins: number; // descendant depth for the parents' siblings (cousins)
  placeholders: boolean;
}

function personNode(ctx: Ctx, p: Person, x: number, row: number): LNode {
  return { key: ctx.key(p.id), pid: p.id, kind: 'person', x, y: -row * ROWH, w: CW, h: CH, gen: row };
}

function addNode(ctx: Ctx, role: 'father' | 'mother', forId: string, x: number, row: number): LNode {
  return { key: `add:${role}:${forId}:${ctx.seen.size}`, kind: 'add', role, forId, x, y: -row * ROWH, w: CW, h: CH, gen: row };
}

/** Descendant subtree of p (p at x=0 row 0, descendants at negative rows). */
function layoutDown(ctx: Ctx, p: Person, depth: number, withSpouses = true): Sub {
  const s = emptySub();
  const unions = withSpouses ? unionsOf(ctx.d, p) : [];
  const self = personNode(ctx, p, 0, 0);
  s.nodes.push(self);
  // Partners to the right of p (or left for a woman with a single male partner, like paper charts).
  const partnerX: number[] = [];
  const leftSide = p.sex === 'F' && unions.length === 1 && unions[0].spouse?.sex === 'M';
  let k = 0;
  for (const u of unions) {
    if (!u.spouse) { partnerX.push(NaN); continue; }
    k++;
    const x = leftSide ? -k * (CW + COUPLE) : k * (CW + COUPLE);
    const sn = personNode(ctx, u.spouse, x, 0);
    s.nodes.push(sn);
    partnerX.push(x);
    const midY = 0;
    const a = Math.min(0, x) + CW / 2; const b = Math.max(0, x) - CW / 2;
    s.edges.push({ pts: [a, midY, b, midY], kind: 'couple' });
  }
  const xs = s.nodes.map((n) => n.x);
  extend(s, 0, Math.min(...xs) - CW / 2, Math.max(...xs) + CW / 2);
  const allKids = unions.some((u) => u.fam.children.length);
  if (depth <= 0) {
    if (allKids) self.moreDown = true;
    return s;
  }
  // Children of each union, packed left to right.
  const kidSubs: { sub: Sub; union: number }[] = [];
  unions.forEach((u, i) => {
    const kids = childrenOfFamily(ctx.d, u.fam).sort(byBirth);
    for (const kid of kids) kidSubs.push({ sub: shiftSub(layoutDown(ctx, kid, depth - 1), 0, -1), union: i });
  });
  if (!kidSubs.length) return s;
  const placed = emptySub();
  const offsets: number[] = [];
  for (const ks of kidSubs) {
    const off = placed.nodes.length ? minOffset(placed.contour, ks.sub.contour, SEP) : 0;
    const o = Number.isFinite(off) ? off : 0;
    shiftSub(ks.sub, o);
    offsets.push(o);
    mergeInto(placed, ks.sub);
  }
  // Center children under the couple block.
  const blockCenter = (Math.min(...xs) + Math.max(...xs)) / 2;
  const first = offsets[0]; const last = offsets[offsets.length - 1];
  const dx = blockCenter - (first + last) / 2;
  shiftSub(placed, dx);
  mergeInto(s, placed);
  // Edges: one bus per union, halfway between the rows.
  unions.forEach((_u, i) => {
    const kids = kidSubs.map((ks, j) => ({ ks, x: offsets[j] + dx })).filter((o) => o.ks.union === i);
    if (!kids.length) return;
    const jx = Number.isNaN(partnerX[i]) ? 0 : partnerX[i] / 2;
    const busYY = ROWH / 2;
    const from = Number.isNaN(partnerX[i]) ? CH / 2 : 0;
    const minK = Math.min(...kids.map((k) => k.x)); const maxK = Math.max(...kids.map((k) => k.x));
    s.edges.push({ pts: [jx, from, jx, busYY], kind: 'child' });
    s.edges.push({ pts: [Math.min(minK, jx), busYY, Math.max(maxK, jx), busYY], kind: 'child' });
    for (const k of kids) s.edges.push({ pts: [k.x, busYY, k.x, ROWH - CH / 2], kind: 'child' });
  });
  return s;
}

/**
 * Ancestor-side layout for chain person c (c at x=0, row 0): c's sibling group on row 0 with
 * collateral descendants, and recursively the parents' groups above.
 * side: where c sits inside its sibling group ('left' => c rightmost, i.e. father side).
 */
function layoutUp(ctx: Ctx, c: Person, side: 'left' | 'right' | 'root', up: number, level = 0): Sub {
  const d = ctx.d;
  const s = emptySub();
  const pfam = parentFamily(d, c);
  const showSibs = side === 'root' ? ctx.opts.siblings : level <= ctx.opts.ancestorSiblings;
  let members: Person[] = [c];
  if (pfam && showSibs) {
    const kids = childrenOfFamily(d, pfam).sort(byBirth);
    const others = kids.filter((k) => k.id !== c.id);
    if (side === 'left') members = [...others, c];
    else if (side === 'right') members = [c, ...others];
    else members = kids.includes(c) ? kids : [...kids, c];
  }
  // Build the group row
  const blocks: Sub[] = [];
  let cIndex = 0;
  members.forEach((m, i) => {
    let b: Sub;
    if (m.id === c.id) {
      cIndex = i;
      b = side === 'root' ? layoutDown(ctx, c, ctx.opts.down) : (() => { const x = emptySub(); x.nodes.push(personNode(ctx, c, 0, 0)); extend(x, 0, -CW / 2, CW / 2); return x; })();
    } else if (level <= 1) {
      b = layoutDown(ctx, m, level === 0 ? ctx.opts.collateral : ctx.opts.cousins);
    } else {
      // distant collaterals: the sibling alone keeps the chart readable
      b = layoutDown(ctx, m, 0, false);
    }
    blocks.push(b);
  });
  const offs: number[] = [];
  const placed = emptySub();
  for (const b of blocks) {
    const off = placed.nodes.length ? minOffset(placed.contour, b.contour, GAP) : 0;
    const o = Number.isFinite(off) ? off : 0;
    shiftSub(b, o);
    offs.push(o);
    mergeInto(placed, b);
  }
  shiftSub(placed, -offs[cIndex]);
  const memberX = offs.map((o) => o - offs[cIndex]);
  mergeInto(s, placed);
  const cNode = s.nodes.find((n) => n.pid === c.id && n.gen === 0)!;

  const fam = pfam;
  const father = ctx.person(fam?.husb); const mother = ctx.person(fam?.wife);
  if (up <= 0) {
    if (father || mother) cNode.moreUp = true;
    return s;
  }
  const J0 = (Math.min(...memberX) + Math.max(...memberX)) / 2;
  const subF = father ? shiftSub(layoutUp(ctx, father, 'left', up - 1, level + 1), 0, 1)
    : ctx.opts.placeholders ? phSub(ctx, 'father', c.id) : null;
  const subM = mother ? shiftSub(layoutUp(ctx, mother, 'right', up - 1, level + 1), 0, 1)
    : ctx.opts.placeholders ? phSub(ctx, 'mother', c.id) : null;
  if (!subF && !subM) return s;
  const G = s.contour;
  let xF = 0; let xM = 0;
  // Each lineage grows outward (father's side to the left, mother's to the right) so that
  // couples stay side by side, like on a paper chart.
  const LIM = CW / 2 + (COUPLE - SEP) / 2;
  if (subF && subM) {
    let dmin = CW + COUPLE;
    for (const [r, [, fr]] of subF.contour) { const m = subM.contour.get(r); if (m) dmin = Math.max(dmin, fr - m[0] + (r === 1 ? COUPLE : SEP)); }
    let J = J0;
    if (side === 'root') {
      for (const [r, [, fr]] of subF.contour) { const g = G.get(r); if (g) dmin = Math.max(dmin, 2 * (J + fr + SEP - g[0])); }
      for (const [r, [ml]] of subM.contour) { const g = G.get(r); if (g) dmin = Math.max(dmin, 2 * (g[1] - J - ml + SEP)); }
    } else {
      for (const [r, [l, rr]] of subF.contour) {
        if (r < 1) continue;
        const m = subM.contour.get(r);
        const right = m ? Math.max(rr - dmin / 2, m[1] + dmin / 2) : rr - dmin / 2;
        const left = m ? Math.min(l - dmin / 2, m[0] + dmin / 2) : l - dmin / 2;
        if (side === 'left') J = Math.min(J, LIM - right); else J = Math.max(J, -LIM - left);
      }
      for (const [r, [l, rr]] of subM.contour) {
        if (r < 1 || subF.contour.has(r)) continue;
        if (side === 'left') J = Math.min(J, LIM - (rr + dmin / 2)); else J = Math.max(J, -LIM - (l + dmin / 2));
      }
    }
    xF = J - dmin / 2; xM = J + dmin / 2;
    shiftSub(subF, xF); shiftSub(subM, xM);
    mergeInto(s, subF); mergeInto(s, subM);
    s.edges.push({ pts: [xF + CW / 2, -ROWH, xM - CW / 2, -ROWH], kind: father && mother ? 'couple' : 'dashed' });
  } else {
    const sub = (subF ?? subM)!;
    const isF = !!subF;
    let x = J0;
    for (const [r, [l, rr]] of sub.contour) {
      const g = G.get(r);
      if (g) { if (isF) x = Math.min(x, g[0] - SEP - rr); else x = Math.max(x, g[1] + SEP - l); }
      if (r >= 1 && side === 'left') x = Math.min(x, LIM - rr);
      if (r >= 1 && side === 'right') x = Math.max(x, -LIM - l);
    }
    shiftSub(sub, x);
    mergeInto(s, sub);
    xF = xM = x;
  }
  // Parent junction -> children bus
  const jx = (xF + xM) / 2;
  const busY = -ROWH / 2;
  const fromY = subF && subM ? -ROWH : -ROWH + CH / 2;
  const kidsX = memberX;
  const style: LEdge['kind'] = father || mother ? 'child' : 'dashed';
  s.edges.push({ pts: [jx, fromY, jx, busY], kind: style });
  s.edges.push({ pts: [Math.min(jx, ...kidsX), busY, Math.max(jx, ...kidsX), busY], kind: style });
  for (const kx of kidsX) s.edges.push({ pts: [kx, busY, kx, -CH / 2], kind: style });
  return s;
}

function phSub(ctx: Ctx, role: 'father' | 'mother', forId: string): Sub {
  const s = emptySub();
  s.nodes.push(addNode(ctx, role, forId, 0, 1));
  extend(s, 1, -CW / 2, CW / 2);
  return s;
}

function finish(s: Sub, rootKey?: string): Layout {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const n of s.nodes) {
    minX = Math.min(minX, n.x - n.w / 2); maxX = Math.max(maxX, n.x + n.w / 2);
    minY = Math.min(minY, n.y - n.h / 2); maxY = Math.max(maxY, n.y + n.h / 2);
  }
  if (!s.nodes.length) { minX = maxX = minY = maxY = 0; }
  return { nodes: s.nodes, edges: s.edges, minX, maxX, minY, maxY, rootKey };
}

export function familyLayout(d: TreeData, rootId: string, opts: LayoutOptions): Layout {
  const root = d.persons.get(rootId);
  if (!root) return finish(emptySub());
  const ctx = new Ctx(d, opts);
  const s = layoutUp(ctx, root, 'root', opts.up);
  const rn = s.nodes.find((n) => n.pid === rootId && n.gen === 0);
  if (rn) rn.root = true;
  return finish(s, rn?.key);
}

export function descendantsLayout(d: TreeData, rootId: string, down: number): Layout {
  const root = d.persons.get(rootId);
  if (!root) return finish(emptySub());
  const ctx = new Ctx(d, { up: 0, down, siblings: false, ancestorSiblings: 0, collateral: 0, cousins: 0, placeholders: false });
  const s = layoutDown(ctx, root, down);
  s.nodes[0].root = true;
  return finish(s, s.nodes[0].key);
}

// ---------- Pedigree (horizontal ancestors) ----------
export const PW = 210; // pedigree card width
export const PH = 58;
const PCOL = PW + 64;
const PSEP = 12;

interface VSub { nodes: LNode[]; edges: LEdge[]; contour: Map<number, [number, number]> } // per column: [top, bottom]

export function pedigreeLayout(d: TreeData, rootId: string, gens: number, placeholders = true): Layout {
  const root = d.persons.get(rootId);
  if (!root) return finish(emptySub());
  const ctx = new Ctx(d, { up: gens, down: 0, siblings: false, ancestorSiblings: 0, collateral: 0, cousins: 0, placeholders });
  const rec = (p: Person, g: number): VSub => {
    const s: VSub = { nodes: [], edges: [], contour: new Map() };
    const node: LNode = { key: ctx.key(p.id), pid: p.id, kind: 'person', x: g * PCOL, y: 0, w: PW, h: PH, gen: g };
    s.nodes.push(node);
    s.contour.set(g, [-PH / 2, PH / 2]);
    const fam = parentFamily(d, p);
    const f = ctx.person(fam?.husb); const m = ctx.person(fam?.wife);
    if (g >= gens) { if (f || m) node.moreUp = true; return s; }
    const mk = (par: Person | undefined, role: 'father' | 'mother'): VSub | null => {
      if (par) return rec(par, g + 1);
      if (!placeholders) return null;
      const n: LNode = { key: `add:${role}:${p.id}`, kind: 'add', role, forId: p.id, x: (g + 1) * PCOL, y: 0, w: PW, h: PH * 0.7, gen: g + 1 };
      return { nodes: [n], edges: [], contour: new Map([[g + 1, [-PH * 0.35, PH * 0.35]]]) };
    };
    const a = mk(f, 'father'); const b = mk(m, 'mother');
    const shiftV = (v: VSub, dy: number) => {
      for (const n of v.nodes) n.y += dy;
      for (const e of v.edges) for (let i = 1; i < e.pts.length; i += 2) e.pts[i] += dy;
      for (const [k, [t, bb]] of v.contour) v.contour.set(k, [t + dy, bb + dy]);
    };
    const parts = [a, b].filter(Boolean) as VSub[];
    if (!parts.length) return s;
    let ya = 0; let yb = 0;
    if (parts.length === 2) {
      let off = -Infinity;
      for (const [k, [, bot]] of a!.contour) { const o = b!.contour.get(k); if (o) off = Math.max(off, bot + PSEP - o[0]); }
      off = Math.max(off, PH * 0.6);
      ya = -off / 2; yb = off / 2;
      shiftV(a!, ya); shiftV(b!, yb);
    }
    const x0 = g * PCOL + PW / 2; const x1 = (g + 1) * PCOL - PW / 2; const xm = (x0 + x1) / 2;
    for (const [v, y] of [[a, ya], [b, yb]] as const) {
      if (!v) continue;
      const kind: LEdge['kind'] = v.nodes[0].kind === 'add' ? 'dashed' : 'child';
      s.edges.push({ pts: [x0, 0, xm, 0, xm, y, x1, y], kind });
    }
    for (const v of parts) {
      s.nodes.push(...v.nodes); s.edges.push(...v.edges);
      for (const [k, [t, bb]] of v.contour) { const c = s.contour.get(k); s.contour.set(k, c ? [Math.min(c[0], t), Math.max(c[1], bb)] : [t, bb]); }
    }
    return s;
  };
  const s = rec(root, 0);
  s.nodes[0].root = true;
  return finish({ nodes: s.nodes, edges: s.edges, contour: new Map() }, s.nodes[0].key);
}
