// Builds a single self-contained Rootlet.html (+ a PWA flavour for web hosting).
import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';

const prod = !process.argv.includes('--dev');
const res = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  minify: prod,
  format: 'iife',
  target: ['chrome100', 'firefox100', 'safari15', 'edge100'],
  jsx: 'automatic',
  jsxImportSource: 'preact',
  write: false,
  outdir: 'out',
  legalComments: 'none',
  loader: { '.png': 'dataurl', '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': prod ? '"production"' : '"development"', __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
});
const js = res.outputFiles.find((f) => f.path.endsWith('.js')).text;
const css = res.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
const icon = readFileSync('assets/icon.svg', 'utf8');
const iconData = 'data:image/svg+xml,' + encodeURIComponent(icon);

function page({ pwa }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Rootlet · Family tree</title>
<meta name="description" content="Rootlet: free, offline family tree software with no account. GEDCOM import/export, printable charts, family map.">
<meta name="theme-color" content="#2c7a63">
<link rel="icon" href="${pwa ? 'icon.svg' : iconData}">
${pwa ? '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icon-192.png">' : ''}
<script>try{var L=['en','fr','es','de','it','pt','pl'],l=localStorage.getItem('rootlet.lang');if(L.indexOf(l)<0){l='en';var n=navigator.languages||[navigator.language];for(var i=0;i<n.length;i++){var c=String(n[i]||'').toLowerCase().split('-')[0];if(L.indexOf(c)>=0){l=c;break}}}document.documentElement.lang=l}catch(e){}try{var t=(JSON.parse(localStorage.getItem('rootlet.settings.v1')||'{}').theme)||'auto';document.documentElement.dataset.theme=(t==='dark'||(t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches))?'dark':'light'}catch(e){}</script>
<style>${css}</style>
</head>
<body>
<div id="app"></div>
<noscript>Rootlet needs JavaScript to run.</noscript>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
}

mkdirSync('dist', { recursive: true });
writeFileSync('dist/Rootlet.html', page({ pwa: false }));
// Desktop (Tauri) frontend: same single page, served by the native shell.
mkdirSync('dist/desktop', { recursive: true });
writeFileSync('dist/desktop/index.html', page({ pwa: false }));
mkdirSync('dist/web', { recursive: true });
writeFileSync('dist/web/index.html', page({ pwa: true }));
writeFileSync('dist/web/icon.svg', icon);
writeFileSync('dist/web/manifest.webmanifest', JSON.stringify({
  name: 'Rootlet · Family tree', short_name: 'Rootlet', lang: 'en', start_url: './', scope: './', display: 'standalone',
  background_color: '#f6f6f3', theme_color: '#2c7a63', description: 'Free, offline family tree software with no account.',
  icons: [
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  file_handlers: [{ action: './', accept: { 'text/plain': ['.ged'] } }],
}, null, 2));
for (const f of ['icon-192.png', 'icon-512.png']) { try { copyFileSync(`assets/${f}`, `dist/web/${f}`); } catch { /* optional */ } }
// Public description of the GEDCOM verification convention (linked from exported files).
mkdirSync('dist/web/spec/verified', { recursive: true });
copyFileSync('site/spec/verified/index.html', 'dist/web/spec/verified/index.html');
const ver = Date.now().toString(36);
writeFileSync('dist/web/sw.js', `const C='rootlet-${ver}';const F=['./','./index.html','./icon.svg','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))))});
`);
const kb = (readFileSync('dist/Rootlet.html').length / 1024).toFixed(0);
console.log(`dist/Rootlet.html ${kb} KB`);
