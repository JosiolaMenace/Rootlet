// Virtualized list of all people with sorting & filters.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { openModal, select, selected, setRoot, setView, store, version, settingsVer } from '../state';
import { Avatar, useMenu } from './common';
import { Icon } from './icons';
import { displayName, surnameOf } from '../model/settings';
import { birthEvent, deathEvent } from '../model/relations';
import { formatDate, sortKey } from '../model/dates';
import { norm, searchPersons } from '../model/search';
import type { Person } from '../model/types';
import { addMenuItems, moreMenuItems } from './panel';
import { tr, fmtNum, fmtDay, currentLocale } from '../i18n';

type SortKey = 'surname' | 'given' | 'birth' | 'death' | 'bplace' | 'dplace' | 'updated';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const ROW = 60;

export function ListView() {
  const s = store.value!;
  const v = version.value; void settingsVer.value;
  const [sort, setSort] = useState<SortKey>('surname');
  const [desc, setDesc] = useState(false);
  const [letter, setLetter] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sex, setSex] = useState<'all' | 'M' | 'F' | 'U'>('all');
  const [life, setLife] = useState<'all' | 'living' | 'dead'>('all');
  const [scroll, setScroll] = useState(0);
  const [h, setH] = useState(600);
  const box = useRef<HTMLDivElement>(null);
  const tableTop = useRef<HTMLDivElement>(null);
  const menu = useMenu();

  const rows = useMemo(() => {
    let list: Person[] = q.trim() ? searchPersons(s.data, v, q, 100000) : [...s.data.persons.values()];
    if (letter) list = list.filter((p) => {
      const c = norm(p.surname || '').charAt(0).toUpperCase();
      return letter === '?' ? !p.surname : letter === '#' ? !!p.surname && !LETTERS.includes(c) : c === letter;
    });
    if (sex !== 'all') list = list.filter((p) => p.sex === sex);
    if (life !== 'all') list = list.filter((p) => (life === 'dead' ? p.deceased : !p.deceased));
    const coll = new Intl.Collator(currentLocale(), { sensitivity: 'base' });
    const key = (p: Person): string | number | undefined => {
      switch (sort) {
        case 'surname': return (p.surname || '￿') + ' ' + p.given;
        case 'given': return (p.given || '￿') + ' ' + p.surname;
        case 'birth': return sortKey(birthEvent(p)?.date);
        case 'death': return sortKey(deathEvent(p)?.date);
        case 'bplace': return birthEvent(p)?.place || '￿';
        case 'dplace': return deathEvent(p)?.place || '￿';
        case 'updated': return -p.updated;
      }
    };
    if (!q.trim() || sort !== 'surname') {
      const withKeys = list.map((p) => ({ p, k: key(p) }));
      withKeys.sort((a, b) => {
        if (a.k === undefined && b.k === undefined) return 0;
        if (a.k === undefined) return 1;
        if (b.k === undefined) return -1;
        const r = typeof a.k === 'number' ? (a.k as number) - (b.k as number) : coll.compare(a.k as string, b.k as string);
        return desc ? -r : r;
      });
      list = withKeys.map((x) => x.p);
    }
    return list;
  }, [v, sort, desc, letter, q, sex, life]);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const top = tableTop.current ? tableTop.current.offsetTop + 42 : 200;
  const start = Math.max(0, Math.floor((scroll - top) / ROW) - 10);
  const end = Math.min(rows.length, Math.ceil((scroll - top + h) / ROW) + 10);
  const head = (k: SortKey, label: string) => (
    <button class={sort === k ? 'on' : ''} onClick={() => { if (sort === k) setDesc(!desc); else { setSort(k); setDesc(false); } }}>
      {label}{sort === k && <Icon name="chevDown" width={13} style={{ transform: desc ? 'rotate(180deg)' : '' }} />}
    </button>
  );
  const fmtEv = (e?: { date?: string; place?: string }) => (
    <div class="cell"><div>{formatDate(e?.date) || <span class="muted-3">—</span>}</div>{e?.place && <small>{e.place}</small>}</div>
  );
  return (
    <div class="content">
      <div class="list-wrap" ref={box} onScroll={(e) => setScroll((e.target as HTMLElement).scrollTop)}>
        <div class="list-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 22, letterSpacing: '-.02em', flex: 1 }}>{tr('Toutes les personnes')} <span class="muted" style={{ fontWeight: 500, fontSize: 15 }}>· {fmtNum(rows.length)}{rows.length !== s.data.persons.size ? tr(' sur {0}', fmtNum(s.data.persons.size)) : ''}</span></h1>
            <div class="search" style={{ width: 280 }}>
              <Icon name="search" />
              <input placeholder={tr('Filtrer la liste…')} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
            </div>
            <button class="btn" onClick={() => openModal({ type: 'quickAdd', relation: 'person' })}><Icon name="userPlus" />{tr('Nouvelle personne')}</button>
          </div>
          <div class="chip-filter">
            <div class="seg">
              {([['all', tr('Tous')], ['M', tr('Hommes')], ['F', tr('Femmes')], ['U', tr('Inconnu')]] as const).map(([k, l]) => <button class={sex === k ? 'on' : ''} onClick={() => setSex(k)}>{l}</button>)}
            </div>
            <div class="seg">
              {([['all', tr('Tous')], ['living', tr('En vie')], ['dead', tr('Décédés')]] as const).map(([k, l]) => <button class={life === k ? 'on' : ''} onClick={() => setLife(k)}>{l}</button>)}
            </div>
          </div>
          <div class="letters">
            <button class={!letter ? 'on' : ''} style={{ width: 'auto', padding: '0 10px' }} onClick={() => setLetter(null)}>{tr('Tous')}</button>
            {LETTERS.map((l) => <button class={letter === l ? 'on' : ''} onClick={() => setLetter(letter === l ? null : l)}>{l}</button>)}
            <button class={letter === '#' ? 'on' : ''} title={tr('Autres')} onClick={() => setLetter(letter === '#' ? null : '#')}>#</button>
            <button class={letter === '?' ? 'on' : ''} title={tr('Nom inconnu')} onClick={() => setLetter(letter === '?' ? null : '?')}>?</button>
          </div>
          <div class="ptable" ref={tableTop}>
            <div class="th">
              <div style={{ display: 'flex', gap: 14 }}>{head('surname', tr('Nom'))}{head('given', tr('Prénom'))}</div>
              <div style={{ display: 'flex', gap: 14 }}>{head('birth', tr('Naissance'))}{head('bplace', tr('Lieu'))}</div>
              <div class="hide-sm" style={{ display: 'flex', gap: 14 }}>{head('death', tr('Décès'))}{head('dplace', tr('Lieu'))}</div>
              <div class="hide-sm">{head('updated', tr('Modifié'))}</div>
              <div />
            </div>
            <div style={{ height: rows.length * ROW, position: 'relative' }}>
              {rows.slice(start, end).map((p, i) => {
                const idx = start + i;
                return (
                  <div class={`tr ${selected.value === p.id ? 'sel' : ''}`} style={{ position: 'absolute', top: idx * ROW, left: 0, right: 0 }}
                    onClick={() => select(p.id)} onDblClick={() => { setRoot(p.id); setView('family'); }}>
                    <div class="cell-name">
                      <Avatar p={p} size={36} />
                      <div style={{ minWidth: 0 }}><b>{surnameOf(p) ? <>{p.given} <span style={{ fontWeight: 700 }}>{surnameOf(p)}</span></> : displayName(p)}</b>
                        <small class="muted" style={{ fontSize: 12 }}>{p.sex === 'M' ? tr('Homme') : p.sex === 'F' ? tr('Femme') : tr('Sexe inconnu')}{p.deceased ? (p.sex === 'F' ? tr(' · décédée') : tr(' · décédé')) : ''}</small></div>
                    </div>
                    {fmtEv(birthEvent(p))}
                    <div class="hide-sm">{fmtEv(deathEvent(p))}</div>
                    <div class="cell hide-sm muted">{fmtDay(p.updated)}</div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <button class="icon-btn sm" aria-label={tr('Actions')} onClick={(e) => menu.open(e, [
                        { label: tr('Voir dans l’arbre'), icon: 'family', onClick: () => { setRoot(p.id); setView('family'); } },
                        { label: tr('Modifier'), icon: 'edit', onClick: () => openModal({ type: 'person', pid: p.id }) },
                        { sep: true, label: '' },
                        ...addMenuItems(p),
                        { sep: true, label: '' },
                        ...moreMenuItems(p).filter((x) => x.label !== 'Centrer l’arbre sur cette personne'),
                      ], 'right')}><Icon name="more" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
            {!rows.length && <div class="empty-res" style={{ padding: 40 }}>{tr('Aucune personne ne correspond à ces filtres.')}</div>}
          </div>
        </div>
      </div>
      {menu.node}
    </div>
  );
}
