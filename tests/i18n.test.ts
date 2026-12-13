import { readFileSync } from 'node:fs';
import en from '../src/i18n/en.json';
import es from '../src/i18n/es.json';
import de from '../src/i18n/de.json';
import itD from '../src/i18n/it.json';
import pt from '../src/i18n/pt.json';
import pl from '../src/i18n/pl.json';
import { _setLangForTests, tr, trn } from '../src/i18n';
import { relName } from '../src/model/kinship';

const dicts: Record<string, Record<string, string>> = { en, es, de, it: itD, pt, pl };
const ph = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join(',');

describe('translations', () => {
  it('every language has the same keys', () => {
    const keys = Object.keys(en).sort();
    for (const [l, d] of Object.entries(dicts)) expect(Object.keys(d).sort(), l).toEqual(keys);
  });
  it('keeps the placeholders and plural forms', () => {
    for (const [l, d] of Object.entries(dicts)) {
      for (const [k, v] of Object.entries(d)) {
        if (k.includes('|')) {
          expect(v.split('|').length, `${l}: ${v}`).toBe(l === 'pl' ? 3 : 2);
        } else expect(ph(v), `${l}: ${k} -> ${v}`).toBe(ph(k));
      }
    }
  });
  it('covers every string used in the code', () => {
    const files = ['src/ui/app.tsx', 'src/ui/panel.tsx', 'src/ui/editor.tsx', 'src/ui/mapview.tsx', 'src/model/events.ts', 'src/model/checker.ts'];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) {
        const key = m[1].replace(/\\'/g, "'");
        expect(en, `${f}: ${key}`).toHaveProperty([key]);
      }
    }
  });
  it('translates with plurals', () => {
    _setLangForTests('en');
    expect(tr('Ajouter')).toBe('Add');
    expect(trn(1, '{0} personne', '{0} personnes')).toBe('1 person');
    expect(trn(3, '{0} personne', '{0} personnes')).toBe('3 people');
    _setLangForTests('pl');
    expect(trn(1, '{0} personne', '{0} personnes')).toBe('1 osoba');
    expect(trn(3, '{0} personne', '{0} personnes')).toBe('3 osoby');
    expect(trn(5, '{0} personne', '{0} personnes')).toBe('5 osób');
    expect(trn(22, '{0} personne', '{0} personnes')).toBe('22 osoby');
    _setLangForTests('fr');
  });
  it('names relationships in each language', () => {
    expect(relName({ k: 'blood', da: 2, db: 2, half: false }, 'F', 'fr')).toBe('cousine germaine');
    expect(relName({ k: 'blood', da: 3, db: 2, half: false }, 'M', 'en')).toBe('1st cousin once removed');
    expect(relName({ k: 'blood', da: 3, db: 0, half: false }, 'F', 'en')).toBe('great-grandmother');
    expect(relName({ k: 'blood', da: 4, db: 0, half: false }, 'M', 'de')).toBe('Ururgroßvater');
    expect(relName({ k: 'blood', da: 2, db: 1, half: false }, 'F', 'es')).toBe('tía');
    expect(relName({ k: 'blood', da: 1, db: 1, half: true }, 'M', 'pt')).toBe('meio-irmão');
  });
});
