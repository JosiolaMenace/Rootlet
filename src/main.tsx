import { render } from 'preact';
import './styles.css';
import { App } from './ui/app';
import { boot } from './state';

render(<App />, document.getElementById('app')!);
void boot();

// Offline support when served over http(s) (GitHub Pages / installed app).
if (!(window as any).__TAURI__ && 'serviceWorker' in navigator && location.protocol.startsWith('http') && !location.hostname.match(/^(localhost|127\.)/)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
