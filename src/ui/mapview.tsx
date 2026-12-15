// Geographic view of the family (OpenStreetMap): pins, heatmap, migrations, filters, printing.
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { L, HeatLayer, MarkerClusterGroup } from '../views/leaflet';
import { closeModal, download, openModal, rootId, select, setRoot, setView, store, toast, version } from '../state';
import { CATS, CAT_COLOR, SCOPES, computeMap, type Cat, type MapFilter, type MapSpot, type Scope } from '../model/mapdata';
import { geocode, hasCoords, searchPlaces, shortPlace, usedPlaces } from '../model/geo';
import { displayName } from '../model/settings';
import { eventLabel } from '../model/events';
import { formatDate } from '../model/dates';
import { Avatar, Check, Field, Modal, Seg } from './common';
import { Icon } from './icons';
import { renderMap, renderMapSvg, tileSource, type BaseStyle, type PrintOptions } from '../charts/mapprint';
import type { PlaceGeo } from '../model/types';
import { tr, trn, trj } from '../i18n';

type Mode = 'pins' | 'heat' | 'both';
interface MapPrefs { scope: Scope; gens: number; cats: Cat[]; from?: number; to?: number; undated: boolean; mode: Mode; base: BaseStyle; migrations: boolean }
const PREFS_KEY = 'rootlet.map.v1';
const defaults: MapPrefs = { scope: 'ancestors', gens: 0, cats: ['birth', 'marriage', 'death'], undated: true, mode: 'pins', base: 'epure', migrations: false };
function loadPrefs(): MapPrefs { try { return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }; } catch { return { ...defaults }; } }
const prefs = signal<MapPrefs>(loadPrefs());
function setPrefs(p: Partial<MapPrefs>) { prefs.value = { ...prefs.value, ...p }; try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs.value)); } catch { /* */ } }

/** Background geocoding job, shared across renders. */
export const geoJob = signal<{ done: number; total: number; found: number; abort: AbortController } | null>(null);
const placing = signal<string | null>(null);

function isDark() { return document.documentElement.dataset.theme === 'dark'; }

function savePlaces(patch: Record<string, PlaceGeo>, label: string) {
  const s = store.value;
  if (!s || !Object.keys(patch).length) return;
  s.transact(label, (tx) => tx.setMeta({ places: { ...(tx.data.meta.places ?? {}), ...patch } }));
}

export async function locatePlaces(list: string[]) {
  if (geoJob.value || !list.length) return;
  const abort = new AbortController();
  geoJob.value = { done: 0, total: list.length, found: 0, abort };
  let batch: Record<string, PlaceGeo> = {};
  let found = 0;
  try {
    for (let i = 0; i < list.length; i++) {
      if (abort.signal.aborted) break;
      const place = list[i];
      let g: PlaceGeo | null = null;
      try { g = await geocode(place, abort.signal); } catch (e) {
        if ((e as Error).name === 'AbortError') break;
        toast(tr('Localisation impossible : vérifiez votre connexion Internet.'), { kind: 'err' });
        break;
      }
      batch[place] = g ?? { src: 'none' };
      if (g) found++;
      geoJob.value = { done: i + 1, total: list.length, found, abort };
      if (Object.keys(batch).length >= 8) { savePlaces(batch, tr('Localisation des lieux')); batch = {}; }
    }
  } finally {
    savePlaces(batch, tr('Localisation des lieux'));
    geoJob.value = null;
  }
  toast(trn(found, '{0} lieu localisé sur {1}.', '{0} lieux localisés sur {1}.', list.length));
}

function pinIcon(s: MapSpot, selected: boolean) {
  const size = Math.round(22 + Math.min(26, Math.sqrt(s.total) * 4));
  return L.divIcon({
    className: 'rl-pin-wrap',
    html: `<div class="rl-pin${selected ? ' sel' : ''}" style="--c:${CAT_COLOR[s.main]};width:${size}px;height:${size}px;font-size:${Math.max(10, size * 0.42)}px">${s.total}</div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  });
}

export function MapView() {
  const s = store.value!;
  const v = version.value;
  const p = prefs.value;
  const root = rootId.value;
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layers = useRef<{ base?: L.Layer; overlay?: L.Layer; cluster?: any; heat?: any; mig?: L.LayerGroup }>({});
  const markers = useRef(new Map<string, L.Marker>());
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [offline, setOffline] = useState(false);
  const fitted = useRef('');

  const filter: MapFilter = { rootId: root, scope: p.scope, gens: p.gens, cats: p.cats, from: p.from, to: p.to, undated: p.undated };
  const res = useMemo(() => computeMap(s.data, filter), [v, root, JSON.stringify(filter)]);
  const allPlaces = useMemo(() => usedPlaces(s.data), [v]);
  const unlocated = useMemo(() => [...allPlaces.keys()].filter((pl) => !s.data.meta.places?.[pl]), [v, allPlaces]);
  const notFound = useMemo(() => [...res.missing.keys()].filter((pl) => s.data.meta.places?.[pl]?.src === 'none'), [res, v]);

  // map creation
  useEffect(() => {
    const map = L.map(host.current!, { zoomControl: false, worldCopyJump: true, attributionControl: true, minZoom: 2, maxZoom: 18, zoomSnap: 0.5 }).setView([46.6, 2.4], 5);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
    map.on('click', (e: L.LeafletMouseEvent) => {
      const pl = placing.value;
      if (!pl) return;
      savePlaces({ [pl]: { lat: e.latlng.lat, lon: e.latlng.lng, src: 'manual' } }, tr('Position d’un lieu'));
      placing.value = null;
      toast(tr('Position enregistrée pour « {0} ».', shortPlace(pl)));
    });
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(host.current!);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  // base layer
  const dark = isDark();
  useEffect(() => {
    const map = mapRef.current!;
    const L0 = layers.current;
    if (L0.base) map.removeLayer(L0.base);
    if (L0.overlay) map.removeLayer(L0.overlay);
    L0.base = L0.overlay = undefined;
    setOffline(false);
    const onErr = () => setOffline(true);
    if (p.base === 'plan') L0.base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    else if (p.base === 'satellite') {
      L0.base = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: tr('Imagerie © Esri, Maxar, Earthstar Geographics') });
      L0.overlay = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18 });
    } else {
      const tone = dark ? 'Dark' : 'Light';
      L0.base = L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${tone}_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, maxNativeZoom: 16, attribution: tr('Fond © Esri, HERE, Garmin · © OpenStreetMap contributors') } as any);
      L0.overlay = L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${tone}_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, maxNativeZoom: 16 } as any);
    }
    (L0.base as L.TileLayer).on('tileerror', onErr);
    L0.base.addTo(map);
    L0.overlay?.addTo(map);
    (L0.base as any).bringToBack?.();
  }, [p.base, dark]);

  // data layers
  useEffect(() => {
    const map = mapRef.current!;
    const L0 = layers.current;
    if (L0.cluster) map.removeLayer(L0.cluster);
    if (L0.heat) map.removeLayer(L0.heat);
    if (L0.mig) map.removeLayer(L0.mig);
    L0.cluster = L0.heat = L0.mig = undefined;
    markers.current.clear();
    if (p.mode !== 'pins' && res.spots.length) {
      const max = Math.max(...res.spots.map((x) => x.total));
      L0.heat = new HeatLayer(res.spots.map((x) => [x.lat, x.lon, x.total] as [number, number, number]), 32);
      L0.heat.addTo(map);
    }
    if (p.migrations && res.migrations.length) {
      const g = L.layerGroup();
      for (const m of res.migrations) {
        L.polyline([m.from, m.to], { color: p.base === 'satellite' ? '#ffffff' : '#2c7a63', weight: 2, opacity: 0.55, dashArray: '1 6', lineCap: 'round', interactive: false }).addTo(g);
        L.circleMarker(m.to, { radius: 2.5, color: '#2c7a63', weight: 0, fillOpacity: 0.7, interactive: false }).addTo(g);
      }
      g.addTo(map);
      L0.mig = g;
    }
    if (p.mode !== 'heat') {
      const cluster: any = new MarkerClusterGroup({
        showCoverageOnHover: false, maxClusterRadius: 46, spiderfyOnMaxZoom: true,
        iconCreateFunction: (c: any) => {
          const total = c.getAllChildMarkers().reduce((a: number, m: any) => a + (m.options.count ?? 1), 0);
          const size = Math.round(30 + Math.min(30, Math.sqrt(total) * 3));
          return L.divIcon({ className: 'rl-pin-wrap', html: `<div class="rl-cluster" style="width:${size}px;height:${size}px">${total}</div>`, iconSize: [size, size] });
        },
      });
      for (const spot of res.spots) {
        const m = L.marker([spot.lat, spot.lon], { icon: pinIcon(spot, spot.key === sel), count: spot.total, title: spot.name, riseOnHover: true } as any);
        m.on('click', () => setSel(spot.key));
        cluster.addLayer(m);
        markers.current.set(spot.key, m);
      }
      (cluster as any).addTo(map);
      L0.cluster = cluster;
    }
    const sig = `${root}|${p.scope}|${p.gens}`;
    if (res.spots.length && fitted.current !== sig) {
      fitted.current = sig;
      map.fitBounds(L.latLngBounds(res.spots.map((x) => [x.lat, x.lon] as [number, number])).pad(0.15), { maxZoom: 9, animate: false });
    }
  }, [res, p.mode, p.migrations, p.base]);

  useEffect(() => {
    for (const [k, m] of markers.current) {
      const spot = res.spots.find((x) => x.key === k);
      if (spot) m.setIcon(pinIcon(spot, k === sel));
    }
  }, [sel]);

  const spot = res.spots.find((x) => x.key === sel);
  const focus = (sp: MapSpot) => {
    setSel(sp.key);
    const map = mapRef.current!;
    map.flyTo([sp.lat, sp.lon], Math.max(map.getZoom(), 11), { duration: 0.8 });
  };

  // places list grouped by country
  const groups = useMemo(() => {
    const m = new Map<string, MapSpot[]>();
    const qq = q.trim().toLowerCase();
    for (const sp of res.spots) {
      if (qq && !sp.places.some((pl) => pl.toLowerCase().includes(qq))) continue;
      const list = m.get(sp.country) ?? [];
      list.push(sp);
      m.set(sp.country, list);
    }
    return [...m.entries()].sort((a, b) => b[1].reduce((x, y) => x + y.total, 0) - a[1].reduce((x, y) => x + y.total, 0));
  }, [res, q]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const job = geoJob.value;
  const pl = placing.value;
  const yMin = res.yearMin ?? 1600; const yMax = res.yearMax ?? new Date().getFullYear();

  return (
    <div class="main">
      <aside class="map-side">
        <div class="map-filters">
          <Field label={tr('Personne de référence')}>
            <button class="btn" style={{ justifyContent: 'flex-start', height: 42 }} onClick={() => openModal({ type: 'pick', title: tr('Personne de référence de la carte'), onPick: (id) => setRoot(id) })}>
              <Avatar p={root ? s.data.persons.get(root) : undefined} size={26} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{root ? displayName(s.data.persons.get(root)) : tr('Choisir…')}</span>
            </button>
          </Field>
          <Field label={tr('Personnes affichées')}>
            <select class="select" value={p.scope} onChange={(e) => setPrefs({ scope: (e.target as HTMLSelectElement).value as Scope })}>
              {SCOPES.map((x) => <option value={x.key} title={x.hint}>{x.label}</option>)}
            </select>
            <small class="muted-3">{SCOPES.find((x) => x.key === p.scope)?.hint}</small>
          </Field>
          {p.scope !== 'all' && (
            <Field label={p.gens ? tr('Générations : {0}', p.gens) : tr('Générations : toutes')}>
              <input type="range" min={1} max={16} value={p.gens || 16} style={{ accentColor: 'var(--accent)' }} onInput={(e) => { const n = +(e.target as HTMLInputElement).value; setPrefs({ gens: n >= 16 ? 0 : n }); }} />
            </Field>
          )}
          <div class="lbl" style={{ marginBottom: 4 }}>{tr('Événements')}</div>
          {CATS.map((c) => (
            <label class="check"><input type="checkbox" checked={p.cats.includes(c.key)} onChange={(e) => setPrefs({ cats: (e.target as HTMLInputElement).checked ? [...p.cats, c.key] : p.cats.filter((x) => x !== c.key) })} />
              <span class="dot" style={{ background: c.color }} />{c.label}</label>
          ))}
          <div class="lbl" style={{ margin: '12px 0 6px' }}>{tr('Période')}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input class="input" style={{ height: 34 }} inputMode="numeric" placeholder={String(yMin)} value={p.from ?? ''} onInput={(e) => { const x = (e.target as HTMLInputElement).value; setPrefs({ from: x ? +x : undefined }); }} />
            <span class="muted">{tr('à')}</span>
            <input class="input" style={{ height: 34 }} inputMode="numeric" placeholder={String(yMax)} value={p.to ?? ''} onInput={(e) => { const x = (e.target as HTMLInputElement).value; setPrefs({ to: x ? +x : undefined }); }} />
          </div>
          <Check checked={p.undated} onChange={(x) => setPrefs({ undated: x })}>{tr('Inclure les événements sans date')}</Check>
          <Check checked={p.migrations} onChange={(x) => setPrefs({ migrations: x })}>{tr('Tracer les migrations (parents → enfants)')}</Check>
        </div>
        <div class="map-places">
          <div class="search" style={{ width: '100%', marginBottom: 8 }}>
            <Icon name="search" />
            <input placeholder={tr('Trouver un lieu…')} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          </div>
          {groups.map(([country, list]) => (
            <div>
              <div class="place-group" onClick={() => { const n = new Set(closed); n.has(country) ? n.delete(country) : n.add(country); setClosed(n); }}>
                <span class="count">{list.reduce((a, x) => a + x.total, 0)}</span><b>{country}</b>
                <Icon name="chevDown" width={14} style={{ marginLeft: 'auto', transform: closed.has(country) ? 'rotate(-90deg)' : '', transition: 'transform .2s' }} />
              </div>
              {!closed.has(country) && list.map((sp) => (
                <div class={`place-row ${sel === sp.key ? 'on' : ''}`} onClick={() => focus(sp)}>
                  <span class="count" style={{ background: CAT_COLOR[sp.main] }}>{sp.total}</span>
                  <span class="nm">{sp.name}</span>
                </div>
              ))}
            </div>
          ))}
          {res.missing.size > 0 && (
            <div class="place-group" style={{ marginTop: 6 }} onClick={() => setSel('__missing')}>
              <span class="count" style={{ background: 'var(--text-3)' }}>{[...res.missing.values()].reduce((a, b) => a + b, 0)}</span><b>{tr('Non localisés')}</b>
              <Icon name="chevRight" width={14} style={{ marginLeft: 'auto' }} />
            </div>
          )}
        </div>
      </aside>
      <div class="content">
        <div class="toolbar">
          <span>{trn(res.spots.length, '{0} lieu', '{0} lieux')} · {trn(res.refs, '{0} événement', '{0} événements')} · {trn(res.people, '{0} personne', '{0} personnes')}</span>
          <div class="grow" />
          <Seg value={p.mode} onChange={(x) => setPrefs({ mode: x })} options={[['pins', tr('Épingles')], ['heat', tr('Chaleur')], ['both', tr('Les deux')]]} />
          <Seg value={p.base} onChange={(x) => setPrefs({ base: x })} options={[['epure', tr('Épuré')], ['plan', tr('Plan')], ['satellite', tr('Satellite')]]} />
          <button class="btn sm" onClick={() => openModal({ type: 'mapPrint' })}><Icon name="print" />{tr('Imprimer')}</button>
        </div>
        <div class="canvas-wrap map-wrap">
          <div ref={host} class={`leaflet-host ${pl ? 'placing' : ''}`} />
          {(unlocated.length > 0 || job) && (
            <div class="map-banner">
              {job ? <>
                <span class="spinner" />
                <span>{tr('Localisation des lieux… {0}/{1} ({2} trouvés)', job.done, job.total, job.found)}</span>
                <button class="btn sm" onClick={() => job.abort.abort()}>{tr('Arrêter')}</button>
              </> : <>
                <Icon name="pin" width={18} />
                <span>{trn(unlocated.length, "{0} lieu de l'arbre n'est pas encore placé sur la carte.", "{0} lieux de l'arbre ne sont pas encore placés sur la carte.")}</span>
                <button class="btn sm primary" onClick={() => void locatePlaces(unlocated)}>{tr('Localiser automatiquement')}</button>
              </>}
            </div>
          )}
          {pl && <div class="map-banner" style={{ top: 64 }}><Icon name="target" width={18} /><span>{trj('Cliquez sur la carte pour placer {0}', <b>{shortPlace(pl)}</b>)}</span><button class="btn sm" onClick={() => { placing.value = null; }}>{tr('Annuler')}</button></div>}
          {offline && <div class="hint" style={{ top: 'auto', bottom: 18 }}>{tr('Fond de carte indisponible : la carte a besoin d\'Internet pour afficher les cartes. Les lieux restent visibles.')}</div>}
          {!res.spots.length && !job && <div class="hint" style={{ top: '40%' }}>{res.missing.size ? tr('Aucun lieu localisé pour ces filtres : lancez la localisation automatique.') : tr('Aucun événement avec un lieu pour ces filtres.')}</div>}
          {sel && (spot || sel === '__missing') && (
            <div class="map-detail">
              {spot ? <>
                <div class="md-h">
                  <div style={{ minWidth: 0 }}><h3>{spot.name}</h3><small class="muted">{spot.places.length > 1 ? trn(spot.places.length, '{0} orthographe', '{0} orthographes') : spot.places[0]}</small></div>
                  <button class="icon-btn sm" onClick={() => setSel(null)}><Icon name="x" /></button>
                </div>
                <div class="md-counts">{CATS.filter((c) => spot.counts[c.key]).map((c) => <span class="pill" style={{ background: c.color, color: '#fff', borderColor: 'transparent' }}>{spot.counts[c.key]} {c.label.split(' ')[0].toLowerCase()}</span>)}</div>
                <div class="md-list">
                  {spot.refs.map((r) => {
                    const pp = r.pids.map((id) => s.data.persons.get(id)).filter(Boolean);
                    return (
                      <div class="md-ref" onClick={() => { if (pp[0]) select(pp[0]!.id); }}>
                        <Avatar p={pp[0]} size={34} />
                        <div style={{ minWidth: 0 }}>
                          <b>{tr('{0} de {1}', eventLabel(r.type, r.label), r.cat === 'marriage' ? pp.map((x) => displayName(x)).join(tr(' et ')) : displayName(pp[0]))}</b>
                          <small>{formatDate(r.date) || tr('Date inconnue')}{spot.places.length > 1 ? ' · ' + r.place : ''}</small>
                        </div>
                        <button class="icon-btn sm" title={tr('Voir dans l\'arbre')} onClick={(e) => { e.stopPropagation(); if (pp[0]) { setRoot(pp[0]!.id); setView('family'); } }}><Icon name="target" /></button>
                      </div>
                    );
                  })}
                </div>
                <div class="md-f">
                  {spot.places.map((x) => <button class="btn sm" onClick={() => openModal({ type: 'placeEdit', place: x })}><Icon name="edit" />{tr('Corriger « {0} »', shortPlace(x))}</button>)}
                </div>
              </> : <>
                <div class="md-h"><div><h3>{tr('Lieux non localisés')}</h3><small class="muted">{tr('Placez-les pour les voir sur la carte')}</small></div><button class="icon-btn sm" onClick={() => setSel(null)}><Icon name="x" /></button></div>
                {notFound.length > 0 && !job && <div style={{ padding: '0 14px 8px' }}><button class="btn sm" onClick={() => void locatePlaces(notFound)}>{tr('Réessayer la recherche automatique')}</button></div>}
                <div class="md-list">
                  {[...res.missing.entries()].sort((a, b) => b[1] - a[1]).map(([place, n]) => (
                    <div class="md-ref" style={{ cursor: 'default' }}>
                      <span class="count" style={{ background: 'var(--text-3)' }}>{n}</span>
                      <div style={{ minWidth: 0, flex: 1 }}><b style={{ fontWeight: 550 }}>{place}</b>{s.data.meta.places?.[place]?.src === 'none' && <small>{tr('Introuvable automatiquement')}</small>}</div>
                      <button class="btn sm" onClick={() => openModal({ type: 'placeEdit', place })}>{tr('Placer')}</button>
                    </div>
                  ))}
                </div>
              </>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Correct or set the position of a place: search, or click on the map. */
export function PlaceEditDialog({ place }: { place: string }) {
  const s = store.value!;
  const cur = s.data.meta.places?.[place];
  const [q, setQ] = useState(place);
  const [results, setResults] = useState<PlaceGeo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [lat, setLat] = useState(hasCoords(cur) ? String(cur.lat) : '');
  const [lon, setLon] = useState(hasCoords(cur) ? String(cur.lon) : '');
  const search = async () => {
    setBusy(true);
    try { setResults(await searchPlaces(q)); } catch { toast(tr('Recherche impossible : vérifiez votre connexion Internet.'), { kind: 'err' }); } finally { setBusy(false); }
  };
  const pick = (g: PlaceGeo) => { savePlaces({ [place]: { ...g, src: 'manual' } }, tr('Position d’un lieu')); closeModal(); toast(tr('Position enregistrée.')); };
  return (
    <Modal title={tr('Position de « {0} »', shortPlace(place))} footer={<>
      <button class="btn ghost" onClick={() => { closeModal(); placing.value = place; setView('map'); }}><Icon name="target" />{tr('Cliquer sur la carte')}</button>
      <div class="grow" />
      {cur && <button class="btn ghost danger" onClick={() => { savePlaces({ [place]: { src: 'none' } }, tr('Position d’un lieu')); closeModal(); }}>{tr('Retirer de la carte')}</button>}
      <button class="btn primary" disabled={!lat || !lon || isNaN(+lat) || isNaN(+lon)} onClick={() => pick({ lat: +lat, lon: +lon, src: 'manual' })}>{tr('Enregistrer')}</button>
    </>}>
      <div class="modal-b">
        <p class="muted" style={{ marginTop: 0 }}>{tr('Lieu saisi dans l\'arbre :')} <b>{place}</b>{cur?.label ? <><br />{tr('Position actuelle :')} {cur.label}</> : null}</p>
        <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <input class="input" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          <button class="btn" type="submit" disabled={busy}>{busy ? <span class="spinner" /> : <Icon name="search" />}{tr('Rechercher')}</button>
        </form>
        {results && (
          <div style={{ marginTop: 10, maxHeight: 240, overflow: 'auto' }}>
            {!results.length && <div class="empty-res">{tr('Aucun résultat')}</div>}
            {results.map((g) => <div class="result" onClick={() => pick(g)}><Icon name="pin" width={18} /><div><b>{g.label}</b><div class="meta">{g.lat?.toFixed(4)}, {g.lon?.toFixed(4)}</div></div></div>)}
          </div>
        )}
        <div class="row" style={{ marginTop: 14 }}>
          <Field label={tr('Latitude')}><input class="input" value={lat} placeholder="50.6292" onInput={(e) => setLat((e.target as HTMLInputElement).value.replace(',', '.'))} /></Field>
          <Field label={tr('Longitude')}><input class="input" value={lon} placeholder="3.0573" onInput={(e) => setLon((e.target as HTMLInputElement).value.replace(',', '.'))} /></Field>
        </div>
      </div>
    </Modal>
  );
}

const FORMATS = { a4l: ['A4 paysage', 3508, 2480, 'A4 landscape'], a4p: ['A4 portrait', 2480, 3508, 'A4 portrait'], a3l: ['A3 paysage', 4961, 3508, 'A3 landscape'] } as const;
/** Paper size of each format, used as the physical size of the SVG file. */
const PAPER: Record<keyof typeof FORMATS, [string, string]> = { a4l: ['297mm', '210mm'], a4p: ['210mm', '297mm'], a3l: ['420mm', '297mm'] };

/** Print / export the map in "épuré" or "satellite" style. */
export function MapPrintDialog() {
  const s = store.value!;
  const p = prefs.value;
  const root = rootId.value;
  const rp = root ? s.data.persons.get(root) : undefined;
  const [style, setStyle] = useState<BaseStyle>(p.base === 'satellite' ? 'satellite' : 'epure');
  const [fmt, setFmt] = useState<keyof typeof FORMATS>('a4l');
  const [title, setTitle] = useState(rp ? tr('Les lieux de la famille de {0}', displayName(rp)) : tr('Carte de la famille'));
  const [subtitle, setSubtitle] = useState('');
  const [pins, setPins] = useState(p.mode !== 'heat');
  const [heat, setHeat] = useState(p.mode !== 'pins');
  const [mig, setMig] = useState(p.migrations);
  const [legend, setLegend] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const res = useMemo(() => computeMap(s.data, { rootId: root, scope: p.scope, gens: p.gens, cats: p.cats, from: p.from, to: p.to, undated: p.undated }), []);
  const bounds = useMemo(() => {
    if (!res.spots.length) return { north: 51.2, south: 42.3, east: 8.3, west: -5.2 };
    const lats = res.spots.map((x) => x.lat); const lons = res.spots.map((x) => x.lon);
    const n = Math.max(...lats), so = Math.min(...lats), e = Math.max(...lons), w = Math.min(...lons);
    const dy = Math.max(0.05, (n - so) * 0.12); const dx = Math.max(0.08, (e - w) * 0.12);
    return { north: n + dy, south: so - dy, east: e + dx, west: w - dx };
  }, [res]);
  const build = async () => {
    setBusy(tr('Préparation de la carte…'));
    const [, w, h] = FORMATS[fmt];
    try {
      const c = await renderMap({
        width: w / 2, height: h / 2, bounds, style, spots: res.spots, migrations: res.migrations, pins, heat, showMigrations: mig,
        title, subtitle, legend, cats: p.cats, onProgress: (d, t) => setBusy(tr('Téléchargement du fond de carte… {0} %', Math.round((d / t) * 100))),
      });
      canvasRef.current = c;
      setImg(c.toDataURL('image/jpeg', 0.85));
    } catch (e) {
      console.error(e);
      toast(tr('Impossible de générer l\'image de la carte (connexion Internet requise pour le fond de carte).'), { kind: 'err' });
    } finally { setBusy(null); }
  };
  useEffect(() => { void build(); }, [style, fmt, pins, heat, mig, legend]);
  const opts = (w: number, h: number): PrintOptions => ({ width: w, height: h, bounds, style, spots: res.spots, migrations: res.migrations, pins, heat, showMigrations: mig, title, subtitle, legend, cats: p.cats });
  const fileBase = (title || tr('Carte de la famille')).replace(/[\\/:*?"<>|&#']+/g, ' ').trim();
  const doPrint = async () => {
    if (!img) return;
    // Printed from the SVG: pins, names, title and legend stay sharp vectors in the PDF.
    setBusy(tr('Préparation de la carte…'));
    let svg: string;
    try {
      const [, w, h] = FORMATS[fmt];
      svg = await renderMapSvg(opts(w / 2, h / 2), ['100%', '100%']);
    } catch (e) {
      console.error(e);
      toast(tr('L\'export de la carte a échoué.'), { kind: 'err' });
      return;
    } finally { setBusy(null); }
    const area = document.createElement('div');
    area.className = 'print-area';
    area.innerHTML = svg.replace(/^<\?xml[^>]*>\s*/, '');
    const st = document.createElement('style');
    const [, , , page] = FORMATS[fmt];
    st.textContent = `@page { size: ${page}; margin: 6mm; } @media print { .print-area { display: block !important; width: 100%; height: ${fmt === 'a4p' ? '284mm' : fmt === 'a3l' ? '284mm' : '197mm'}; } } @media screen { .print-area { display: none; } }`;
    document.getElementById('app')!.appendChild(area);
    document.head.appendChild(st);
    setTimeout(() => { window.print(); setTimeout(() => { area.remove(); st.remove(); }, 500); }, 80);
  };
  const exportPng = async () => {
    setBusy(tr('Génération en haute définition…'));
    try {
      const [, w, h] = FORMATS[fmt];
      const c = await renderMap(opts(w, h));
      const blob: Blob = await new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('png'))), 'image/png'));
      await download(`${fileBase}.png`, blob, 'image/png', tr('Carte enregistrée'));
    } catch (e) { console.error(e); toast(tr('L\'export de la carte a échoué.'), { kind: 'err' }); } finally { setBusy(null); }
  };
  const exportSvg = async () => {
    setBusy(tr('Génération en haute définition…'));
    try {
      const [, w, h] = FORMATS[fmt];
      const svg = await renderMapSvg(opts(w, h), PAPER[fmt]);
      await download(`${fileBase}.svg`, svg, 'image/svg+xml', tr('Fichier SVG enregistré'));
    } catch (e) { console.error(e); toast(tr('L\'export de la carte a échoué.'), { kind: 'err' }); } finally { setBusy(null); }
  };
  void tileSource;
  return (
    <Modal wide="x" title={tr('Imprimer la carte')} footer={<>
      <span class="muted" style={{ fontSize: 12.5 }}>{trn(res.spots.length, '{0} lieu', '{0} lieux')} · {trn(res.refs, '{0} événement', '{0} événements')}</span>
      <div class="grow" />
      <button class="btn" disabled={!!busy} onClick={() => void exportPng()}><Icon name="image" />{tr('PNG haute définition')}</button>
      <button class="btn" disabled={!!busy} title={tr('Fichier vectoriel à retoucher dans Illustrator, Figma ou Inkscape. Avec le style épuré, la carte elle-même est vectorielle et ses couleurs se modifient.')} onClick={() => void exportSvg()}><Icon name="download" />SVG</button>
      <button class="btn primary" disabled={!img || !!busy} onClick={() => void doPrint()}><Icon name="print" />{tr('Imprimer / PDF')}</button>
    </>}>
      <div class="modal-b">
        <div class="charts-layout" style={{ gridTemplateColumns: '280px 1fr' }}>
          <div>
            <Field label={tr('Style')}>
              <div class="chart-type" style={{ marginBottom: 0 }}>
                <button class={style === 'epure' ? 'on' : ''} onClick={() => setStyle('epure')}><Icon name="file" width={26} />{tr('Épuré')}</button>
                <button class={style === 'satellite' ? 'on' : ''} onClick={() => setStyle('satellite')}><Icon name="image" width={26} />{tr('Satellite')}</button>
                <button class={style === 'plan' ? 'on' : ''} onClick={() => setStyle('plan')}><Icon name="pin" width={26} />{tr('Plan')}</button>
                <button class={style === 'aucun' ? 'on' : ''} onClick={() => setStyle('aucun')}><Icon name="circle" width={26} />{tr('Sans fond')}</button>
              </div>
            </Field>
            <Field label={tr('Format')}>
              <select class="select" value={fmt} onChange={(e) => setFmt((e.target as HTMLSelectElement).value as any)}>
                {Object.entries(FORMATS).map(([k, v]) => <option value={k}>{tr(v[0])}</option>)}
              </select>
            </Field>
            <Field label={tr('Titre')}><input class="input" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} onBlur={() => void build()} /></Field>
            <Field label={tr('Sous-titre')}><input class="input" placeholder={tr('ex. Naissances et mariages, 1650-1950')} value={subtitle} onInput={(e) => setSubtitle((e.target as HTMLInputElement).value)} onBlur={() => void build()} /></Field>
            <Check checked={pins} onChange={setPins}>{tr('Épingles avec le nombre d\'événements')}</Check>
            <Check checked={heat} onChange={setHeat}>{tr('Carte de chaleur')}</Check>
            <Check checked={mig} onChange={setMig}>{tr('Migrations')}</Check>
            <Check checked={legend} onChange={setLegend}>{tr('Légende')}</Check>
            <p class="muted-3" style={{ fontSize: 12 }}>{tr('Les filtres de la carte (personnes, événements, période) s\'appliquent à l\'impression. Le fond de carte nécessite une connexion Internet.')}</p>
          </div>
          <div class="chart-preview" style={{ height: 'min(62vh, 640px)', minHeight: 320 }}>
            <div class="stage">
              {img && <img src={img} style={{ maxWidth: '100%', maxHeight: '100%', boxShadow: 'var(--shadow-md)', borderRadius: 6, opacity: busy ? 0.5 : 1, transition: 'opacity .2s' }} />}
              {busy && <div class="popover" style={{ position: 'absolute', display: 'flex', gap: 10, alignItems: 'center' }}><span class="spinner" />{busy}</div>}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
