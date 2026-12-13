import { importGedcom } from '../src/gedcom/import';
import { exportGedcom } from '../src/gedcom/export';
import { citesOf, fingerprint, humanVerification, verifStatus } from '../src/model/verify';
import type { GEvent } from '../src/model/types';

const GED = `0 HEAD
1 SOUR TEST
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Jeanne /Durand/
1 SEX F
1 BIRT
2 DATE 12 MAR 1850
2 PLAC Lille, Nord, France
2 SOUR @S1@
3 PAGE Acte n° 42
3 QUAY 3
2 _VERIFIED
3 BY AI
3 AGENT Claude
3 DATE 13 DEC 2026
3 METHOD Read the scanned record
1 DEAT
2 DATE 1910
2 _VERIFIED AI
0 @S1@ SOUR
1 TITL Registres d'état civil de Lille
0 TRLR
`;

const birth = (t: ReturnType<typeof importGedcom>['tree']) => t.persons.get('I1')!.events.find((e) => e.type === 'BIRT')!;
const death = (t: ReturnType<typeof importGedcom>['tree']) => t.persons.get('I1')!.events.find((e) => e.type === 'DEAT')!;

describe('verification marks', () => {
  it('reads citations, quality and _VERIFIED', () => {
    const { tree } = importGedcom(GED);
    const b = birth(tree);
    expect(citesOf(b)).toHaveLength(1);
    expect(b.cites![0]).toMatchObject({ src: 'S1', page: 'Acte n° 42', quay: 3 });
    expect(b.cites![0].text).toContain("Registres d'état civil de Lille");
    expect(b.verif).toMatchObject({ by: 'ai', agent: 'Claude', date: '13 DEC 2026', method: 'Read the scanned record' });
    expect(b.verif!.hash).toBe(fingerprint(b));
    expect(verifStatus(b)).toBe('ai');
    // a mark without any cited source is not trusted
    expect(verifStatus(death(tree))).toBe('unsourced');
  });

  it('writes the convention in the header and keeps marks through a round trip', () => {
    const { tree } = importGedcom(GED);
    const out = exportGedcom(tree).replace(/\r\n/g, '\n');
    expect(out).toMatch(/^1 NOTE Rootlet verification convention/m);
    expect(out).toContain('2 SOUR @S1@\n3 PAGE Acte n° 42\n3 QUAY 3');
    expect(out).toMatch(/2 _VERIFIED\n3 BY AI\n3 AGENT Claude/);
    expect(out).toContain('2 NOTE [Rootlet] Verified by AI (Claude) on 13 DEC 2026: Read the scanned record');
    expect(out).toContain('0 @S1@ SOUR');
    // the unsourced mark on the death is not exported
    expect(out.match(/^\d _VERIFIED/gm)).toHaveLength(1);
    const again = importGedcom(out).tree;
    const b = birth(again);
    expect(verifStatus(b)).toBe('ai');
    expect(b.note).toBeUndefined();
    expect(b.cites![0].quay).toBe(3);
  });

  it('keeps the mark when another program drops the custom tags', () => {
    const out = exportGedcom(importGedcom(GED).tree).replace(/\r\n/g, '\n');
    const stripped = out.split('\n').filter((l, i, all) => {
      if (/^\d _VERIFIED|^\d _HASH/.test(l)) return false;
      // drop the children of _VERIFIED too
      let j = i - 1; while (j >= 0 && +all[j][0] > +l[0]) j--;
      return !(j >= 0 && /_VERIFIED/.test(all[j]) && +l[0] > +all[j][0]);
    }).join('\n');
    expect(stripped).not.toMatch(/^\d _VERIFIED/m);
    const b = birth(importGedcom(stripped).tree);
    expect(b.verif).toMatchObject({ by: 'ai', agent: 'Claude' });
    expect(verifStatus(b)).toBe('ai');
  });

  it('invalidates the mark when the fact changes', () => {
    const { tree } = importGedcom(GED);
    const b = birth(tree);
    b.date = '14 MAR 1850';
    expect(verifStatus(b)).toBe('stale');
    expect(exportGedcom(tree)).not.toMatch(/^\d _VERIFIED/m);
    // adding a source does not invalidate it
    const e: GEvent = { id: 'x', type: 'BIRT', date: '1900', cites: [{ text: 'Acte' }] };
    e.verif = humanVerification(e);
    e.cites!.push({ text: 'Recensement 1906' });
    expect(verifStatus(e)).toBe('human');
  });

  it('reads old trees whose sources are plain strings', () => {
    const e: GEvent = { id: 'y', type: 'BIRT', sources: ['Acte de naissance'] };
    expect(citesOf(e)).toEqual([{ text: 'Acte de naissance' }]);
  });
});
