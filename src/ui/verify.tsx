// Verification marks in the interface: discreet badge, editor block, and the review list in Tools.
import { useMemo, useState } from 'preact/hooks';
import type { Citation, GEvent, Person } from '../model/types';
import { citesOf, humanVerification, verifStatus, type VStatus } from '../model/verify';
import { formatDate } from '../model/dates';
import { eventLabel } from '../model/events';
import { displayName } from '../model/settings';
import { setVerification } from '../model/ops';
import { openModal, select, setRoot, setView, store, toast, version } from '../state';
import { Avatar, Empty } from './common';
import { Icon } from './icons';
import { tr, trn } from '../i18n';

/** One line describing who verified an event and when. */
export function verifText(e: GEvent): string {
  const v = e.verif;
  const st = verifStatus(e);
  if (!v || st === 'none') return '';
  if (st === 'stale') return tr('Modifié depuis la vérification : à revérifier');
  if (st === 'unsourced') return tr('Vérification sans source citée : ignorée');
  const when = v.date ? formatDate(v.date, true) : '';
  const base = v.by === 'human'
    ? (when ? tr('Validé par vous le {0}', when) : tr('Validé par vous'))
    : v.agent
      ? (when ? tr('Vérifié par IA ({0}) le {1}', v.agent, when) : tr('Vérifié par IA ({0})', v.agent))
      : (when ? tr('Vérifié par IA le {0}', when) : tr('Vérifié par IA'));
  return v.method ? `${base} · ${v.method}` : base;
}

const BADGE: Record<VStatus, [string, string] | null> = {
  human: ['check', 'vb-human'],
  ai: ['sparkle', 'vb-ai'],
  stale: ['alert', 'vb-stale'],
  unsourced: null,
  none: null,
};

/** Small badge next to an event (nothing when the event is not verified). */
export function VerifBadge({ e }: { e: GEvent }) {
  const st = verifStatus(e);
  const b = BADGE[st];
  if (!b) return null;
  const srcs = citesOf(e).map((c) => c.text).filter(Boolean);
  const title = verifText(e) + (srcs.length ? '\n' + tr('Sources :') + ' ' + srcs.join(' · ') : '');
  return <span class={`vbadge ${b[1]}`} title={title} aria-label={verifText(e)}><Icon name={b[0]} width={11} height={11} /></span>;
}

const QUAY_LABELS = (): [string, string][] => [
  ['', tr('Qualité non précisée')],
  ['3', tr('Preuve directe')],
  ['2', tr('Preuve indirecte')],
  ['1', tr('Douteuse')],
  ['0', tr('Peu fiable')],
];

/** Sources and verification of one event, inside the person editor. */
export function EventSources({ e, onChange }: { e: GEvent; onChange: (patch: Partial<GEvent>) => void }) {
  const cites = citesOf(e);
  const setCites = (list: Citation[]) => onChange({ cites: list, sources: undefined });
  const st = verifStatus(e);
  const hasSource = cites.some((c) => c.text.trim() || c.src);
  return (
    <div class="ev-sources">
      {cites.map((c, i) => (
        <div class="src-row">
          <Icon name="book" width={15} style={{ color: 'var(--text-3)', flex: 'none' }} />
          <input class="input sm" value={c.text} placeholder={tr('ex. Acte de naissance n°42, AD59, Lille 1863')}
            onInput={(x) => { const text = (x.target as HTMLInputElement).value; setCites(cites.map((y, j) => (j === i ? { text, quay: y.quay } : y))); }} />
          <select class="select sm" value={c.quay === undefined ? '' : String(c.quay)} title={tr('Qualité de la source')}
            onChange={(x) => { const v = (x.target as HTMLSelectElement).value; setCites(cites.map((y, j) => (j === i ? { ...y, quay: v === '' ? undefined : (+v as 0 | 1 | 2 | 3) } : y))); }}>
            {QUAY_LABELS().map(([v, l]) => <option value={v}>{l}</option>)}
          </select>
          <button class="icon-btn sm" title={tr('Supprimer')} onClick={() => setCites(cites.filter((_, j) => j !== i))}><Icon name="trash" /></button>
        </div>
      ))}
      <div class="verif-bar">
        <button class="link-btn" onClick={() => setCites([...cites, { text: '' }])}><Icon name="plus" width={14} />{tr('Source')}</button>
        <div style={{ flex: 1 }} />
        {st !== 'none' && <span class={`verif-state vs-${st}`}><VerifBadge e={e} />{verifText(e)}</span>}
        {(st === 'none' || st === 'unsourced' || st === 'stale' || st === 'ai') && (
          <button class="btn sm" disabled={!hasSource} title={hasSource ? '' : tr('Ajoutez d\'abord une source')}
            onClick={() => onChange({ verif: humanVerification(e) })}>
            <Icon name="check" />{st === 'ai' ? tr('Valider') : st === 'stale' ? tr('Revalider') : tr('Marquer comme vérifié')}
          </button>
        )}
        {st !== 'none' && <button class="icon-btn sm" title={tr('Retirer la vérification')} onClick={() => onChange({ verif: undefined })}><Icon name="x" /></button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Tools tab

type Item = { e: GEvent; owner: { person?: string; family?: string }; who: Person[] };

function collect(): Item[] {
  const d = store.value!.data;
  const out: Item[] = [];
  for (const p of d.persons.values()) for (const e of p.events) out.push({ e, owner: { person: p.id }, who: [p] });
  for (const f of d.families.values()) {
    const who = [f.husb, f.wife].map((id) => (id ? d.persons.get(id) : undefined)).filter(Boolean) as Person[];
    for (const e of f.events) out.push({ e, owner: { family: f.id }, who });
  }
  return out;
}

type Filter = 'ai' | 'stale' | 'human' | 'unsourced';

export function VerificationTab() {
  const s = store.value!;
  const v = version.value;
  const [filter, setFilter] = useState<Filter>('ai');
  const [limit, setLimit] = useState(150);
  const all = useMemo(() => collect(), [v]);
  const by = useMemo(() => {
    const m: Record<VStatus, Item[]> = { human: [], ai: [], stale: [], unsourced: [], none: [] };
    for (const it of all) m[verifStatus(it.e)].push(it);
    return m;
  }, [all]);
  const noSource = all.filter((it) => !citesOf(it.e).length).length;
  const list = by[filter];
  const act = (it: Item, verif: ReturnType<typeof humanVerification> | undefined, label: string) => {
    s.transact(label, (tx) => setVerification(tx, it.owner, it.e.id, verif));
    toast(label, { action: { label: tr('Annuler'), run: () => s.undo() } });
  };
  const goTo = (id: string) => { select(id); setRoot(id); setView('family'); };
  return (
    <div class="box">
      <div class="verif-stats">
        <div class="stat"><b>{by.human.length}</b><span>{tr('validés par vous')}</span></div>
        <div class="stat"><b>{by.ai.length}</b><span>{tr('vérifiés par IA')}</span></div>
        <div class="stat"><b>{by.stale.length}</b><span>{tr('à revérifier')}</span></div>
        <div class="stat"><b>{noSource}</b><span>{tr('faits sans source')}</span></div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '14px 0 10px' }}>
        <div class="seg">
          <button class={filter === 'ai' ? 'on' : ''} onClick={() => setFilter('ai')}>{tr('Vérifiés par IA ({0})', by.ai.length)}</button>
          <button class={filter === 'stale' ? 'on' : ''} onClick={() => setFilter('stale')}>{tr('À revérifier ({0})', by.stale.length)}</button>
          <button class={filter === 'human' ? 'on' : ''} onClick={() => setFilter('human')}>{tr('Validés ({0})', by.human.length)}</button>
          {by.unsourced.length > 0 && <button class={filter === 'unsourced' ? 'on' : ''} onClick={() => setFilter('unsourced')}>{tr('Sans source ({0})', by.unsourced.length)}</button>}
        </div>
      </div>
      {!list.length && (
        <Empty icon="check" title={tr('Rien à afficher')}>
          {filter === 'ai' ? tr('Aucun fait vérifié par IA en attente de validation. Les faits marqués par un agent IA dans un fichier GEDCOM apparaissent ici.') : tr('Aucun fait dans cette catégorie.')}
        </Empty>
      )}
      {list.slice(0, limit).map((it) => {
        const p = it.who[0];
        const srcs = citesOf(it.e).map((c) => c.text).filter(Boolean);
        return (
          <div class="issue" style={{ alignItems: 'center' }}>
            {p && <Avatar p={p} size={36} />}
            <div class="grow">
              <b style={{ fontWeight: 600 }}>{eventLabel(it.e.type, it.e.label)}</b> <span class="muted">{it.who.map((x) => displayName(x)).join(' & ')}</span>
              <div class="muted">{[formatDate(it.e.date, true), it.e.place, it.e.value].filter(Boolean).join(' · ')}</div>
              {srcs.length > 0 && <div class="muted-3" style={{ fontSize: 12.5 }}>{tr('Sources :')} {srcs.join(' · ')}</div>}
              <div class="verif-state" style={{ marginTop: 3 }}><VerifBadge e={it.e} />{verifText(it.e)}</div>
            </div>
            {(filter === 'ai' || filter === 'stale') && srcs.length > 0 && (
              <button class="btn sm" onClick={() => act(it, humanVerification(it.e), tr('Fait validé'))}><Icon name="check" />{filter === 'ai' ? tr('Valider') : tr('Revalider')}</button>
            )}
            {p && it.owner.person && <button class="icon-btn sm" title={tr('Modifier')} onClick={() => openModal({ type: 'person', pid: p.id, tab: 'events' })}><Icon name="edit" /></button>}
            <button class="icon-btn sm" title={tr('Retirer la vérification')} onClick={() => act(it, undefined, tr('Vérification retirée'))}><Icon name="x" /></button>
            {p && <button class="icon-btn sm" title={tr('Voir dans l\'arbre')} onClick={() => goTo(p.id)}><Icon name="target" /></button>}
          </div>
        );
      })}
      {list.length > limit && <div style={{ textAlign: 'center', marginTop: 12 }}><button class="btn" onClick={() => setLimit(limit + 300)}>{tr('Afficher plus')}</button></div>}
      <p class="muted" style={{ fontSize: 12.5, marginTop: 16 }}>{trn(by.ai.length + by.human.length, 'Le fait vérifié est exporté en GEDCOM avec sa marque de vérification, lisible par les autres logiciels et les agents IA.', 'Les {0} faits vérifiés sont exportés en GEDCOM avec leur marque de vérification, lisible par les autres logiciels et les agents IA.')}</p>
    </div>
  );
}
