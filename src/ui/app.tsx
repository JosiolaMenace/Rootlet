// Root component: header, views, dialogs, toasts and global shortcuts.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  addOverlay, booted, closeModal, createSampleTree, loading, modals, openModal, redo, saveState, select, setRoot, setView, settingsOpen,
  settingsVer, store, toasts, trees, undo, version, view, openTree, type View, rootId, selected, storageWhere, revealLibrary, libraryPath,
} from '../state';
import { Icon, Logo } from './icons';
import { Avatar, useMenu } from './common';
import { displayName, settings, updateSettings } from '../model/settings';
import { searchPersons } from '../model/search';
import { lifeSpan } from '../model/relations';
import { PersonPanel } from './panel';
import { FanView, TreeView } from './treeview';
import { ListView } from './listview';
import { ChartsView, PickPersonModal } from './chartsview';
import { KinshipDialog, MergeDialog, ToolsView } from './toolsview';
import { LinkExisting, ManageParents, PersonEditor, QuickAdd } from './editor';
import { ConfirmModal, ExportDialog, HelpDialog, ImportDialog, NewTreeDialog, SettingsDrawer, TreesDialog } from './dialogs';
import { Lightbox } from './photos';
import { MapPrintDialog, MapView, PlaceEditDialog } from './mapview';
import { tr, trn, fmtNum, fmtDay, LANGS, currentLang, savedLang, setLang } from '../i18n';
import { Flag, LangPicker } from './flags';
import { UpdateBox, UpdateConsent } from './updates';
import { initUpdates, upd } from '../update';

const VIEWS: [View, string, string][] = [
  ['family', 'family', tr('Famille')], ['pedigree', 'pedigree', tr('Ascendance')], ['descendants', 'desc', tr('Descendance')],
  ['fan', 'fan', tr('Éventail')], ['list', 'list', tr('Liste')], ['map', 'pin', tr('Carte')],
];

let themeTimer: ReturnType<typeof setTimeout> | undefined;
function applyTheme() {
  const t = settings().theme;
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const next = dark ? 'dark' : 'light';
  const root = document.documentElement;
  if (root.dataset.theme === next) return;
  if (root.dataset.theme && settings().animations) {
    root.classList.add('theme-anim');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove('theme-anim'), 350);
  }
  root.dataset.theme = next;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141716' : '#2c7a63');
}

function SearchBox() {
  const s = store.value!;
  const v = version.value;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const res = useMemo(() => (q.trim() ? searchPersons(s.data, v, q, 12) : []), [q, v]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select');
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) { e.preventDefault(); input.current?.focus(); input.current?.select(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const choose = (id: string) => {
    setQ(''); setOpen(false); input.current?.blur();
    if (view.value === 'list' || view.value === 'charts' || view.value === 'tools') { select(id); }
    else setRoot(id);
  };
  return (
    <div class="search">
      <Icon name="search" />
      <input ref={input} placeholder={tr('Rechercher une personne…')} value={q} aria-label={tr('Rechercher une personne')}
        onInput={(e) => { setQ((e.target as HTMLInputElement).value); setOpen(true); setIdx(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(Math.min(idx + 1, res.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(Math.max(0, idx - 1)); }
          else if (e.key === 'Enter' && res[idx]) choose(res[idx].id);
          else if (e.key === 'Escape') { setQ(''); input.current?.blur(); }
        }} />
      {!q && <kbd>{'Ctrl K'}</kbd>}
      {open && q.trim() && (
        <div class="results" role="listbox">
          {!res.length && <div class="empty-res">{tr('Aucune personne trouvée')}</div>}
          {res.map((p, i) => (
            <div class={`result ${i === idx ? 'on' : ''}`} role="option" onMouseDown={(e) => { e.preventDefault(); choose(p.id); }} onMouseEnter={() => setIdx(i)}>
              <Avatar p={p} size={34} />
              <div style={{ minWidth: 0 }}><b>{displayName(p)}</b><div class="meta">{lifeSpan(p) || '—'}</div></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeButton() {
  void settingsVer.value;
  const menu = useMenu();
  const t = settings().theme;
  const dark = document.documentElement.dataset.theme === 'dark';
  const label = t === 'auto' ? (dark ? tr('Thème : automatique (sombre selon le système)') : tr('Thème : automatique (clair selon le système)')) : t === 'dark' ? tr('Thème : sombre') : tr('Thème : clair');
  const check = (v: string) => (t === v ? ' ✓' : '');
  return (
    <>
      <button class="icon-btn" title={label} aria-label={label} onClick={(e) => menu.open(e, [
        { label: tr('Apparence'), header: true },
        { label: tr('Clair') + check('light'), icon: 'sun', onClick: () => updateSettings({ theme: 'light' }) },
        { label: tr('Sombre') + check('dark'), icon: 'moon', onClick: () => updateSettings({ theme: 'dark' }) },
        { label: tr('Selon le système') + check('auto'), icon: 'monitor', onClick: () => updateSettings({ theme: 'auto' }) },
      ], 'right')}>
        <Icon name={t === 'auto' ? 'monitor' : dark ? 'moon' : 'sun'} />
      </button>
      {menu.node}
    </>
  );
}

function LangButton() {
  const menu = useMenu();
  const cur = currentLang();
  const saved = savedLang();
  const check = (on: boolean) => (on ? ' ✓' : '');
  return (
    <>
      <button class="icon-btn" title={tr('Langue')} aria-label={tr('Langue')} onClick={(e) => menu.open(e, [
        { label: tr('Langue'), header: true },
        { label: tr("Langue de l'appareil") + check(!saved), icon: 'monitor', onClick: () => setLang('auto') },
        { sep: true, label: '' },
        ...LANGS.map((l) => ({ label: l.name + check(saved === l.code), lead: <Flag lang={l.code} />, onClick: () => setLang(l.code) })),
      ], 'right')}>
        <Flag lang={cur} />
      </button>
      {menu.node}
    </>
  );
}

function Header() {
  const s = store.value;
  void version.value;
  const menu = useMenu();
  const st = saveState.value;
  const v = view.value;
  const hdr = useRef<HTMLElement>(null);
  const [fit, setFit] = useState(0);
  useEffect(() => {
    // Labels have different lengths in each language: shrink the header step by step when it overflows.
    const el = hdr.current; if (!el) return;
    let level = 0;
    const check = () => {
      el.dataset.fit = '0'; level = 0;
      while (el.scrollWidth > el.clientWidth + 1 && level < 3) { level++; el.dataset.fit = String(level); }
      setFit(level);
    };
    check();
    const ro = new ResizeObserver(check); ro.observe(el);
    return () => ro.disconnect();
  }, [!!s, s?.data.meta.name]);
  return (
    <header class="header" ref={hdr} data-fit={String(fit)}>
      <div class="brand"><Logo /><span>Rootlet</span></div>
      {s && <button class="tree-switch" onClick={() => openModal({ type: 'trees' })} title={tr('Mes arbres')}>
        <span>{s.data.meta.name}</span><small>{fmtNum(s.data.persons.size)}</small><Icon name="chevDown" width={15} />
      </button>}
      {s && (
        <nav class="views" aria-label={tr('Vues')}>
          {VIEWS.map(([k, ic, l]) => <button class={v === k ? 'on' : ''} onClick={() => setView(k)} title={l}><Icon name={ic} /><span>{l}</span></button>)}
          <button class={`secondary ${v === 'charts' ? 'on' : ''}`} onClick={() => setView('charts')} title={tr('Graphiques à imprimer')}><Icon name="print" /><span>{tr('Graphiques')}</span></button>
          <button class={`secondary ${v === 'tools' ? 'on' : ''}`} onClick={() => setView('tools')} title={tr('Outils')}><Icon name="tools" /><span>{tr('Outils')}</span></button>
        </nav>
      )}
      {!s && <div style={{ flex: 1 }} />}
      <div class="hdr-right">
        {s && <>
          <SearchBox />
          <span class={`save-state ${st === 'saving' ? 'saving' : ''}`} title={tr('Sauvegarde automatique {0}', storageWhere())}>
            <i style={st === 'error' ? { background: 'var(--danger)' } : undefined} /><span>{st === 'saving' ? tr('Enregistrement…') : st === 'error' ? tr('Erreur') : tr('Enregistré')}</span>
          </span>
          <button class="icon-btn" title={s.undoLabel() ? tr('Annuler : {0} (Ctrl+Z)', s.undoLabel()) : tr('Annuler (Ctrl+Z)')} disabled={!s.canUndo()} onClick={undo}><Icon name="undo" /></button>
          <button class="icon-btn" title={tr('Rétablir (Ctrl+Y)')} disabled={!s.canRedo()} onClick={redo}><Icon name="redo" /></button>
          <button class="btn sm primary" onClick={() => openModal({ type: 'quickAdd', relation: 'person' })} title={tr('Ajouter une personne non reliée')}><Icon name="userPlus" /></button>
        </>}
        <LangButton />
        <ThemeButton />
        <button class="icon-btn" title={tr('Menu')} onClick={(e) => menu.open(e, [
          ...(s ? [
            { label: tr('Mes arbres'), icon: 'tree', onClick: () => openModal({ type: 'trees' }) },
            { label: tr('Nouvel arbre'), icon: 'plus', onClick: () => openModal({ type: 'newTree' }) },
            { sep: true, label: '' },
            { label: tr('Importer un GEDCOM / une sauvegarde'), icon: 'upload', onClick: () => openModal({ type: 'import' }) },
            { label: tr('Exporter / sauvegarder'), icon: 'download', onClick: () => openModal({ type: 'export' }) },
            ...(libraryPath.value ? [{ label: tr('Ouvrir le dossier de mes arbres'), icon: 'file', onClick: revealLibrary }] : []),
            { sep: true, label: '' },
          ] : []),
          { label: tr('Paramètres'), icon: 'settings', onClick: () => { settingsOpen.value = true; } },
          { label: tr('Aide et raccourcis'), icon: 'keyboard', onClick: () => openModal({ type: 'help' }) },
          { sep: true, label: '' },
          { label: '', node: <UpdateBox /> },
        ], 'right')}><Icon name="menu" />{upd.value.status === 'available' && <span class="upd-dot" />}</button>
      </div>
      {menu.node}
    </header>
  );
}

function Welcome() {
  const list = trees.value;
  const pickFile = () => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.ged,.gedcom,.rootlet,.json,.txt';
    i.onchange = () => { if (i.files?.[0]) openModal({ type: 'import', file: i.files[0] }); };
    i.click();
  };
  return (
    <div class="welcome">
      <div class="welcome-card">
        <Logo size={64} />
        <h1>{tr('Votre histoire familiale, chez vous.')}</h1>
        <p class="lead">{tr('Rootlet est un logiciel d\'arbre généalogique gratuit, sans compte et sans limite. Tout fonctionne hors ligne et vos données ne quittent jamais votre ordinateur.')}</p>
        <div class="choices">
          <div class="choice" onClick={() => openModal({ type: 'newTree' })} tabIndex={0}>
            <div class="ic"><Icon name="plus" /></div><h3>{tr('Créer un arbre')}</h3><p>{tr('Commencez par vous-même, puis ajoutez parents, enfants, conjoints…')}</p>
          </div>
          <div class="choice" onClick={pickFile} tabIndex={0}>
            <div class="ic"><Icon name="upload" /></div><h3>{tr('Importer un GEDCOM')}</h3><p>{tr('Depuis MyHeritage, Geneanet, Ancestry, Heredis… ou une sauvegarde Rootlet.')}</p>
          </div>
          <div class="choice" onClick={() => void createSampleTree()} tabIndex={0}>
            <div class="ic"><Icon name="sparkle" /></div><h3>{tr('Découvrir avec un exemple')}</h3><p>{tr('Explorez un arbre fictif de plusieurs centaines de personnes.')}</p>
          </div>
        </div>
        {list.length > 0 && (
          <div class="trees-list">
            <div class="lbl" style={{ marginBottom: 8 }}>{tr('Mes arbres')}</div>
            {list.map((t) => (
              <div class="tree-item" onClick={() => void openTree(t.id)}>
                <div class="ti-ic"><Icon name="tree" /></div>
                <div class="grow"><b>{t.name}</b><small>{trn(t.count, '{0} personne', '{0} personnes')} · {tr('modifié le {0}', fmtDay(t.updated))}</small></div>
                <Icon name="chevRight" width={18} />
              </div>
            ))}
          </div>
        )}
        <div class="privacy-note"><Icon name="lock" width={14} />{tr('Données stockées uniquement {0} · aucune connexion requise', storageWhere())}</div>
        <LangPicker compact />
      </div>
    </div>
  );
}

function EmptyTree() {
  return (
    <div class="welcome">
      <div class="welcome-card">
        <Logo size={56} />
        <h1 style={{ fontSize: 30 }}>{tr('Un arbre tout neuf')}</h1>
        <p class="lead">{tr('Ajoutez la première personne : vous-même, ou l\'ancêtre par lequel vous voulez commencer.')}</p>
        <button class="btn primary" style={{ height: 44, padding: '0 22px', fontSize: 15 }} onClick={() => openModal({ type: 'quickAdd', relation: 'person' })}><Icon name="userPlus" />{tr('Ajouter la première personne')}</button>
        <div style={{ marginTop: 14 }}><button class="link-btn" onClick={() => openModal({ type: 'import' })}>{tr('ou importer un fichier GEDCOM')}</button></div>
      </div>
    </div>
  );
}

function Modals() {
  const list = modals.value;
  return (
    <>
      {list.map((m, i) => {
        const key = i + m.type;
        switch (m.type) {
          case 'person': return <PersonEditor key={key + m.pid} pid={m.pid} tab={m.tab} />;
          case 'quickAdd': return <QuickAdd key={key} relation={m.relation} anchor={m.anchor} famId={m.famId} />;
          case 'link': return <LinkExisting key={key} relation={m.relation} anchor={m.anchor} />;
          case 'trees': return <TreesDialog key={key} />;
          case 'import': return <ImportDialog key={key} file={m.file} />;
          case 'export': return <ExportDialog key={key} />;
          case 'confirm': return <ConfirmModal key={key} {...m} />;
          case 'merge': return <MergeDialog key={key} a={m.a} b={m.b} />;
          case 'photo': return <Lightbox key={key} photoId={m.photoId} />;
          case 'help': return <HelpDialog key={key} />;
          case 'relationship': return <KinshipDialog key={key} a={m.a} b={m.b} />;
          case 'parents': return <ManageParents key={key} pid={m.pid} />;
          case 'newTree': return <NewTreeDialog key={key} />;
          case 'pick': return <PickPersonModal key={key} title={m.title} onPick={m.onPick} />;
          case 'placeEdit': return <PlaceEditDialog key={key} place={m.place} />;
          case 'mapPrint': return <MapPrintDialog key={key} />;
        }
      })}
    </>
  );
}

export function App() {
  const s = store.value;
  void version.value; void settingsVer.value;
  const [dragging, setDragging] = useState(false);
  useEffect(() => { applyTheme(); }, [settingsVer.value]);
  useEffect(() => { initUpdates(); }, []);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const f = () => applyTheme();
    mq.addEventListener('change', f);
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !typing && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && !typing && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (!typing && !mod && !modals.value.length && store.value && /^[1-6]$/.test(e.key)) setView(VIEWS[+e.key - 1][0]);
      else if (e.key === '?' && !typing) openModal({ type: 'help' });
    };
    window.addEventListener('keydown', key);
    let depth = 0;
    const de = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); depth++; setDragging(true); } };
    const dl = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const dov = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      e.preventDefault(); depth = 0; setDragging(false);
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      if ((e.target as HTMLElement).closest('.drop-zone')) return;
      if (/\.(ged|gedcom|rootlet|json|txt)$/i.test(f.name)) { closeModal(); openModal({ type: 'import', file: f }); }
      else if (f.type.startsWith('image/') && store.value && rootId.value) {
        const pid = selected.value ?? rootId.value;
        import('./photos').then((m) => m.addPhotos(pid, [...(e.dataTransfer?.files ?? [])].filter((x) => x.type.startsWith('image/'))));
      }
    };
    window.addEventListener('dragenter', de); window.addEventListener('dragleave', dl); window.addEventListener('dragover', dov); window.addEventListener('drop', drop);
    return () => { mq.removeEventListener('change', f); window.removeEventListener('keydown', key); window.removeEventListener('dragenter', de); window.removeEventListener('dragleave', dl); window.removeEventListener('dragover', dov); window.removeEventListener('drop', drop); };
  }, []);
  const v = view.value;
  let body;
  if (!booted.value) body = <div class="welcome"><span class="spinner" /></div>;
  else if (!s) body = <Welcome />;
  else if (!s.data.persons.size) body = <EmptyTree />;
  else if (v === 'list') body = <div class="main"><PersonPanel /><ListView /></div>;
  else if (v === 'map') body = <MapView />;
  else if (v === 'charts') body = <div class="main"><ChartsView /></div>;
  else if (v === 'tools') body = <div class="main"><ToolsView /></div>;
  else body = <div class="main"><PersonPanel />{v === 'fan' ? <FanView /> : <TreeView key={s.data.meta.id} />}</div>;
  return (
    <>
      <Header />
      {body}
      <UpdateConsent />
      <Modals />
      {settingsOpen.value && <SettingsDrawer />}
      <div class="toasts" aria-live="polite">
        {toasts.value.map((t) => <div class={`toast ${t.kind ?? ''}`}>{t.text}{t.action && <button onClick={() => { t.action!.run(); toasts.value = toasts.value.filter((x) => x.id !== t.id); }}>{t.action.label}</button>}</div>)}
      </div>
      {loading.value && <div class="modal-bg" style={{ zIndex: 150 }}><div class="popover" style={{ position: 'static', display: 'flex', gap: 12, alignItems: 'center', padding: '16px 20px' }}><span class="spinner" />{loading.value}</div></div>}
      {dragging && <div class="global-drop">{tr('Déposez le fichier pour l\'importer')}</div>}
      {addOverlay.value && null}
    </>
  );
}
