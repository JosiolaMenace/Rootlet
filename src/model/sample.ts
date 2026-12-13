// Synthetic family generator (demo tree & performance tests).
import { fingerprint, humanVerification } from './verify';
import type { TreeData } from './types';
import { TreeStore, emptyTree } from './store';
import { addChild, addParent, addPerson, addSpouse, type PersonInput } from './ops';

const M = ['Jean', 'Pierre', 'Louis', 'Joseph', 'François', 'Henri', 'Charles', 'Paul', 'Jacques', 'André', 'Marcel', 'Georges', 'Émile', 'Auguste', 'Léon', 'Victor', 'Gustave', 'Lucien', 'Albert', 'Eugène'];
const F = ['Marie', 'Jeanne', 'Louise', 'Marguerite', 'Anne', 'Germaine', 'Madeleine', 'Suzanne', 'Berthe', 'Lucie', 'Hélène', 'Juliette', 'Clémence', 'Rose', 'Pauline', 'Émilie', 'Alice', 'Camille', 'Joséphine', 'Victorine'];
const S = ['Martin', 'Bernard', 'Dubois', 'Durand', 'Lefebvre', 'Leroy', 'Moreau', 'Petit', 'Roux', 'Fournier', 'Girard', 'Bonnet', 'Lambert', 'Fontaine', 'Rousseau', 'Vincent', 'Muller', 'Lefèvre', 'Faure', 'André', 'Mercier', 'Blanc', 'Guérin', 'Boyer', 'Garnier', 'Chevalier', 'François', 'Legrand', 'Gauthier', 'Garcia'];
const P = ['Lille', 'Roubaix', 'Tourcoing', 'Arras', 'Douai', 'Amiens', 'Paris', 'Lyon', 'Rouen', 'Reims', 'Valenciennes', 'Cambrai', 'Béthune', 'Lens', 'Dunkerque'];

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

/** Generates a tree with ~`target` people: deep ancestry of a root plus collateral branches. */
export function generateTree(target = 500, seed = 42, name = 'Famille Exemple'): TreeData {
  const r = rng(seed);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const store = new TreeStore(emptyTree(name));
  const date = (y: number) => `${1 + Math.floor(r() * 28)} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][Math.floor(r() * 12)]} ${y}`;
  const person = (sex: 'M' | 'F', by: number, surname?: string): PersonInput => {
    const dead = by < 1940 || r() < 0.1;
    const dy = by + 40 + Math.floor(r() * 50);
    return {
      sex, given: sex === 'M' ? pick(M) + (r() < 0.3 ? ' ' + pick(M) : '') : pick(F) + (r() < 0.3 ? ' ' + pick(F) : ''),
      surname: surname ?? pick(S), birthDate: r() < 0.9 ? date(by) : undefined, birthPlace: r() < 0.8 ? pick(P) + ', France' : undefined,
      deceased: dead, deathDate: dead && dy < 2025 ? date(dy) : undefined, deathPlace: dead && r() < 0.6 ? pick(P) + ', France' : undefined,
    };
  };
  const root = store.transact('root', (tx) => addPerson(tx, person('M', 1990, 'Martin')));
  store.data.meta.rootId = root.id; store.data.meta.homeId = root.id;
  let count = 1;
  // ancestors queue
  const queue: { id: string; by: number; g: number }[] = [{ id: root.id, by: 1990, g: 0 }];
  const all: { id: string; by: number; sex: 'M' | 'F' }[] = [{ id: root.id, by: 1990, sex: 'M' }];
  store.transact('gen', (tx) => {
    while (queue.length && count < target * 0.5) {
      const cur = queue.shift()!;
      if (r() < 0.12 && cur.g > 2) continue;
      const me = tx.person(cur.id)!;
      const fy = cur.by - 22 - Math.floor(r() * 15);
      const my = cur.by - 20 - Math.floor(r() * 12);
      const f = addParent(tx, cur.id, person('M', fy, me.surname || undefined));
      const m = addParent(tx, cur.id, person('F', my));
      count += 2;
      queue.push({ id: f.id, by: fy, g: cur.g + 1 }, { id: m.id, by: my, g: cur.g + 1 });
      all.push({ id: f.id, by: fy, sex: 'M' }, { id: m.id, by: my, sex: 'F' });
      // siblings
      const nsib = Math.floor(r() * 4);
      const fam = tx.person(cur.id)!.famc[0].fam;
      for (let i = 0; i < nsib; i++) {
        const sex = r() < 0.5 ? 'M' : 'F';
        const by = cur.by + Math.floor((r() - 0.5) * 16);
        const s = addChild(tx, f.id, person(sex, by, tx.person(f.id)!.surname), fam);
        count++;
        all.push({ id: s.id, by, sex });
      }
    }
    // collateral descendants
    let i = 0;
    while (count < target && i < all.length * 4) {
      const c = all[Math.floor(r() * all.length)];
      i++;
      const p = tx.person(c.id)!;
      if (c.by > 2000) continue;
      let famId = p.fams[0];
      if (!famId) {
        const sp = addSpouse(tx, c.id, person(c.sex === 'M' ? 'F' : 'M', c.by + Math.floor((r() - 0.5) * 8), c.sex === 'F' ? undefined : undefined));
        famId = sp.fam.id; count++;
      }
      const by = c.by + 22 + Math.floor(r() * 15);
      if (by > 2024) continue;
      const sex = r() < 0.5 ? 'M' : 'F';
      const fam = tx.family(famId)!;
      const father = fam.husb ? tx.person(fam.husb) : undefined;
      const k = addChild(tx, c.id, person(sex, by, father?.surname ?? p.surname), famId);
      count++;
      all.push({ id: k.id, by, sex });
    }
  });
  // A few sourced births, some checked by an AI agent or validated by hand (shows the verification marks).
  for (const p of store.data.persons.values()) {
    const b = p.events.find((e) => e.type === 'BIRT');
    if (!b || !b.date || !b.place) continue;
    const isRoot = p.id === root.id;
    if (!isRoot && r() > 0.3) continue;
    const year = b.date.match(/\d{4}/)?.[0] ?? '';
    const city = b.place.split(',')[0];
    b.cites = [{ text: `Registre des naissances, ${city}, ${year}`, quay: 3 }];
    const x = isRoot ? 0 : r();
    if (x < 0.45) b.verif = { by: 'ai', agent: 'Claude', date: '13 DEC 2026', method: 'Read the scanned birth register', hash: fingerprint(b) };
    else if (x < 0.7) b.verif = humanVerification(b);
  }
  store.data.meta.count = store.data.persons.size;
  return store.data;
}
