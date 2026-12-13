// Tools: consistency checker, missing facts, duplicates, statistics; merge & kinship dialogs.
import { useMemo, useState } from 'preact/hooks';
import { closeModal, openModal, rootId, select, setRoot, setView, store, toast, version } from '../state';
import { CHECKS, findDuplicates, missingFacts, runChecks, type Severity } from '../model/checker';
import { displayName } from '../model/settings';
import { Avatar, Empty, Modal, PersonPicker } from './common';
import { Icon } from './icons';
import { VerificationTab } from './verify';
import { birthEvent, lifeSpan, ancestorDepth } from '../model/relations';
import { formatDate, yearNum, ageBetween } from '../model/dates';
import { allSurnames } from '../model/search';
import { mergePersons } from '../model/ops';
import { kinship } from '../model/kinship';
import type { Person } from '../model/types';
import { tr, trn, trj, fmtNum, currentLang } from '../i18n';

type Tab = 'checker' | 'missing' | 'verif' | 'dups' | 'stats';

export function ToolsView() {
  const [tab, setTab] = useState<Tab>('checker');
  const s = store.value!;
  void version.value;
  return (
    <div class="page">
      <div class="page-inner">
        <h1>{tr('Outils de l\'arbre')}</h1>
        <p class="sub">{tr('Vérifiez la cohérence de vos données, complétez les informations manquantes et repérez les doublons. Tout est calculé sur votre appareil.')}</p>
        <div class="cards tools-cards" style={{ marginBottom: 20 }}>
          {([
            ['checker', 'alert', tr('Vérificateur de cohérence'), tr('Dates impossibles, âges improbables, liens incohérents.')],
            ['missing', 'sparkle', tr('Faits manquants'), tr('Ancêtres directs sans date, lieu ou parents.')],
            ['verif', 'check', tr('Sources vérifiées'), tr('Faits vérifiés par IA à valider, faits modifiés à revérifier.')],
            ['dups', 'merge', tr('Doublons possibles'), tr('Personnes probablement saisies deux fois.')],
            ['stats', 'chart', tr('Statistiques'), tr('Chiffres clés, noms et lieux les plus fréquents.')],
          ] as const).map(([k, ic, t, d]) => (
            <div class={`tcard ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
              <div class="choice" style={{ border: 0, padding: 0, background: 'none' }}><div class="ic"><Icon name={ic} /></div></div>
              <h3>{t}</h3><p>{d}</p>
            </div>
          ))}
        </div>
        {tab === 'checker' && <Checker />}
        {tab === 'missing' && <Missing />}
        {tab === 'verif' && <VerificationTab />}
        {tab === 'dups' && <Dups />}
        {tab === 'stats' && <Stats />}
      </div>
    </div>
  );
  void s;
}

function goTo(id: string) { select(id); setRoot(id); setView('family'); }

const SEV: Record<Severity, [string, string]> = { error: ['err', tr('Erreur')], warning: ['warn', tr('Avertissement')], notice: ['', tr('Remarque')] };

function Checker() {
  const s = store.value!;
  const v = version.value;
  const [disabled, setDisabled] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem('rootlet.checks.off') ?? '[]')); } catch { return new Set(); } });
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const [showSettings, setShowSettings] = useState(false);
  const [limit, setLimit] = useState(200);
  const issues = useMemo(() => runChecks(s.data, disabled), [v, disabled]);
  const counts = { error: 0, warning: 0, notice: 0 } as Record<Severity, number>;
  for (const i of issues) counts[i.severity]++;
  const list = issues.filter((i) => filter === 'all' || i.severity === filter);
  const toggle = (k: string) => { const n = new Set(disabled); if (n.has(k)) n.delete(k); else n.add(k); setDisabled(n); localStorage.setItem('rootlet.checks.off', JSON.stringify([...n])); };
  return (
    <div class="box">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div class="seg">
          <button class={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>{tr('Tout ({0})', issues.length)}</button>
          <button class={filter === 'error' ? 'on' : ''} onClick={() => setFilter('error')}>{tr('Erreurs ({0})', counts.error)}</button>
          <button class={filter === 'warning' ? 'on' : ''} onClick={() => setFilter('warning')}>{tr('Avertissements ({0})', counts.warning)}</button>
          <button class={filter === 'notice' ? 'on' : ''} onClick={() => setFilter('notice')}>{tr('Remarques ({0})', counts.notice)}</button>
        </div>
        <div style={{ flex: 1 }} />
        <button class="btn sm" onClick={() => setShowSettings(!showSettings)}><Icon name="settings" />{tr('Contrôles')}</button>
      </div>
      {showSettings && (
        <div class="ev-card" style={{ columns: 2 }}>
          {CHECKS.map((c) => <label class="check" style={{ breakInside: 'avoid' }}><input type="checkbox" checked={!disabled.has(c.key)} onChange={() => toggle(c.key)} />{c.label}</label>)}
        </div>
      )}
      {!list.length && <Empty icon="check" title={tr('Aucun problème détecté')}>{tr('Votre arbre semble cohérent pour les contrôles sélectionnés.')}</Empty>}
      {list.slice(0, limit).map((i) => (
        <div class="issue">
          <span class={`pill ${SEV[i.severity][0]}`}>{SEV[i.severity][1]}</span>
          <div class="grow"><b style={{ fontWeight: 600 }}>{CHECKS.find((c) => c.key === i.check)?.label}</b><div class="muted">{i.message}</div></div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button class="btn sm" onClick={() => openModal({ type: 'person', pid: i.persons[0] })}><Icon name="edit" />{tr('Corriger')}</button>
            <button class="icon-btn sm" title={tr('Voir dans l\'arbre')} onClick={() => goTo(i.persons[0])}><Icon name="target" /></button>
          </div>
        </div>
      ))}
      {list.length > limit && <div style={{ textAlign: 'center', marginTop: 12 }}><button class="btn" onClick={() => setLimit(limit + 300)}>{tr('Afficher plus ({0} restants)', list.length - limit)}</button></div>}
    </div>
  );
}

function Missing() {
  const s = store.value!;
  const v = version.value;
  const [scope, setScope] = useState<'direct' | 'all'>('direct');
  const [limit, setLimit] = useState(150);
  const r = rootId.value;
  const list = useMemo(() => missingFacts(s.data, scope === 'direct' ? r : undefined), [v, scope, r]);
  return (
    <div class="box">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
        <div class="seg">
          <button class={scope === 'direct' ? 'on' : ''} onClick={() => setScope('direct')}>{tr('Ancêtres directs de {0}', displayName(s.data.persons.get(r ?? '')))}</button>
          <button class={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>{tr('Tout l\'arbre')}</button>
        </div>
        <span class="muted">{trn(list.length, '{0} personne à compléter', '{0} personnes à compléter')}</span>
      </div>
      {!list.length && <Empty icon="check" title={tr('Rien à signaler')}>{tr('Toutes les informations essentielles sont renseignées.')}</Empty>}
      {list.slice(0, limit).map((m) => (
        <div class="issue" style={{ alignItems: 'center' }}>
          <Avatar p={m.person} size={36} />
          <div class="grow"><b style={{ fontWeight: 600 }}>{displayName(m.person)}</b> <span class="muted">{lifeSpan(m.person)}</span>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>{m.missing.map((x) => <span class="pill">{x}</span>)}</div></div>
          <button class="btn sm" onClick={() => openModal({ type: 'person', pid: m.person.id })}><Icon name="edit" />{tr('Compléter')}</button>
          <button class="icon-btn sm" title={tr('Voir dans l\'arbre')} onClick={() => goTo(m.person.id)}><Icon name="target" /></button>
        </div>
      ))}
      {list.length > limit && <div style={{ textAlign: 'center', marginTop: 12 }}><button class="btn" onClick={() => setLimit(limit + 300)}>{tr('Afficher plus')}</button></div>}
    </div>
  );
}

function Dups() {
  const s = store.value!;
  const v = version.value;
  const [ignored, setIgnored] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem('rootlet.dups.ignored') ?? '[]')); } catch { return new Set(); } });
  const list = useMemo(() => findDuplicates(s.data), [v]).filter(([a, b]) => !ignored.has(a.id + '|' + b.id));
  const ignore = (a: Person, b: Person) => { const n = new Set(ignored); n.add(a.id + '|' + b.id); setIgnored(n); localStorage.setItem('rootlet.dups.ignored', JSON.stringify([...n])); };
  return (
    <div class="box">
      {!list.length && <Empty icon="check" title={tr('Aucun doublon probable')} />}
      {list.slice(0, 200).map(([a, b]) => (
        <div class="issue" style={{ alignItems: 'center' }}>
          <Avatar p={a} size={34} />
          <div class="grow">
            <b style={{ fontWeight: 600 }}>{displayName(a)}</b> <span class="muted">{lifeSpan(a) || '—'}</span>
            <div class="muted" style={{ fontSize: 12.5 }}>{tr('et {0}', displayName(b) + (lifeSpan(b) ? ` (${lifeSpan(b)})` : ''))}</div>
          </div>
          <button class="btn sm" onClick={() => openModal({ type: 'merge', a: a.id, b: b.id })}><Icon name="merge" />{tr('Comparer et fusionner')}</button>
          <button class="btn sm ghost" onClick={() => ignore(a, b)}>{tr('Ignorer')}</button>
        </div>
      ))}
    </div>
  );
}

function Stats() {
  const s = store.value!;
  const v = version.value;
  const st = useMemo(() => {
    const d = s.data;
    let m = 0, f = 0, living = 0, withPhoto = 0, ages: number[] = [];
    let oldest: Person | undefined; let oldestY = Infinity;
    const places = new Map<string, number>();
    const decades = new Map<number, number>();
    for (const p of d.persons.values()) {
      if (p.sex === 'M') m++; else if (p.sex === 'F') f++;
      if (!p.deceased) living++;
      if (p.photo) withPhoto++;
      const b = birthEvent(p);
      const y = yearNum(b?.date);
      if (y !== undefined) { if (y < oldestY) { oldestY = y; oldest = p; } const dec = Math.floor(y / 10) * 10; decades.set(dec, (decades.get(dec) ?? 0) + 1); }
      if (b?.place) { const k = b.place.split(',')[0].trim(); places.set(k, (places.get(k) ?? 0) + 1); }
      const de = p.events.find((e) => e.type === 'DEAT')?.date;
      if (b?.date && de) { const a = ageBetween(b.date, de); if (a !== undefined && a >= 0 && a < 120) ages.push(a); }
    }
    const avg = ages.length ? Math.round(ages.reduce((x, y) => x + y, 0) / ages.length) : undefined;
    return {
      total: d.persons.size, families: d.families.size, m, f, living, withPhoto, avg, oldest, oldestY,
      gens: rootId.value ? ancestorDepth(d, rootId.value) + 1 : 0,
      surnames: allSurnames(d).slice(0, 15),
      places: [...places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12),
      decades: [...decades.entries()].sort((a, b) => a[0] - b[0]),
    };
  }, [v]);
  const maxDec = Math.max(1, ...st.decades.map((x) => x[1]));
  return (
    <div>
      <div class="stat-grid">
        <div class="stat"><b>{fmtNum(st.total)}</b><span>{tr('personnes')}</span></div>
        <div class="stat"><b>{fmtNum(st.families)}</b><span>{tr('familles')}</span></div>
        <div class="stat"><b>{fmtNum(st.m)} / {fmtNum(st.f)}</b><span>{tr('hommes / femmes')}</span></div>
        <div class="stat"><b>{fmtNum(st.living)}</b><span>{tr('personnes en vie')}</span></div>
        <div class="stat"><b>{st.gens}</b><span>{tr('générations d\'ancêtres')}</span></div>
        <div class="stat"><b>{st.avg ? trn(st.avg, '{0} an', '{0} ans') : '—'}</b><span>{tr('âge moyen au décès')}</span></div>
        <div class="stat"><b>{fmtNum(st.withPhoto)}</b><span>{tr('avec photo')}</span></div>
        <div class="stat"><b>{st.oldestY === Infinity ? '—' : st.oldestY}</b><span>{tr('naissance la plus ancienne')}{st.oldest ? ` (${displayName(st.oldest)})` : ''}</span></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <div class="box"><h3 style={{ marginTop: 0, fontSize: 15 }}>{tr('Noms de famille les plus fréquents')}</h3>
          {st.surnames.map((x) => <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid var(--border)' }}><span>{x.name}</span><b>{x.count}</b></div>)}</div>
        <div class="box"><h3 style={{ marginTop: 0, fontSize: 15 }}>{tr('Lieux de naissance les plus fréquents')}</h3>
          {st.places.map(([k, n]) => <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid var(--border)' }}><span>{k}</span><b>{n}</b></div>)}</div>
        <div class="box" style={{ gridColumn: '1 / -1' }}><h3 style={{ marginTop: 0, fontSize: 15 }}>{tr('Naissances par décennie')}</h3>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 160, overflowX: 'auto' }}>
            {st.decades.map(([dec, n]) => (
              <div title={`${dec}s : ${n}`} style={{ flex: '1 0 14px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                <div style={{ width: '100%', height: `${(n / maxDec) * 120}px`, background: 'var(--accent)', borderRadius: '4px 4px 0 0', opacity: 0.85, minHeight: 2 }} />
                <span style={{ fontSize: 9.5, color: 'var(--text-3)', writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>{dec}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- merge dialog ----------------
export function MergeDialog({ a, b: b0 }: { a: string; b?: string }) {
  const s = store.value!;
  void version.value;
  const [b, setB] = useState<string | undefined>(b0);
  const [keep, setKeep] = useState<'a' | 'b'>('a');
  const pa = s.data.persons.get(a); const pb = b ? s.data.persons.get(b) : undefined;
  if (!pa) return null;
  if (!pb) return (
    <Modal title={tr('Fusionner {0} avec…', displayName(pa))}>
      <div class="modal-b"><p class="muted" style={{ marginTop: 0 }}>{tr('Choisissez le doublon à fusionner avec cette personne.')}</p><PersonPicker autoFocus exclude={new Set([a])} onPick={(p) => setB(p.id)} /></div>
    </Modal>
  );
  const rows: [string, (p: Person) => string][] = [
    [tr('Nom complet'), (p) => displayName(p)], [tr('Sexe'), (p) => (p.sex === 'M' ? tr('Homme') : p.sex === 'F' ? tr('Femme') : tr('Inconnu'))],
    [tr('Naissance'), (p) => { const e = birthEvent(p); return [formatDate(e?.date), e?.place].filter(Boolean).join(', '); }],
    [tr('Décès'), (p) => { const e = p.events.find((x) => x.type === 'DEAT'); return [formatDate(e?.date), e?.place].filter(Boolean).join(', ') || (p.deceased ? tr('Décédé(e)') : ''); }],
    [tr('Événements'), (p) => String(p.events.length)], [tr('Unions'), (p) => String(p.fams.length)], [tr('Parents'), (p) => (p.famc.length ? tr('Oui') : tr('Non'))], [tr('Photos'), (p) => String(p.photos.length)],
  ];
  const doMerge = () => {
    const [k, dr] = keep === 'a' ? [pa, pb] : [pb, pa];
    s.transact(tr('Fusion de {0}', displayName(k)), (tx) => mergePersons(tx, k.id, dr.id));
    closeModal();
    select(k.id);
    toast(tr('Les deux fiches ont été fusionnées.'), { action: { label: tr('Annuler'), run: () => s.undo() } });
  };
  return (
    <Modal wide title={tr('Fusionner deux fiches')} footer={<><div class="grow" /><button class="btn" onClick={closeModal}>{tr('Annuler')}</button><button class="btn primary" onClick={doMerge}><Icon name="merge" />{tr('Fusionner')}</button></>}>
      <div class="modal-b">
        <p class="muted" style={{ marginTop: 0 }}>{tr('La fiche conservée garde ses informations ; les champs vides sont complétés avec l\'autre fiche, et tous les liens familiaux sont regroupés.')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 1fr', gap: 0, border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ background: 'var(--surface-2)' }} />
          {([['a', pa], ['b', pb]] as const).map(([k, p]) => (
            <label style={{ padding: 12, background: keep === k ? 'var(--accent-soft)' : 'var(--surface-2)', display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', borderLeft: '1px solid var(--border)' }}>
              <input type="radio" checked={keep === k} onChange={() => setKeep(k)} style={{ accentColor: 'var(--accent)' }} />
              <Avatar p={p} size={32} /><b>{tr('Conserver cette fiche')}</b>
            </label>
          ))}
          {rows.map(([label, fn]) => <>
            <div style={{ padding: '9px 12px', borderTop: '1px solid var(--border)', color: 'var(--text-2)', fontSize: 13 }}>{label}</div>
            <div style={{ padding: '9px 12px', borderTop: '1px solid var(--border)', borderLeft: '1px solid var(--border)' }}>{fn(pa) || <span class="muted-3">—</span>}</div>
            <div style={{ padding: '9px 12px', borderTop: '1px solid var(--border)', borderLeft: '1px solid var(--border)' }}>{fn(pb) || <span class="muted-3">—</span>}</div>
          </>)}
        </div>
      </div>
    </Modal>
  );
}

// ---------------- kinship dialog ----------------
export function KinshipDialog({ a, b: b0 }: { a: string; b?: string }) {
  const s = store.value!;
  const [b, setB] = useState<string | undefined>(b0);
  const pa = s.data.persons.get(a);
  const pb = b ? s.data.persons.get(b) : undefined;
  const k = useMemo(() => (pa && pb ? kinship(s.data, pa.id, pb.id) : null), [a, b]);
  if (!pa) return null;
  return (
    <Modal title={tr('Lien de parenté')}>
      <div class="modal-b">
        {!pb ? <><p class="muted" style={{ marginTop: 0 }}>{trj('Avec qui voulez-vous calculer le lien de parenté de {0} ?', <b>{displayName(pa)}</b>)}</p><PersonPicker autoFocus exclude={new Set([a])} onPick={(p) => setB(p.id)} /></> : (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, margin: '6px 0 18px' }}>
              <div><Avatar p={pa} size={54} /></div><Icon name="route" width={22} style={{ color: 'var(--text-3)' }} /><div><Avatar p={pb} size={54} /></div>
            </div>
            {k!.rel.k === 'none' || k!.rel.k === 'unknown' ? <p style={{ fontSize: 16 }}>{trj('Aucun lien de parenté trouvé entre {0} et {1}.', <b>{displayName(pa)}</b>, <b>{displayName(pb)}</b>)}</p> : currentLang() === 'fr' ? <>
              <p style={{ fontSize: 17, margin: '0 0 4px' }}><b>{displayName(pb)}</b> est {k!.rel.k === 'same' || k!.rel.k === 'affinity' ? '' : /^[aeiouéèêh]/i.test(k!.label) ? "l'" : pb.sex === 'F' ? 'la ' : 'le '}<b style={{ color: 'var(--accent)' }}>{k!.label}</b></p>
              <p class="muted" style={{ margin: 0 }}>{k!.rel.k === 'same' ? 'que' : 'de'} {displayName(pa)}</p>
            </> : <>
              <p class="muted" style={{ margin: '0 0 4px' }}>{trj('Pour {0}, {1} est :', <b>{displayName(pa)}</b>, <b>{displayName(pb)}</b>)}</p>
              <p style={{ fontSize: 20, margin: 0 }}><b style={{ color: 'var(--accent)' }}>{k!.label}</b></p>
            </>}
            {k!.path && k!.path.length > 2 && (
              <div style={{ marginTop: 20, textAlign: 'left' }}>
                <div class="lbl" style={{ marginBottom: 6 }}>{trn(k!.path.length - 1, 'Chemin ({0} lien)', 'Chemin ({0} liens)')}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {k!.path.map((id, i) => <><span class="pill" style={{ cursor: 'pointer' }} onClick={() => { closeModal(); select(id); }}>{displayName(s.data.persons.get(id))}</span>{i < k!.path!.length - 1 && <span class="muted-3">→</span>}</>)}
                </div>
              </div>
            )}
            <div style={{ marginTop: 20 }}><button class="btn sm" onClick={() => setB(undefined)}>{tr('Choisir une autre personne')}</button></div>
          </div>
        )}
      </div>
    </Modal>
  );
}
