{
const $ = i => document.getElementById(i);
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const START = ['tere','aitäh','palun','mina','sina','jah','ei','tahtma','minema','kodu','töö','sööma','aeg','homme','täna','mis','kus','aitama'];
const video = $('cam'), view = $('view'), ctx = view.getContext('2d');
let tab = 'tr', T = [], cal = {}, spot = null, found = [], log = [], running = false, busy = false, facing = 'environment', stream = null;
let teach = null, seen = { body: 0, hands: 0 }, idle = 0, db = null, hol = null, last = null, gen = 0;

// --- joonis avaekraanil: 21 punktiga käsi, sama kuju, mida leht jälgib
{ const P = [[150,280],[105,250],[72,212],[48,176],[28,146],[112,160],[100,108],[94,74],[90,44],[148,150],[148,92],[148,54],[148,22],[182,160],[194,108],[201,74],[206,46],[212,182],[234,144],[248,118],[260,94]];
  $('hand').innerHTML = BONES.map(([a,b]) => `<path d="M${P[a]}L${P[b]}" stroke="#35cfc3" stroke-width="7" stroke-linecap="round"/>`).join('') + P.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="8" fill="#ffd21f"/>`).join(''); }

const say = t => { $('msg').hidden = !t; $('msg').textContent = t || ''; };
const state = t => { if ($('state').textContent !== t) $('state').textContent = t; };

// --- mudel
const SIZE = 26;
async function model() {
  if (hol) return hol;
  if (!self.Holistic) throw Error('model');
  $('lead').textContent = `Laen käte jälgimise mudelit, umbes ${SIZE} MB. Järgmisel korral läheb kiiremini.`;
  const h = new Holistic({ locateFile: f => 'mp/' + f });
  h.setOptions({ modelComplexity: 0, smoothLandmarks: true, refineFaceLandmarks: false, minDetectionConfidence: .5, minTrackingConfidence: .5 });
  h.onResults(r => { last = r; });
  await h.initialize();
  return hol = h;
}
async function look(src) { last = null; await hol.send({ image: src }); return last; }

function draw(r, src, w, h) {
  if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
  ctx.drawImage(src, 0, 0, w, h);
  if (!r) return;
  const u = Math.max(w, h) / 320;
  const p = r.poseLandmarks;
  ctx.lineCap = 'round'; ctx.lineWidth = 2.5 * u; ctx.strokeStyle = '#35cfc3';
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x * w, a.y * h); ctx.lineTo(b.x * w, b.y * h); ctx.stroke(); };
  if (p) [[11,12],[11,13],[13,15],[12,14],[14,16]].forEach(([a, b]) => p[a].visibility > .5 && p[b].visibility > .5 && line(p[a], p[b]));
  ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 1.6 * u;
  for (const k of [r.leftHandLandmarks, r.rightHandLandmarks]) if (k) BONES.forEach(([a, b]) => line(k[a], k[b]));
}

// --- kaamera
async function openCam() {
  stream?.getTracks().forEach(t => t.stop());
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } } });
  video.src = ''; video.srcObject = stream; await video.play();
  const real = stream.getVideoTracks()[0].getSettings().facingMode;
  view.classList.toggle('mirror', (real || facing) === 'user');
}
async function start() {
  if (running || busy) return running;
  say(''); $('start').disabled = true; busy = true;
  try {
    await openCam(); await model();
    $('intro').hidden = true; view.hidden = false; $('hud').hidden = false; running = true;
    fresh(); loop(++gen);
    return true;
  } catch (e) {
    stop();
    say(e.name === 'NotAllowedError' ? 'Kaamera pole lubatud. Sulge äpp, ava see uuesti ja vali kaamera küsimusel „Luba“. Kui küsimust ei tule, luba kaamera iPhone’i seadetes Safari alt.'
      : e.name === 'NotFoundError' ? 'Sellel seadmel ei leitud kaamerat. Vali selle asemel video.'
      : e.name === 'NotReadableError' ? 'Kaamera on teise rakenduse käes. Sulge see ja proovi uuesti.'
      : 'Käte jälgimise mudel ei käivitunud. Kontrolli ühendust, laadi leht uuesti ja proovi veel.');
    return false;
  } finally { $('start').disabled = false; busy = false; }
}
function stop() {
  running = false; gen++; teach = null; $('count').textContent = '';
  stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null;
  $('intro').hidden = false; view.hidden = true; $('hud').hidden = true;
  $('lead').textContent = 'Näita kaameraga viiplejat nii, et pea, õlad ja käed on pildis. Tuttavatest viibetest saab eestikeelne lause.';
  buttons();
}
let feed = () => {};
function fresh() { feed = Core.resampler(onFrame); idle = 0; spot = Core.spotter(T, cal, onWord); }

async function loop(g) {
  let bad = 0;
  while (running && g === gen) {
    if (video.readyState >= 2 && !document.hidden) {
      const t = performance.now();
      try {
        const r = await look(video); bad = 0;
        if (!running || g !== gen) return;
        const w = video.videoWidth, h = video.videoHeight;
        draw(r, video, w, h);
        const f = r && Core.features(r, w, h);
        seen.body = f ? 0 : seen.body + 1;
        feed(f, t);
        status(f);
      } catch { if (++bad > 5) { stop(); say('Käte jälgimine katkes. Käivita kaamera uuesti.'); return; } }
    }
    await new Promise(requestAnimationFrame);
  }
}
function status(f) {
  if (seen.body > 8) return state('Too pea ja õlad pilti');
  if (teach) return state(teach.wait ? 'Valmistu' : `„${teach.word}“: ${teach.got} / 3`);
  if (!f) return;
  if (tab === 'tr' && !T.length) return state('Õpeta enne mõni viibe');
  state(Core.up(f) ? 'Jälgin viipeid' : 'Ootan viipeid');
}

function onFrame(f) {
  if (teach) { if (!teach.wait) teach.seg.push(f); return; }
  if (tab !== 'tr') return;
  spot.push(f);
  idle = Core.up(f) ? 0 : idle + 1;
  if (idle === 14 && $('auto').checked && found.length && !found.done) sentence();
}

// --- tõlkimine
function onWord(w) { if (found.done) found = []; found.push(w); words(); }
function words() {
  $('words').replaceChildren(...found.map((w, i) => {
    const b = document.createElement('button');
    b.textContent = w.word; b.className = w.sure < .5 ? 'low' : '';
    b.title = w.sure < .5 ? 'Ebakindel. Puuduta, et eemaldada.' : 'Puuduta, et eemaldada';
    b.onclick = () => { found.splice(i, 1); found.done = false; words(); };
    return b;
  }));
  $('whint').hidden = !found.length; buttons(); keep();
}
function out(t, idleText) { $('out').textContent = t; $('out').className = idleText ? 'idle' : ''; }
function blank() { out(T.length ? 'Lause ilmub siia.' : 'Tõlk ei tea veel ühtegi viibet. Ava „Õpeta“ ja lisa esimesed: kaamera ees või sõnastiku videotest.', true); }
function buttons() { $('go').disabled = !found.length || !!ctl; $('clear').disabled = !found.length && !log.length; $('copy').disabled = !log.length; }
let ctl = null;
// --- lausete server (worker.js)
const CFG = 'viipetolk-server';
let cfg = {}; try { cfg = JSON.parse(localStorage.getItem(CFG) || '{}'); } catch {}
async function ask(list, signal) {
  const r = await fetch(cfg.url, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-kood': encodeURIComponent(cfg.code || '') },
    body: JSON.stringify({ viiped: list.map(w => ({ viibe: w.word, kindlus: +w.sure.toFixed(2), alt: w.alt })) }) });
  if (!r.ok) throw Error(String(r.status));
  return String((await r.json()).lause || '').trim();
}
async function sentence() {
  if (!found.length || ctl) return;
  const cur = found; cur.done = true;
  const plain = cur.map(w => w.word).join(' ');
  const done = t => { out(t); log.unshift(t); log = log.slice(0, 30); history(); };
  if (!cfg.url) { done(plain); keep(); return; }
  ctl = new AbortController(); buttons(); out('Sõnastan lauset', true);
  const to = setTimeout(() => ctl?.abort(), 30000);
  try {
    const r = await ask(cur, ctl.signal);
    say(''); done(r || plain);
  } catch (e) {
    done(plain);
    say(e?.message === '403' ? 'Serveri kood on vale. Kontrolli seda „Õpeta“ all. Näitan viipeid järjest.' : 'Lauset ei õnnestunud sõnastada, näitan viipeid järjest. Vajuta „Tee lause“, et uuesti proovida.');
  } finally { clearTimeout(to); ctl = null; buttons(); keep(); }
}
function history() { $('log').replaceChildren(...log.slice(1).map(t => { const li = document.createElement('li'); li.textContent = t; return li; })); buttons(); }

// --- videofailid (töötab ka seal, kus kaamerat ei lubata)
async function scan(file, sink, show) {
  await model();
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.className = 'off'; document.body.append(v);
  const url = URL.createObjectURL(file);
  const on = (n, act) => new Promise((ok, no) => { const c = setTimeout(() => no(Error('video')), 12000);
    v.addEventListener(n, () => { clearTimeout(c); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(c); no(Error('video')); }, { once: true }); act(); });
  try {
    await on('loadeddata', () => { v.src = url; v.load(); v.play().catch(() => {}); }); // iOS laeb video alles esitamisel
    v.pause();
    if (!isFinite(v.duration)) { await on('seeked', () => { v.currentTime = 1e7; }); }
    const D = isFinite(v.duration) ? v.duration : v.currentTime, w = v.videoWidth, h = v.videoHeight;
    if (!w) throw Error('video');
    hol.reset();
    const c = document.createElement('canvas'), k = Math.min(1, 720 / Math.max(w, h)); c.width = w * k; c.height = h * k;
    const x = c.getContext('2d');
    for (let t = 0; t < Math.min(D, 120); t += 1 / Core.FPS) {
      if (Math.abs(v.currentTime - t) > .001) await on('seeked', () => { v.currentTime = t; });
      x.drawImage(v, 0, 0, c.width, c.height);
      const r = await look(c);
      if (show) { draw(r, c, c.width, c.height); state(`Loen videot: ${Math.round(t / D * 100)}%`); }
      sink((r && Core.features(r, c.width, c.height)) || [null, null]);
    }
  } finally { v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); }
}
$('clip').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || busy) return;
  setTab('tr');
  if (!T.length) return say('Tõlk ei tea veel ühtegi viibet. Õpeta enne mõni viibe.');
  busy = true; say(''); found = []; words();
  try {
    await model(); $('intro').hidden = true; view.hidden = false; view.classList.remove('mirror'); $('hud').hidden = false; $('hud').lastElementChild.hidden = true;
    const s = Core.spotter(T, cal, onWord);
    await scan(f, s.push, true);
    for (let i = 0; i < 3; i++) s.push([null, null]);
    if (found.length) await sentence(); else out('Selles videos ei olnud ühtegi õpetatud viibet.', true);
  } catch (x) { say(x.message === 'video' ? 'Seda videot ei saa siin avada. Proovi MP4-faili.' : 'Käte jälgimise mudel ei käivitunud. Laadi leht uuesti ja proovi veel.'); }
  finally { busy = false; $('hud').lastElementChild.hidden = false; stop(); }
};
$('files').onchange = async e => {
  const fs = [...e.target.files]; e.target.value = '';
  if (!fs.length || busy) return;
  if (running) stop();
  busy = true; say(''); let ok = 0; const bad = [];
  for (const [i, f] of fs.entries()) {
    const word = norm(f.name.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$|[_-]\d+$/g, '').replace(/_/g, ' '));
    $('fstate').textContent = `Õpin „${word}“: ${i + 1} / ${fs.length}`;
    try {
      const segs = [], s = Core.segmenter(x => segs.push(x));
      await scan(f, s.push, false); s.flush();
      const best = segs.sort((a, b) => b.length - a.length)[0];
      if (!best || !word || !clear(best)) throw Error('empty');
      await add(word, best, true); ok++;
    } catch (x) { bad.push(f.name); }
  }
  busy = false; $('lead').textContent = 'Näita kaameraga viiplejat nii, et pea, õlad ja käed on pildis. Tuttavatest viibetest saab eestikeelne lause.';
  retrain();
  $('fstate').textContent = `Õppisin ${ok} videot ${fs.length}-st.` + (bad.length ? ` Käsi ei leidnud või faili ei saanud avada: ${bad.join(', ')}.` : '');
};

// --- õpetamine kaamera ees
const clear = F => F.filter(f => f[0]?.s || f[1]?.s).length >= F.length * .4; // sõrmed peavad näha olema
const norm = s => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);
$('rec').onclick = async () => {
  if (teach) { teach = null; $('count').textContent = ''; $('rec').textContent = 'Salvesta 3 kordust'; return; }
  const word = norm($('word').value);
  if (!word) { say('Kirjuta enne, mida viibe tähendab.'); $('word').focus(); return; }
  if (!running && !await start()) return;
  say('');
  const me = teach = { word, got: 0, wait: true, seg: Core.segmenter(async f => {
    if (teach !== me || me.got >= 3) return;
    if (!clear(f)) { say('Sõrmed ei jäänud selgelt pildile. Lisa valgust või tule lähemale ja korda viibet.'); return; }
    me.got++; const end = me.got === 3;
    if (end) { teach = null; $('rec').textContent = 'Salvesta 3 kordust'; $('word').value = ''; keep(); }
    try { await add(word, f); } catch { say('Salvestamine ei õnnestunud. Sul ei pruugi olla õigust sellele lehele viipeid lisada.'); }
    if (end) state(`„${word}“ on õpitud`);
  }) };
  $('rec').textContent = 'Katkesta'; $('stage').scrollIntoView({ block: 'start' });
  for (const n of [3, 2, 1]) { $('count').textContent = n; await new Promise(r => setTimeout(r, 900)); if (teach !== me) { $('count').textContent = ''; return; } }
  $('count').textContent = ''; me.wait = false;
};

// --- viipevara
const KEY = 'viipetolk-signs';
async function add(word, frames, quiet) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), data = Core.encode(frames);
  if (db) await db.doc('signs/' + id).set({ word, data, at: Date.now() });
  if (!T.some(t => t.id === id)) T.push({ id, word, frames: Core.decode(data) });
  if (!db) local(); if (!quiet) retrain();
}
function local() { try { localStorage.setItem(KEY, JSON.stringify(T.map(t => ({ id: t.id, word: t.word, data: Core.encode(t.frames) })))); } catch { say('Seade ei luba viipeid salvestada, need kaovad lehe sulgemisel.'); } }
$('save').onclick = async () => {
  if (!T.length) return say('Faili pole veel midagi salvestada.');
  const f = new File([JSON.stringify({ viipetolk: 1, signs: T.map(t => ({ id: t.id, word: t.word, data: Core.encode(t.frames) })) })], 'viiped.json', { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('open').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const have = new Set(T.map(t => t.id)); let n = 0;
    for (const s of JSON.parse(await f.text()).signs) {
      const word = norm(String(s.word)), frames = Core.decode(s.data);
      if (word && frames.length > 1 && !have.has(s.id)) { T.push({ id: String(s.id), word, frames }); n++; }
    }
    say(''); local(); retrain(); $('store').textContent = `Lisasin failist ${n} näidet.`;
  } catch { say('See ei ole viipefail. Vali fail, mille salvestasid nupuga „Salvesta viiped faili“.'); }
};
$('srv').value = cfg.url || ''; $('code').value = cfg.code || '';
$('srvok').onclick = async () => {
  const url = $('srv').value.trim(), s = $('srvs');
  if (url && !/^https:\/\//.test(url)) { s.textContent = 'Aadress peab algama https://'; return; }
  cfg = { url, code: $('code').value.trim() };
  try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch {}
  if (!url) { s.textContent = 'Server on eemaldatud.'; return; }
  s.textContent = 'Proovin';
  try { s.textContent = 'Töötab. Proovilause: ' + await ask([{ word: 'mina', sure: 1, alt: [] }, { word: 'tahtma', sure: 1, alt: [] }, { word: 'kodu', sure: 1, alt: [] }, { word: 'minema', sure: 1, alt: [] }]); }
  catch (e) { s.textContent = e.message === '403' ? 'Kood on vale.' : 'Server ei vastanud. Kontrolli aadressi ja serveri API võtit.'; }
};
async function drop(word) {
  const gone = T.filter(t => t.word === word);
  try { if (db) for (const t of gone) await db.doc('signs/' + t.id).delete(); T = T.filter(t => t.word !== word); if (!db) local(); retrain(); }
  catch { say('Kustutamine ei õnnestunud. Sul ei pruugi olla selleks õigust.'); }
}
let rt = 0;
function retrain() { clearTimeout(rt); rt = setTimeout(() => { cal = Core.calibrate(T); spot = Core.spotter(T, cal, onWord); vocab(); if (!log.length && !found.length) blank(); }, 60); }
let sure = '';
function vocab() {
  const W = Object.entries(cal).sort((a, b) => a[0].localeCompare(b[0], 'et')), q = norm($('find').value);
  $('vh').textContent = `Õpetatud viiped (${W.length})`; $('find').hidden = W.length < 8;
  $('list').replaceChildren(...W.filter(([w]) => !q || w.includes(q)).slice(0, 200).map(([w, c]) => {
    const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'), x = document.createElement('button');
    b.textContent = w; s.className = 'hint' + (c.confused ? ' warn' : '');
    s.textContent = `${c.n} ${c.n === 1 ? 'näide' : 'näidet'}` + (c.confused ? `, läheb kergesti segi: ${c.confused}` : c.n < 3 ? ', lisa veel' : '');
    d.append(b, s);
    x.textContent = sure === w ? 'Kinnita' : 'Kustuta'; x.setAttribute('aria-label', x.textContent + ' ' + w);
    x.onclick = () => { if (sure === w) { sure = ''; drop(w); } else { sure = w; vocab(); } };
    const m = document.createElement('button'); m.textContent = 'Lisa näiteid'; m.onclick = () => { $('word').value = w; $('rec').click(); };
    li.append(d, m, x); return li;
  }));
  $('sug').replaceChildren(...START.filter(w => !cal[w]).slice(0, 6).map(w => { const b = document.createElement('button'); b.textContent = w; b.onclick = () => { $('word').value = w; keep(); }; return b; }));
}

// --- juhtnupud
function setTab(t) { tab = t; for (const k of ['tr', 'te']) { $(k).hidden = k !== t; $('t-' + k).setAttribute('aria-selected', k === t); } if (t === 'te') facing = 'user'; keep(); }
$('t-tr').onclick = () => setTab('tr'); $('t-te').onclick = () => setTab('te');
$('start').onclick = start; $('stop').onclick = () => { stop(); $('rec').textContent = 'Salvesta 3 kordust'; };
$('flip').onclick = async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await openCam(); fresh(); } catch { stop(); say('Teist kaamerat ei saanud avada.'); } };
$('go').onclick = sentence; $('find').oninput = vocab; $('word').oninput = () => keep();
$('clear').onclick = () => { found = []; log = []; words(); history(); blank(); say(''); keep(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(log[0]); $('copy').textContent = 'Kopeeritud'; } catch { $('copy').textContent = 'Ei õnnestunud'; } setTimeout(() => $('copy').textContent = 'Kopeeri', 1500); };

const hot = self.claude?.hot;
function keep() { hot?.snapshot?.(() => ({ tab, word: $('word').value, log, found: found.map(w => w), auto: $('auto').checked })); }
$('auto').onchange = keep;
function boot(d) {
  d = d || {}; if (d.word) $('word').value = d.word; if (d.auto === false) $('auto').checked = false;
  if (Array.isArray(d.log)) log = d.log; if (Array.isArray(d.found)) { found = d.found; found.done = true; }
  setTab(d.tab === 'te' ? 'te' : 'tr'); facing = 'environment'; words(); history(); vocab(); if (log.length) out(log[0]); else blank();
}
if (hot?.ready) hot.ready(boot); else boot(hot?.data);

const load = a => { T = a.filter(t => t.word && t.data).map(t => { try { return { id: t.id, word: String(t.word), frames: Core.decode(t.data) }; } catch { return null; } }).filter(t => t && t.frames.length > 1); retrain(); };
const fromLocal = () => { try { load(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { load([]); } $('store').textContent = 'Viiped on ainult selles telefonis. Salvesta need aeg-ajalt faili. Kaamerapilti ei salvestata, ainult käte liikumine.'; };
(async () => {
  const use = self.claude?.use;
  if (!use) return fromLocal();
  $('store').textContent = 'Laen viipeid';
  try { db = await use('db'); } catch {}
  if (!db) return fromLocal();
  $('store').textContent = 'Viiped on salvestatud selle lehe juurde. Kaamerapilti ei salvestata, ainult käte liikumine.';
  db.collection('signs').onSnapshot(s => load(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => { $('store').textContent = 'Viipeid ei saanud laadida. Laadi leht uuesti.'; });
})();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
