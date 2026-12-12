// Tree management, import / export, settings, help and confirmation dialogs.
import { useEffect, useState } from 'preact/hooks';
import { libraryPath, revealLibrary, storageWhere, mirrorById, closeModal, confirmDialog, createTree, deleteTreeById, duplicateTree, exportBackup, exportCurrentGedcom, importBackup, importGedcomFile, openTree, renameCurrent, settingsOpen, store, trees, openModal, toast, refreshTreeList } from '../state';
import { Check, Field, Modal, Seg } from './common';
import { Icon } from './icons';
import { DEFAULTS, resetSettings, settings, updateSettings } from '../model/settings';
import { settingsVer } from '../state';
import { renameTree, storageEstimate } from '../model/db';
import { isDesktop } from '../desktop';

export function ConfirmModal({ title, message, ok, danger, onOk }: { title: string; message: string; ok: string; danger?: boolean; onOk: () => void }) {
  return (
    <Modal title={title} footer={<><div class="grow" /><button class="btn" onClick={closeModal}>Annuler</button><button class={`btn ${danger ? 'danger solid' : 'primary'}`} autoFocus onClick={() => { closeModal(); onOk(); }}>{ok}</button></>}>
      <div class="modal-b"><p style={{ margin: 0 }}>{message}</p></div>
    </Modal>
  );
}

export function NewTreeDialog() {
  const [name, setName] = useState('');
  const go = async () => { closeModal(); await createTree(name || 'Mon arbre'); openModal({ type: 'quickAdd', relation: 'person' }); };
  return (
    <Modal title="Nouvel arbre" footer={<><div class="grow" /><button class="btn" onClick={closeModal}>Annuler</button><button class="btn primary" onClick={go}>Créer l'arbre</button></>}>
      <form class="modal-b" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <Field label="Nom de l'arbre"><input class="input" autoFocus placeholder="ex. Famille Duhamel" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></Field>
        <p class="muted" style={{ margin: 0 }}>Vous commencerez par vous ajouter vous-même (ou la personne de départ), puis ses parents, ses enfants…</p>
      </form>
    </Modal>
  );
}

export function TreesDialog() {
  const list = trees.value;
  const cur = store.value?.data.meta.id;
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => { void refreshTreeList(); storageEstimate().then(setEst); }, []);
  const saveName = async (id: string) => {
    if (id === cur) await renameCurrent(name);
    else { const t = list.find((x) => x.id === id); if (t) { await renameTree({ ...t, name: name.trim() || t.name, updated: Date.now() }); await mirrorById(id); } }
    setEditing(null);
    await refreshTreeList();
  };
  return (
    <Modal wide title="Mes arbres" footer={<>
      {libraryPath.value ? <button class="btn ghost" onClick={revealLibrary} title={libraryPath.value}><Icon name="file" />Ouvrir le dossier</button>
        : est && <span class="muted" style={{ fontSize: 12.5 }}>Espace utilisé : {(est.usage / 1048576).toFixed(1)} Mo</span>}
      <div class="grow" />
      <button class="btn" onClick={() => { closeModal(); openModal({ type: 'import' }); }}><Icon name="upload" />Importer</button>
      <button class="btn primary" onClick={() => { closeModal(); openModal({ type: 'newTree' }); }}><Icon name="plus" />Nouvel arbre</button>
    </>}>
      <div class="modal-b">
        {list.map((t) => (
          <div class="tree-item" style={{ borderColor: t.id === cur ? 'var(--accent)' : undefined }} onClick={() => { if (editing !== t.id) { closeModal(); void openTree(t.id); } }}>
            <div class="ti-ic"><Icon name="tree" /></div>
            <div class="grow">
              {editing === t.id ? (
                <form onSubmit={(e) => { e.preventDefault(); void saveName(t.id); }} onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 6 }}>
                  <input class="input" autoFocus value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
                  <button class="btn sm primary" type="submit">OK</button>
                </form>
              ) : <b>{t.name}{t.id === cur && <span class="pill ok" style={{ marginLeft: 8 }}>Ouvert</span>}</b>}
              <small>{t.count.toLocaleString('fr')} personnes · modifié le {new Date(t.updated).toLocaleDateString('fr', { day: 'numeric', month: 'long', year: 'numeric' })}</small>
            </div>
            <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              <button class="icon-btn sm" title="Renommer" onClick={() => { setEditing(t.id); setName(t.name); }}><Icon name="edit" /></button>
              <button class="icon-btn sm" title="Dupliquer" onClick={() => void duplicateTree(t.id)}><Icon name="copy" /></button>
              <button class="icon-btn sm" title="Supprimer" onClick={() => confirmDialog(`Supprimer « ${t.name} » ?`, `L'arbre et ses ${t.count.toLocaleString('fr')} personnes seront définitivement effacés de cet appareil. Exportez une sauvegarde avant si besoin.`, 'Supprimer définitivement', () => { void deleteTreeById(t.id).then(() => toast('Arbre supprimé.')); })}><Icon name="trash" /></button>
            </div>
          </div>
        ))}
        {!list.length && <p class="muted">Aucun arbre pour l'instant.</p>}
      </div>
    </Modal>
  );
}

export function ImportDialog({ file: f0 }: { file?: File }) {
  const [file, setFile] = useState<File | undefined>(f0);
  const [over, setOver] = useState(false);
  const [mode, setMode] = useState<'new' | 'replace'>('new');
  const isBackup = file && /\.rootlet$|\.json$/i.test(file.name);
  const go = () => {
    if (!file) return;
    closeModal();
    if (isBackup) void importBackup(file); else void importGedcomFile(file, mode);
  };
  const pick = () => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.ged,.gedcom,.txt,.rootlet,.json';
    i.onchange = () => { if (i.files?.[0]) setFile(i.files[0]); };
    i.click();
  };
  return (
    <Modal title="Importer un arbre" footer={<><div class="grow" /><button class="btn" onClick={closeModal}>Annuler</button><button class="btn primary" disabled={!file} onClick={go}><Icon name="upload" />Importer</button></>}>
      <div class="modal-b">
        <div class={`drop-zone ${over ? 'over' : ''}`} onClick={pick}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer?.files?.[0]; if (f) setFile(f); }}>
          <Icon name="upload" width={30} height={30} />
          {file ? <p style={{ margin: '10px 0 0' }}><b>{file.name}</b> · {(file.size / 1024).toFixed(0)} Ko</p> : <p style={{ margin: '10px 0 0' }}>Déposez un fichier <b>GEDCOM (.ged)</b> ou une sauvegarde <b>Rootlet</b>, ou cliquez pour choisir.</p>}
        </div>
        <p class="muted" style={{ fontSize: 13 }}>Exportez votre arbre depuis MyHeritage (Arbre → Gérer les arbres → Exporter vers GEDCOM), Geneanet, Ancestry, Heredis, Gramps… puis importez-le ici. Le fichier est lu sur votre appareil, rien n'est envoyé sur Internet.</p>
        {file && !isBackup && store.value && (
          <Field label="Destination">
            <Seg value={mode} onChange={setMode} options={[['new', 'Nouvel arbre'], ['replace', `Remplacer « ${store.value.data.meta.name} »`]]} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

export function ExportDialog() {
  const [priv, setPriv] = useState(false);
  const s = store.value!;
  return (
    <Modal title="Exporter et sauvegarder">
      <div class="modal-b">
        {isDesktop && libraryPath.value && (
          <div class="ev-card" style={{ background: 'var(--accent-soft)', borderColor: 'transparent' }}>
            <div class="ev-h"><Icon name="check" width={20} /><b>Vos arbres sont déjà enregistrés sur cet ordinateur</b></div>
            <p class="muted" style={{ margin: '0 0 8px' }}>Chaque modification est écrite automatiquement dans <b>{libraryPath.value}</b>. Vous pouvez copier ces fichiers .rootlet sur une clé USB ou un cloud.</p>
            <button class="btn sm" onClick={revealLibrary}><Icon name="file" />Ouvrir le dossier</button>
          </div>
        )}
        <div class="ev-card">
          <div class="ev-h"><Icon name="file" width={20} /><b>Fichier GEDCOM (.ged)</b></div>
          <p class="muted" style={{ marginTop: 0 }}>Le format standard de la généalogie, lisible par MyHeritage, Geneanet, Ancestry, Heredis, Gramps… ({s.data.persons.size.toLocaleString('fr')} personnes). Les photos ne sont pas incluses.</p>
          <Check checked={priv} onChange={setPriv}>Masquer les détails des personnes vivantes</Check>
          <button class="btn primary" style={{ marginTop: 8 }} onClick={() => { exportCurrentGedcom({ privatizeLiving: priv }); closeModal(); }}><Icon name="download" />{isDesktop ? 'Exporter en GEDCOM…' : 'Télécharger le GEDCOM'}</button>
        </div>
        <div class="ev-card">
          <div class="ev-h"><Icon name="save" width={20} /><b>Sauvegarde complète Rootlet (.rootlet)</b></div>
          <p class="muted" style={{ marginTop: 0 }}>Tout l'arbre avec les photos, pour le conserver en lieu sûr (clé USB, cloud…) ou le transférer sur un autre ordinateur.</p>
          <button class="btn" onClick={() => { void exportBackup(); closeModal(); }}><Icon name="download" />{isDesktop ? 'Enregistrer une copie…' : 'Télécharger la sauvegarde'}</button>
        </div>
      </div>
    </Modal>
  );
}

export function SettingsDrawer() {
  void settingsVer.value;
  const st = settings();
  const close = () => { settingsOpen.value = false; };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <>
      <div class="drawer-bg" onClick={close} />
      <aside class="drawer" aria-label="Paramètres">
        <div class="dh"><h2>Paramètres</h2><button class="icon-btn" onClick={close}><Icon name="x" /></button></div>
        <div class="db">
          <h4>Apparence</h4>
          <Field label="Thème"><Seg value={st.theme} onChange={(v) => updateSettings({ theme: v })} options={[['light', 'Clair'], ['dark', 'Sombre'], ['auto', 'Selon le système']]} /></Field>
          <Check checked={st.animations} onChange={(v) => updateSettings({ animations: v })}>Animations</Check>
          <h4>Fiches de l'arbre</h4>
          <Field label="Dates affichées"><Seg value={st.showDates} onChange={(v) => updateSettings({ showDates: v })} options={[['years', 'Années'], ['full', 'Dates complètes'], ['none', 'Aucune']]} /></Field>
          <Check checked={st.showPhotos} onChange={(v) => updateSettings({ showPhotos: v })}>Afficher les photos</Check>
          <Check checked={st.colorBySex} onChange={(v) => updateSettings({ colorBySex: v })}>Couleurs selon le sexe</Check>
          <Check checked={st.showAddButtons} onChange={(v) => updateSettings({ showAddButtons: v })}>Boutons d'ajout « + »</Check>
          <Check checked={st.showPlaceholders} onChange={(v) => updateSettings({ showPlaceholders: v })}>Fiches « Ajouter le père / la mère »</Check>
          <Check checked={st.deceasedRibbon} onChange={(v) => updateSettings({ deceasedRibbon: v })}>Ruban noir pour les personnes décédées</Check>
          <h4>Noms</h4>
          <Field label="Ordre"><Seg value={st.nameOrder} onChange={(v) => updateSettings({ nameOrder: v })} options={[['given', 'Prénom Nom'], ['surname', 'Nom Prénom']]} /></Field>
          <Check checked={st.surnameUpper} onChange={(v) => updateSettings({ surnameUpper: v })}>Noms de famille en MAJUSCULES</Check>
          <h4>Navigation</h4>
          <Field label="Molette de la souris"><Seg value={st.wheel} onChange={(v) => updateSettings({ wheel: v })} options={[['zoom', 'Zoomer'], ['scroll', 'Faire défiler']]} /></Field>
          <div style={{ marginTop: 26 }}><button class="btn" onClick={() => resetSettings()}>Restaurer les paramètres par défaut</button></div>
          <p class="muted-3" style={{ fontSize: 12, marginTop: 20 }}>Rootlet {VERSION} · vos données restent sur cet appareil.</p>
        </div>
      </aside>
    </>
  );
}
void DEFAULTS;
export const VERSION = '1.0.0';

export function HelpDialog() {
  const K = ({ k }: { k: string }) => <kbd>{k}</kbd>;
  const rows: [preact.ComponentChildren, string][] = [
    [<><K k="Ctrl" /> + <K k="K" /> ou <K k="/" /></>, 'Rechercher une personne'],
    [<><K k="Ctrl" /> + <K k="Z" /></>, 'Annuler'], [<><K k="Ctrl" /> + <K k="Y" /></>, 'Rétablir'],
    [<><K k="←" /> <K k="→" /> <K k="↑" /> <K k="↓" /></>, 'Se déplacer entre les personnes'],
    [<K k="Entrée" />, "Centrer l'arbre sur la personne sélectionnée"], [<K k="E" />, 'Modifier la personne sélectionnée'],
    [<><K k="+" /> <K k="-" /></>, 'Zoomer / dézoomer'], [<K k="0" />, "Afficher tout l'arbre"], [<K k="H" />, 'Revenir à la personne centrale'],
    [<><K k="1" /> … <K k="6" /></>, 'Changer de vue (famille, ascendance, descendance, éventail, liste, carte)'],
  ];
  return (
    <Modal title="Aide et raccourcis">
      <div class="modal-b">
        <h3 style={{ fontSize: 15, marginTop: 0 }}>Bien démarrer</h3>
        <ul class="muted" style={{ paddingLeft: 18, lineHeight: 1.7, marginTop: 0 }}>
          <li>Cliquez sur une fiche pour afficher ses informations, cliquez deux fois pour centrer l'arbre sur elle.</li>
          <li>Le bouton <b>+</b> sous chaque fiche ajoute un parent, un frère, une sœur, un conjoint ou un enfant.</li>
          <li>Tout est enregistré automatiquement {storageWhere()}. Pensez à exporter une sauvegarde de temps en temps.</li>
          <li>Glissez-déposez un fichier GEDCOM n'importe où pour l'importer.</li>
        </ul>
        <h3 style={{ fontSize: 15 }}>Raccourcis clavier</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', alignItems: 'center' }}>
          {rows.map(([k, l]) => <><div>{k}</div><div class="muted">{l}</div></>)}
        </div>
      </div>
    </Modal>
  );
}
