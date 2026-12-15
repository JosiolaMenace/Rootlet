// "Mises à jour" box in the main menu, and the one-time question about checking at startup.
import { APP_VERSION, checkUpdates, installUpdate, setUpdPref, upd, updatesSupported, updPref } from '../update';
import { saveAll } from '../state';
import { isDesktop } from '../desktop';
import { Icon } from './icons';
import { tr } from '../i18n';

function statusText(): string {
  const u = upd.value;
  switch (u.status) {
    case 'checking': return tr('Recherche d\'une nouvelle version…');
    case 'uptodate': return tr('Rootlet est à jour.');
    case 'available': return tr('La version {0} est disponible.', u.latest);
    case 'installing': return u.progress ? tr('Téléchargement… {0} %', Math.round(u.progress * 100)) : tr('Préparation de la mise à jour…');
    case 'error': return tr('Vérification impossible : êtes-vous connecté à Internet ?');
    default: return tr('Pas encore vérifié depuis l\'ouverture.');
  }
}

/** Box shown at the bottom of the main menu. */
export function UpdateBox() {
  const u = upd.value;
  if (!updatesSupported) {
    return (
      <div class="upd-box">
        <div class="upd-head"><Icon name="download" width={15} /><b>{tr('Mises à jour')}</b><span class="upd-ver">{APP_VERSION}</span></div>
        <div class="upd-status">{tr('La version web se met à jour toute seule.')}</div>
      </div>
    );
  }
  const busy = u.status === 'checking' || u.status === 'installing';
  return (
    <div class="upd-box" onMouseDown={(e) => e.stopPropagation()}>
      <div class="upd-head">
        <Icon name="download" width={15} /><b>{tr('Mises à jour')}</b>
        <span class="upd-ver">{APP_VERSION}</span>
        <button class={`icon-btn sm upd-refresh${u.status === 'checking' ? ' spinning' : ''}`} title={tr('Rechercher maintenant')} disabled={busy} onClick={() => void checkUpdates()}><Icon name="refresh" /></button>
      </div>
      <div class={`upd-status us-${u.status}`}>{statusText()}</div>
      {u.status === 'installing' && <div class="upd-bar"><i style={{ width: `${Math.round((u.progress ?? 0) * 100)}%` }} /></div>}
      {u.status === 'available' && (
        <button class="btn primary sm upd-go" onClick={() => void installUpdate(saveAll)}>
          <Icon name="download" />{isDesktop ? tr('Mettre à jour') : tr('Télécharger la nouvelle version')}
        </button>
      )}
      <label class="upd-toggle">
        <input type="checkbox" checked={updPref.value === 'on'} onChange={(e) => {
          const on = (e.target as HTMLInputElement).checked;
          setUpdPref(on ? 'on' : 'off');
          if (on && u.status === 'idle') void checkUpdates();
        }} />
        {tr('Vérifier à chaque ouverture')}
      </label>
    </div>
  );
}

/** Asked once: may Rootlet look for a new version each time it opens? */
export function UpdateConsent() {
  if (!updatesSupported || updPref.value !== null) return null;
  return (
    <div class="upd-consent" role="dialog" aria-label={tr('Mises à jour')}>
      <div class="upd-head"><Icon name="download" width={16} /><b>{tr('Mises à jour')}</b></div>
      <p>{tr('Rechercher automatiquement les nouvelles versions de Rootlet à chaque ouverture ?')}</p>
      <p class="muted-3">{tr('Rootlet demande seulement à GitHub le numéro de la dernière version. Vos arbres ne quittent jamais votre ordinateur. Vous pourrez changer d\'avis dans le menu ☰.')}</p>
      <div class="upd-actions">
        <button class="btn" onClick={() => setUpdPref('off')}>{tr('Non merci')}</button>
        <button class="btn primary" onClick={() => { setUpdPref('on'); void checkUpdates(); }}>{tr('Oui, vérifier')}</button>
      </div>
    </div>
  );
}

