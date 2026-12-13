// Kinship naming between two people, in each interface language.
import type { Person, Sex, TreeData } from './types';
import { parentsOf, spouseIn, relationshipPath } from './relations';
import { currentLang, type Lang } from '../i18n';

function ancestorsWithDepth(d: TreeData, id: string, limit = 40): Map<string, number> {
  const m = new Map<string, number>();
  let frontier = [id];
  m.set(id, 0);
  for (let g = 1; g <= limit && frontier.length; g++) {
    const next: string[] = [];
    for (const cur of frontier) {
      const p = d.persons.get(cur);
      if (!p) continue;
      for (const fc of p.famc) {
        const f = d.families.get(fc.fam);
        for (const par of [f?.husb, f?.wife]) if (par && !m.has(par)) { m.set(par, g); next.push(par); }
      }
    }
    frontier = next;
  }
  return m;
}

/** What B is to A. da: generations from A up to the common ancestor, db: from B. */
export type Rel =
  | { k: 'same' } | { k: 'none' } | { k: 'unknown' } | { k: 'affinity' } | { k: 'spouse' }
  | { k: 'parentInLaw' } | { k: 'siblingInLaw' } | { k: 'childInLaw' }
  | { k: 'blood'; da: number; db: number; half: boolean };

type Namer = (r: Rel, sex: Sex) => string;

const G = (sex: Sex, m: string, f: string, u = m) => (sex === 'F' ? f : sex === 'M' ? m : u);

// ---------- French ----------
const frOrd = (n: number) => (n === 1 ? '1er' : `${n}e`);
const fr: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  const e = s === 'F' ? 'e' : '';
  switch (r.k) {
    case 'same': return 'la même personne';
    case 'none': return 'aucun lien trouvé';
    case 'unknown': return 'inconnu';
    case 'affinity': return 'apparenté(e) par alliance';
    case 'spouse': return g('mari', 'femme', 'conjoint(e)');
    case 'parentInLaw': return g('beau-père', 'belle-mère', 'beau-parent');
    case 'siblingInLaw': return g('beau-frère', 'belle-sœur');
    case 'childInLaw': return g('gendre', 'belle-fille', 'bel-enfant');
  }
  const { da, db, half } = r;
  if (da === 0) {
    if (db === 1) return g('fils', 'fille', 'enfant');
    if (db === 2) return g('petit-fils', 'petite-fille', 'petit-enfant');
    if (db === 3) return g('arrière-petit-fils', 'arrière-petite-fille', 'arrière-petit-enfant');
    if (db === 4) return g('arrière-arrière-petit-fils', 'arrière-arrière-petite-fille', 'arrière-arrière-petit-enfant');
    return `descendant${e} à la ${frOrd(db)} génération`;
  }
  if (db === 0) {
    if (da === 1) return g('père', 'mère', 'parent');
    if (da === 2) return g('grand-père', 'grand-mère', 'grand-parent');
    if (da === 3) return g('arrière-grand-père', 'arrière-grand-mère', 'arrière-grand-parent');
    if (da === 4) return g('arrière-arrière-grand-père', 'arrière-arrière-grand-mère', 'arrière-arrière-grand-parent');
    return `ancêtre à la ${frOrd(da)} génération`;
  }
  if (da === 1 && db === 1) return (half ? 'demi-' : '') + g('frère', 'sœur', 'frère ou sœur');
  if (da === 1) {
    if (db === 2) return g('neveu', 'nièce');
    if (db === 3) return g('petit-neveu', 'petite-nièce');
    if (db === 4) return g('arrière-petit-neveu', 'arrière-petite-nièce');
    return `descendant${e} d'un frère ou d'une sœur (${db - 1} générations)`;
  }
  if (db === 1) {
    if (da === 2) return g('oncle', 'tante');
    if (da === 3) return g('grand-oncle', 'grand-tante');
    if (da === 4) return g('arrière-grand-oncle', 'arrière-grand-tante');
    return `${g('oncle', 'tante')} à la ${frOrd(da - 1)} génération`;
  }
  const cous = g('cousin', 'cousine');
  const deg = Math.min(da, db) - 1;
  const base = deg === 1 ? `${cous} germain${e}` : deg === 2 ? `${cous} issu${e} de germains` : `${cous} au ${frOrd(deg)} degré`;
  if (da === db) return base;
  const diff = Math.abs(da - db);
  if (deg === 1 && db === da + 1) return `petit${e}-${cous} (enfant d'un cousin germain)`;
  return `${base}, ${diff} génération${diff > 1 ? 's' : ''} ${db > da ? 'en dessous' : 'au-dessus'}`;
};

// ---------- English ----------
const enOrd = (n: number) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const enGreat = (n: number) => (n <= 0 ? '' : n === 1 ? 'great-' : n === 2 ? 'great-great-' : `${n}× great-`);
const en: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  switch (r.k) {
    case 'same': return 'the same person';
    case 'none': return 'no relationship found';
    case 'unknown': return 'unknown';
    case 'affinity': return 'related by marriage';
    case 'spouse': return g('husband', 'wife', 'spouse');
    case 'parentInLaw': return g('father-in-law', 'mother-in-law', 'parent-in-law');
    case 'siblingInLaw': return g('brother-in-law', 'sister-in-law', 'sibling-in-law');
    case 'childInLaw': return g('son-in-law', 'daughter-in-law', 'child-in-law');
  }
  const { da, db, half } = r;
  if (da === 0) return db === 1 ? g('son', 'daughter', 'child') : enGreat(db - 2) + g('grandson', 'granddaughter', 'grandchild');
  if (db === 0) return da === 1 ? g('father', 'mother', 'parent') : enGreat(da - 2) + g('grandfather', 'grandmother', 'grandparent');
  if (da === 1 && db === 1) return (half ? 'half-' : '') + g('brother', 'sister', 'sibling');
  if (da === 1) return db === 2 ? g('nephew', 'niece') : enGreat(db - 3) + g('grandnephew', 'grandniece');
  if (db === 1) return da === 2 ? g('uncle', 'aunt') : enGreat(da - 2) + g('uncle', 'aunt');
  const deg = Math.min(da, db) - 1;
  const diff = Math.abs(da - db);
  const base = `${enOrd(deg)} cousin`;
  if (!diff) return base;
  return `${base} ${diff === 1 ? 'once' : diff === 2 ? 'twice' : `${diff} times`} removed`;
};

// ---------- Spanish ----------
const es: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  const o = s === 'F' ? 'a' : 'o';
  switch (r.k) {
    case 'same': return 'la misma persona';
    case 'none': return 'ningún parentesco encontrado';
    case 'unknown': return 'desconocido';
    case 'affinity': return 'pariente político';
    case 'spouse': return g('esposo', 'esposa', 'cónyuge');
    case 'parentInLaw': return g('suegro', 'suegra');
    case 'siblingInLaw': return g('cuñado', 'cuñada');
    case 'childInLaw': return g('yerno', 'nuera');
  }
  const { da, db, half } = r;
  if (da === 0) return [g('hijo', 'hija'), g('nieto', 'nieta'), g('bisnieto', 'bisnieta'), g('tataranieto', 'tataranieta')][db - 1] ?? `descendiente de ${db}.ª generación`;
  if (db === 0) return [g('padre', 'madre', 'progenitor'), g('abuelo', 'abuela'), g('bisabuelo', 'bisabuela'), g('tatarabuelo', 'tatarabuela')][da - 1] ?? `antepasado de ${da}.ª generación`;
  if (da === 1 && db === 1) return half ? g('medio hermano', 'media hermana') : g('hermano', 'hermana');
  if (da === 1) return [g('sobrino', 'sobrina'), g('sobrino nieto', 'sobrina nieta'), g('sobrino bisnieto', 'sobrina bisnieta')][db - 2] ?? `descendiente de un hermano (${db - 1} generaciones)`;
  if (db === 1) return [g('tío', 'tía'), g('tío abuelo', 'tía abuela'), g('tío bisabuelo', 'tía bisabuela')][da - 2] ?? `${g('tío', 'tía')} de ${da - 1}.ª generación`;
  const deg = Math.min(da, db) - 1; const diff = Math.abs(da - db);
  const base = deg === 1 ? `prim${o} herman${o}` : deg === 2 ? `prim${o} segund${o}` : deg === 3 ? `prim${o} tercer${s === 'F' ? 'a' : 'o'}` : `prim${o} de ${deg}.º grado`;
  if (!diff) return base;
  return `${base}, ${diff} ${diff > 1 ? 'generaciones' : 'generación'} ${db > da ? 'por debajo' : 'por encima'}`;
};

// ---------- German ----------
const de: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  const ur = (n: number) => 'ur'.repeat(Math.max(0, n));
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  switch (r.k) {
    case 'same': return 'dieselbe Person';
    case 'none': return 'keine Verwandtschaft gefunden';
    case 'unknown': return 'unbekannt';
    case 'affinity': return 'verschwägert';
    case 'spouse': return g('Ehemann', 'Ehefrau', 'Ehepartner');
    case 'parentInLaw': return g('Schwiegervater', 'Schwiegermutter', 'Schwiegerelternteil');
    case 'siblingInLaw': return g('Schwager', 'Schwägerin');
    case 'childInLaw': return g('Schwiegersohn', 'Schwiegertochter', 'Schwiegerkind');
  }
  const { da, db, half } = r;
  if (da === 0) return db === 1 ? g('Sohn', 'Tochter', 'Kind') : cap(ur(db - 2) + g('enkel', 'enkelin', 'enkelkind'));
  if (db === 0) return da === 1 ? g('Vater', 'Mutter', 'Elternteil') : cap(ur(da - 2) + g('großvater', 'großmutter', 'großelternteil'));
  if (da === 1 && db === 1) return half ? g('Halbbruder', 'Halbschwester', 'Halbgeschwister') : g('Bruder', 'Schwester', 'Geschwister');
  if (da === 1) return db === 2 ? g('Neffe', 'Nichte') : cap(ur(db - 3) + g('großneffe', 'großnichte'));
  if (db === 1) return da === 2 ? g('Onkel', 'Tante') : cap(ur(da - 3) + g('großonkel', 'großtante'));
  const deg = Math.min(da, db) - 1; const diff = Math.abs(da - db);
  const base = deg === 1 ? g('Cousin', 'Cousine') : `${g('Cousin', 'Cousine')} ${deg}. Grades`;
  if (!diff) return base;
  return `${base}, ${diff} ${diff > 1 ? 'Generationen' : 'Generation'} ${db > da ? 'tiefer' : 'höher'}`;
};

// ---------- Italian ----------
const it: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  switch (r.k) {
    case 'same': return 'la stessa persona';
    case 'none': return 'nessuna parentela trovata';
    case 'unknown': return 'sconosciuto';
    case 'affinity': return 'parente acquisito';
    case 'spouse': return g('marito', 'moglie', 'coniuge');
    case 'parentInLaw': return g('suocero', 'suocera');
    case 'siblingInLaw': return g('cognato', 'cognata');
    case 'childInLaw': return g('genero', 'nuora');
  }
  const { da, db, half } = r;
  if (da === 0) return [g('figlio', 'figlia'), 'nipote', 'pronipote', 'trisnipote'][db - 1] ?? `discendente di ${db}ª generazione`;
  if (db === 0) return [g('padre', 'madre', 'genitore'), g('nonno', 'nonna'), g('bisnonno', 'bisnonna'), g('trisnonno', 'trisnonna')][da - 1] ?? `antenato di ${da}ª generazione`;
  if (da === 1 && db === 1) return half ? g('fratellastro', 'sorellastra') : g('fratello', 'sorella');
  if (da === 1) return ['nipote', 'pronipote'][db - 2] ?? `discendente di un fratello (${db - 1} generazioni)`;
  if (db === 1) return [g('zio', 'zia'), g('prozio', 'prozia'), g('trisavolo zio', 'trisavola zia')][da - 2] ?? `${g('zio', 'zia')} di ${da - 1}ª generazione`;
  const deg = Math.min(da, db) - 1; const diff = Math.abs(da - db);
  const base = deg === 1 ? g('cugino', 'cugina') + ' di primo grado' : `${g('cugino', 'cugina')} di ${['', 'primo', 'secondo', 'terzo', 'quarto', 'quinto'][deg] ?? deg + 'º'} grado`;
  if (!diff) return base;
  return `${base}, ${diff} ${diff > 1 ? 'generazioni' : 'generazione'} ${db > da ? 'sotto' : 'sopra'}`;
};

// ---------- Portuguese ----------
const pt: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  switch (r.k) {
    case 'same': return 'a mesma pessoa';
    case 'none': return 'nenhum parentesco encontrado';
    case 'unknown': return 'desconhecido';
    case 'affinity': return 'parente por afinidade';
    case 'spouse': return g('marido', 'esposa', 'cônjuge');
    case 'parentInLaw': return g('sogro', 'sogra');
    case 'siblingInLaw': return g('cunhado', 'cunhada');
    case 'childInLaw': return g('genro', 'nora');
  }
  const { da, db, half } = r;
  if (da === 0) return [g('filho', 'filha'), g('neto', 'neta'), g('bisneto', 'bisneta'), g('trineto', 'trineta')][db - 1] ?? `descendente da ${db}.ª geração`;
  if (db === 0) return [g('pai', 'mãe', 'progenitor'), g('avô', 'avó'), g('bisavô', 'bisavó'), g('trisavô', 'trisavó')][da - 1] ?? `antepassado da ${da}.ª geração`;
  if (da === 1 && db === 1) return half ? g('meio-irmão', 'meia-irmã') : g('irmão', 'irmã');
  if (da === 1) return [g('sobrinho', 'sobrinha'), g('sobrinho-neto', 'sobrinha-neta'), g('sobrinho-bisneto', 'sobrinha-bisneta')][db - 2] ?? `descendente de um irmão (${db - 1} gerações)`;
  if (db === 1) return [g('tio', 'tia'), g('tio-avô', 'tia-avó'), g('tio-bisavô', 'tia-bisavó')][da - 2] ?? `${g('tio', 'tia')} da ${da - 1}.ª geração`;
  const deg = Math.min(da, db) - 1; const diff = Math.abs(da - db);
  const p = g('primo', 'prima');
  const base = deg === 1 ? `${p} ${g('direito', 'direita')}` : `${p} em ${['', 'primeiro', 'segundo', 'terceiro', 'quarto', 'quinto'][deg] ?? deg + '.º'} grau`;
  if (!diff) return base;
  return `${base}, ${diff} ${diff > 1 ? 'gerações' : 'geração'} ${db > da ? 'abaixo' : 'acima'}`;
};

// ---------- Polish ----------
const pl: Namer = (r, s) => {
  const g = (m: string, f: string, u = m) => G(s, m, f, u);
  const pra = (n: number) => 'pra'.repeat(Math.max(0, n));
  switch (r.k) {
    case 'same': return 'ta sama osoba';
    case 'none': return 'nie znaleziono pokrewieństwa';
    case 'unknown': return 'nieznany';
    case 'affinity': return 'spowinowacony';
    case 'spouse': return g('mąż', 'żona', 'małżonek');
    case 'parentInLaw': return g('teść', 'teściowa');
    case 'siblingInLaw': return g('szwagier', 'szwagierka');
    case 'childInLaw': return g('zięć', 'synowa');
  }
  const { da, db, half } = r;
  if (da === 0) return db === 1 ? g('syn', 'córka', 'dziecko') : pra(db - 2) + g('wnuk', 'wnuczka');
  if (db === 0) return da === 1 ? g('ojciec', 'matka', 'rodzic') : pra(da - 2) + g('dziadek', 'babcia');
  if (da === 1 && db === 1) return half ? g('brat przyrodni', 'siostra przyrodnia', 'rodzeństwo przyrodnie') : g('brat', 'siostra', 'rodzeństwo');
  if (da === 1) return db === 2 ? g('bratanek lub siostrzeniec', 'bratanica lub siostrzenica') : `${g('wnuk', 'wnuczka')} rodzeństwa${db > 3 ? ` (${db - 1} pokolenia)` : ''}`;
  if (db === 1) return da === 2 ? g('wujek', 'ciocia') : `${g('brat', 'siostra')} ${pra(da - 3)}dziadków`;
  const deg = Math.min(da, db) - 1; const diff = Math.abs(da - db);
  const base = deg === 1 ? g('kuzyn', 'kuzynka') : `${g('kuzyn', 'kuzynka')} ${deg}. stopnia`;
  if (!diff) return base;
  return `${base}, ${diff} ${diff === 1 ? 'pokolenie' : diff < 5 ? 'pokolenia' : 'pokoleń'} ${db > da ? 'niżej' : 'wyżej'}`;
};

const NAMERS: Record<Lang, Namer> = { fr, en, es, de, it, pt, pl };

/** Name of the relationship in the given (or current) language. */
export function relName(r: Rel, sex: Sex, lang: Lang = currentLang()): string { return NAMERS[lang](r, sex); }

export interface Kinship { rel: Rel; label: string; path: string[] | null; common?: string[] }

function relate(d: TreeData, aId: string, bId: string): { rel: Rel; path: string[] | null; common?: string[] } {
  const a = d.persons.get(aId); const b = d.persons.get(bId);
  if (!a || !b) return { rel: { k: 'unknown' }, path: null };
  if (aId === bId) return { rel: { k: 'same' }, path: [aId] };
  for (const fid of a.fams) { const f = d.families.get(fid); if (f && spouseIn(f, aId) === bId) return { rel: { k: 'spouse' }, path: [aId, bId] }; }
  const A = ancestorsWithDepth(d, aId); const B = ancestorsWithDepth(d, bId);
  let best: { id: string; da: number; db: number } | null = null;
  for (const [id, da] of A) {
    const db = B.get(id);
    if (db === undefined) continue;
    if (!best || da + db < best.da + best.db) best = { id, da, db };
  }
  if (best) {
    const common = [...A.entries()].filter(([id, da]) => B.get(id) !== undefined && da === best!.da && B.get(id) === best!.db).map(([id]) => id);
    const half = common.length === 1 && best.da > 0 && best.db > 0;
    return { rel: { k: 'blood', da: best.da, db: best.db, half }, path: relationshipPath(d, aId, bId), common };
  }
  const spouses = a.fams.map((fid) => { const f = d.families.get(fid); return f ? spouseIn(f, aId) : undefined; }).filter(Boolean) as string[];
  for (const sid of spouses) {
    const S = ancestorsWithDepth(d, sid, 2);
    if (S.get(bId) === 1) return { rel: { k: 'parentInLaw' }, path: relationshipPath(d, aId, bId) };
    const sp = d.persons.get(sid)!;
    const { fam } = parentsOf(d, sp);
    if (fam && fam.children.includes(bId)) return { rel: { k: 'siblingInLaw' }, path: relationshipPath(d, aId, bId) };
  }
  for (const fid of b.fams) {
    const f = d.families.get(fid);
    const bs = f ? spouseIn(f, bId) : undefined;
    if (!bs) continue;
    const BS = ancestorsWithDepth(d, bs, 1);
    if (BS.get(aId) === 1) return { rel: { k: 'childInLaw' }, path: relationshipPath(d, aId, bId) };
    const ap = parentsOf(d, a).fam;
    if (ap && ap.children.includes(bs)) return { rel: { k: 'siblingInLaw' }, path: relationshipPath(d, aId, bId) };
  }
  const path = relationshipPath(d, aId, bId);
  return { rel: path ? { k: 'affinity' } : { k: 'none' }, path };
}

export function kinship(d: TreeData, aId: string, bId: string, lang?: Lang): Kinship {
  const r = relate(d, aId, bId);
  const b = d.persons.get(bId);
  return { ...r, label: relName(r.rel, b?.sex ?? 'U', lang) };
}
