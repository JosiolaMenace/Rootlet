import { describe, expect, it } from 'vitest';
import { formatDate, normalizeDate, parseDate, sortKey, ageBetween, fromParts, toParts, yearOf } from '../src/model/dates';
import { TreeStore, emptyTree } from '../src/model/store';
import { addChild, addParent, addPerson, addSibling, addSpouse, deletePerson, linkSpouse, mergePersons, unlinkChild } from '../src/model/ops';
import { immediateFamily, parentsOf, siblingsOf, childrenOf, relationshipPath } from '../src/model/relations';
import { importGedcom } from '../src/gedcom/import';
import { exportGedcom } from '../src/gedcom/export';
import { decodeAnsel } from '../src/gedcom/ansel';

describe('dates', () => {
  it('parses GEDCOM and French inputs', () => {
    expect(normalizeDate('27 SEP 1863')).toBe('27 SEP 1863');
    expect(normalizeDate('27/09/1863')).toBe('27 SEP 1863');
    expect(normalizeDate('vers 1726')).toBe('ABT 1726');
    expect(normalizeDate('Environ 1726')).toBe('ABT 1726');
    expect(normalizeDate('entre 1800 et 1810')).toBe('BET 1800 AND 1810');
    expect(normalizeDate('BEF 3 FEB 1900')).toBe('BEF 3 FEB 1900');
    expect(normalizeDate('12 juillet 1945')).toBe('12 JUL 1945');
    expect(normalizeDate('1er mars 1901')).toBe('1 MAR 1901');
    expect(normalizeDate('1720/21')).toBe('1720');
    expect(parseDate('(pendant la guerre)')?.q).toBe('PHRASE');
  });
  it('formats in French', () => {
    expect(formatDate('27 SEP 1863')).toBe('27 sept. 1863');
    expect(formatDate('ABT 1726')).toBe('vers 1726');
    expect(formatDate('FROM 1900 TO 1910')).toBe('du 1900 au 1910');
    expect(yearOf('ABT 1726')).toBe('~1726');
  });
  it('sorts and computes ages', () => {
    expect(sortKey('1863')! < sortKey('27 SEP 1863')!).toBe(true);
    expect(ageBetween('27 SEP 1863', '9 JUL 1945')).toBe(81);
    expect(ageBetween('1 JAN 1900', '1 JAN 1950')).toBe(50);
  });
  it('round-trips date parts', () => {
    const parts = toParts('BET 3 MAR 1800 AND 1810');
    expect(parts.q).toBe('BET');
    expect(fromParts(parts)).toBe('BET 3 MAR 1800 AND 1810');
  });
});

describe('ops & relations', () => {
  it('builds a family with + actions and undo/redo', () => {
    const s = new TreeStore(emptyTree('t'));
    const me = s.transact('add', (tx) => addPerson(tx, { given: 'Alix', surname: 'Duhamel', sex: 'M' }));
    const dad = s.transact('dad', (tx) => addParent(tx, me.id, { given: 'Christophe', sex: 'M' }));
    const mom = s.transact('mom', (tx) => addParent(tx, me.id, { given: 'Karen', surname: 'Mercier', sex: 'F' }));
    const sis = s.transact('sis', (tx) => addSibling(tx, me.id, { given: 'Léa', sex: 'F' }));
    expect(sis.surname).toBe('');
    const d = s.data;
    const par = parentsOf(d, d.persons.get(me.id)!);
    expect(par.father?.id).toBe(dad.id);
    expect(par.mother?.id).toBe(mom.id);
    expect(siblingsOf(d, d.persons.get(me.id)!).map((x) => x.id)).toEqual([sis.id]);
    const { spouse } = s.transact('wife', (tx) => addSpouse(tx, me.id, { given: 'Zoé' }));
    expect(spouse.sex).toBe('F');
    const kid = s.transact('kid', (tx) => addChild(tx, me.id, { given: 'Tom', sex: 'M' }));
    expect(kid.surname).toBe('Duhamel');
    expect(childrenOf(s.data, s.data.persons.get(spouse.id)!).map((x) => x.id)).toEqual([kid.id]);
    const roles = immediateFamily(s.data, s.data.persons.get(me.id)!).map((r) => r.role);
    expect(roles).toEqual(['Père', 'Mère', 'Épouse', 'Fils', 'Sœur']);
    expect(relationshipPath(s.data, kid.id, sis.id)).toEqual([kid.id, me.id, dad.id, sis.id]);
    s.undo();
    expect(s.data.persons.has(kid.id)).toBe(false);
    s.redo();
    expect(s.data.persons.has(kid.id)).toBe(true);
    s.transact('del', (tx) => deletePerson(tx, kid.id));
    expect(s.data.persons.has(kid.id)).toBe(false);
    expect(s.data.families.get(s.data.persons.get(me.id)!.fams[0])!.children).toEqual([]);
  });

  it('unlinks and merges', () => {
    const s = new TreeStore(emptyTree('t'));
    const a = s.transact('a', (tx) => addPerson(tx, { given: 'Jean', surname: 'Martin', sex: 'M', birthDate: '1900' }));
    const f1 = s.transact('f', (tx) => addParent(tx, a.id, { given: 'Paul', sex: 'M' }));
    const dup = s.transact('d', (tx) => addPerson(tx, { given: 'Jean', surname: 'Martin', sex: 'M', birthPlace: 'Lille' }));
    const w = s.transact('w', (tx) => addSpouse(tx, dup.id, { given: 'Marie' }));
    s.transact('merge', (tx) => mergePersons(tx, a.id, dup.id));
    const m = s.data.persons.get(a.id)!;
    expect(s.data.persons.has(dup.id)).toBe(false);
    expect(m.events.find((e) => e.type === 'BIRT')!.place).toBe('Lille');
    expect(m.fams).toContain(w.fam.id);
    const fam = s.data.families.get(m.famc[0].fam)!;
    s.transact('unlink', (tx) => unlinkChild(tx, a.id, fam.id));
    expect(s.data.persons.get(a.id)!.famc).toEqual([]);
    // family with only father left is removed
    expect(s.data.families.has(fam.id)).toBe(false);
    expect(s.data.persons.get(f1.id)!.fams).toEqual([]);
    s.transact('link', (tx) => linkSpouse(tx, a.id, f1.id));
    expect(s.data.persons.get(a.id)!.fams.length).toBe(2);
  });
});

const SAMPLE = `0 HEAD
1 SOUR MYHERITAGE
2 NAME MyHeritage Family Tree Builder
1 GEDC
2 VERS 5.5.1
2 FORM LINEAGE-LINKED
1 CHAR UTF-8
1 _PROJECT_GUID ABC
0 @I1@ INDI
1 _UPD 12 DEC 2026 10:00:00 GMT -0500
1 NAME Camille /BARATTE/
2 GIVN Camille
2 SURN BARATTE
1 SEX M
1 BIRT
2 DATE 27 SEP 1863
2 PLAC Péronne-en-Mélantois, France
1 DEAT
2 DATE 9 JUL 1945
2 PLAC Mons-en-Barœul, France
2 CAUS Vieillesse
1 OCCU Cultivateur
1 NOTE Une note très longue
2 CONC  qui continue
2 CONT sur deux lignes
1 _UID 1234567890
1 FAMS @F1@
1 FAMC @F2@
0 @I2@ INDI
1 NAME Julienne /DIEUDONNÉ/
1 SEX F
1 BIRT
2 DATE ABT 1873
1 DEAT Y
1 FAMS @F1@
0 @I3@ INDI
1 NAME Gustave /BARATTE/
1 SEX M
1 FAMS @F2@
0 @I4@ INDI
1 NAME Léon /BARATTE/
1 SEX M
1 FAMC @F2@
2 PEDI adopted
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 5 JAN 1897
2 PLAC Mons-en-Barœul, France
0 @F2@ FAM
1 HUSB @I3@
1 CHIL @I1@
1 CHIL @I4@
0 @S1@ SOUR
1 TITL Registre
0 TRLR
`;

describe('gedcom', () => {
  it('imports MyHeritage style files', () => {
    const { tree, report } = importGedcom(SAMPLE);
    expect(report.persons).toBe(4);
    const c = tree.persons.get('I1')!;
    expect(c.given).toBe('Camille');
    expect(c.surname).toBe('BARATTE');
    expect(c.deceased).toBe(true);
    expect(c.events.find((e) => e.type === 'DEAT')!.cause).toBe('Vieillesse');
    expect(c.events.find((e) => e.type === 'OCCU')!.value).toBe('Cultivateur');
    expect(c.note).toBe('Une note très longue qui continue\nsur deux lignes');
    expect(c.extra?.find((x) => x.tag === '_UID')?.value).toBe('1234567890');
    expect(tree.persons.get('I2')!.deceased).toBe(true);
    expect(tree.persons.get('I4')!.famc[0].pedi).toBe('adopted');
    expect(tree.families.get('F2')!.children).toEqual(['I1', 'I4']);
    expect(tree.meta.otherRecords!.some((r) => r.tag === 'SOUR')).toBe(true);
  });

  it('round-trips through export', () => {
    const { tree } = importGedcom(SAMPLE);
    const out = exportGedcom(tree);
    expect(out).toContain('1 CHAR UTF-8');
    expect(out).toContain('2 CAUS Vieillesse');
    expect(out).toContain('1 _UID 1234567890');
    expect(out).toContain('2 PEDI adopted');
    const again = importGedcom(out).tree;
    expect(again.persons.size).toBe(4);
    for (const [id, p] of tree.persons) {
      const q = again.persons.get(id)!;
      expect(q.given).toBe(p.given);
      expect(q.surname).toBe(p.surname);
      expect(q.events.map((e) => [e.type, e.date, e.place, e.value])).toEqual(p.events.map((e) => [e.type, e.date, e.place, e.value]));
      expect(q.famc).toEqual(p.famc);
      expect(q.fams).toEqual(p.fams);
      expect(q.note).toEqual(p.note);
    }
    expect(again.families.get('F1')!.events[0].date).toBe('5 JAN 1897');
  });

  it('splits long values with CONC', () => {
    const { tree } = importGedcom(SAMPLE);
    tree.persons.get('I1')!.note = 'x'.repeat(500);
    const out = exportGedcom(tree);
    expect(out.split('\r\n').every((l) => l.length < 260)).toBe(true);
    expect(importGedcom(out).tree.persons.get('I1')!.note).toBe('x'.repeat(500));
  });

  it('decodes ANSEL and windows-1252', () => {
    // "é" in ANSEL = 0xE2 'e'
    expect(decodeAnsel(new Uint8Array([0x52, 0xe2, 0x65, 0x6d, 0x69]))).toBe('Rémi');
    const latin = new Uint8Array([...Buffer.from('0 HEAD\n1 CHAR ANSI\n0 @I1@ INDI\n1 NAME Ren'), 0xe9, ...Buffer.from(' /X/\n0 TRLR\n')]);
    expect(importGedcom(latin).tree.persons.get('I1')!.given).toBe('René');
  });
});
