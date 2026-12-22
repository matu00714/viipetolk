// Eraldi lõim: tuhandete viibete võrdlemine ei tohi kaamerapilti kinni hoida.
importScripts('core.js');
const lib = new Core.Library, opt = { ...Core.OPT };
let live = make(false), video = null, slow = 0;
function make(isVideo) { return Core.reader(lib, (words, done) => postMessage({ t: 'words', words: words.map(w => ({ ...w, frames: done ? w.frames.length >= 5 ? Core.encode(w.frames) : null : undefined })), done, video: isVideo }), opt); }
onmessage = ({ data: m }) => {
  if (m.t === 'add') { for (const s of m.signs) lib.add(s.id, s.word, Core.decode(s.data)); postMessage({ t: 'size', n: lib.n }); }
  else if (m.t === 'remove') lib.remove(new Set(m.ids));
  else if (m.t === 'frame') {
    const t = performance.now(); live.push(m.f);
    // aeglasemas telefonis suure viipevaraga hinnatakse iga teist või kolmandat kaadrit
    if (Core.up(m.f)) { slow = slow * .9 + (performance.now() - t) * opt.every * .1; opt.every = slow > 110 ? 3 : slow > 50 ? 2 : 1; }
  }
  else if (m.t === 'reset') live = make(false);
  else if (m.t === 'video') { video = make(true); const e = opt.every; opt.every = 1; for (const f of m.frames) video.push(f); video.end(); opt.every = e; postMessage({ t: 'videodone' }); }
  else if (m.t === 'check') {
    // jäta-üks-välja: iga näide tuntakse ära teiste näidete järgi
    const n = {}, pairs = {}; let ok = 0, all = 0;
    for (const x of lib.meta) n[x.word] = (n[x.word] || 0) + 1;
    for (let i = 0; i < lib.n; i++) {
      const w = lib.meta[i].word, many = n[w] > 1, D = 1752, top = lib.search(lib.F.slice(i * D, i * D + D), lib.meta[i].len, 2, i);
      if (!top.length) continue;
      if (many) { all++; if (top[0].word === w) ok++; }
      const o = top.find(t => t.word !== w);
      if (o && (many ? top[0].word !== w : o.d < 1)) { const k = [w, o.word].sort().join('\u0000'); pairs[k] = Math.min(pairs[k] ?? 99, o.d); }
      if (i % 200 === 199) postMessage({ t: 'checking', done: i / lib.n });
    }
    postMessage({ t: 'checked', ok, all, pairs: Object.entries(pairs).sort((a, b) => a[1] - b[1]).slice(0, 30).map(p => p[0].split('\u0000')) });
  }
};
