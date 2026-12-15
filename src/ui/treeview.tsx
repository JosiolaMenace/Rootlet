// Interactive canvas tree views (family, pedigree, descendants) + fan view.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { addOverlay, openModal, rootId, select, selected, setRoot, settingsVer, store, version, view, panelOpen } from '../state';
import { TreeRenderer, readTheme } from '../views/canvas';
import { familyLayout, pedigreeLayout, descendantsLayout, CW, CH } from '../views/layout';
import { settings, updateSettings, displayName, levelsBeyond } from '../model/settings';
import { Icon } from './icons';
import { Avatar, Check } from './common';
import { parentFamily } from '../model/relations';
import { FanRenderer } from '../views/fan';
import type { Relation } from '../state';
import { tr, trn, fmtNum } from '../i18n';

function isDark() { return document.documentElement.dataset.theme === 'dark'; }

export function TreeView() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const r = useRef<TreeRenderer | null>(null);
  const [zoom, setZoom] = useState(1);
  const [genOpen, setGenOpen] = useState(false);
  const [hint, setHint] = useState(true);
  const v = version.value; const sv = settingsVer.value; const root = rootId.value; const mode = view.value;
  const s = store.value!;
  const st = settings();
  const prevRoot = useRef<string | undefined>(undefined);
  const prevMode = useRef<string | undefined>(undefined);

  useEffect(() => {
    const rr = new TreeRenderer(cv.current!, {
      onSelect: (pid) => { select(pid); addOverlay.value = null; },
      onActivate: (pid) => setRoot(pid),
      onPlus: (n, rect) => { if (n.pid) { select(n.pid); addOverlay.value = { pid: n.pid, rect }; } },
      onEdit: (pid) => openModal({ type: 'person', pid }),
      onPlaceholder: (n) => { if (n.forId && n.role) openModal({ type: 'quickAdd', relation: n.role, anchor: n.forId }); },
      onMore: (pid) => setRoot(pid),
      onCamera: (k) => setZoom(k),
    });
    rr.data = store.value!.data;
    rr.setTheme(readTheme(document.documentElement));
    r.current = rr;
    const t = setTimeout(() => setHint(false), 6000);
    const mo = new MutationObserver(() => { rr.setTheme(readTheme(document.documentElement)); rr.clearTextCache(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { rr.destroy(); clearTimeout(t); mo.disconnect(); };
  }, []);

  const layout = useMemo(() => {
    const d = s.data;
    if (!root || !d.persons.has(root)) return null;
    const inf = levelsBeyond;
    if (mode === 'pedigree') return pedigreeLayout(d, root, inf(st.pedigreeGens), st.showPlaceholders);
    if (mode === 'descendants') return descendantsLayout(d, root, inf(st.genDown));
    return familyLayout(d, root, { up: inf(st.genUp), down: inf(st.genDown), siblings: st.showSiblings, ancestorSiblings: st.ancestorSibGens < 0 ? Infinity : st.ancestorSibGens, collateral: st.collateralDepth, cousins: st.cousinDepth, placeholders: st.showPlaceholders });
  }, [v, sv, root, mode, s]);

  useEffect(() => {
    const rr = r.current;
    if (!rr || !layout) return;
    rr.data = s.data;
    const rootChanged = prevRoot.current !== root || prevMode.current !== mode;
    rr.setLayout(layout, !!prevRoot.current && prevMode.current === mode);
    if (rootChanged) {
      const first = !prevRoot.current || prevMode.current !== mode;
      const n = layout.nodes.find((x) => x.key === layout.rootKey);
      if (n) {
        if (mode === 'pedigree') {
          rr.centerOn(n.x + Math.min(3, Math.max(1, (layout.maxX - layout.minX) / 280 / 2)) * 140, n.y, !first, first ? 0.85 : rr.cam.k);
        } else rr.centerOn(n.x, n.y - (mode === 'family' ? 150 : -150), !first, first ? 0.78 : rr.cam.k);
      }
    }
    prevRoot.current = root; prevMode.current = mode;
  }, [layout]);

  useEffect(() => { if (r.current) { r.current.selected = selected.value; r.current.invalidate(); } }, [selected.value]);
  useEffect(() => { r.current?.clearTextCache(); r.current?.invalidate(); }, [sv]);
  // canvas size follows the side panel animation
  useEffect(() => { const t = setTimeout(() => r.current?.resize(), 300); return () => clearTimeout(t); }, [panelOpen.value]);

  // keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt.closest('input, textarea, select, [contenteditable]') || document.querySelector('.modal-bg, .addov')) return;
      const rr = r.current; if (!rr) return;
      const sel = selected.value ?? root;
      const dirs: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      if (dirs[e.key] && sel) {
        e.preventDefault();
        const n = rr.neighbor(sel, dirs[e.key]);
        if (n?.pid) { select(n.pid); rr.ensureVisible(n.key); }
      } else if (e.key === 'Enter' && sel) { setRoot(sel); }
      else if ((e.key === 'e' || e.key === 'F2') && sel) { e.preventDefault(); openModal({ type: 'person', pid: sel }); }
      else if (e.key === '+' || e.key === '=') rr.zoomAt(1.2, undefined, undefined, true);
      else if (e.key === '-') rr.zoomAt(1 / 1.2, undefined, undefined, true);
      else if (e.key === '0') rr.fit();
      else if (e.key === 'h' || e.key === 'Home') rr.focusKey(layout?.rootKey, true, 0.9);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [layout, root]);

  const shown = layout ? new Set(layout.nodes.filter((n) => n.pid).map((n) => n.pid)).size : 0;
  const total = s.data.persons.size;
  const genLabel = (n: number) => (n <= 0 ? tr('Toutes') : String(n));
  return (
    <div class="content">
      <div class="toolbar">
        <span>{trn(shown, '{0} personne affichée sur {1}', '{0} personnes affichées sur {1}', fmtNum(total))}</span>
        <div class="grow" />
        <div style={{ position: 'relative' }}>
          <button class="btn sm" onClick={() => setGenOpen(!genOpen)} aria-expanded={genOpen}>
            <Icon name="family" />
            {mode === 'pedigree' ? tr('{0} générations', genLabel(st.pedigreeGens)) : mode === 'descendants' ? tr('{0} générations', genLabel(st.genDown)) : `↑ ${genLabel(st.genUp)} · ↓ ${genLabel(st.genDown)}`}
            <Icon name="chevDown" width={14} />
          </button>
          {genOpen && <GenPopover mode={mode} onClose={() => setGenOpen(false)} />}
        </div>
      </div>
      <div class="canvas-wrap" ref={wrap}>
        <canvas ref={cv} tabIndex={0} aria-label={tr('Arbre généalogique interactif')} />
        {!layout && <div class="hint" style={{ top: '45%' }}>{tr('Aucune personne à afficher')}</div>}
        {mode === 'descendants' && layout && layout.nodes.length === 1 && <div class="hint">{tr('Aucun descendant enregistré. Double-cliquez sur un ancêtre (vue Ascendance) pour afficher sa descendance.')}</div>}
        {hint && layout && !(mode === 'descendants' && layout.nodes.length === 1) && <div class="hint">{tr('Glissez pour vous déplacer · molette pour zoomer · cliquez deux fois sur une personne pour centrer l\'arbre')}</div>}
        <div class="zoom-ctrl">
          <button class="icon-btn sm" title={tr('Zoom avant (+)')} onClick={() => r.current?.zoomAt(1.25, undefined, undefined, true)}><Icon name="zoomIn" /></button>
          <div class="pct">{Math.round(zoom * 100)}%</div>
          <button class="icon-btn sm" title={tr('Zoom arrière (-)')} onClick={() => r.current?.zoomAt(0.8, undefined, undefined, true)}><Icon name="zoomOut" /></button>
          <button class="icon-btn sm" title={tr('Tout afficher (0)')} onClick={() => r.current?.fit()}><Icon name="fit" /></button>
          <button class="icon-btn sm" title={tr('Revenir à la personne centrale (H)')} onClick={() => r.current?.focusKey(layout?.rootKey, true, 0.9)}><Icon name="target" /></button>
          <button class="icon-btn sm" title={tr('Personne de départ de l\'arbre')} onClick={() => setRoot(s.data.meta.homeId ?? s.data.meta.rootId)}><Icon name="home" /></button>
        </div>
      </div>
      {addOverlay.value && <AddOverlay />}
    </div>
  );
}

function Slider({ label, value, max, onChange, min = 1, all = true, hint }: { label: string; value: number; max: number; min?: number; all?: boolean; hint?: (n: number) => string; onChange: (n: number) => void }) {
  const isAll = all && value <= 0;
  const h = hint && !isAll ? hint(value) : '';
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span class="lbl">{label}</span><b style={{ fontVariantNumeric: 'tabular-nums' }}>{isAll ? tr('Toutes') : value === 0 ? tr('Aucune') : value}</b></div>
      {h && <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: -2, marginBottom: 4 }}>{h}</div>}
      <div class="range-row">
        <input type="range" min={min} max={all ? max + 1 : max} value={isAll ? max + 1 : value} onInput={(e) => { const n = +(e.target as HTMLInputElement).value; onChange(all && n > max ? 0 : n); }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-3)' }}><span>{min}</span><span>{max}</span>{all && <span>{tr('Toutes')}</span>}</div>
    </div>
  );
}

/** What a generation count shows, the person included (1 = the person alone). */
const upHint = (n: number) => n === 1 ? tr('La personne seule') : n === 2 ? tr('Avec ses parents') : n === 3 ? tr('Jusqu\'aux grands-parents') : n === 4 ? tr('Jusqu\'aux arrière-grands-parents') : tr('{0} générations, la personne comprise', n);
const downHint = (n: number) => n === 1 ? tr('La personne seule') : n === 2 ? tr('Avec ses enfants') : n === 3 ? tr('Jusqu\'aux petits-enfants') : n === 4 ? tr('Jusqu\'aux arrière-petits-enfants') : tr('{0} générations, la personne comprise', n);

function GenPopover({ mode, onClose }: { mode: string; onClose: () => void }) {
  const st = settings();
  void settingsVer.value;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.btn')) onClose(); };
    window.addEventListener('mousedown', down);
    return () => window.removeEventListener('mousedown', down);
  }, []);
  return (
    <div class="popover" ref={ref} style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 300 }}>
      {mode === 'family' && <>
        <Slider label={tr('Générations vers les ancêtres')} hint={upHint} value={st.genUp} max={20} onChange={(n) => updateSettings({ genUp: n })} />
        <Slider label={tr('Générations vers les descendants')} hint={downHint} value={st.genDown} max={20} onChange={(n) => updateSettings({ genDown: n })} />
        <Check checked={st.showSiblings} onChange={(v) => updateSettings({ showSiblings: v })}>{tr('Frères et sœurs')}</Check>
        <div class="field" style={{ marginTop: 8 }}>
          <label>{tr('Frères et sœurs des ancêtres')}</label>
          <select class="select" value={st.ancestorSibGens} onChange={(e) => updateSettings({ ancestorSibGens: +(e.target as HTMLSelectElement).value })}>
            <option value={0}>{tr('Aucun')}</option><option value={1}>{tr('Des parents (oncles et tantes)')}</option><option value={2}>{tr('Jusqu\'aux grands-parents')}</option>
            <option value={3}>{tr('Jusqu\'aux arrière-grands-parents')}</option><option value={-1}>{tr('De tous les ancêtres')}</option>
          </select>
        </div>
        <div style={{ marginTop: 10 }}>
          <Slider label={tr('Neveux et nièces (générations)')} value={st.collateralDepth} min={0} max={6} all={false} onChange={(n) => updateSettings({ collateralDepth: n })} />
          <Slider label={tr('Cousins (générations)')} value={st.cousinDepth} min={0} max={4} all={false} onChange={(n) => updateSettings({ cousinDepth: n })} />
        </div>
      </>}
      {mode === 'pedigree' && <Slider label={tr('Générations')} hint={upHint} value={st.pedigreeGens} min={2} max={30} onChange={(n) => updateSettings({ pedigreeGens: n })} />}
      {mode === 'descendants' && <Slider label={tr('Générations')} hint={downHint} value={st.genDown} max={20} onChange={(n) => updateSettings({ genDown: n })} />}
      <Check checked={st.showPlaceholders} onChange={(v) => updateSettings({ showPlaceholders: v })}>{tr('Fiches « Ajouter le père / la mère »')}</Check>
    </div>
  );
}

/** MyHeritage-like overlay: a mini tree around the person with "add relative" bubbles. */
function AddOverlay() {
  const ov = addOverlay.value!;
  const s = store.value!;
  const p = s.data.persons.get(ov.pid);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') addOverlay.value = null; };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  if (!p) return null;
  const pf = parentFamily(s.data, p);
  const W = 230; const H = 64; const OW = 196; const OH = 52;
  const cx = Math.min(Math.max(ov.rect.left + ov.rect.width / 2, OW * 1.4 + 20), window.innerWidth - OW * 1.4 - 20);
  const cy = Math.min(Math.max(ov.rect.top + ov.rect.height / 2, 190), window.innerHeight - 190);
  type Opt = { rel: Relation; label: string; small?: string; x: number; y: number; sex: string };
  const opts: Opt[] = [];
  if (!pf?.husb) opts.push({ rel: 'father', label: tr('Ajouter le père'), x: cx - OW / 2 - 12, y: cy - 150, sex: 'M' });
  if (!pf?.wife) opts.push({ rel: 'mother', label: tr('Ajouter la mère'), x: cx + OW / 2 + 12, y: cy - 150, sex: 'F' });
  opts.push({ rel: 'brother', label: tr('Ajouter un frère'), x: cx - W / 2 - 60 - OW / 2, y: cy - 34, sex: 'M' });
  opts.push({ rel: 'sister', label: tr('Ajouter une sœur'), x: cx - W / 2 - 60 - OW / 2, y: cy + 34, sex: 'F' });
  opts.push({ rel: 'spouse', label: tr('Ajouter un conjoint'), small: tr('Époux, épouse, partenaire…'), x: cx + W / 2 + 60 + OW / 2, y: cy, sex: p.sex === 'M' ? 'F' : p.sex === 'F' ? 'M' : '' });
  opts.push({ rel: 'son', label: tr('Ajouter un fils'), x: cx - OW / 2 - 12, y: cy + 150, sex: 'M' });
  opts.push({ rel: 'daughter', label: tr('Ajouter une fille'), x: cx + OW / 2 + 12, y: cy + 150, sex: 'F' });
  const go = (rel: Relation) => { addOverlay.value = null; openModal({ type: 'quickAdd', relation: rel, anchor: p.id }); };
  const line = (o: Opt) => {
    if (o.rel === 'spouse') return `M${cx + W / 2} ${cy} H${o.x - OW / 2}`;
    if (o.rel === 'brother' || o.rel === 'sister') return `M${cx - W / 2} ${cy} H${cx - W / 2 - 30} V${o.y} H${o.x + OW / 2}`;
    if (o.rel === 'father' || o.rel === 'mother') return `M${cx} ${cy - H / 2} V${cy - 100} H${o.x} V${o.y + OH / 2}`;
    return `M${cx} ${cy + H / 2} V${cy + 100} H${o.x} V${o.y - OH / 2}`;
  };
  return (
    <div class="addov" onClick={(e) => { if (e.target === e.currentTarget) addOverlay.value = null; }}>
      <svg class="links"><g fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1.6">{opts.map((o) => <path d={line(o)} />)}</g></svg>
      <button class="close" style={{ left: cx + W / 2 + 40, top: cy - 200 }} onClick={() => { addOverlay.value = null; }}>{tr('Fermer')} <Icon name="x" width={16} /></button>
      <div class="anchor" style={{ left: cx - W / 2, top: cy - H / 2, width: W, height: H }}>
        <Avatar p={p} size={42} />
        <div style={{ minWidth: 0 }}><b style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{displayName(p)}</b></div>
      </div>
      {opts.map((o, i) => (
        <button class={`opt ${o.sex}`} style={{ left: o.x - OW / 2, top: o.y - OH / 2, animationDelay: `${i * 30}ms` }} onClick={() => go(o.rel)}>
          <div class={`avatar ${o.sex}`} style={{ width: 32, height: 32 }}><Icon name="plus" width={15} /></div>
          <span>{o.label}{o.small && <small>{o.small}</small>}</span>
        </button>
      ))}
    </div>
  );
}
void CW; void CH;

// --------------------------------------------------------------------------------
export function FanView() {
  const cv = useRef<HTMLCanvasElement>(null);
  const r = useRef<FanRenderer | null>(null);
  const v = version.value; const sv = settingsVer.value; const root = rootId.value;
  const st = settings();
  const s = store.value!;
  useEffect(() => {
    const rr = new FanRenderer(cv.current!, {
      onSelect: (id) => select(id),
      onActivate: (id) => setRoot(id),
      onAdd: (childId, role) => openModal({ type: 'quickAdd', relation: role, anchor: childId }),
    });
    rr.theme = readTheme(document.documentElement);
    rr.dark = isDark();
    r.current = rr;
    const mo = new MutationObserver(() => { rr.theme = readTheme(document.documentElement); rr.dark = isDark(); rr.invalidate(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { rr.destroy(); mo.disconnect(); };
  }, []);
  const lastRoot = useRef<string | undefined>(undefined);
  const lastGens = useRef<string>('');
  useEffect(() => {
    const rr = r.current; if (!rr || !root) return;
    rr.mode = st.fanColor;
    const key = `${st.fanGens}|${st.fanFull}`;
    const changed = lastRoot.current !== root || lastGens.current !== key;
    rr.set(s.data, root, st.fanGens - 1, st.fanFull, changed);
    if (changed) rr.fit();
    lastRoot.current = root; lastGens.current = key;
  }, [v, sv, root]);
  useEffect(() => { if (r.current) { r.current.selected = selected.value; r.current.invalidate(); } }, [selected.value]);
  useEffect(() => { const t = setTimeout(() => { r.current?.resize(); r.current?.fit(); }, 300); return () => clearTimeout(t); }, [panelOpen.value]);
  return (
    <div class="content">
      <div class="toolbar">
        <span>{tr('Vue éventail')} · {trn(settings().fanGens, '{0} génération', '{0} générations')}</span>
        <div class="grow" />
        <span class="lbl">{tr('Générations')}</span>
        <select class="select" style={{ width: 80, height: 32 }} value={st.fanGens} onChange={(e) => updateSettings({ fanGens: +(e.target as HTMLSelectElement).value })}>
          {Array.from({ length: 11 }, (_, i) => i + 3).map((n) => <option value={n}>{n}</option>)}
        </select>
        <select class="select" style={{ width: 190, height: 32 }} value={st.fanColor} onChange={(e) => updateSettings({ fanColor: (e.target as HTMLSelectElement).value as any })}>
          <option value="branch">{tr('Couleur par branche')}</option><option value="sex">{tr('Couleur par sexe')}</option><option value="mono">{tr('Monochrome')}</option>
        </select>
        <button class={`btn sm ${st.fanFull ? 'primary' : ''}`} onClick={() => updateSettings({ fanFull: !st.fanFull })}>{st.fanFull ? tr('Cercle complet') : tr('Demi-cercle')}</button>
      </div>
      <div class="canvas-wrap">
        <canvas ref={cv} aria-label={tr('Vue éventail')} />
        <div class="zoom-ctrl">
          <button class="icon-btn sm" title={tr('Recentrer')} onClick={() => r.current?.fit()}><Icon name="fit" /></button>
        </div>
      </div>
    </div>
  );
}
