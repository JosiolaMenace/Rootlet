// Photo storage (resized blobs in IndexedDB + small thumbnails in the tree data).
import { useEffect, useState } from 'preact/hooks';
import type { PhotoMeta } from '../model/types';
import { closeModal, openModal, store, toast, version, loading } from '../state';
import { getBlob, putBlob } from '../model/db';
import { newId } from '../model/store';
import { Icon } from './icons';
import { useMenu } from './common';
import { tr, trn } from '../i18n';

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function toBlob(c: HTMLCanvasElement, type = 'image/jpeg', q = 0.88): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, q));
}

export async function processImage(file: Blob, maxSide = 1600): Promise<{ blob: Blob; thumb: string; w: number; h: number }> {
  const img = await loadImage(file);
  const w0 = img.naturalWidth; const h0 = img.naturalHeight;
  const sc = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.round(w0 * sc); const h = Math.round(h0 * sc);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = sc === 1 && file.size < 900_000 && /jpe?g|png|webp/.test(file.type) ? file : await toBlob(c);
  const T = 160;
  const t = document.createElement('canvas');
  t.width = T; t.height = T;
  const tc = t.getContext('2d')!;
  const side = Math.min(w0, h0);
  // bias crop slightly upward: faces are usually in the upper part of portraits
  const sx = (w0 - side) / 2; const sy = h0 > w0 ? (h0 - side) * 0.25 : (h0 - side) / 2;
  tc.drawImage(img, sx, sy, side, side, 0, 0, T, T);
  return { blob, thumb: t.toDataURL('image/jpeg', 0.82), w, h };
}

export async function addPhotos(pid: string, files: File[]) {
  const s = store.value;
  if (!s) return;
  loading.value = trn(files.length, 'Ajout de la photo…', 'Ajout de {0} photos…');
  try {
    const metas: PhotoMeta[] = [];
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const r = await processImage(f);
        const id = newId('O');
        await putBlob(s.data.meta.id, id, r.blob);
        metas.push({ id, name: f.name || `${id}.jpg`, thumb: r.thumb, w: r.w, h: r.h });
      } catch (e) {
        console.error(e);
        toast(tr('Image illisible : {0}', f.name), { kind: 'err' });
      }
    }
    if (!metas.length) return;
    s.transact(trn(metas.length, 'Ajout d’une photo', 'Ajout de photos'), (tx) => {
      for (const m of metas) tx.putPhoto(m);
      tx.editPerson(pid, (p) => { p.photos.push(...metas.map((m) => m.id)); if (!p.photo) p.photo = metas[0].id; });
    });
    toast(trn(metas.length, 'Photo ajoutée.', '{0} photos ajoutées.'));
  } finally { loading.value = null; }
}

export function PhotoGrid({ pid }: { pid: string }) {
  const s = store.value!;
  void version.value;
  const p = s.data.persons.get(pid);
  const menu = useMenu();
  if (!p) return null;
  if (!p.photos.length) return <p class="muted">{tr('Aucune photo pour l\'instant. Les photos restent sur cet appareil.')}</p>;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 12 }}>
      {p.photos.map((id) => {
        const ph = s.data.photos.get(id);
        if (!ph) return null;
        return (
          <div style={{ position: 'relative' }}>
            <img src={ph.thumb} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 12, border: p.photo === id ? '3px solid var(--accent)' : '1px solid var(--border)', cursor: 'zoom-in' }}
              onClick={() => openModal({ type: 'photo', photoId: id })} />
            <button class="icon-btn sm" style={{ position: 'absolute', top: 6, right: 6, background: 'var(--surface)' }}
              onClick={(e) => menu.open(e, [
                { label: tr('Définir comme photo de profil'), icon: 'profile', onClick: () => s.transact(tr('Photo de profil'), (tx) => tx.editPerson(pid, (x) => { x.photo = id; })) },
                { label: tr('Modifier la légende'), icon: 'edit', onClick: () => { const c = prompt(tr('Légende de la photo'), ph.caption ?? ''); if (c !== null) s.transact(tr('Légende'), (tx) => tx.putPhoto({ ...ph, caption: c || undefined })); } },
                { sep: true, label: '' },
                { label: tr('Retirer la photo'), icon: 'trash', danger: true, onClick: () => s.transact(tr('Suppression de photo'), (tx) => {
                  tx.editPerson(pid, (x) => { x.photos = x.photos.filter((y) => y !== id); if (x.photo === id) x.photo = x.photos[0]; });
                  const stillUsed = [...tx.data.persons.values()].some((o) => o.id !== pid && o.photos.includes(id));
                  if (!stillUsed) tx.delPhoto(id);
                }) },
              ], 'right')}><Icon name="more" /></button>
            {ph.caption && <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>{ph.caption}</div>}
          </div>
        );
      })}
      {menu.node}
    </div>
  );
}

export function Lightbox({ photoId }: { photoId: string }) {
  const s = store.value!;
  const ph = s.data.photos.get(photoId);
  const [url, setUrl] = useState<string | undefined>(ph?.thumb);
  useEffect(() => {
    let u: string | undefined;
    getBlob(s.data.meta.id, photoId).then((b) => { if (b) { u = URL.createObjectURL(b); setUrl(u); } });
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } };
    window.addEventListener('keydown', k, true);
    return () => { if (u) URL.revokeObjectURL(u); window.removeEventListener('keydown', k, true); };
  }, [photoId]);
  return (
    <div class="lightbox" onClick={closeModal}>
      <div>
        <img src={url} alt={ph?.caption ?? ''} />
        {ph?.caption && <div class="cap">{ph.caption}</div>}
      </div>
    </div>
  );
}
