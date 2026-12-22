{
const $ = i => document.getElementById(i);
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const START = ['tere','aitäh','palun','mina','sina','jah','ei','tahtma','minema','kodu','töö','sööma','aeg','homme','täna','mis','kus','aitama'];
const video = $('cam'), view = $('view'), ctx = view.getContext('2d');
let tab = 'tr', T = [], V = new Map(), found = [], live = [], log = [], running = false, busy = false, facing = 'environment', stream = null;
let teach = null, seen = { body: 0, hands: 0 }, idle = 0, idb = null, hol = null, last = null, gen = 0;

// --- joonis avaekraanil: 21 punktiga käsi, sama kuju, mida leht jälgib
{ const P = [[150,280],[105,250],[72,212],[48,176],[28,146],[112,160],[100,108],[94,74],[90,44],[148,150],[148,92],[148,54],[148,22],[182,160],[194,108],[201,74],[206,46],[212,182],[234,144],[248,118],[260,94]];
  $('hand').innerHTML = BONES.map(([a,b]) => `<path d="M${P[a]}L${P[b]}" stroke="#35cfc3" stroke-width="7" stroke-linecap="round"/>`).join('') + P.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="8" fill="#ffd21f"/>`).join(''); }

const LEAD = $('lead').textContent, FULL = 'Salvestamine ei õnnestunud. Kontrolli, kas seadmes on vaba ruumi.';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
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
  $('lead').textContent = LEAD;
  buttons();
}
let feed = () => {}, body = () => null;
function fresh() { feed = Core.resampler(onFrame); body = Core.tracker(); idle = 0; live = []; W.postMessage({ t: 'reset' }); }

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
        const f = body(r, w, h);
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
  if (tab === 'tr' && !V.size) return state('Õpeta enne mõni viibe');
  state(Core.up(f) ? 'Jälgin viipeid' : 'Ootan viipeid');
}

function onFrame(f) {
  if (teach) { if (!teach.wait) teach.seg.push(f); return; }
  if (tab !== 'tr') return;
  W.postMessage({ t: 'frame', f: $('lefty').checked ? Core.flip(f) : f });
  idle = Core.up(f) ? 0 : idle + 1;
  if (idle === 14 && $('auto').checked && found.length && !found.done && $('fix').hidden) sentence();
}

// --- tõlkimine
const W = new Worker('tuvasti.js');
let onVideo = null, onCheck = null;
W.onmessage = ({ data: m }) => {
  if (m.t === 'words') {
    if (found.done && m.words.length) { found = []; hideFix(); }
    if (m.done) { live = []; found.push(...m.words); } else live = m.words;
    words();
  } else if (m.t === 'videodone') onVideo?.();
  else if (m.t === 'checking' || m.t === 'checked') onCheck?.(m);
};
W.onerror = () => say('Tuvastaja ei käivitunud. Laadi leht uuesti.');
let sel = -1;
function words() {
  $('words').replaceChildren(...[...found, ...live].map((w, i) => {
    const b = document.createElement('button'), isLive = i >= found.length;
    b.textContent = w.word; b.className = (w.sure < .45 ? 'low' : '') + (isLive ? ' live' : '') + (i === sel ? ' on' : '');
    b.disabled = isLive; b.onclick = () => openFix(i);
    return b;
  }));
  $('whint').hidden = !found.length; buttons(); keep();
}
// Parandus: õige sõna läheb lausesse ja sama liigutus salvestub selle sõna uueks näiteks.
function hideFix() { sel = -1; $('fix').hidden = true; }
function openFix(i) {
  if (sel === i) { hideFix(); return words(); }
  sel = i; const w = found[i]; $('fix').hidden = false; $('fixw').value = '';
  $('fixq').textContent = w.frames ? 'Mis viibe see oli? Vastusest äpp õpib.' : 'Mis viibe see oli?';
  $('fixalt').replaceChildren(...[w.word, ...w.alt].map((a, k) => { const b = document.createElement('button'); b.textContent = k ? a : `${a} on õige`; if (!k) b.className = 'main'; b.onclick = () => fix(a); return b; }));
  words();
}
async function fix(word) {
  word = norm(word); const w = found[sel]; if (!word || !w) return;
  const data = w.frames; w.word = word; w.sure = 1; w.alt = []; w.frames = null; found.done = false;
  hideFix(); words();
  if (data) try { await put([{ id: uid(), word, data, at: Date.now() }]); vocab(); } catch { say(FULL); }
}
$('fixok').onclick = () => fix($('fixw').value);
$('fixw').onkeydown = e => { if (e.key === 'Enter') fix(e.target.value); };
$('fixdel').onclick = () => { found.splice(sel, 1); found.done = false; hideFix(); words(); };
function out(t, idleText) { $('out').textContent = t; $('out').className = idleText ? 'idle' : ''; }
function blank() { out(V.size ? 'Lause ilmub siia.' : 'Tõlk ei tea veel ühtegi viibet. Ava „Õpeta“ ja lisa esimesed: kaamera ees või sõnastiku videotest.', true); }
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
  hideFix(); const cur = found; cur.done = true; words();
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
    hol.reset(); const see = Core.tracker();
    const c = document.createElement('canvas'), k = Math.min(1, 720 / Math.max(w, h)); c.width = w * k; c.height = h * k;
    const x = c.getContext('2d');
    for (let t = 0; t < Math.min(D, 120); t += 1 / Core.FPS) {
      if (Math.abs(v.currentTime - t) > .001) await on('seeked', () => { v.currentTime = t; });
      x.drawImage(v, 0, 0, c.width, c.height);
      const r = await look(c);
      if (show) { draw(r, c, c.width, c.height); state(`Loen videot: ${Math.round(t / D * 100)}%`); }
      sink(see(r, c.width, c.height) || [null, null]);
    }
  } finally { v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); }
}
$('clip').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || busy) return;
  setTab('tr');
  if (!V.size) return say('Tõlk ei tea veel ühtegi viibet. Õpeta enne mõni viibe.');
  busy = true; say(''); found = []; hideFix(); words();
  try {
    await model(); $('intro').hidden = true; view.hidden = false; view.classList.remove('mirror'); $('hud').hidden = false; $('hud').lastElementChild.hidden = true;
    const F = [];
    await scan(f, x => F.push($('lefty').checked ? Core.flip(x) : x), true);
    state('Tuvastan viipeid');
    await new Promise(ok => { onVideo = ok; W.postMessage({ t: 'video', frames: F }); });
    if (found.length) await sentence(); else out('Selles videos ei olnud ühtegi õpetatud viibet.', true);
  } catch (x) { say(x.message === 'video' ? 'Seda videot ei saa siin avada. Proovi MP4-faili.' : 'Käte jälgimise mudel ei käivitunud. Laadi leht uuesti ja proovi veel.'); }
  finally { busy = false; $('hud').lastElementChild.hidden = false; stop(); }
};
// --- masinõpe videofailidest
let halt = false;
const stem = n => n.normalize('NFC').replace(/^.*[\\/]/, '').replace(/\.[^.]{2,4}$/, '');
const wordOf = n => norm(stem(n).replace(/\s*\(\d+\)$|[_-]\d+$/g, '').replace(/_/g, ' '));
async function table(files, names) {
  const map = new Map();
  for (const f of files) for (const line of (await f.text()).replace(/^\ufeff/, '').split(/\r?\n/)) {
    const c = line.split(/[;\t]|,(?=\S)/).map(x => x.trim().replace(/^"|"$/g, '')); if (c.length < 2) continue;
    const k = c.findIndex(x => names.has(stem(x).toLowerCase())); if (k < 0) continue;
    const word = norm(c[k ? 0 : 1]); if (word) map.set(stem(c[k]).toLowerCase(), word);
  }
  return map;
}
const span = s => s < 90 ? 'umbes minut' : s < 5400 ? `umbes ${Math.round(s / 60)} min` : `umbes ${(s / 3600).toFixed(1).replace('.', ',')} tundi`;
$('files').onchange = e => { const all = [...e.target.files]; e.target.value = ''; learnFiles(all, ''); };
// Ise filmitud video: sõna tuleb väljalt ja iga kordus (käed vahepeal all) on eraldi näide.
$('mine').onclick = e => { if (!norm($('word').value)) { e.preventDefault(); say('Kirjuta enne, mida viibe tähendab.'); $('word').focus(); } };
$('mine').onchange = e => { const all = [...e.target.files]; e.target.value = ''; learnFiles(all, norm($('word').value)); };
async function learnFiles(all, given) {
  if (!all.length || busy) return;
  if (running) stop();
  const isTab = f => /\.(csv|txt|tsv)$/i.test(f.name), vids = all.filter(f => !isTab(f));
  if (!vids.length) return say('Vali koos tabeliga ka videofailid.');
  busy = true; halt = false; say('');
  const have = new Set(T.map(t => t.src).filter(Boolean)), key = f => (given ? given + '|' : '') + stem(f.name) + '|' + f.size;
  const names = new Set(vids.map(f => stem(f.name).toLowerCase())), map = await table(all.filter(isTab), names);
  const todo = vids.filter(f => !have.has(key(f))), skipped = vids.length - todo.length, bad = [];
  const label = f => given || map.get(stem(f.name).toLowerCase()) || wordOf(f.name);
  const nums = given ? [] : todo.filter(f => !map.has(stem(f.name).toLowerCase()) && (/^\d*$/.test(label(f)) || /^(img|vid|mov|pxl|dsc|video|trim|copy|fullsizerender|[0-9a-f]{8}-)[\s_.-]*[\da-f_\s.-]*$/i.test(stem(f.name))));
  $('fstate').scrollIntoView({ block: 'center' }); $('filesl').hidden = true; $('fstop').hidden = $('fbar').hidden = false; $('fbad').hidden = true; $('fbar').value = 0;
  let ok = 0, reps = 0, done = 0, lock = null, fatal = ''; const t0 = performance.now();
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  $('fstate').textContent = 'Laen käte jälgimise mudelit';
  try { await model(); } catch { fatal = 'Käte jälgimise mudel ei käivitunud. Laadi leht uuesti ja proovi veel.'; }
  for (const f of fatal ? [] : todo) {
    if (halt) break;
    const word = label(f), left = done > 2 ? `, jäänud ${span((performance.now() - t0) / 1000 / done * (todo.length - done))}` : '';
    $('fstate').textContent = `${done + 1} / ${todo.length}: „${word}“${left}`;
    try {
      if (!word || nums.includes(f)) throw Error('name');
      const segs = [], s = Core.segmenter(x => segs.push(x)); let seenBody = false;
      await scan(f, x => { seenBody ||= Core.up(x); s.push(x); }, false); s.flush();
      const good = segs.filter(Core.clear).sort((a, b) => b.length - a.length), use = given ? good.filter(x => x.length > good[0].length * .5).slice(0, 10) : good.slice(0, 1);
      if (!use.length) throw Error('hands');
      await put(use.map(x => ({ id: uid(), word, data: Core.encode(given && $('lefty').checked ? x.map(Core.flip) : x), at: Date.now(), src: key(f) }))); ok++; reps += use.length;
    } catch (x) {
      if (x?.name === 'QuotaExceededError') { fatal = FULL; break; }
      bad.push(`${f.name} (${x.message === 'name' ? 'sõna puudub' : x.message === 'hands' ? 'käsi ei leidnud' : 'ei avane'})`);
    }
    done++; $('fbar').value = done / todo.length;
    if (done % 20 === 0) vocab();
  }
  lock?.release?.().catch(() => {});
  busy = false; $('lead').textContent = LEAD; $('filesl').hidden = false; $('fstop').hidden = $('fbar').hidden = true;
  vocab(); if (fatal) say(fatal);
  $('fstate').textContent = (given && ok ? `„${given}“ on õpitud, videost sain ${reps} ${reps === 1 ? 'näite' : 'näidet'}.` : `Õppisin ${ok} videot ${vids.length}-st.`) + (skipped ? ` ${skipped} olid juba varem õpitud.` : '') + (halt ? ' Peatatud. Jätkamiseks vali samad failid uuesti.' : '');
  if (bad.length) { $('fbad').hidden = false; $('fbad').firstElementChild.textContent = `${bad.length} videost ei saanud viibet`; $('fbad').lastElementChild.textContent = bad.join(', '); }
  $('fstate').scrollIntoView({ block: 'center' });
}
$('fstop').onclick = () => { halt = true; $('fstate').textContent = 'Lõpetan pooleli oleva video'; };

// --- õpetamine kaamera ees
const norm = s => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);
$('rec').onclick = async () => {
  if (teach) { teach = null; $('count').textContent = ''; $('rec').textContent = 'Salvesta 3 kordust'; return; }
  const word = norm($('word').value);
  if (!word) { say('Kirjuta enne, mida viibe tähendab.'); $('word').focus(); return; }
  if (!running && !await start()) return;
  say('');
  const me = teach = { word, got: 0, wait: true, seg: Core.segmenter(async f => {
    if (teach !== me || me.got >= 3) return;
    if (!Core.clear(f)) { say('Sõrmed ei jäänud selgelt pildile. Lisa valgust või tule lähemale ja korda viibet.'); return; }
    me.got++; const end = me.got === 3;
    if (end) { teach = null; $('rec').textContent = 'Salvesta 3 kordust'; $('word').value = ''; keep(); }
    try { await put([{ id: uid(), word, data: Core.encode($('lefty').checked ? Core.flip(f) : f), at: Date.now() }]); vocab(); } catch { say(FULL); }
    if (end) state(`„${word}“ on õpitud`);
  }) };
  $('rec').textContent = 'Katkesta'; $('stage').scrollIntoView({ block: 'start' });
  for (const n of [3, 2, 1]) { $('count').textContent = n; await new Promise(r => setTimeout(r, 900)); if (teach !== me) { $('count').textContent = ''; return; } }
  $('count').textContent = ''; me.wait = false;
};

// --- viipevara: IndexedDB, igal näitel oma kirje
const open = () => new Promise((ok, no) => { const r = indexedDB.open('viipetolk', 1); r.onupgradeneeded = () => r.result.createObjectStore('signs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = act => new Promise((ok, no) => { const t = idb.transaction('signs', 'readwrite'); act(t.objectStore('signs')); t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error); });
function learn(list) { // mällu ja tuvastajale
  for (const s of list) { T.push({ id: s.id, word: s.word, src: s.src, old: s.old, own: s.own !== false }); V.set(s.word, (V.get(s.word) || 0) + 1); }
  W.postMessage({ t: 'add', signs: list.map(s => ({ id: s.id, word: s.word, data: s.data })) });
}
async function put(list) { if (idb) await tx(st => list.forEach(s => st.put(s))); learn(list); }
async function drop(word) {
  const gone = T.filter(t => t.word === word);
  try {
    if (idb) await tx(st => gone.forEach(t => t.own && st.delete(t.id)));
    if (gone.some(t => !t.own)) { hidden.add(word); try { localStorage.setItem(HIDE, JSON.stringify([...hidden])); } catch {} }
    T = T.filter(t => t.word !== word); V.delete(word); W.postMessage({ t: 'remove', ids: gone.map(t => t.id) }); vocab();
  } catch { say('Kustutamine ei õnnestunud. Laadi leht uuesti ja proovi veel.'); }
}
const HIDE = 'viipetolk-peidetud'; let hidden = new Set(); try { hidden = new Set(JSON.parse(localStorage.getItem(HIDE) || '[]')); } catch {}
const parse = (j, own) => (j.signs || []).map(s => { try { const old = j.viipetolk !== 2; const F = old ? Core.decodeOld(s.data) : Core.decode(Core.unb64(s.data)); return F.length > 1 && norm(String(s.word)) ? { id: String(s.id), word: norm(String(s.word)), data: Core.encode(F), at: s.at || 0, src: s.src, ...(old || s.old ? { old: true } : {}), ...(own ? {} : { own: false }) } : null; } catch { return null; } }).filter(Boolean);
async function boxes() {
  try { idb = await open(); } catch { $('store').textContent = 'See brauser ei luba viipeid salvestada, need kaovad lehe sulgemisel.'; }
  if (idb) {
    // esimese versiooni viiped tõstetakse uude hoiukohta
    try { const o = JSON.parse(localStorage.getItem('viipetolk-signs') || '[]'); if (o.length) { const l = parse({ signs: o }, true); await tx(st => l.forEach(s => st.put(s))); localStorage.setItem('viipetolk-signs', '[]'); } } catch {}
    const l = await new Promise((ok, no) => { const r = idb.transaction('signs').objectStore('signs').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch(() => []);
    learn(l);
  }
  try { const r = await fetch('viiped.json'); if (r.ok) { const own = new Set(T.map(t => t.id)); learn(parse(await r.json(), false).filter(s => !hidden.has(s.word) && !own.has(s.id))); } } catch {}
  vocab(); if (!log.length && !found.length) blank(); room();
}
async function room() {
  if (!idb) return; let s = '';
  try { const e = await navigator.storage.estimate(); s = ` Vaba ruumi on ${e.quota - e.usage > 1e9 ? Math.round((e.quota - e.usage) / 1e9) + ' GB' : Math.round((e.quota - e.usage) / 1e6) + ' MB'}.`; } catch {}
  $('store').textContent = 'Viiped on ainult selles seadmes. Salvesta need aeg-ajalt faili. Kaamerapilti ei salvestata, ainult käte liikumine.' + s;
}
let sure = '', vt = 0;
function vocab() {
  const all = [...V.keys()], q = norm($('find').value), hit = all.filter(w => !q || w.includes(q)).sort((a, b) => a.localeCompare(b, 'et')), old = new Set(T.filter(t => t.old).map(t => t.word));
  $('vh').textContent = `Õpetatud viiped (${all.length})`; $('find').hidden = all.length < 8; $('check').hidden = all.length < 3;
  $('list').replaceChildren(...hit.slice(0, 100).map(w => {
    const n = V.get(w), li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'), x = document.createElement('button'), m = document.createElement('button');
    b.textContent = w; s.className = 'hint';
    s.textContent = `${n} ${n === 1 ? 'näide' : 'näidet'}` + (old.has(w) ? ', vanast versioonist, õpeta uuesti' : n < 3 ? ', lisa veel' : '');
    d.append(b, s);
    x.textContent = sure === w ? 'Kinnita' : 'Kustuta'; x.setAttribute('aria-label', x.textContent + ' ' + w);
    x.onclick = () => { if (sure === w) { sure = ''; drop(w); } else { sure = w; vocab(); } };
    m.textContent = 'Lisa näiteid'; m.setAttribute('aria-label', 'Lisa näiteid: ' + w); m.onclick = () => { $('word').value = w; $('rec').click(); };
    li.append(d, m, x); return li;
  }));
  $('more').textContent = hit.length > 100 ? `Näitan 100 viibet ${hit.length}-st. Ülejäänu leiad otsinguga.` : '';
  $('wl').replaceChildren(...hit.slice(0, 3000).map(w => { const o = document.createElement('option'); o.value = w; return o; }));
  $('sug').replaceChildren(...START.filter(w => !V.has(w)).slice(0, 6).map(w => { const b = document.createElement('button'); b.textContent = w; b.onclick = () => { $('word').value = w; keep(); }; return b; }));
}
$('check').onclick = () => {
  $('check').disabled = true; $('checked').textContent = 'Kontrollin';
  onCheck = m => {
    if (m.t === 'checking') { $('checked').textContent = `Kontrollin: ${Math.round(m.done * 100)}%`; return; }
    onCheck = null; $('check').disabled = false;
    $('checked').textContent = (m.all ? `Mitme näitega viibetest tunneb äpp teiste näidete järgi õigesti ära ${m.ok} / ${m.all} (${Math.round(m.ok / m.all * 100)}%). ` : 'Täpsuse mõõtmiseks lisa viibetele vähemalt teine näide. ')
      + (m.pairs.length ? 'Kõige kergemini lähevad segi: ' + m.pairs.slice(0, 12).map(p => p.join(' ja ')).join('; ') + '. Lisa neile näiteid.' : '');
  };
  W.postMessage({ t: 'check' });
};
$('save').onclick = async () => {
  if (!T.some(t => t.own)) return say('Faili pole veel midagi salvestada.');
  const l = await new Promise((ok, no) => { const r = idb.transaction('signs').objectStore('signs').getAll(); r.onsuccess = () => ok(r.result); r.onerror = no; }).catch(() => null);
  if (!l) return say('Viipeid ei saanud lugeda. Laadi leht uuesti.');
  const f = new File(['{"viipetolk":2,"signs":[\n' + l.map(s => JSON.stringify({ ...s, data: Core.b64(s.data) })).join(',\n') + '\n]}\n'], 'viiped.json', { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('open').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let l; try { const j = JSON.parse(await f.text()), have = new Set(T.map(t => t.id)); if (!Array.isArray(j.signs)) throw 0; l = parse(j, true).filter(s => !have.has(s.id)); }
  catch { return say('See ei ole viipefail. Vali fail, mille salvestasid nupuga „Salvesta viiped faili“.'); }
  try { await put(l); say(''); vocab(); $('store').textContent = `Lisasin failist ${l.length} näidet.`; } catch { say(FULL); }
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

// --- juhtnupud
function setTab(t) { tab = t; for (const k of ['tr', 'te']) { $(k).hidden = k !== t; $('t-' + k).setAttribute('aria-selected', k === t); } if (t === 'te') facing = 'user'; keep(); }
$('t-tr').onclick = () => setTab('tr'); $('t-te').onclick = () => setTab('te');
$('start').onclick = start; $('stop').onclick = () => { stop(); $('rec').textContent = 'Salvesta 3 kordust'; };
$('flip').onclick = async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await openCam(); fresh(); } catch { stop(); say('Teist kaamerat ei saanud avada.'); } };
$('go').onclick = sentence; $('find').oninput = () => { clearTimeout(vt); vt = setTimeout(vocab, 120); }; $('word').oninput = () => keep();
$('clear').onclick = () => { found = []; live = []; log = []; hideFix(); W.postMessage({ t: 'reset' }); words(); history(); blank(); say(''); keep(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(log[0]); $('copy').textContent = 'Kopeeritud'; } catch { $('copy').textContent = 'Ei õnnestunud'; } setTimeout(() => $('copy').textContent = 'Kopeeri', 1500); };

// Pooleli töö säilib, kui iPhone äpi taustal sulgeb.
const NOW = 'viipetolk-pooleli';
function keep() { try { localStorage.setItem(NOW, JSON.stringify({ tab, word: $('word').value, log, auto: $('auto').checked, lefty: $('lefty').checked })); } catch {} }
$('auto').onchange = $('lefty').onchange = keep;
let d = {}; try { d = JSON.parse(localStorage.getItem(NOW) || '{}'); } catch {}
$('word').value = d.word || ''; $('auto').checked = d.auto !== false; $('lefty').checked = !!d.lefty; if (Array.isArray(d.log)) log = d.log;
setTab(d.tab === 'te' ? 'te' : 'tr'); facing = 'environment'; words(); history(); if (log.length) out(log[0]); else out('Laen viipeid', true);
boxes();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
