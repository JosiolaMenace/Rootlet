import { describe, expect, it } from 'vitest';
import { generateTree } from '../src/model/sample';
import { familyLayout, pedigreeLayout, descendantsLayout, type Layout } from '../src/views/layout';
import { exportGedcom } from '../src/gedcom/export';
import { importGedcom } from '../src/gedcom/import';
import { runChecks, missingFacts, findDuplicates } from '../src/model/checker';
import { searchPersons } from '../src/model/search';

function overlaps(l: Layout) {
  const rows = new Map<number, { a: number; b: number; k: string }[]>();
  for (const n of l.nodes) {
    const key = Math.round(n.y);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key)!.push({ a: n.x - n.w / 2, b: n.x + n.w / 2, k: n.key });
  }
  const bad: string[] = [];
  for (const list of rows.values()) {
    list.sort((x, y) => x.a - y.a);
    for (let i = 1; i < list.length; i++) if (list[i].a < list[i - 1].b - 0.5) bad.push(`${list[i - 1].k} / ${list[i].k}`);
  }
  return bad;
}

function overlapsV(l: Layout) {
  const cols = new Map<number, { a: number; b: number; k: string }[]>();
  for (const n of l.nodes) {
    const key = Math.round(n.x);
    if (!cols.has(key)) cols.set(key, []);
    cols.get(key)!.push({ a: n.y - n.h / 2, b: n.y + n.h / 2, k: n.key });
  }
  let bad = 0;
  for (const list of cols.values()) {
    list.sort((x, y) => x.a - y.a);
    for (let i = 1; i < list.length; i++) if (list[i].a < list[i - 1].b - 0.5) bad++;
  }
  return bad;
}

describe('layouts on a large tree', () => {
  const tree = generateTree(20000, 7);
  const root = tree.meta.rootId!;
  it('generated tree is big', () => {
    expect(tree.persons.size).toBeGreaterThan(15000);
  });
  it('family view has no overlaps, all generations', () => {
    const t0 = performance.now();
    const l = familyLayout(tree, root, { up: Infinity, down: Infinity, siblings: true, ancestorSiblings: Infinity, collateral: 2, cousins: 2, placeholders: true });
    const dt = performance.now() - t0;
    console.log('family layout nodes', l.nodes.length, 'ms', dt.toFixed(1));
    expect(overlaps(l)).toEqual([]);
    expect(dt).toBeLessThan(3000);
  });
  it('family view with defaults', () => {
    for (const id of [...tree.persons.keys()].slice(0, 200)) {
      const l = familyLayout(tree, id, { up: 4, down: 3, siblings: true, ancestorSiblings: Infinity, collateral: 1, cousins: 1, placeholders: true });
      expect(overlaps(l)).toEqual([]);
    }
  });
  it('pedigree has no overlaps', () => {
    const l = pedigreeLayout(tree, root, 30);
    console.log('pedigree nodes', l.nodes.length);
    expect(overlapsV(l)).toBe(0);
  });
  it('descendants of top ancestor', () => {
    let top = tree.persons.get(root)!;
    for (let i = 0; i < 6; i++) { const f = top.famc[0] && tree.families.get(top.famc[0].fam)?.husb; if (!f) break; top = tree.persons.get(f)!; }
    const l = descendantsLayout(tree, top.id, 12);
    console.log('desc nodes', l.nodes.length);
    expect(overlaps(l)).toEqual([]);
  });
  it('gedcom round trip at scale + tools', () => {
    let t0 = performance.now();
    const ged = exportGedcom(tree);
    const t1 = performance.now();
    const back = importGedcom(ged).tree;
    const t2 = performance.now();
    console.log('export ms', (t1 - t0).toFixed(0), 'import ms', (t2 - t1).toFixed(0), 'size KB', (ged.length / 1024).toFixed(0));
    expect(back.persons.size).toBe(tree.persons.size);
    expect(back.families.size).toBe(tree.families.size);
    t0 = performance.now();
    const issues = runChecks(back);
    const mf = missingFacts(back);
    const dups = findDuplicates(back);
    console.log('checks ms', (performance.now() - t0).toFixed(0), issues.length, mf.length, dups.length);
    t0 = performance.now();
    for (let i = 0; i < 20; i++) searchPersons(back, 1, 'jean mar');
    console.log('20 searches ms', (performance.now() - t0).toFixed(0));
  });
});

describe('generation counts include the person', () => {
  it('1 = the person alone, 2 = with parents or children', async () => {
    const { levelsBeyond } = await import('../src/model/settings');
    const d = generateTree(6, 42);
    const id = [...d.persons.values()].find((p) => {
      const kids = [...d.families.values()].some((f) => f.husb === p.id || f.wife === p.id ? f.children.length > 0 : false);
      const parents = [...d.families.values()].some((f) => f.children.includes(p.id) && (f.husb || f.wife));
      return kids && parents;
    })!.id;
    const opts = { siblings: false, ancestorSiblings: 0, collateral: 0, cousins: 0, placeholders: false };
    const rows = (l: Layout) => new Set(l.nodes.filter((n) => n.kind === 'person').map((n) => Math.round(n.y))).size;
    expect(rows(familyLayout(d, id, { ...opts, up: levelsBeyond(1), down: levelsBeyond(1) }))).toBe(1);
    expect(rows(familyLayout(d, id, { ...opts, up: levelsBeyond(2), down: levelsBeyond(1) }))).toBe(2);
    expect(rows(familyLayout(d, id, { ...opts, up: levelsBeyond(1), down: levelsBeyond(2) }))).toBe(2);
    expect(rows(pedigreeLayout(d, id, levelsBeyond(1), false))).toBeGreaterThan(0);
    expect(new Set(pedigreeLayout(d, id, levelsBeyond(2), false).nodes.map((n) => n.gen)).size).toBe(2);
    expect(levelsBeyond(0)).toBe(Infinity);
  });
});
