import { describe, expect, it } from 'vitest';
import { importGedcom } from '../src/gedcom/import';
import { exportGedcom } from '../src/gedcom/export';
import { computeMap, peopleInScope } from '../src/model/mapdata';
import { queryVariants } from '../src/model/geo';

const GED = `0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Alix /Duhamel/
1 SEX M
1 BIRT
2 DATE 18 FEB 1998
2 PLAC Lille, Nord, France
3 MAP
4 LATI N50.6292
4 LONG E3.0573
1 FAMC @F1@
0 @I2@ INDI
1 NAME Christophe /Duhamel/
1 SEX M
1 BIRT
2 DATE 1967
2 PLAC Arras, France
3 MAP
4 LATI N50.2910
4 LONG E2.7775
1 FAMS @F1@
1 FAMC @F2@
0 @I3@ INDI
1 NAME Karen /Mercier/
1 SEX F
1 BIRT
2 DATE 1967
2 PLAC Brest, France
1 FAMS @F1@
0 @I4@ INDI
1 NAME Valérie /Duhamel/
1 SEX F
1 BIRT
2 DATE 1970
2 PLAC Lille, Nord, France
1 FAMC @F2@
0 @I5@ INDI
1 NAME Marc /Duhamel/
1 SEX M
1 DEAT
2 DATE 2001
2 PLAC Buenos Aires, Argentine
3 MAP
4 LATI S34.6037
4 LONG W58.3816
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I3@
1 CHIL @I1@
1 MARR
2 DATE 1995
2 PLAC Arras, France
0 @F2@ FAM
1 HUSB @I5@
1 CHIL @I2@
1 CHIL @I4@
0 TRLR
`;

describe('map', () => {
  const { tree } = importGedcom(GED);
  it('imports and exports MAP coordinates', () => {
    expect(tree.meta.places!['Lille, Nord, France']).toMatchObject({ lat: 50.6292, lon: 3.0573, src: 'ged' });
    expect(tree.meta.places!['Buenos Aires, Argentine']).toMatchObject({ lat: -34.6037, lon: -58.3816 });
    const out = exportGedcom(tree);
    expect(out).toContain('4 LATI S34.6037');
    expect(out).toContain('4 LONG W58.3816');
    expect(importGedcom(out).tree.meta.places!['Arras, France'].lat).toBeCloseTo(50.291);
  });
  it('filters by scope and event type', () => {
    expect(peopleInScope(tree, 'I1', 'ancestors', 0).has('I4')).toBe(false); // aunt excluded
    expect(peopleInScope(tree, 'I1', 'extended', 0).has('I4')).toBe(true);
    const r = computeMap(tree, { rootId: 'I1', scope: 'ancestors', gens: 0, cats: ['birth', 'marriage', 'death'], undated: true });
    expect(r.spots.map((s) => s.name).sort()).toEqual(['Arras', 'Buenos Aires', 'Lille']);
    expect(r.spots.find((s) => s.name === 'Arras')!.counts).toMatchObject({ birth: 1, marriage: 1 });
    expect([...r.missing.keys()]).toEqual(['Brest, France']);
    expect(r.migrations.length).toBe(1); // Arras -> Lille (father -> Alix)
    const births = computeMap(tree, { rootId: 'I1', scope: 'ancestors', gens: 0, cats: ['birth'], undated: true, from: 1990 });
    expect(births.spots.map((s) => s.name)).toEqual(['Lille']);
    const ext = computeMap(tree, { rootId: 'I1', scope: 'extended', gens: 0, cats: ['birth'], undated: true });
    expect(ext.spots.find((s) => s.name === 'Lille')!.total).toBe(2);
  });
  it('counts generations including the reference person', () => {
    expect([...peopleInScope(tree, 'I1', 'ancestors', 1).keys()]).toEqual(['I1']);
    const two = peopleInScope(tree, 'I1', 'ancestors', 2);
    expect(two.has('I2') && two.has('I3')).toBe(true);
    expect(two.has('I5')).toBe(false);
    expect(peopleInScope(tree, 'I1', 'ancestors', 3).get('I5')).toBe(2);
  });
  it('builds geocoding queries from most to least precise', () => {
    expect(queryVariants('Arleux, Nord, Nord-Pas-de-Calais Picardie, France')).toEqual([
      'Arleux, Nord, Nord-Pas-de-Calais Picardie, France', 'Arleux, Nord, France', 'Arleux, France', 'Arleux',
    ]);
  });
});
