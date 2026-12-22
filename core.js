// Viipe tuvastus. Kaamerakaader -> kahe käe kirjeldus -> 12-kaadriline kokkuvõte -> lähim õpetatud viibe.
//
// Kaader (salvestatakse) = [parem, vasak]; käsi = null (all) või {x, y, s}.
//   x, y: randme asukoht õlgade keskpunkti suhtes, ühik on õlalaius
//   s: 63 arvu (21 punkti xyz randme suhtes, ühik on peopesa pikkus) või null, kui sõrmi ei leitud
// Kaalud ja võrdlusviis on valitud päris viiplejate salvestuste peal (vt README).
const Core = (() => {
  const FPS = 12, DOWN = 1.15, N = 12, HD = 72, ROW = HD * 2, DIM = ROW + 2, Q = 4000, CN = 3;
  const W = { pos: .6, up: .4, xy: .5 / 20, ang: 2 / 19, ori: 1 / 6, vel: .8, rel: .5 };
  const TIP = [4, 8, 12, 16, 20], MCP = [2, 5, 9, 13, 17];

  // --- kaamerakaadrist käte kirjeldus. Keha asend silutakse, et õlgade värin viibet ei mõjutaks.
  function tracker() {
    let c = null;
    return (r, w, h) => {
      const p = r && r.poseLandmarks;
      if (!p) return null;
      const a = w / h, L = p[11], R = p[12];
      if (!L || !R || L.visibility < .4 || R.visibility < .4) return null;
      const now = [(L.x + R.x) / 2 * a, (L.y + R.y) / 2, Math.hypot((L.x - R.x) * a, L.y - R.y)];
      if (now[2] < .04) return null;
      if (!c || Math.abs(now[0] - c[0]) + Math.abs(now[1] - c[1]) > .6 * c[2] || Math.abs(now[2] / c[2] - 1) > .4) c = now;
      else c = c.map((v, i) => v * .8 + now[i] * .2);
      const [cx, cy, sw] = c;
      return [[r.rightHandLandmarks, p[16]], [r.leftHandLandmarks, p[15]]].map(([k, v]) => {
        const q = k ? k[0] : v;
        if (!q || (!k && (v.visibility < .5 || v.y > 1.02))) return null;
        const x = (q.x * a - cx) / sw, y = (q.y - cy) / sw;
        if (y > DOWN) return null;
        let s = null;
        if (k) {
          let n = 0;
          for (const i of [5, 9, 13, 17]) n += Math.hypot((k[i].x - q.x) * a, k[i].y - q.y, (k[i].z - q.z) * a) / 4;
          n = Math.max(n, .1 * sw); s = [];
          for (const t of k) s.push((t.x - q.x) * a / n, (t.y - q.y) / n, (t.z - q.z) * a / n);
        }
        return { x, y, s };
      });
    };
  }
  const EMPTY = [null, null];
  const up = f => !!f && !!(f[0] || f[1]);
  const flip = f => [f[1], f[0]].map(h => h && { x: -h.x, y: h.y, s: h.s && h.s.map((v, i) => i % 3 ? v : -v) });

  const mix = (a, b, t) => a && b ? { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
    s: a.s && b.s ? a.s.map((v, i) => v + (b.s[i] - v) * t) : (t < .5 ? a : b).s } : t < .5 ? a : b;
  // Ebaühtlane kaadrivoog -> ühtlane 12 kaadrit/s.
  function resampler(emit) {
    let pt = null, pf = null, next = 0;
    return (f, t) => {
      f = f || EMPTY;
      if (pt === null || t - pt > 700 || t <= pt) { pt = t; pf = f; next = t + 1000 / FPS; emit(f); return; }
      while (next <= t) { const k = (next - pt) / (t - pt); emit([mix(pf[0], f[0], k), mix(pf[1], f[1], k)]); next += 1000 / FPS; }
      pt = t; pf = f;
    };
  }
  // Lõikab voost välja käed-üleval lõigud (õpetamiseks).
  function segmenter(onSegment, gap = 4, min = 4, max = 72) {
    let buf = [], off = 0;
    const flush = () => { const b = buf.slice(0, buf.length - off); buf = []; off = 0; if (b.length >= min) onSegment(b); };
    return { push(f) { if (up(f)) { buf.push(f); off = 0; } else if (buf.length) { buf.push(f); off++; } if (off >= gap || buf.length >= max) flush(); }, flush };
  }

  // --- ühe kaadri tunnused: asukoht, sõrmede kuju, sõrmeliigeste kõverdus, peopesa suund
  function handRow(h, s, o, at) {
    if (!h) return;
    o[at] = W.pos * h.x; o[at + 1] = W.pos * h.y; o[at + 2] = W.up;
    if (!s) return;
    let k = at + 3;
    for (let i = 1; i < 21; i++) { o[k++] = W.xy * s[i * 3]; o[k++] = W.xy * s[i * 3 + 1]; }
    const d = (a, b) => [s[b * 3] - s[a * 3], s[b * 3 + 1] - s[a * 3 + 1], s[b * 3 + 2] - s[a * 3 + 2]], len = v => Math.hypot(v[0], v[1], v[2]);
    for (let f = 0; f < 5; f++) {
      const c = [0, 1 + 4 * f, 2 + 4 * f, 3 + 4 * f, 4 + 4 * f];
      for (let i = 1; i < 4; i++) { const a = d(c[i - 1], c[i]), b = d(c[i], c[i + 1]); o[k++] = W.ang * (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b) + 1e-6); }
    }
    for (let f = 0; f < 4; f++) o[k++] = W.ang * .7 * len(d(TIP[f], TIP[f + 1]));
    const u = d(0, 9), a = d(0, 5), b = d(0, 17), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (const v of [u, n]) { const l = len(v) + 1e-6; for (const t of v) o[k++] = W.ori * t / l; }
  }
  function rower() { // voog: kaob sõrmede leid hetkeks, kasutatakse viimast nähtud kuju
    const keep = [null, null];
    return f => { const o = new Float32Array(ROW); for (const j of [0, 1]) { const h = f[j]; if (!h) keep[j] = null; else { if (h.s) keep[j] = h.s; handRow(h, h.s || keep[j], o, j * HD); } } return o; };
  }
  function rows(F) { // terve näide: puuduv kuju võetakse lähimast kaadrist
    return F.map((f, i) => { const o = new Float32Array(ROW);
      for (const j of [0, 1]) if (f[j]) { let s = f[j].s; for (let k = 1; !s && k < F.length; k++) s = F[i - k]?.[j]?.s || F[i + k]?.[j]?.s; handRow(f[j], s, o, j * HD); }
      return o; });
  }
  // Suvalise pikkusega lõik -> 12 kaadrit täisarvudena.
  function summary(R, from = 0, to = R.length) {
    const o = new Float32Array(N * DIM), n = to - from;
    for (let i = 0; i < N; i++) {
      const t = from + (n - 1) * i / (N - 1), a = Math.min(Math.floor(t), to - 1), b = Math.min(a + 1, to - 1), k = t - a, A = R[a], B = R[b], at = i * DIM;
      for (let j = 0; j < HD - 2; j++) { o[at + j] = A[j] * (1 - k) + B[j] * k; o[at + HD + j] = A[HD + j] * (1 - k) + B[HD + j] * k; }
    }
    for (let i = 0; i < N; i++) {
      const at = i * DIM, p = Math.max(0, i - 1) * DIM, q = Math.min(N - 1, i + 1) * DIM, dt = i && i < N - 1 ? 2 : 1;
      for (const h of [0, HD]) { const g = o[at + h + 2] / W.up; for (const c of [0, 1]) o[at + h + HD - 2 + c] = W.vel / W.pos * g * (o[q + h + c] - o[p + h + c]) / dt * N / 8; }
      const g = Math.min(o[at + 2], o[at + HD + 2]) / W.up;
      for (const c of [0, 1]) o[at + ROW + c] = W.rel / W.pos * g * (o[at + c] - o[at + HD + c]);
    }
    return Int16Array.from(o, v => Math.max(-32767, Math.min(32767, v * Q)));
  }
  function coarse(s, out = new Int16Array(CN * DIM), at = 0) {
    const m = N / CN;
    for (let c = 0; c < CN; c++) for (let j = 0; j < DIM; j++) { let v = 0; for (let i = 0; i < m; i++) v += s[(c * m + i) * DIM + j]; out[at + c * DIM + j] = v / m; }
    return out;
  }
  function l1(a, ao, b, bo, n) { let d = 0; for (let i = 0; i < n; i++) { const v = a[ao + i] - b[bo + i]; d += v < 0 ? -v : v; } return d; }

  // --- viipevara: hoiab kõiki näiteid ühes massiivis; esmalt jäme valik, siis täpne võrdlus ±1 kaadri nihkega
  class Library {
    constructor() { this.n = 0; this.cap = 256; this.F = new Int16Array(this.cap * N * DIM); this.C = new Int16Array(this.cap * CN * DIM); this.meta = []; }
    add(id, word, frames) {
      if (this.n === this.cap) { this.cap *= 2; const f = new Int16Array(this.cap * N * DIM), c = new Int16Array(this.cap * CN * DIM); f.set(this.F); c.set(this.C); this.F = f; this.C = c; }
      const s = summary(rows(frames)); this.F.set(s, this.n * N * DIM); coarse(s, this.C, this.n * CN * DIM);
      this.meta.push({ id, word, len: frames.length }); this.n++;
    }
    remove(ids) {
      let k = 0; const D = N * DIM, E = CN * DIM;
      for (let i = 0; i < this.n; i++) if (!ids.has(this.meta[i].id)) { if (k !== i) { this.F.copyWithin(k * D, i * D, i * D + D); this.C.copyWithin(k * E, i * E, i * E + E); this.meta[k] = this.meta[i]; } k++; }
      this.n = k; this.meta.length = k;
    }
    fine(s, i) {
      const o = i * N * DIM, M = (N - 1) * DIM, k = 1 / Q;
      return Math.min(l1(s, 0, this.F, o, N * DIM) / N, l1(s, DIM, this.F, o, M) / (N - 1), l1(s, 0, this.F, o + DIM, M) / (N - 1)) * k;
    }
    // Lähimad sõnad: [{word, d}], väikseim kaugus ees. len: lõigu pikkus kaadrites.
    search(s, len, top = 5, skip = -1) {
      const n = this.n, K = 80; let list;
      const fit = i => { const r = Math.abs(Math.log(this.meta[i].len / len)); return r > .35 ? (r - .35) * .5 : 0; };
      if (n > K * 1.5) {
        const c = coarse(s), d = new Float32Array(n), M = CN * DIM;
        for (let i = 0; i < n; i++) d[i] = l1(c, 0, this.C, i * M, M) / (CN * Q) + fit(i);
        const cut = Float32Array.from(d).sort()[K]; list = [];
        for (let i = 0; i < n; i++) if (d[i] <= cut) list.push(i);
      } else list = Array.from({ length: n }, (_, i) => i);
      const best = new Map();
      for (const i of list) { if (i === skip) continue; const d = this.fine(s, i) + fit(i), w = this.meta[i].word; if (!(best.get(w) <= d)) best.set(w, d); }
      return [...best].map(([word, d]) => ({ word, d })).sort((a, b) => a.d - b.d).slice(0, top);
    }
  }

  // --- pidev viiplemine. Iga kaadriga hinnatakse siin lõppevaid eri pikkusega lõike ja leitakse lõikude jada,
  // mis kogu lauset kõige paremini seletab. Seepärast võib varasem sõna lause käigus veel täpsustuda.
  const OPT = { lens: [8, 11, 15, 20, 26, 34], limit: 3, cost: 4, every: 1 };
  function reader(lib, onChange, opt = OPT) {
    let R = [], F = [], best = [], back = [], row = rower(), off = 0, shown = '';
    const reset = () => { R = []; F = []; best = [0]; back = []; row = rower(); off = 0; shown = ''; };
    reset();
    const trace = () => { const o = []; let e = R.length; while (e > 0) { const b = back[e]; if (b) { o.unshift(b); e = b.s; } else e--; } return o; };
    const out = done => {
      let w = trace();
      // väga lühike või üksik viibe: võrreldakse kogu liigutust tervikuna
      if (done && lib.n && w.length < 2 && R.length <= 40) {
        const top = lib.search(summary(R), R.length);
        if (top.length && top[0].d < opt.limit * 1.15 && (!w.length || top[0].d <= w[0].top[0].d * 1.15)) w = [{ s: 0, e: R.length, top }];
      }
      const key = w.map(x => x.top[0].word).join('|');
      if (done || key !== shown) { shown = key; onChange(w.map(x => ({ word: x.top[0].word, d: x.top[0].d, alt: x.top.slice(1).map(t => t.word), sure: sure(x.top), frames: done ? F.slice(x.s, x.e) : null })), done); }
    };
    return {
      push(f) {
        if (!up(f)) { if (R.length && ++off >= 4) { if (R.length >= 5) out(true); reset(); } return; }
        off = 0; R.push(row(f)); F.push(f);
        const e = R.length; best[e] = best[e - 1]; back[e] = null;
        if (lib.n && e % opt.every === 0) for (const l of opt.lens) {
          if (l > e) break;
          const s = e - l, top = lib.search(summary(R, s, e), l);
          if (!top.length) continue;
          const g = best[s] + (opt.limit - top[0].d) * l - opt.cost;
          if (g > best[e]) { best[e] = g; back[e] = { s, e, top }; }
        }
        if (lib.n && e > 2) out(false);
        if (e > 360) { out(true); reset(); }
      },
      end() { if (R.length >= 5) out(true); reset(); }
    };
  }
  // Tõenäosus, et esimene pakkumine on õige; kalibreeritud päris viiplejate salvestustel.
  const sure = top => { const d = Math.max(.05, top[0].d), m = top[1] ? (top[1].d - top[0].d) / d : .1; return 1 / (1 + Math.exp(1.189 - .367 * Math.log(d) - 3.77 * m)); };

  // --- salvestusvorming: 128 baiti kaadri kohta
  const B = 128, Z = 40;
  function encode(F) {
    const a = new Int8Array(F.length * B), q = v => Math.max(-127, Math.min(127, Math.round(v * Z)));
    F.forEach((f, i) => f.forEach((h, j) => { if (!h) return; let o = i * B + j * 64; a[o++] = h.s ? 2 : 1; a[o++] = q(h.x); a[o++] = q(h.y); if (h.s) for (let k = 3; k < 63; k++) a[o++] = q(h.s[k]); }));
    return new Uint8Array(a.buffer);
  }
  function decode(u) {
    const a = new Int8Array(u.buffer, u.byteOffset, u.length), F = [];
    for (let i = 0; i + B <= a.length; i += B) F.push([0, 64].map(j => { const o = i + j; return a[o] ? { x: a[o + 1] / Z, y: a[o + 2] / Z, s: a[o] === 2 ? [0, 0, 0, ...Array.from(a.subarray(o + 3, o + 63), v => v / Z)] : null } : null; }));
    return F;
  }
  function decodeOld(t) { // esimese versiooni näited: sügavust ei olnud
    const a = Int8Array.from(atob(t), c => c.charCodeAt(0)), F = [];
    for (let i = 0; i + 90 <= a.length; i += 90) F.push([0, 45].map(j => { const o = i + j; if (!a[o]) return null; const s = []; for (let k = 0; k < 21; k++) s.push(a[o + 3 + 2 * k] / 32, a[o + 4 + 2 * k] / 32, 0); return { x: a[o + 1] / 32, y: a[o + 2] / 32, s: a[o] === 2 ? s : null }; }));
    return F;
  }
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  const clear = F => F.filter(f => f[0]?.s || f[1]?.s).length >= F.length * .4; // sõrmed peavad näha olema
  return { FPS, OPT, EMPTY, tracker, up, flip, mix, resampler, segmenter, rows, summary, Library, reader, sure, encode, decode, decodeOld, b64, unb64, clear };
})();
if (typeof module !== 'undefined') module.exports = Core;
