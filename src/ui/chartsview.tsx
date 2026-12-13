// Charts page: choose a chart type, customize, preview, print / export.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { rootId, store, version, download, toast, openModal } from '../state';
import { buildChart, PALETTES, type ChartOptions, type ChartType, type Facts } from '../charts/charts';
import { displayName } from '../model/settings';
import { Field, Check, Seg, Avatar, Modal, PersonPicker } from './common';
import { Icon } from './icons';
import { closeModal } from '../state';
import { tr } from '../i18n';

const TYPES: { k: ChartType; label: string; desc: string; icon: preact.JSX.Element }[] = [
  { k: 'ancestors', label: tr('Ascendant'), desc: tr('Tous les ancêtres de la personne choisie.'), icon: <svg viewBox="0 0 42 32"><g fill="none" stroke="currentColor" stroke-width="1.6"><rect x="16" y="24" width="10" height="6" rx="2" /><rect x="6" y="13" width="10" height="6" rx="2" /><rect x="26" y="13" width="10" height="6" rx="2" /><rect x="1" y="2" width="8" height="5" rx="2" /><rect x="12" y="2" width="8" height="5" rx="2" /><rect x="22" y="2" width="8" height="5" rx="2" /><rect x="33" y="2" width="8" height="5" rx="2" /><path d="M21 24v-3H11v-2M21 21h10v-2M11 13v-3H5V7M11 10h5V7M31 13v-3h-5V7M31 10h6V7" /></g></svg> },
  { k: 'descendants', label: tr('Descendant'), desc: tr('Les descendants et leurs conjoints.'), icon: <svg viewBox="0 0 42 32"><g fill="none" stroke="currentColor" stroke-width="1.6"><rect x="16" y="2" width="10" height="6" rx="2" /><rect x="6" y="13" width="10" height="6" rx="2" /><rect x="26" y="13" width="10" height="6" rx="2" /><rect x="1" y="25" width="8" height="5" rx="2" /><rect x="12" y="25" width="8" height="5" rx="2" /><rect x="22" y="25" width="8" height="5" rx="2" /><rect x="33" y="25" width="8" height="5" rx="2" /><path d="M21 8v3H11v2M21 11h10v2M11 19v3H5v3M11 22h5v3M31 19v3h-5v3M31 22h6v3" /></g></svg> },
  { k: 'hourglass', label: tr('Sablier'), desc: tr('Ancêtres au-dessus, descendants en dessous.'), icon: <svg viewBox="0 0 42 32"><g fill="none" stroke="currentColor" stroke-width="1.6"><rect x="16" y="13" width="10" height="6" rx="2" /><rect x="6" y="2" width="9" height="5" rx="2" /><rect x="27" y="2" width="9" height="5" rx="2" /><rect x="6" y="25" width="9" height="5" rx="2" /><rect x="27" y="25" width="9" height="5" rx="2" /><path d="M21 13v-3H10V7M21 10h11V7M21 19v3H10v3M21 22h11v3" /></g></svg> },
  { k: 'solar', label: tr('Solaire'), desc: tr('Descendants en anneaux autour de la personne.'), icon: <svg viewBox="0 0 42 32"><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="21" cy="16" r="4" /><circle cx="21" cy="16" r="9" stroke-dasharray="2 2" /><circle cx="21" cy="16" r="14" stroke-dasharray="2 2" /><circle cx="30" cy="16" r="1.6" fill="currentColor" /><circle cx="15" cy="9" r="1.6" fill="currentColor" /><circle cx="16" cy="23" r="1.6" fill="currentColor" /><circle cx="35" cy="16" r="1.2" fill="currentColor" /><circle cx="9" cy="6" r="1.2" fill="currentColor" /><circle cx="13" cy="28" r="1.2" fill="currentColor" /></g></svg> },
  { k: 'circular', label: tr('Circulaire'), desc: tr('Roue d’ascendance sur 360°.'), icon: <svg viewBox="0 0 42 32"><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="21" cy="16" r="4.5" /><circle cx="21" cy="16" r="9.5" /><circle cx="21" cy="16" r="14.5" /><path d="M21 1.5v10M21 20.5v10M6.5 16h10M25.5 16h10M10.7 5.7l3.6 3.6M27.7 22.7l3.6 3.6M10.7 26.3l3.6-3.6M27.7 9.3l3.6-3.6" /></g></svg> },
];

export function ChartsView() {
  const s = store.value!;
  const v = version.value;
  const [o, setO] = useState<ChartOptions>(() => ({
    type: 'ancestors', rootId: rootId.value ?? s.data.meta.homeId ?? '', gens: 5, title: '', facts: 'years', photos: true, orientation: 'vertical', palette: 'sauge', spouses: true,
  }));
  const [zoom, setZoom] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const root = s.data.persons.get(o.rootId);
  const title = o.title || (root ? (o.type === 'descendants' || o.type === 'solar' ? tr('Descendance de {0}', displayName(root)) : o.type === 'hourglass' ? tr('Famille de {0}', displayName(root)) : tr('Ancêtres de {0}', displayName(root))) : '');
  const svg = useMemo(() => buildChart(s.data, { ...o, title }), [o, v, title]);
  const set = (p: Partial<ChartOptions>) => { setO({ ...o, ...p }); setZoom(0); };
  const dims = useMemo(() => { const m = svg.match(/viewBox="0 0 (\d+) (\d+)"/); return m ? { w: +m[1], h: +m[2] } : { w: 800, h: 600 }; }, [svg]);
  const [fitK, setFitK] = useState(1);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const k = Math.min(1, (el.clientWidth - 40) / dims.w, (el.clientHeight - 40) / dims.h);
    setFitK(k);
  }, [dims]);
  const k = zoom || fitK;
  const shown = svg.replace(/width="(\d+)" height="(\d+)"/, `width="${Math.round(dims.w * k)}" height="${Math.round(dims.h * k)}"`);

  const fileBase = (title || 'graphique').replace(/[\\/:*?"<>|&#']+/g, ' ').trim();
  const exportPng = async () => {
    const scale = Math.min(3, 8000 / Math.max(dims.w, dims.h));
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.round(dims.w * scale); c.height = Math.round(dims.h * scale);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => { if (b) void download(`${fileBase}.png`, b, 'image/png', tr('Image PNG enregistrée')); }, 'image/png');
  };
  const print = () => {
    const area = document.createElement('div');
    area.className = 'print-area';
    area.innerHTML = svg.replace(/width="(\d+)" height="(\d+)"/, 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"');
    const style = document.createElement('style');
    const landscape = dims.w > dims.h;
    style.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 8mm; } @media print { .print-area { display: block !important; width: 100%; height: ${landscape ? '190mm' : '277mm'}; } .print-area svg { width: 100%; height: 100%; } } @media screen { .print-area { display: none; } }`;
    document.getElementById('app')!.appendChild(area);
    document.head.appendChild(style);
    setTimeout(() => {
      window.print();
      setTimeout(() => { area.remove(); style.remove(); }, 500);
    }, 50);
  };
  const maxGens = o.type === 'circular' ? 10 : o.type === 'solar' ? 8 : 20;
  return (
    <div class="page">
      <div class="page-inner" style={{ maxWidth: 1400 }}>
        <h1>{tr('Graphiques imprimables')}</h1>
        <p class="sub">{tr('Créez un arbre à imprimer ou à partager : choisissez un modèle, personnalisez-le puis exportez-le en PDF, PNG ou SVG.')}</p>
        <div class="charts-layout">
          <div class="box">
            <div class="chart-type">
              {TYPES.map((t) => <button class={o.type === t.k ? 'on' : ''} onClick={() => set({ type: t.k, gens: Math.min(o.gens, t.k === 'circular' ? 8 : t.k === 'solar' ? 5 : o.gens) })} title={t.desc}>{t.icon}{t.label}</button>)}
            </div>
            <Field label={tr('Personne principale')}>
              <button class="btn" style={{ justifyContent: 'flex-start', width: '100%', height: 46 }} onClick={() => openModal({ type: 'pick', title: tr('Personne principale du graphique'), onPick: (id) => set({ rootId: id }) })}>
                <Avatar p={root} size={28} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{root ? displayName(root) : tr('Choisir…')}</span>
              </button>
            </Field>
            <Field label={tr('Titre')}><input class="input" placeholder={title} value={o.title} onInput={(e) => setO({ ...o, title: (e.target as HTMLInputElement).value })} /></Field>
            <Field label={tr('Sous-titre')}><input class="input" placeholder={tr('ex. Réunion de famille 2026')} value={o.subtitle ?? ''} onInput={(e) => setO({ ...o, subtitle: (e.target as HTMLInputElement).value })} /></Field>
            <Field label={tr('Générations : {0}', o.gens)}>
              <input type="range" min={2} max={maxGens} value={o.gens} style={{ accentColor: 'var(--accent)' }} onInput={(e) => set({ gens: +(e.target as HTMLInputElement).value })} />
            </Field>
            <Field label={tr('Informations affichées')}>
              <select class="select" value={o.facts} onChange={(e) => set({ facts: (e.target as HTMLSelectElement).value as Facts })}>
                <option value="none">{tr('Noms uniquement')}</option><option value="years">{tr('Années de naissance et de décès')}</option><option value="dates">{tr('Dates de naissance et de décès')}</option><option value="full">{tr('Dates et lieux')}</option>
              </select>
            </Field>
            {(o.type === 'ancestors' || o.type === 'descendants' || o.type === 'hourglass') && <Field label={tr('Orientation')}><Seg value={o.orientation} onChange={(v) => set({ orientation: v })} options={[['vertical', tr('Verticale')], ['horizontal', tr('Horizontale')]]} /></Field>}
            <Field label={tr('Couleurs')}>
              <div style={{ display: 'flex', gap: 8 }}>
                {Object.entries(PALETTES).map(([k, p]) => (
                  <button title={p.name} onClick={() => set({ palette: k as any })} style={{ width: 36, height: 36, borderRadius: 10, border: o.palette === k ? '2px solid var(--accent)' : '1px solid var(--border)', background: `linear-gradient(135deg, ${p.m} 0 50%, ${p.f} 50% 100%)`, padding: 0 }} />
                ))}
              </div>
            </Field>
            {(o.type === 'ancestors' || o.type === 'descendants' || o.type === 'hourglass') && <Check checked={o.photos} onChange={(v) => set({ photos: v })}>{tr('Médaillons avec initiales')}</Check>}
            {(o.type === 'descendants' || o.type === 'hourglass') && <Check checked={o.spouses} onChange={(v) => set({ spouses: v })}>{tr('Afficher les conjoints')}</Check>}
            <div class="divider" style={{ margin: '14px 0' }} />
            <div style={{ display: 'grid', gap: 8 }}>
              <button class="btn primary" onClick={print}><Icon name="print" />{tr('Imprimer / PDF')}</button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button class="btn" onClick={exportPng}><Icon name="image" />PNG</button>
                <button class="btn" onClick={() => { void download(`${fileBase}.svg`, svg, 'image/svg+xml', tr('Fichier SVG enregistré')); }}><Icon name="download" />SVG</button>
              </div>
            </div>
          </div>
          <div class="chart-preview">
            <div class="stage" ref={stage} dangerouslySetInnerHTML={{ __html: shown }} />
            <div class="zoom-ctrl">
              <button class="icon-btn sm" onClick={() => setZoom(Math.min(3, k * 1.25))}><Icon name="zoomIn" /></button>
              <div class="pct">{Math.round(k * 100)}%</div>
              <button class="icon-btn sm" onClick={() => setZoom(Math.max(0.05, k / 1.25))}><Icon name="zoomOut" /></button>
              <button class="icon-btn sm" onClick={() => setZoom(0)}><Icon name="fit" /></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PickPersonModal({ title, onPick }: { title: string; onPick: (id: string) => void }) {
  return (
    <Modal title={title}>
      <div class="modal-b"><PersonPicker autoFocus onPick={(p) => { closeModal(); onPick(p.id); }} /></div>
    </Modal>
  );
}
