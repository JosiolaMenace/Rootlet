import { importGedcom } from '../src/gedcom/import';
import { exportCsv } from '../src/gedcom/csv';
import { _setLangForTests } from '../src/i18n';

const GED = `0 HEAD
1 SOUR TEST
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Jean /Martin/
1 SEX M
1 BIRT
2 DATE 3 FEB 1820
2 PLAC Arras
1 OCCU Tisserand
1 DEAT
2 DATE 1880
1 FAMS @F1@
0 @I2@ INDI
1 NAME Jeanne Marie /Durand/
1 SEX F
1 BIRT
2 DATE 12 MAR 1850
2 PLAC Lille, Nord, France
2 SOUR Registres de Lille; acte "42"
2 _VERIFIED
3 BY AI
3 AGENT Claude
1 FAMC @F1@
0 @I3@ INDI
1 NAME Paul /Durand/
1 SEX M
1 BIRT
2 DATE 1990
2 PLAC Paris
1 FAMC @F1@
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@
1 CHIL @I3@
1 MARR
2 DATE 1845
2 PLAC Arras
0 TRLR
`;

function parse(csv: string, sep: string): string[][] {
  // minimal RFC 4180 reader
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (q) {
      if (ch === '"' && csv[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\r') continue;
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  return rows;
}

describe('CSV export', () => {
  beforeAll(() => _setLangForTests('fr'));

  it('writes one row per person with family links, sources and marks', () => {
    const { tree } = importGedcom(GED);
    const rows = parse(exportCsv(tree, { sep: ';' }), ';');
    expect(rows).toHaveLength(4);
    const h = rows[0];
    const col = (r: string[], name: string) => r[h.indexOf(name)];
    expect(h.slice(0, 4)).toEqual(['ID', 'Prénom', 'Nom', 'Sexe']);
    const jeanne = rows.find((r) => col(r, 'Prénom') === 'Jeanne Marie')!;
    expect(col(jeanne, 'Naissance (date)')).toBe('12 MAR 1850');
    expect(col(jeanne, 'Naissance (lieu)')).toBe('Lille, Nord, France');
    expect(col(jeanne, 'Père')).toMatch(/^Jean Martin \(.+\)$/);
    expect(col(jeanne, 'Sources')).toBe('Registres de Lille; acte "42"');
    expect(col(jeanne, 'Faits vérifiés')).toBe('Naissance: vérifié par IA (Claude)');
    const jean = rows.find((r) => col(r, 'Prénom') === 'Jean')!;
    expect(col(jean, 'Profession')).toBe('Tisserand');
    expect(col(jean, 'Conjoints')).toContain('Mariage 1845, Arras');
    expect(col(jean, 'Enfants').split(' | ')).toHaveLength(2);
  });

  it('hides the details of living people when asked', () => {
    const { tree } = importGedcom(GED);
    const rows = parse(exportCsv(tree, { privatizeLiving: true }), ',');
    const h = rows[0];
    const paul = rows.find((r) => r[h.indexOf('Prénom')] === 'Paul')!;
    expect(paul[h.indexOf('Naissance (date)')]).toBe('');
    expect(paul[h.indexOf('Naissance (lieu)')]).toBe('');
    const jean = rows.find((r) => r[h.indexOf('Prénom')] === 'Jean')!;
    expect(jean[h.indexOf('Naissance (lieu)')]).toBe('Arras');
  });
});
