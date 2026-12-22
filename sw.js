const C = 'viipetolk-2';
const SHELL = ['./', 'core.js', 'app.js', 'tuvasti.js', 'viiped.json', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
const MODEL = ['holistic.js', 'holistic.binarypb', 'holistic_solution_packed_assets.data', 'holistic_solution_packed_assets_loader.js', 'holistic_solution_simd_wasm_bin.js', 'holistic_solution_simd_wasm_bin.wasm', 'pose_landmark_lite.tflite'].map(f => 'mp/' + f);
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll([...SHELL, ...MODEL])).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('viipetolk-') && n !== C).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = () => fetch(e.request).then(r => { if (r.status === 200) { const c = r.clone(); e.waitUntil(caches.open(C).then(k => k.put(e.request, c))); } return r; });
  // mudel vahemälust, äpi enda failid võrgust, et uuendused kohale jõuaksid
  e.respondWith(u.pathname.includes('/mp/') ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
