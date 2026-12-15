// Update checker: compares the running version with the latest GitHub release.
// Checks only at startup (if the user agreed) or when asked from the menu.
import { signal } from '@preact/signals';
import * as desk from './desktop';

declare const __APP_VERSION__: string;
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

export const REPO = 'rootlet-dev/Rootlet';
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;

export type UpdStatus = 'idle' | 'checking' | 'uptodate' | 'available' | 'error' | 'installing';
export interface UpdState { status: UpdStatus; latest?: string; url?: string; checkedAt?: number; progress?: number }
export const upd = signal<UpdState>({ status: 'idle' });

/** The installed app and the single-file version can be updated; the web version updates itself. */
export const updatesSupported = desk.isDesktop || (typeof location !== 'undefined' && location.protocol === 'file:');

const KEY = 'rootlet.updates';
export type UpdPref = 'on' | 'off' | null;
export const updPref = signal<UpdPref>(readPref());
function readPref(): UpdPref {
  try { const v = localStorage.getItem(KEY); return v === 'on' || v === 'off' ? v : null; } catch { return null; }
}
export function setUpdPref(v: 'on' | 'off') {
  try { localStorage.setItem(KEY, v); } catch { /* ignore */ }
  updPref.value = v;
}

/** true when version a is newer than b (x.y.z). */
export function isNewer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

export async function checkUpdates(): Promise<void> {
  if (upd.value.status === 'checking' || upd.value.status === 'installing') return;
  upd.value = { ...upd.value, status: 'checking' };
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    const latest = String(j.tag_name ?? '').replace(/^v/, '');
    if (!latest) throw new Error('no tag');
    upd.value = { status: isNewer(latest, APP_VERSION) ? 'available' : 'uptodate', latest, url: j.html_url ?? RELEASES_URL, checkedAt: Date.now() };
  } catch {
    upd.value = { status: 'error', checkedAt: Date.now() };
  }
}

export function openReleasePage() {
  const url = upd.value.url ?? RELEASES_URL;
  if (desk.isDesktop) void desk.openUrl(url).catch(() => window.open(url, '_blank'));
  else window.open(url, '_blank', 'noopener');
}

/**
 * Installed app: downloads, installs and restarts (signed updates only). Without the built-in updater
 * (Linux .deb/.rpm, single-file version, or builds without update signing) the release page opens.
 */
export async function installUpdate(saveFirst: () => Promise<void>) {
  if (!desk.isDesktop) { openReleasePage(); return; }
  const before = upd.value;
  upd.value = { ...before, status: 'installing', progress: 0 };
  const stop = desk.onUpdateProgress((done, total) => { upd.value = { ...upd.value, progress: total ? done / total : 0 }; });
  try {
    await saveFirst();
    const installed = await desk.updateInstall();
    if (!installed) { upd.value = before; openReleasePage(); }
  } catch (e) {
    console.error(e);
    upd.value = before;
    openReleasePage();
  } finally { stop(); }
}

/** Called once at startup. */
export function initUpdates() {
  if (updatesSupported && updPref.value === 'on') void checkUpdates();
}
