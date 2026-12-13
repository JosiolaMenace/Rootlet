// Person creation & editing dialogs.
import { useMemo, useRef, useState } from 'preact/hooks';
import type { Family, GEvent, Person, RelType, Sex } from '../model/types';
import { closeModal, openModal, select, store, toast, version, type Relation, confirmDialog, setRoot } from '../state';
import { Avatar, Check, DateInput, Field, Modal, PersonPicker, PlaceInput, Seg, Empty } from './common';
import { Icon } from './icons';
import { EventSources } from './verify';
import { displayName } from '../model/settings';
import { addChild, addParent, addPerson, addSibling, addSpouse, deletePerson, linkChild, linkParent, linkSibling, linkSpouse, unlinkChild, unlinkPartner, upsertEvent, type PersonInput } from '../model/ops';
import { childrenOfFamily, lifeSpan, parentFamily, spouseIn, unionsOf } from '../model/relations';
import { EVENT_TYPES, REL_LABELS, eventLabel, eventType } from '../model/events';
import { formatDate } from '../model/dates';
import { newId, type Tx } from '../model/store';
import { addPhotos, PhotoGrid } from './photos';
import { tr, trj } from '../i18n';

const REL_TITLE: Record<Relation, string> = {
  father: tr('Ajouter le père'), mother: tr('Ajouter la mère'), parent: tr('Ajouter un parent'), brother: tr('Ajouter un frère'), sister: tr('Ajouter une sœur'), sibling: tr('Ajouter un frère ou une sœur'),
  spouse: tr('Ajouter un conjoint ou une conjointe'), son: tr('Ajouter un fils'), daughter: tr('Ajouter une fille'), child: tr('Ajouter un enfant'), person: tr('Ajouter une personne'),
};

function relSex(r: Relation, anchor?: Person): Sex {
  if (r === 'father' || r === 'brother' || r === 'son') return 'M';
  if (r === 'mother' || r === 'sister' || r === 'daughter') return 'F';
  if (r === 'spouse' && anchor) return anchor.sex === 'M' ? 'F' : anchor.sex === 'F' ? 'M' : 'U';
  return 'U';
}

export function QuickAdd({ relation, anchor, famId }: { relation: Relation; anchor?: string; famId?: string }) {
  const s = store.value!;
  const d = s.data;
  const a = anchor ? d.persons.get(anchor) : undefined;
  const defaultSurname = useMemo(() => {
    if (!a) return '';
    if (relation === 'father' || relation === 'brother' || relation === 'sister' || relation === 'sibling') {
      const pf = parentFamily(d, a);
      const father = pf?.husb ? d.persons.get(pf.husb) : undefined;
      return relation === 'father' ? a.surname : father?.surname ?? a.surname;
    }
    if (relation === 'son' || relation === 'daughter' || relation === 'child') return a.sex === 'F' ? '' : a.surname;
    return '';
  }, []);
  const unions = a ? unionsOf(d, a) : [];
  const [f, setF] = useState<PersonInput & { rel: RelType; other: string }>({
    sex: relSex(relation, a), given: '', surname: defaultSurname, deceased: false, rel: 'married',
    other: famId ?? (unions[0]?.fam.id ?? 'new'),
  });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const isChild = relation === 'son' || relation === 'daughter' || relation === 'child';
  const isSpouse = relation === 'spouse';
  const sexLocked = relation !== 'person' && relation !== 'child' && relation !== 'sibling' && relation !== 'spouse' && relation !== 'parent';

  const create = (more = false) => {
    let created: Person | undefined;
    try {
      created = s.transact(REL_TITLE[relation], (tx) => {
        const input: PersonInput = { ...f, surname: f.surname };
        switch (relation) {
          case 'father': case 'mother': case 'parent': return addParent(tx, anchor!, input);
          case 'brother': case 'sister': case 'sibling': return addSibling(tx, anchor!, input);
          case 'spouse': return addSpouse(tx, anchor!, input, f.rel).spouse;
          case 'son': case 'daughter': case 'child': return addChild(tx, anchor!, input, f.other === 'new' ? (unions.length ? 'new' : undefined) : f.other);
          default: {
            const p = addPerson(tx, input);
            if (!tx.data.meta.rootId) tx.setMeta({ rootId: p.id, homeId: p.id });
            return p;
          }
        }
      });
    } catch (e: any) {
      toast(e?.message ?? tr('Action impossible'), { kind: 'err' });
      return;
    }
    closeModal();
    if (!created) return;
    if (relation === 'person' && !anchor) setRoot(created.id); else select(created.id);
    toast(created.sex === 'F' ? tr('{0} a été ajoutée.', displayName(created)) : tr('{0} a été ajouté.', displayName(created)), { action: { label: tr('Annuler'), run: () => s.undo() } });
    if (more) openModal({ type: 'person', pid: created.id });
  };

  return (
    <Modal title={anchor ? (relation === 'person' ? REL_TITLE[relation] : tr('{0} à {1}', REL_TITLE[relation], displayName(a))) : tr('Ajouter une personne')}
      footer={<>
        {anchor && relation !== 'person' && <button class="link-btn" onClick={() => { closeModal(); openModal({ type: 'link', relation, anchor }); }}><Icon name="link" width={15} style={{ verticalAlign: -2, marginRight: 5 }} />{tr('Personne déjà dans l\'arbre')}</button>}
        <div class="grow" />
        <button class="btn ghost" onClick={() => create(true)}>{tr('Plus de détails…')}</button>
        <button class="btn primary" onClick={() => create()} disabled={!f.given && !f.surname}>{tr('Ajouter')}</button>
      </>}>
      <form class="modal-b" onSubmit={(e) => { e.preventDefault(); if (f.given || f.surname) create(); }}>
        {!sexLocked && (
          <Field label={tr('Sexe')}>
            <Seg value={f.sex ?? 'U'} onChange={(v) => set({ sex: v })} options={[['M', tr('Homme'), 'M'], ['F', tr('Femme'), 'F'], ['U', tr('Inconnu')]]} />
          </Field>
        )}
        <div class="row">
          <Field label={tr('Prénom(s)')}><input class="input" autoFocus value={f.given} onInput={(e) => set({ given: (e.target as HTMLInputElement).value })} /></Field>
          <Field label={tr('Nom de famille')}><input class="input" value={f.surname} onInput={(e) => set({ surname: (e.target as HTMLInputElement).value })} /></Field>
        </div>
        <Field label={tr('Naissance')}><DateInput value={f.birthDate} onChange={(v) => set({ birthDate: v })} /></Field>
        <Field label={tr('Lieu de naissance')}><PlaceInput value={f.birthPlace} onChange={(v) => set({ birthPlace: v })} /></Field>
        <Field>
          <Seg value={f.deceased ? 'd' : 'l'} onChange={(v) => set({ deceased: v === 'd' })} options={[['l', tr('En vie')], ['d', tr('Décédé(e)')]]} />
        </Field>
        {f.deceased && (
          <div style={{ animation: 'slideup .2s' }}>
            <Field label={tr('Décès')}><DateInput value={f.deathDate} onChange={(v) => set({ deathDate: v })} /></Field>
            <Field label={tr('Lieu du décès')}><PlaceInput value={f.deathPlace} onChange={(v) => set({ deathPlace: v })} /></Field>
          </div>
        )}
        {isSpouse && (
          <Field label={tr('Relation')}>
            <select class="select" value={f.rel} onChange={(e) => set({ rel: (e.target as HTMLSelectElement).value as RelType })}>
              {Object.entries(REL_LABELS).map(([k, l]) => <option value={k}>{l}</option>)}
            </select>
          </Field>
        )}
        {isChild && unions.length > 0 && (
          <Field label={a?.sex === 'F' ? tr('Père') : a?.sex === 'M' ? tr('Mère') : tr('Autre parent')}>
            <select class="select" value={f.other} onChange={(e) => set({ other: (e.target as HTMLSelectElement).value })}>
              {unions.map((u) => <option value={u.fam.id}>{u.spouse ? displayName(u.spouse) : tr('Inconnu(e)')}</option>)}
              <option value="new">{tr('Autre parent inconnu')}</option>
            </select>
          </Field>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Link an existing person as a relative. */
export function LinkExisting({ relation, anchor }: { relation: Relation; anchor: string }) {
  const s = store.value!;
  const a = s.data.persons.get(anchor)!;
  const [rel, setRel] = useState<Relation>(relation === 'person' ? 'spouse' : relation);
  const exclude = new Set([anchor]);
  const pick = (p: Person) => {
    try {
      s.transact(tr('Relier une personne'), (tx) => {
        switch (rel) {
          case 'father': case 'mother': case 'parent': linkParent(tx, anchor, p.id); break;
          case 'brother': case 'sister': case 'sibling': linkSibling(tx, anchor, p.id); break;
          case 'spouse': linkSpouse(tx, anchor, p.id); break;
          default: linkChild(tx, anchor, p.id);
        }
      });
      closeModal();
      toast(tr('{0} est maintenant relié(e) à {1}.', displayName(p), displayName(a)), { action: { label: tr('Annuler'), run: () => s.undo() } });
    } catch (e: any) { toast(e?.message ?? tr('Liaison impossible'), { kind: 'err' }); }
  };
  return (
    <Modal title={tr('Relier une personne existante')}>
      <div class="modal-b">
        <p class="muted" style={{ marginTop: 0 }}>{trj('Choisissez le lien avec {0}, puis la personne.', <b>{displayName(a)}</b>)}</p>
        <Field label={tr('Cette personne est…')}>
          <Seg value={rel === 'father' || rel === 'mother' ? 'parent' : rel === 'brother' || rel === 'sister' ? 'sibling' : rel === 'son' || rel === 'daughter' ? 'child' : rel}
            onChange={(v) => setRel(v)} options={[['parent', tr('Parent')], ['spouse', 'Conjoint(e)'], ['sibling', tr('Frère / sœur')], ['child', tr('Enfant')]]} />
        </Field>
        <PersonPicker autoFocus onPick={pick} exclude={exclude} />
      </div>
    </Modal>
  );
}

// ----------------------------------------------------------------------------------
type Draft = { p: Person; fams: Map<string, Family> };

/** Drops empty citation rows left in the editor. */
function cleanCites(e: GEvent): GEvent {
  if (!e.cites) return e;
  const cites = e.cites.filter((c) => c.text.trim() || c.src);
  return { ...e, cites: cites.length ? cites : undefined };
}

function clonePerson(p: Person): Person {
  return { ...p, events: p.events.map((e) => ({ ...e, sources: e.sources ? [...e.sources] : undefined, cites: e.cites ? e.cites.map((c) => ({ ...c })) : undefined })), famc: p.famc.map((x) => ({ ...x })), fams: [...p.fams], photos: [...p.photos], sources: p.sources ? [...p.sources] : undefined, altNames: p.altNames ? [...p.altNames] : undefined };
}

export function PersonEditor({ pid, tab: tab0 }: { pid: string; tab?: string }) {
  const s = store.value!;
  void version.value;
  const orig = s.data.persons.get(pid);
  const [tab, setTab] = useState(tab0 ?? 'info');
  const [draft, setDraft] = useState<Draft | null>(() => orig ? { p: clonePerson(orig), fams: new Map() } : null);
  const dirty = useRef(false);
  if (!orig || !draft) return <Modal title={tr('Personne introuvable')}><div class="modal-b">{tr('Cette personne a été supprimée.')}</div></Modal>;
  const p = draft.p;
  const upd = (fn: (p: Person) => void) => { const c = clonePerson(p); fn(c); dirty.current = true; setDraft({ ...draft, p: c }); };
  const updFam = (fid: string, fn: (f: Family) => void) => {
    const base = draft.fams.get(fid) ?? s.data.families.get(fid)!;
    const c: Family = { ...base, events: base.events.map((e) => ({ ...e })), children: [...base.children] };
    fn(c);
    const m = new Map(draft.fams); m.set(fid, c);
    dirty.current = true;
    setDraft({ ...draft, fams: m });
  };
  const ev = (type: string) => p.events.find((e) => e.type === type);
  const setEv = (type: string, patch: Partial<GEvent>) => upd((c) => upsertEvent(c, type, { ...(c.events.find((e) => e.type === type) ?? {}), ...patch }));

  const save = (close = true) => {
    if (dirty.current) {
      s.transact(tr('Modification de {0}', displayName(p)), (tx) => {
        const cur = tx.person(pid)!;
        // keep relations from store (they may have changed through immediate actions)
        tx.putPerson({ ...p, events: p.events.map(cleanCites), famc: cur.famc, fams: cur.fams, photos: cur.photos, photo: p.photo && cur.photos.includes(p.photo) ? p.photo : cur.photo });
        for (const [fid, f] of draft.fams) {
          const cf = tx.family(fid);
          if (cf) tx.putFamily({ ...cf, rel: f.rel, events: f.events, note: f.note });
        }
      });
      dirty.current = false;
      setDraft({ p: clonePerson(s.data.persons.get(pid)!), fams: new Map() });
    }
    if (close) closeModal();
  };
  /** Commit the draft before structural changes, then run the action. */
  const structural = (fn: () => void) => { save(false); fn(); setDraft({ p: clonePerson(s.data.persons.get(pid)!), fams: new Map() }); };

  const tabs: [string, string][] = [['info', tr('Informations')], ['events', tr('Événements ({0})', p.events.length)], ['family', tr('Famille')], ['bio', tr('Biographie & notes')], ['photos', tr('Photos ({0})', p.photos.length)], ['sources', tr('Sources')]];

  return (
    <Modal wide title={<span style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Avatar p={orig} size={38} /><span>{displayName(p)}<div style={{ fontSize: 13, fontWeight: 450, color: 'var(--text-2)' }}>{lifeSpan(p)}</div></span></span>}
      onClose={() => { if (dirty.current) save(true); else closeModal(); }}
      footer={<>
        <button class="btn ghost danger" onClick={() => confirmDialog(tr('Supprimer cette personne ?'), tr('{0} sera retiré(e) de l\'arbre ainsi que ses liens familiaux. Vous pourrez annuler juste après.', displayName(orig)), tr('Supprimer'), () => {
          s.transact(tr('Suppression de {0}', displayName(orig)), (tx) => deletePerson(tx, pid));
          closeModal();
          toast(tr('{0} a été supprimé(e).', displayName(orig)), { action: { label: tr('Annuler'), run: () => s.undo() } });
        })}><Icon name="trash" />{tr('Supprimer')}</button>
        <div class="grow" />
        <button class="btn" onClick={() => { dirty.current = false; closeModal(); }}>{tr('Annuler')}</button>
        <button class="btn primary" onClick={() => save()}>{tr('Enregistrer')}</button>
      </>}>
      <div class="tabs">{tabs.map(([k, l]) => <button class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div class="modal-b" style={{ paddingTop: 18, minHeight: 420 }}>
        {tab === 'info' && (
          <div>
            <Field label={tr('Sexe')}><Seg value={p.sex} onChange={(v) => upd((c) => { c.sex = v; })} options={[['M', tr('Homme'), 'M'], ['F', tr('Femme'), 'F'], ['U', tr('Inconnu')]]} /></Field>
            <div class="row">
              <Field label={tr('Prénom(s)')}><input class="input" value={p.given} onInput={(e) => upd((c) => { c.given = (e.target as HTMLInputElement).value; })} /></Field>
              <Field label={tr('Nom de famille')}><input class="input" value={p.surname} onInput={(e) => upd((c) => { c.surname = (e.target as HTMLInputElement).value; })} /></Field>
            </div>
            <div class="row3">
              <Field label={tr('Titre / préfixe')}><input class="input" placeholder={tr('Dr, Abbé…')} value={p.prefix ?? ''} onInput={(e) => upd((c) => { c.prefix = (e.target as HTMLInputElement).value || undefined; })} /></Field>
              <Field label={tr('Suffixe')}><input class="input" placeholder={tr('Jr, III…')} value={p.suffix ?? ''} onInput={(e) => upd((c) => { c.suffix = (e.target as HTMLInputElement).value || undefined; })} /></Field>
              <Field label={tr('Surnom')}><input class="input" value={p.nickname ?? ''} onInput={(e) => upd((c) => { c.nickname = (e.target as HTMLInputElement).value || undefined; })} /></Field>
            </div>
            <div class="row">
              <Field label={tr('Nom d\'épouse / d\'usage')}><input class="input" value={p.marriedName ?? ''} onInput={(e) => upd((c) => { c.marriedName = (e.target as HTMLInputElement).value || undefined; })} /></Field>
              <Field label={tr('Profession')}><input class="input" value={ev('OCCU')?.value ?? ''} onInput={(e) => setEv('OCCU', { value: (e.target as HTMLInputElement).value || undefined })} /></Field>
            </div>
            <div class="divider" />
            <Field label={tr('Naissance')}><DateInput value={ev('BIRT')?.date} onChange={(v) => setEv('BIRT', { date: v })} /></Field>
            <Field label={tr('Lieu de naissance')}><PlaceInput value={ev('BIRT')?.place} onChange={(v) => setEv('BIRT', { place: v || undefined })} /></Field>
            <Field><Seg value={p.deceased ? 'd' : 'l'} onChange={(v) => upd((c) => { c.deceased = v === 'd'; })} options={[['l', tr('En vie')], ['d', tr('Décédé(e)')]]} /></Field>
            {p.deceased && <>
              <div class="row">
                <Field label={tr('Décès')}><DateInput value={ev('DEAT')?.date} onChange={(v) => setEv('DEAT', { date: v })} /></Field>
                <Field label={tr('Lieu du décès')}><PlaceInput value={ev('DEAT')?.place} onChange={(v) => setEv('DEAT', { place: v || undefined })} /></Field>
              </div>
              <div class="row">
                <Field label={tr('Cause du décès')}><input class="input" value={ev('DEAT')?.cause ?? ''} onInput={(e) => setEv('DEAT', { cause: (e.target as HTMLInputElement).value || undefined })} /></Field>
                <Field label={tr('Lieu d\'inhumation')}><PlaceInput placeholder={tr('Cimetière, ville')} value={ev('BURI')?.place} onChange={(v) => setEv('BURI', { place: v || undefined })} /></Field>
              </div>
            </>}
            <div class="divider" />
            <Field label={tr('Adresse e-mail')}><input class="input" type="email" value={p.email ?? ''} onInput={(e) => upd((c) => { c.email = (e.target as HTMLInputElement).value || undefined; })} /></Field>
          </div>
        )}
        {tab === 'events' && <EventsEditor events={p.events} onChange={(evs) => upd((c) => { c.events = evs; })} />}
        {tab === 'family' && <FamilyTab pid={pid} draft={draft} updFam={updFam} structural={structural} />}
        {tab === 'bio' && (
          <div>
            <Field label={tr('Biographie')}><textarea class="input" style={{ minHeight: 220 }} placeholder={tr('Racontez son histoire : enfance, métier, anecdotes…')} value={p.bio ?? ''} onInput={(e) => upd((c) => { c.bio = (e.target as HTMLTextAreaElement).value || undefined; })} /></Field>
            <Field label={tr('Notes de recherche')}><textarea class="input" placeholder={tr('Pistes, documents à consulter…')} value={p.note ?? ''} onInput={(e) => upd((c) => { c.note = (e.target as HTMLTextAreaElement).value || undefined; })} /></Field>
          </div>
        )}
        {tab === 'photos' && <div><PhotoGrid pid={pid} /><div style={{ marginTop: 14 }}><button class="btn" onClick={() => structural(() => pickPhotos(pid))}><Icon name="camera" />{tr('Ajouter des photos')}</button></div></div>}
        {tab === 'sources' && <SourcesEditor list={p.sources ?? []} onChange={(l) => upd((c) => { c.sources = l.length ? l : undefined; })} />}
      </div>
    </Modal>
  );
}

export function pickPhotos(pid: string) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*'; input.multiple = true;
  input.onchange = () => { if (input.files?.length) void addPhotos(pid, [...input.files]); };
  input.click();
}

function EventsEditor({ events, onChange }: { events: GEvent[]; onChange: (e: GEvent[]) => void }) {
  const [adding, setAdding] = useState(false);
  const cats = useMemo(() => {
    const m = new Map<string, typeof EVENT_TYPES>();
    for (const t of EVENT_TYPES) if (!t.fam) m.set(t.cat, [...(m.get(t.cat) ?? []), t]);
    return [...m.entries()];
  }, []);
  const set = (i: number, patch: Partial<GEvent>) => onChange(events.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div>
      {!events.length && <Empty icon="calendar" title={tr('Aucun événement')}>{tr('Ajoutez une naissance, un métier, un domicile…')}</Empty>}
      {events.map((e, i) => {
        const t = eventType(e.type);
        return (
          <div class="ev-card" key={e.id}>
            <div class="ev-h">
              <b>{eventLabel(e.type, e.label)}</b>
              <button class="icon-btn sm" title={tr('Supprimer')} onClick={() => onChange(events.filter((_, j) => j !== i))}><Icon name="trash" /></button>
            </div>
            {(e.type === 'EVEN' || e.type === 'FACT') && <Field label={tr('Type d\'événement')}><input class="input" value={e.label ?? ''} onInput={(x) => set(i, { label: (x.target as HTMLInputElement).value })} /></Field>}
            {(t?.valued || e.value) && <Field label={e.type === 'OCCU' ? tr('Profession') : tr('Valeur')}><input class="input" value={e.value ?? ''} onInput={(x) => set(i, { value: (x.target as HTMLInputElement).value || undefined })} /></Field>}
            <div class="row">
              <Field label={tr('Date')}><DateInput value={e.date} onChange={(v) => set(i, { date: v })} /></Field>
              <Field label={tr('Lieu')}><PlaceInput value={e.place} onChange={(v) => set(i, { place: v || undefined })} /></Field>
            </div>
            {e.type === 'DEAT' && <Field label={tr('Cause')}><input class="input" value={e.cause ?? ''} onInput={(x) => set(i, { cause: (x.target as HTMLInputElement).value || undefined })} /></Field>}
            <Field label={tr('Description / note')}><input class="input" value={e.note ?? ''} onInput={(x) => set(i, { note: (x.target as HTMLInputElement).value || undefined })} /></Field>
            <EventSources e={e} onChange={(patch) => set(i, patch)} />
          </div>
        );
      })}
      {adding ? (
        <div class="ev-card">
          <div class="ev-h"><b>{tr('Choisir un type d\'événement')}</b><button class="icon-btn sm" onClick={() => setAdding(false)}><Icon name="x" /></button></div>
          {cats.map(([cat, list]) => (
            <div style={{ marginBottom: 10 }}>
              <div class="lbl" style={{ marginBottom: 6 }}>{cat}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {list.map((t) => <button class="btn sm" onClick={() => { onChange([...events, { id: newId('E'), type: t.tag }]); setAdding(false); }}>{t.label}</button>)}
              </div>
            </div>
          ))}
        </div>
      ) : <button class="btn" onClick={() => setAdding(true)}><Icon name="plus" />{tr('Ajouter un événement')}</button>}
    </div>
  );
}

function SourcesEditor({ list, onChange }: { list: string[]; onChange: (l: string[]) => void }) {
  const [v, setV] = useState('');
  return (
    <div>
      <p class="muted" style={{ marginTop: 0 }}>{tr('Notez les documents qui prouvent les informations : actes d\'état civil, registres paroissiaux, recensements, archives…')}</p>
      {list.map((src, i) => (
        <div class="ev-card" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Icon name="book" width={18} style={{ color: 'var(--text-2)', flex: 'none' }} />
          <input class="input" value={src} onInput={(e) => onChange(list.map((x, j) => (j === i ? (e.target as HTMLInputElement).value : x)))} />
          <button class="icon-btn sm" onClick={() => onChange(list.filter((_, j) => j !== i))}><Icon name="trash" /></button>
        </div>
      ))}
      <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onChange([...list, v.trim()]); setV(''); } }}>
        <input class="input" placeholder={tr('ex. Acte de naissance n°42, AD59, Lille 1863')} value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} />
        <button class="btn" type="submit"><Icon name="plus" />{tr('Ajouter')}</button>
      </form>
    </div>
  );
}

function FamilyTab({ pid, draft, updFam, structural }: { pid: string; draft: Draft; updFam: (fid: string, fn: (f: Family) => void) => void; structural: (fn: () => void) => void }) {
  const s = store.value!;
  const d = s.data;
  void version.value;
  const p = d.persons.get(pid)!;
  const fam = (fid: string) => draft.fams.get(fid) ?? d.families.get(fid)!;
  const row = (x: Person, role: string, actions?: preact.ComponentChildren) => (
    <div class="fam-row" onClick={() => { closeModal(); select(x.id); }}>
      <Avatar p={x} size={34} />
      <div class="who" style={{ flex: 1 }}><b>{displayName(x)}</b><small>{role}{lifeSpan(x) ? ' · ' + lifeSpan(x) : ''}</small></div>
      <div onClick={(e) => e.stopPropagation()}>{actions}</div>
    </div>
  );
  const unlinkBtn = (label: string, fn: (tx: Tx) => void) => <button class="icon-btn sm" title={label} onClick={() => structural(() => { s.transact(label, fn); toast(tr('Lien retiré.'), { action: { label: tr('Annuler'), run: () => s.undo() } }); })}><Icon name="unlink" /></button>;
  const add = (relation: Relation) => structural(() => openModal({ type: 'quickAdd', relation, anchor: pid }));
  return (
    <div>
      <div class="sec-h"><h3>{tr('Parents')}</h3><button class="btn sm" onClick={() => structural(() => openModal({ type: 'parents', pid }))}>{tr('Gérer les parents')}</button></div>
      {p.famc.length === 0 && <p class="muted">{tr('Aucun parent renseigné.')}</p>}
      {p.famc.map((fc) => {
        const f = d.families.get(fc.fam);
        if (!f) return null;
        return [f.husb, f.wife].filter(Boolean).map((id) => {
          const x = d.persons.get(id!)!;
          return row(x, (x.id === f.husb ? tr('Père') : tr('Mère')) + (fc.pedi && fc.pedi !== 'birth' ? ` (${fc.pedi === 'adopted' ? 'adoption' : fc.pedi === 'foster' ? tr('famille d’accueil') : 'beau-parent'})` : ''),
            unlinkBtn(tr('Retirer le lien avec les parents'), (tx) => unlinkChild(tx, pid, f.id)));
        });
      })}
      <div style={{ display: 'flex', gap: 8, margin: '8px 0 20px' }}>
        {!parentFamily(d, p)?.husb && <button class="btn sm" onClick={() => add('father')}><Icon name="plus" />{tr('Père')}</button>}
        {!parentFamily(d, p)?.wife && <button class="btn sm" onClick={() => add('mother')}><Icon name="plus" />{tr('Mère')}</button>}
        <button class="btn sm" onClick={() => add('sibling')}><Icon name="plus" />{tr('Frère ou sœur')}</button>
      </div>
      <div class="sec-h"><h3>{tr('Conjoints & enfants')}</h3><button class="btn sm" onClick={() => add('spouse')}><Icon name="plus" />{tr('Conjoint')}</button></div>
      {p.fams.length === 0 && <p class="muted">{tr('Aucune union renseignée.')}</p>}
      {p.fams.map((fid) => {
        const f = fam(fid);
        if (!f) return null;
        const sid = spouseIn(f, pid);
        const sp = sid ? d.persons.get(sid) : undefined;
        const marr = f.events.find((e) => e.type === 'MARR');
        const div = f.events.find((e) => e.type === 'DIV');
        const setFe = (type: string, patch: Partial<GEvent>) => updFam(fid, (ff) => {
          let e = ff.events.find((x) => x.type === type);
          if (!e) { e = { id: newId('E'), type }; ff.events.push(e); }
          Object.assign(e, patch);
          ff.events = ff.events.filter((x) => x.date || x.place || x.note);
        });
        return (
          <div class="ev-card">
            {sp ? row(sp, REL_LABELS[f.rel] ?? '', unlinkBtn(tr('Retirer le lien de couple'), (tx) => unlinkPartner(tx, sp.id, fid)))
              : <div class="fam-row" style={{ cursor: 'default' }}><Avatar size={34} /><div class="who" style={{ flex: 1 }}><b>{tr('Conjoint(e) inconnu(e)')}</b></div>
                <button class="btn sm" onClick={() => add('spouse')}>{tr('Ajouter')}</button></div>}
            {sp && <>
              <div class="row" style={{ marginTop: 10 }}>
                <Field label={tr('Relation')}><select class="select" value={f.rel} onChange={(e) => updFam(fid, (ff) => { ff.rel = (e.target as HTMLSelectElement).value as RelType; })}>
                  {Object.entries(REL_LABELS).map(([k, l]) => <option value={k}>{l}</option>)}</select></Field>
                <Field label={tr('Lieu du mariage')}><PlaceInput value={marr?.place} onChange={(v) => setFe('MARR', { place: v || undefined })} /></Field>
              </div>
              <Field label={tr('Date du mariage')}><DateInput value={marr?.date} onChange={(v) => setFe('MARR', { date: v })} /></Field>
              {(f.rel === 'divorced' || div) && <Field label={tr('Date du divorce')}><DateInput value={div?.date} onChange={(v) => setFe('DIV', { date: v })} /></Field>}
            </>}
            <div class="lbl" style={{ margin: '6px 0 4px' }}>{tr('Enfants')}</div>
            {childrenOfFamily(d, f).map((c) => row(c, c.sex === 'M' ? tr('Fils') : c.sex === 'F' ? tr('Fille') : tr('Enfant'), unlinkBtn(tr('Retirer le lien de l\'enfant'), (tx) => unlinkChild(tx, c.id, fid))))}
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <button class="btn sm" onClick={() => structural(() => openModal({ type: 'quickAdd', relation: 'child', anchor: pid, famId: fid }))}><Icon name="plus" />{tr('Enfant')}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Manage parent links: pedigree type, unlink, switch main family. */
export function ManageParents({ pid }: { pid: string }) {
  const s = store.value!;
  void version.value;
  const d = s.data;
  const p = d.persons.get(pid);
  if (!p) return null;
  return (
    <Modal title={tr('Parents de {0}', displayName(p))} footer={<><div class="grow" /><button class="btn primary" onClick={closeModal}>{tr('Terminé')}</button></>}>
      <div class="modal-b">
        {!p.famc.length && <Empty icon="users" title={tr('Aucun parent')} />}
        {p.famc.map((fc, i) => {
          const f = d.families.get(fc.fam);
          if (!f) return null;
          const names = [f.husb, f.wife].map((x) => (x ? displayName(d.persons.get(x)) : null)).filter(Boolean).join(' & ') || tr('Parents inconnus');
          return (
            <div class="ev-card">
              <div class="ev-h"><b>{names}</b>{i === 0 && <span class="pill ok">{tr('Principaux')}</span>}</div>
              <div class="row">
                <Field label={tr('Type de lien')}>
                  <select class="select" value={fc.pedi ?? 'birth'} onChange={(e) => s.transact(tr('Type de filiation'), (tx) => tx.editPerson(pid, (x) => { x.famc[i] = { ...x.famc[i], pedi: (e.target as HTMLSelectElement).value as any }; if (x.famc[i].pedi === 'birth') delete x.famc[i].pedi; }))}>
                    <option value="birth">{tr('Biologique')}</option><option value="adopted">{tr('Adoption')}</option><option value="foster">{tr('Famille d\'accueil')}</option><option value="step">{tr('Beau-parent')}</option>
                  </select>
                </Field>
                <div style={{ display: 'flex', alignItems: 'end', gap: 8, paddingBottom: 12 }}>
                  {i > 0 && <button class="btn sm" onClick={() => s.transact(tr('Parents principaux'), (tx) => tx.editPerson(pid, (x) => { const [it] = x.famc.splice(i, 1); x.famc.unshift(it); }))}>{tr('Définir comme principaux')}</button>}
                  <button class="btn sm danger" onClick={() => s.transact(tr('Retirer le lien avec les parents'), (tx) => unlinkChild(tx, pid, f.id))}><Icon name="unlink" />{tr('Délier')}</button>
                </div>
              </div>
            </div>
          );
        })}
        <div style={{ display: 'flex', gap: 8 }}>
          <button class="btn" onClick={() => openModal({ type: 'link', relation: 'parent', anchor: pid })}><Icon name="link" />{tr('Relier un parent existant')}</button>
        </div>
      </div>
    </Modal>
  );
}

export function formatEvent(e: GEvent) {
  return [formatDate(e.date), e.place].filter(Boolean).join(' · ');
}
