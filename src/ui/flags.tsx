// Small flags for the language picker (emoji flags do not render on Windows).
import type { Lang } from '../i18n';
import { LANGS, currentLang, savedLang, setLang } from '../i18n';
import { tr } from '../i18n';
import { Icon } from './icons';

const W = 20, H = 14;

function body(l: Lang) {
  switch (l) {
    case 'en': return (
      <svg viewBox="0 0 60 30" width={W} height={H} preserveAspectRatio="none">
        <clipPath id="fl-uk"><path d="M0 0h60v30H0z" /></clipPath>
        <g clip-path="url(#fl-uk)">
          <path d="M0 0h60v30H0z" fill="#012169" />
          <path d="M0 0l60 30M60 0L0 30" stroke="#fff" stroke-width="6" />
          <path d="M0 0l60 30M60 0L0 30" stroke="#C8102E" stroke-width="2.4" />
          <path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10" />
          <path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6" />
        </g>
      </svg>);
    case 'fr': return <svg viewBox="0 0 3 2" width={W} height={H} preserveAspectRatio="none"><path fill="#0055A4" d="M0 0h1v2H0z" /><path fill="#fff" d="M1 0h1v2H1z" /><path fill="#EF4135" d="M2 0h1v2H2z" /></svg>;
    case 'it': return <svg viewBox="0 0 3 2" width={W} height={H} preserveAspectRatio="none"><path fill="#009246" d="M0 0h1v2H0z" /><path fill="#fff" d="M1 0h1v2H1z" /><path fill="#CE2B37" d="M2 0h1v2H2z" /></svg>;
    case 'de': return <svg viewBox="0 0 5 3" width={W} height={H} preserveAspectRatio="none"><path fill="#000" d="M0 0h5v1H0z" /><path fill="#DD0000" d="M0 1h5v1H0z" /><path fill="#FFCE00" d="M0 2h5v1H0z" /></svg>;
    case 'es': return <svg viewBox="0 0 3 2" width={W} height={H} preserveAspectRatio="none"><path fill="#AA151B" d="M0 0h3v2H0z" /><path fill="#F1BF00" d="M0 .5h3v1H0z" /></svg>;
    case 'pt': return <svg viewBox="0 0 30 20" width={W} height={H} preserveAspectRatio="none"><path fill="#FF0000" d="M0 0h30v20H0z" /><path fill="#006600" d="M0 0h12v20H0z" /><circle cx="12" cy="10" r="4.2" fill="#FFE000" /><circle cx="12" cy="10" r="2.6" fill="#FF0000" stroke="#fff" stroke-width=".8" /></svg>;
    case 'pl': return <svg viewBox="0 0 8 5" width={W} height={H} preserveAspectRatio="none"><path fill="#fff" d="M0 0h8v2.5H0z" /><path fill="#DC143C" d="M0 2.5h8V5H0z" /></svg>;
  }
}

export function Flag({ lang }: { lang: Lang }) {
  return <span class="flag" aria-hidden="true">{body(lang)}</span>;
}

/** Language chips: device language + each language with its flag. */
export function LangPicker({ compact = false }: { compact?: boolean }) {
  const saved = savedLang();
  const cur = currentLang();
  return (
    <div class={`lang-picker${compact ? ' compact' : ''}`}>
      {!compact && (
        <button class={!saved ? 'on' : ''} onClick={() => setLang('auto')} title={tr("Suivre la langue de l'appareil")}>
          <Icon name="monitor" width={16} /><span>{tr("Langue de l'appareil")}</span>
        </button>
      )}
      {LANGS.map((l) => (
        <button class={(compact ? cur === l.code : saved === l.code) ? 'on' : ''} onClick={() => setLang(l.code)} title={l.english} lang={l.code}>
          <Flag lang={l.code} /><span>{l.name}</span>
        </button>
      ))}
    </div>
  );
}
