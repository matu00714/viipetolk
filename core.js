// Viipe tuvastus: kaadri tunnused, ühtlane kaadrisagedus, DTW-võrdlus ja voost viibete otsimine.
// Kaader = [parem, vasak]; käsi = null (all) või {x, y, s}. x, y on õlgade keskpunkti suhtes õlalaiustes,
// s = 42 arvu (21 punkti randme suhtes peopesa pikkustes) või null, kui sõrmi ei leitud.
const Core = (() => {
  const FPS = 12, DOWN = 1.15;

  function features(r, W, H) {
    const p = r.poseLandmarks;
    if (!p) return null;
    const a = W / H, L = p[11], R = p[12];
    if (!L || !R || L.visibility < .4 || R.visibility < .4) return null;
    const cx = (L.x + R.x) / 2 * a, cy = (L.y + R.y) / 2;
    const sw = Math.hypot((L.x - R.x) * a, L.y - R.y);
    if (sw < .04) return null;
    return [[r.rightHandLandmarks, p[16]], [r.leftHandLandmarks, p[15]]].map(([h, w]) => {
      const q = h ? h[0] : w;
      if (!q || (!h && (w.visibility < .5 || w.y > 1.02))) return null;
      const x = (q.x * a - cx) / sw, y = (q.y - cy) / sw;
      if (y > DOWN) return null;
      let s = null;
      if (h) {
        const d = [5, 9, 13, 17].map(i => Math.hypot((h[i].x - q.x) * a, h[i].y - q.y, (h[i].z - q.z) * a));
        const n = Math.max(d.reduce((m, v) => m + v) / 4, .12 * sw);
        s = h.flatMap(k => [(k.x - q.x) * a / n, (k.y - q.y) / n]);
      }
      return { x, y, s };
    });
  }

  const up = f => !!f && !!(f[0] || f[1]);

  function handDist(a, b) {
    if (!a && !b) return 0;
    if (!a || !b) return .8;
    const pos = Math.min(1.2, Math.hypot(a.x - b.x, a.y - b.y));
    let sh = .3;
    if (a.s && b.s) {
      sh = 0;
      for (let i = 2; i < 42; i += 2) sh += Math.hypot(a.s[i] - b.s[i], a.s[i + 1] - b.s[i + 1]);
      sh /= 20;
    }
    return pos + Math.min(1.2, sh);
  }
  const frameDist = (a, b) => {
    const n = (a[0] || b[0] ? 1 : 0) + (a[1] || b[1] ? 1 : 0);
    return n ? (handDist(a[0], b[0]) + handDist(a[1], b[1])) / n : 0;
  };

  const mix = (a, b, t) => a && b ? {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
    s: a.s && b.s ? a.s.map((v, i) => v + (b.s[i] - v) * t) : (t < .5 ? a : b).s
  } : t < .5 ? a : b;
  const EMPTY = [null, null];

  // Teeb ebaühtlasest kaadrivoost ühtlase 12 kaadrit/s voo.
  function resampler(emit) {
    let pt = null, pf = null, next = 0;
    return (f, t) => {
      f = f || EMPTY;
      if (pt === null || t - pt > 700 || t <= pt) { pt = t; pf = f; next = t + 1000 / FPS; emit(f); return; }
      while (next <= t) {
        const k = (next - pt) / (t - pt);
        emit([mix(pf[0], f[0], k), mix(pf[1], f[1], k)]);
        next += 1000 / FPS;
      }
      pt = t; pf = f;
    };
  }

  // Lõikab voost välja käed-üleval lõigud; onSegment saab ühe viipe kaadrid.
  function segmenter(onSegment, gap = 4, min = 4, max = 60) {
    let buf = [], off = 0;
    const flush = () => {
      const b = buf.slice(0, buf.length - off); buf = []; off = 0;
      if (b.length >= min) onSegment(trim(b));
    };
    return {
      push(f) {
        if (up(f)) { buf.push(f); off = 0; }
        else if (buf.length) { buf.push(f); off++; }
        if (off >= gap || buf.length >= max) flush();
      }, flush
    };
  }
  // Käe tõstmine ja langetamine ei kuulu viipe juurde.
  const trim = b => { const n = b.length > 14 ? 3 : b.length > 8 ? 2 : b.length > 5 ? 1 : 0; return b.slice(n, b.length - n); };

  function dtw(A, B) {
    const m = B.length;
    let D = Array(m + 1).fill(Infinity), N = Array(m + 1).fill(0);
    D[0] = 0;
    for (const a of A) {
      const E = [Infinity], M = [0];
      for (let i = 1; i <= m; i++) {
        const c = frameDist(a, B[i - 1]);
        const o = [[D[i - 1], N[i - 1], 0], [E[i - 1], M[i - 1], .04], [D[i], N[i], .04]];
        const b = o.reduce((x, y) => y[0] + y[2] < x[0] + x[2] ? y : x);
        E[i] = b[0] + b[2] + c; M[i] = b[1] + 1;
      }
      D = E; N = M;
    }
    return D[m] / N[m];
  }

  // Leiab igale sõnale lubatud kauguse ja märgib sõnad, mis lähevad kergesti segi.
  function calibrate(T) {
    const near = T.map(() => ({ same: Infinity, other: Infinity, who: '' }));
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
      const la = T[i].frames.length, lb = T[j].frames.length;
      if (Math.max(la, lb) > 2.5 * Math.min(la, lb)) continue;
      const d = dtw(T[i].frames, T[j].frames);
      if (T[i].word === T[j].word) { near[i].same = Math.min(near[i].same, d); near[j].same = Math.min(near[j].same, d); }
      else {
        if (d < near[i].other) near[i].other = d, near[i].who = T[j].word;
        if (d < near[j].other) near[j].other = d, near[j].who = T[i].word;
      }
    }
    const words = {};
    T.forEach((t, i) => { (words[t.word] ||= { n: 0, same: [], other: Infinity, who: '' }).n++; const w = words[t.word];
      if (near[i].same < Infinity) w.same.push(near[i].same);
      if (near[i].other < w.other) w.other = near[i].other, w.who = near[i].who; });
    for (const w of Object.values(words)) {
      const s = w.same.sort((a, b) => a - b), med = s.length ? s[s.length >> 1] : null;
      w.thr = med === null ? .4 : Math.min(.45, Math.max(.28, med * 1.6 + .05));
      w.confused = w.other < (med === null ? .2 : med * 1.3 + .04) ? w.who : '';
    }
    return words;
  }

  // Otsib õpetatud viipeid pidevast voost (osajada-DTW), nii et viibete vahel ei pea pause tegema.
  function spotter(T, words, onWord) {
    const S = T.map(t => ({ t, m: t.frames.length }));
    const WAIT = 5;
    let k = 0, pend = null, last = { word: '', e: -99 }, floor = -1;
    const reset = () => S.forEach(q => { q.D = Array(q.m + 1).fill(Infinity); q.N = Array(q.m + 1).fill(0); q.B = Array(q.m + 1).fill(0); });
    reset();
    const commit = () => {
      const p = pend; pend = null; floor = p.e;
      S.forEach(q => { for (let i = 1; i <= q.m; i++) if (q.B[i] <= floor) q.D[i] = Infinity; });
      if (p.word === last.word && p.s - last.e < FPS * .7) { last.e = p.e; return; }
      last = p;
      const alt = Object.entries(p.all).filter(([w, d]) => w !== p.word && d < p.score * 1.35 + .1).sort((a, b) => a[1] - b[1]).slice(0, 2).map(x => x[0]);
      onWord({ word: p.word, sure: Math.max(0, Math.min(1, 1.25 - p.score * .8)), alt });
    };
    return {
      push(f) {
        k++;
        if (!up(f)) { if (pend) commit(); reset(); return; }
        for (const q of S) {
          const { D, N, B, m } = q, E = Array(m + 1), M = Array(m + 1), C = Array(m + 1);
          E[0] = 0; M[0] = 0; C[0] = k;
          for (let i = 1; i <= m; i++) {
            const c = frameDist(f, q.t.frames[i - 1]);
            // uus algus on lubatud ainult malli esimesest kaadrist
            let d = i === 1 ? 0 : D[i - 1], n = i === 1 ? 0 : N[i - 1], b = i === 1 ? k : B[i - 1];
            const avg = (x, y) => (x + c) / (y + 1);
            if (i > 1 && avg(E[i - 1] + .04, M[i - 1]) < avg(d, n)) d = E[i - 1] + .04, n = M[i - 1], b = C[i - 1];
            if (avg(D[i] + .04, N[i]) < avg(d, n)) d = D[i] + .04, n = N[i], b = B[i];
            E[i] = d + c; M[i] = n + 1; C[i] = b;
          }
          q.D = E; q.N = M; q.B = C;
          const len = k - C[m] + 1;
          if (E[m] === Infinity || C[m] <= floor || len < q.m * .45 || len > q.m * 2.3) continue;
          const w = q.t.word, score = E[m] / M[m] / words[w].thr;
          if (score >= 1) continue;
          if (pend && C[m] > pend.e) commit();
          if (!pend) pend = { word: w, score, s: C[m], e: k, all: {} };
          pend.all[w] = Math.min(pend.all[w] ?? 9, score);
          if (score < pend.score) { pend.word = w; pend.score = score; pend.s = C[m]; pend.e = k; }
        }
        if (pend && k - pend.e >= WAIT) commit();
      }
    };
  }

  function encode(F) {
    const a = new Int8Array(F.length * 90), q = v => Math.max(-127, Math.min(127, Math.round(v * 32)));
    F.forEach((f, i) => f.forEach((h, j) => {
      let o = i * 90 + j * 45;
      if (!h) return;
      a[o++] = h.s ? 2 : 1; a[o++] = q(h.x); a[o++] = q(h.y);
      if (h.s) h.s.forEach(v => a[o++] = q(v));
    }));
    let s = ''; for (const b of new Uint8Array(a.buffer)) s += String.fromCharCode(b);
    return btoa(s);
  }
  function decode(t) {
    const a = Int8Array.from(atob(t), c => c.charCodeAt(0)), F = [];
    for (let i = 0; i + 90 <= a.length; i += 90) F.push([0, 45].map(j => {
      const o = i + j;
      return a[o] ? { x: a[o + 1] / 32, y: a[o + 2] / 32, s: a[o] === 2 ? Array.from(a.slice(o + 3, o + 45), v => v / 32) : null } : null;
    }));
    return F;
  }
  return { FPS, features, up, frameDist, resampler, segmenter, dtw, calibrate, spotter, encode, decode };
})();
if (typeof module !== 'undefined') module.exports = Core;
