// Shared UI building blocks.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Person } from '../model/types';
import { displayName, initials } from '../model/settings';
import { closeModal, store, version } from '../state';
import { Icon } from './icons';
import { monthNames, QUALIFIER_LABELS, fromParts, toParts, type DateParts } from '../model/dates';
import { allPlaces, searchPersons } from '../model/search';
import { lifeSpan } from '../model/relations';
import { tr } from '../i18n';

export function Avatar({ p, size = 40 }: { p?: Person; size?: number }) {
  const s = store.value;
  const ph = p?.photo ? s?.data.photos.get(p.photo) : undefined;
  return (
    <div class={`avatar ${p?.sex ?? 'U'}`} style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {ph ? <img src={ph.thumb} alt="" /> : p ? initials(p) : <Icon name="plus" width={size * 0.45} />}
    </div>
  );
}

export function Modal({ title, children, footer, wide, onClose, icon }: { title: ComponentChildren; children: ComponentChildren; footer?: ComponentChildren; wide?: boolean | 'x'; onClose?: () => void; icon?: ComponentChildren }) {
  const close = onClose ?? closeModal;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [close]);
  return (
    <div class="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class={`modal ${wide === 'x' ? 'xwide' : wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div class="modal-h">{icon}<h2>{title}</h2><button class="icon-btn" onClick={close} aria-label={tr('Fermer')}><Icon name="x" /></button></div>
        {children}
        {footer && <div class="modal-f">{footer}</div>}
      </div>
    </div>
  );
}

export interface MenuItem { label: string; node?: ComponentChildren; lead?: ComponentChildren; icon?: string; onClick?: () => void; danger?: boolean; sep?: boolean; header?: boolean; disabled?: boolean }

/** Simple positioned menu anchored to a DOMRect. */
export function PopMenu({ anchor, items, onClose, align = 'left' }: { anchor: DOMRect; items: MenuItem[]; onClose: () => void; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: anchor.left, top: anchor.bottom + 6 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    let left = align === 'right' ? anchor.right - r.width : anchor.left;
    let top = anchor.bottom + 6;
    if (left + r.width > window.innerWidth - 8) left = window.innerWidth - r.width - 8;
    if (left < 8) left = 8;
    if (top + r.height > window.innerHeight - 8) top = Math.max(8, anchor.top - r.height - 6);
    setPos({ left, top });
  }, []);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    setTimeout(() => window.addEventListener('mousedown', down), 0);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('mousedown', down); window.removeEventListener('keydown', key); };
  }, []);
  return (
    <div class="menu" ref={ref} style={pos}>
      {items.map((it, i) => it.sep ? <hr key={i} /> : it.node ? <div key={i}>{it.node}</div> : it.header ? <div class="mh" key={i}>{it.label}</div> : (
        <button key={i} class={it.danger ? 'danger' : ''} disabled={it.disabled} onClick={() => { onClose(); it.onClick?.(); }}>
          {it.lead}{it.icon && <Icon name={it.icon} />}{it.label}
        </button>
      ))}
    </div>
  );
}

export function useMenu() {
  const [m, setM] = useState<{ anchor: DOMRect; items: MenuItem[]; align?: 'left' | 'right' } | null>(null);
  const open = (e: { currentTarget: EventTarget | null }, items: MenuItem[], align: 'left' | 'right' = 'left') => {
    setM({ anchor: (e.currentTarget as HTMLElement).getBoundingClientRect(), items, align });
  };
  const node = m ? <PopMenu anchor={m.anchor} items={m.items} align={m.align} onClose={() => setM(null)} /> : null;
  return { open, node };
}

export function Field({ label, children, hint }: { label?: ComponentChildren; children: ComponentChildren; hint?: ComponentChildren }) {
  return <div class="field">{label && <label>{label}</label>}{children}{hint && <small class="muted-3">{hint}</small>}</div>;
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, ComponentChildren, string?][]; onChange: (v: T) => void }) {
  return (
    <div class="seg" role="radiogroup">
      {options.map(([v, label, cls]) => (
        <button type="button" role="radio" aria-checked={v === value} class={`${v === value ? 'on' : ''} ${cls ?? ''}`} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ComponentChildren }) {
  return <label class="check"><input type="checkbox" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />{children}</label>;
}

/** Structured date editor (qualifier + day + month + year), producing GEDCOM date strings. */
export function DateInput({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const [parts, setParts] = useState<DateParts>(() => toParts(value));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { setParts(toParts(value)); last.current = value; } }, [value]);
  const upd = (patch: Partial<DateParts>) => {
    const np = { ...parts, ...patch };
    setParts(np);
    const v = fromParts(np);
    last.current = v;
    onChange(v);
  };
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1));
  const DM = ({ d, m, y, k }: { d: string; m: string; y: string; k: '' | '2' }) => (
    <>
      <select class="select" aria-label={tr('Jour')} value={d} onChange={(e) => upd({ ['day' + k]: (e.target as HTMLSelectElement).value } as any)}>
        <option value="">{tr('Jour')}</option>{days.map((x) => <option value={x}>{x}</option>)}
      </select>
      <select class="select" aria-label={tr('Mois')} value={m} onChange={(e) => upd({ ['month' + k]: (e.target as HTMLSelectElement).value } as any)}>
        <option value="">{tr('Mois')}</option>{monthNames().map((x, i) => <option value={String(i + 1)}>{x}</option>)}
      </select>
      <input class="input" aria-label={tr('Année')} inputMode="numeric" placeholder={tr('Année')} value={y}
        onInput={(e) => upd({ ['year' + k]: (e.target as HTMLInputElement).value.replace(/[^\d-]/g, '').slice(0, 5) } as any)} />
    </>
  );
  const range = parts.q === 'BET' || parts.q === 'FROMTO';
  if (parts.q === 'PHRASE') {
    return (
      <div class="date-in range">
        <select class="select" value={parts.q} onChange={(e) => upd({ q: (e.target as HTMLSelectElement).value as any })}>
          {QUALIFIER_LABELS.map(([q, l]) => <option value={q}>{l}</option>)}
        </select>
        <input class="input" value={parts.phrase} placeholder={tr('ex. pendant la guerre')} onInput={(e) => upd({ phrase: (e.target as HTMLInputElement).value })} />
      </div>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div class="date-in">
        <select class="select" value={parts.q} aria-label={tr('Précision')} onChange={(e) => upd({ q: (e.target as HTMLSelectElement).value as any })}>
          {QUALIFIER_LABELS.map(([q, l]) => <option value={q}>{l}</option>)}
        </select>
        {DM({ d: parts.day, m: parts.month, y: parts.year, k: '' })}
      </div>
      {range && (
        <div class="date-in">
          <span class="muted" style={{ alignSelf: 'center', textAlign: 'right', paddingRight: 8 }}>{parts.q === 'BET' ? tr('et') : tr('au')}</span>
          {DM({ d: parts.day2, m: parts.month2, y: parts.year2, k: '2' })}
        </div>
      )}
    </div>
  );
}

/** Text input with autocompletion from known places. */
export function PlaceInput({ value, onChange, placeholder }: { value?: string; onChange: (v: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const v = version.value;
  const places = useMemo(() => (store.value ? allPlaces(store.value.data) : []), [v]);
  const q = (value ?? '').toLowerCase();
  const list = open && q.length >= 1 ? places.filter((p) => p.toLowerCase().includes(q) && p !== value).slice(0, 8) : [];
  const r = ref.current?.getBoundingClientRect();
  return (
    <div style={{ position: 'relative' }}>
      <input ref={ref} class="input" value={value ?? ''} placeholder={placeholder ?? tr('Ville, région, pays')}
        onInput={(e) => { onChange((e.target as HTMLInputElement).value); setOpen(true); setIdx(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!list.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((idx + 1) % list.length); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((idx - 1 + list.length) % list.length); }
          if (e.key === 'Enter' && open) { e.preventDefault(); onChange(list[idx]); setOpen(false); }
        }} />
      {list.length > 0 && r && (
        <div class="ac-list" style={{ left: 0, right: 0, top: '100%', marginTop: 4 }}>
          {list.map((p, i) => <div class={i === idx ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); onChange(p); setOpen(false); }}>{p}</div>)}
        </div>
      )}
    </div>
  );
}

/** Search & pick an existing person. */
export function PersonPicker({ onPick, exclude, autoFocus, placeholder }: { onPick: (p: Person) => void; exclude?: Set<string>; autoFocus?: boolean; placeholder?: string }) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const s = store.value!;
  const v = version.value;
  const res = useMemo(() => searchPersons(s.data, v, q, 40).filter((p) => !exclude?.has(p.id)), [q, v]);
  return (
    <div>
      <div class="search" style={{ width: '100%' }}>
        <Icon name="search" />
        <input autoFocus={autoFocus} placeholder={placeholder ?? tr('Rechercher par nom, prénom, année…')} value={q}
          onInput={(e) => { setQ((e.target as HTMLInputElement).value); setIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(Math.min(idx + 1, res.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(Math.max(idx - 1, 0)); }
            if (e.key === 'Enter' && res[idx]) onPick(res[idx]);
          }} />
      </div>
      <div style={{ marginTop: 10, maxHeight: 340, overflow: 'auto' }}>
        {q && !res.length && <div class="empty-res">{tr('Aucun résultat')}</div>}
        {res.map((p, i) => (
          <div class={`result ${i === idx ? 'on' : ''}`} onClick={() => onPick(p)} onMouseEnter={() => setIdx(i)}>
            <Avatar p={p} size={34} />
            <div><b>{displayName(p)}</b><div class="meta">{lifeSpan(p) || '—'}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ComponentChildren }) {
  return (
    <div style={{ textAlign: 'center', padding: '50px 20px', color: 'var(--text-2)' }}>
      <div style={{ width: 54, height: 54, borderRadius: 16, background: 'var(--accent-soft)', color: 'var(--accent)', display: 'grid', placeItems: 'center', margin: '0 auto 14px' }}><Icon name={icon} width={26} height={26} /></div>
      <h3 style={{ margin: '0 0 6px', color: 'var(--text)' }}>{title}</h3>
      {children}
    </div>
  );
}

export function stop(e: JSX.TargetedEvent) { e.stopPropagation(); }
