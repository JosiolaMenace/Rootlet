// Left side panel: summary of the selected person (like MyHeritage's profile drawer).
import { useState } from 'preact/hooks';
import { openModal, panelOpen, select, selected, setRoot, setView, store, version, rootId, confirmDialog, toast, view } from '../state';
import { Avatar, useMenu } from './common';
import { Icon } from './icons';
import { displayName } from '../model/settings';
import { ageText, birthEvent, deathEvent, immediateFamily, lifeSpan, parentFamily } from '../model/relations';
import { formatDate, ageBetween, sortKey } from '../model/dates';
import { eventLabel } from '../model/events';
import { deletePerson } from '../model/ops';
import { pickPhotos } from './editor';
import type { GEvent, Person } from '../model/types';

export function addMenuItems(p: Person, extra = true) {
  const s = store.value!;
  const pf = parentFamily(s.data, p);
  const items = [
    ...(!pf?.husb ? [{ label: 'Ajouter le père', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'father', anchor: p.id }) }] : []),
    ...(!pf?.wife ? [{ label: 'Ajouter la mère', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'mother', anchor: p.id }) }] : []),
    { label: 'Ajouter un frère', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'brother', anchor: p.id }) },
    { label: 'Ajouter une sœur', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'sister', anchor: p.id }) },
    { label: 'Ajouter un conjoint', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'spouse', anchor: p.id }) },
    { label: 'Ajouter un fils', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'son', anchor: p.id }) },
    { label: 'Ajouter une fille', icon: 'userPlus', onClick: () => openModal({ type: 'quickAdd', relation: 'daughter', anchor: p.id }) },
  ];
  void extra;
  return items as any[];
}

export function moreMenuItems(p: Person) {
  const s = store.value!;
  return [
    { label: 'Centrer l’arbre sur cette personne', icon: 'target', onClick: () => { setRoot(p.id); if (view.value === 'list' || view.value === 'tools' || view.value === 'charts') setView('family'); } },
    { label: 'Définir comme personne de départ', icon: 'home', onClick: () => { s.transact('Personne de départ', (tx) => tx.setMeta({ homeId: p.id })); toast(`${displayName(p)} est la personne de départ de l'arbre.`); } },
    { label: 'Ajouter une photo', icon: 'camera', onClick: () => pickPhotos(p.id) },
    { sep: true, label: '' },
    { label: 'Relier à une personne existante', icon: 'link', onClick: () => openModal({ type: 'link', relation: 'person', anchor: p.id }) },
    { label: 'Gérer les parents', icon: 'users', onClick: () => openModal({ type: 'parents', pid: p.id }) },
    { label: 'Fusionner avec un doublon…', icon: 'merge', onClick: () => openModal({ type: 'merge', a: p.id }) },
    { label: 'Calculer un lien de parenté…', icon: 'route', onClick: () => openModal({ type: 'relationship', a: p.id }) },
    { sep: true, label: '' },
    { label: 'Supprimer cette personne', icon: 'trash', danger: true, onClick: () => confirmDialog('Supprimer cette personne ?', `${displayName(p)} sera retiré(e) de l'arbre ainsi que ses liens familiaux.`, 'Supprimer', () => {
      s.transact(`Suppression de ${displayName(p)}`, (tx) => deletePerson(tx, p.id));
      toast(`${displayName(p)} a été supprimé(e).`, { action: { label: 'Annuler', run: () => s.undo() } });
    }) },
  ];
}

export function PersonPanel() {
  const s = store.value;
  void version.value;
  const menu = useMenu();
  const [showAllFam, setShowAllFam] = useState(true);
  const pid = selected.value;
  const p = pid && s ? s.data.persons.get(pid) : undefined;
  return (
    <aside class={`panel ${panelOpen.value ? '' : 'closed'}`} aria-label="Fiche de la personne">
      <button class="panel-toggle" onClick={() => { panelOpen.value = !panelOpen.value; }} title={panelOpen.value ? 'Masquer le panneau' : 'Afficher le panneau'}><Icon name="chevLeft" /></button>
      <div class="panel-body">
        {!p ? (
          <div style={{ padding: 30, color: 'var(--text-2)', textAlign: 'center' }}>Sélectionnez une personne dans l'arbre pour afficher sa fiche.</div>
        ) : <PanelContent p={p} menu={menu} showAllFam={showAllFam} setShowAllFam={setShowAllFam} />}
      </div>
      {menu.node}
    </aside>
  );
}

function PanelContent({ p, menu, showAllFam, setShowAllFam }: { p: Person; menu: ReturnType<typeof useMenu>; showAllFam: boolean; setShowAllFam: (v: boolean) => void }) {
  const s = store.value!;
  const d = s.data;
  const b = birthEvent(p); const de = deathEvent(p);
  const fam = immediateFamily(d, p);
  const famEvents: (GEvent & { with?: string })[] = [];
  for (const fid of p.fams) {
    const f = d.families.get(fid);
    if (!f) continue;
    const sp = f.husb === p.id ? f.wife : f.husb;
    for (const e of f.events) famEvents.push({ ...e, with: sp ? displayName(d.persons.get(sp)) : undefined });
  }
  const events: (GEvent & { with?: string })[] = [...p.events.filter((e) => e.type !== 'OCCU' || e.date), ...famEvents].sort((a, c) => (sortKey(a.date) ?? 9e9) - (sortKey(c.date) ?? 9e9));
  const occ = p.events.find((e) => e.type === 'OCCU' && e.value)?.value;
  const age = ageText(p);
  const isRoot = rootId.value === p.id;
  return (
    <div key={p.id} style={{ animation: 'fadein .25s' }}>
      <div class="pp-head">
        <div style={{ position: 'relative', cursor: 'pointer' }} onClick={() => (p.photo ? openModal({ type: 'photo', photoId: p.photo }) : pickPhotos(p.id))} title={p.photo ? 'Voir la photo' : 'Ajouter une photo'}>
          <Avatar p={p} size={68} />
          {!p.photo && <span style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)', display: 'grid', placeItems: 'center' }}><Icon name="camera" width={13} /></span>}
        </div>
        <div style={{ minWidth: 0 }}>
          <h2>{displayName(p)}</h2>
          <div class="pp-facts">
            {b && (b.date || b.place) && <span><span class="muted-3">✱</span>{[formatDate(b.date), b.place].filter(Boolean).join(' · ')}{!p.deceased && age ? ` (${age})` : ''}</span>}
            {(p.deceased || de) && <span><span class="muted-3">✝</span>{de && (de.date || de.place) ? [formatDate(de.date), de.place].filter(Boolean).join(' · ') : p.sex === 'F' ? 'Décédée' : 'Décédé'}{p.deceased && age ? ` (${age})` : ''}</span>}
            {occ && <span><span class="muted-3">⚒</span>{occ}</span>}
          </div>
          {!isRoot && <button class="link-btn" style={{ marginTop: 8, fontSize: 13 }} onClick={() => setRoot(p.id)}>Centrer l'arbre ici →</button>}
        </div>
      </div>
      <div class="pp-actions">
        <button onClick={() => openModal({ type: 'person', pid: p.id })}><i><Icon name="profile" /></i>Profil</button>
        <button onClick={() => openModal({ type: 'person', pid: p.id, tab: 'info' })}><i><Icon name="edit" /></i>Modifier</button>
        <button onClick={(e) => menu.open(e, addMenuItems(p))}><i><Icon name="userPlus" /></i>Ajouter</button>
        <button onClick={(e) => menu.open(e, moreMenuItems(p))}><i><Icon name="more" /></i>Plus</button>
      </div>

      <div class="sec">
        <div class="sec-h"><h3 style={{ cursor: 'pointer' }} onClick={() => setShowAllFam(!showAllFam)}>Famille immédiate <Icon name="chevDown" width={12} style={{ transform: showAllFam ? '' : 'rotate(-90deg)', transition: 'transform .2s', verticalAlign: -1 }} /></h3>
          <button class="link-btn" style={{ fontSize: 13 }} onClick={(e) => menu.open(e, addMenuItems(p))}>+ Ajouter</button></div>
        {showAllFam && (fam.length ? fam.map((f) => (
          <div class="fam-row" onClick={() => select(f.person.id)}>
            <Avatar p={f.person} size={36} />
            <div class="who"><b>{displayName(f.person)}</b><small>{f.role}{lifeSpan(f.person) ? ' · ' + lifeSpan(f.person) : ''}</small></div>
          </div>
        )) : <p class="muted" style={{ margin: 0 }}>Aucun membre de la famille renseigné.</p>)}
      </div>

      <div class="sec">
        <div class="sec-h"><h3>Événements</h3><button class="link-btn" style={{ fontSize: 13 }} onClick={() => openModal({ type: 'person', pid: p.id, tab: 'events' })}>+ Ajouter</button></div>
        {!events.length && <p class="muted" style={{ margin: 0 }}>Aucun événement.</p>}
        <div class="timeline">
          {events.map((e) => {
            const a = e.date && b?.date && e.type !== 'BIRT' ? ageBetween(b.date, e.date) : undefined;
            const y = e.date ? (formatDate(e.date).match(/-?\d{3,4}/)?.[0] ?? '') : '';
            return (
              <div class="tl-item">
                <div class="yr">{y}</div>
                <div class="ev">
                  <b>{eventLabel(e.type, e.label)}{e.with ? ` avec ${e.with}` : ''}{e.value && e.type !== 'DEAT' ? ` : ${e.value}` : ''}</b>
                  <small>{[formatDate(e.date, true), e.place].filter(Boolean).join(' · ')}</small>
                  {a !== undefined && a >= 0 && <small class="muted-3">À {a} an{a > 1 ? 's' : ''}</small>}
                  {e.cause && <small>Cause : {e.cause}</small>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div class="sec">
        <div class="sec-h"><h3>Photos</h3><button class="link-btn" style={{ fontSize: 13 }} onClick={() => pickPhotos(p.id)}>+ Ajouter</button></div>
        {p.photos.length ? <div class="photo-strip">{p.photos.slice(0, 8).map((id) => { const ph = d.photos.get(id); return ph ? <img src={ph.thumb} onClick={() => openModal({ type: 'photo', photoId: id })} alt="" /> : null; })}</div> : <p class="muted" style={{ margin: 0 }}>Aucune photo.</p>}
      </div>

      <div class="sec" style={{ borderBottom: 0 }}>
        <div class="sec-h"><h3>Biographie</h3><button class="link-btn" style={{ fontSize: 13 }} onClick={() => openModal({ type: 'person', pid: p.id, tab: 'bio' })}>{p.bio ? 'Modifier' : '+ Ajouter'}</button></div>
        {p.bio ? <div class="bio-text clamp">{p.bio}</div> : <p class="muted" style={{ margin: 0 }}>Racontez l'histoire de {p.given || 'cette personne'}.</p>}
        {p.note && <><div class="sec-h" style={{ marginTop: 14 }}><h3>Notes</h3></div><div class="bio-text clamp muted">{p.note}</div></>}
      </div>
    </div>
  );
}
