// Letters redrawn as poured drops: every stroke becomes a line down its middle, with a bulb at each free end, a thin neck behind it and a full belly.
import { signed } from './shape.js';

const hsh = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

/** One-pixel middle line of a mask (Zhang and Suen). */
function thin(m, W) {
  let live = []; for (let i = 0; i < m.length; i++) if (m[i]) live.push(i);
  for (let go = true; go;) {
    go = false;
    for (let s = 0; s < 2; s++) {
      const cut = [];
      for (const i of live) {
        const a = m[i - W], b = m[i - W + 1], c = m[i + 1], d = m[i + W + 1], e = m[i + W], f = m[i + W - 1], g = m[i - 1], h = m[i - W - 1], n = a + b + c + d + e + f + g + h; if (n < 2 || n > 6) continue;
        if ((!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && h) + (!h && a) !== 1) continue;
        if (s ? a && c && g || a && e && g : a && c && e || c && e && g) continue; cut.push(i);
      }
      if (cut.length) { go = true; for (const i of cut) m[i] = 0; live = live.filter(i => m[i]); }
    }
  }
  // stair steps still leave doubled pixels: drop every one whose neighbours hold together without it
  const ring = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  for (let go = true; go;) { go = false; for (const i of live) { if (!m[i]) continue; const v = ring.map(d => m[i + d]); let n = 0, parts = 0; for (let q = 0; q < 8; q++) { n += v[q]; if (v[q] && !v[(q + 7) % 8] && !(q % 2 === 0 && v[(q + 6) % 8]) ) parts++; } if (n > 1 && parts === 1) { m[i] = 0; go = true; } } live = live.filter(i => m[i]); }
  return live;
}
/** Split the middle line into runs between free ends and crossings. */
function runs(m, W, live) {
  const N = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1], nb = i => N.map(d => i + d).filter(j => m[j]), deg = new Map(live.map(i => [i, nb(i).length])), knot = i => deg.get(i) > 2, seen = new Set(), out = [];
  // pixels of one crossing that touch count as a single knot
  const id = new Map(); let k = 0; for (const i of live) if (knot(i) && !id.has(i)) { const st = [i]; id.set(i, k); while (st.length) for (const j of nb(st.pop())) if (knot(j) && !id.has(j)) { id.set(j, k); st.push(j); } k++; }
  const walk = (from, i) => { const p = from == null ? [i] : [from, i]; seen.add(i); for (;;) { const c = p.at(-1), q = nb(c).filter(j => j !== p.at(-2) && !(knot(j) ? p.length < 3 && id.get(j) === id.get(from) : seen.has(j))), e = q.find(knot) ?? q[0]; if (e == null) break; p.push(e); if (knot(e)) break; seen.add(e); } return p; };
  for (const i of live) if (!knot(i) && deg.get(i) < 2 && !seen.has(i)) out.push(walk(null, i));
  for (const i of live) if (knot(i)) for (const j of nb(i)) if (!knot(j) && !seen.has(j)) out.push(walk(i, j));
  for (const i of live) if (!knot(i) && !seen.has(i)) { const p = walk(null, i); p.push(p[0]); out.push(p); }
  return out.map(p => ({ p, a: knot(p[0]) ? id.get(p[0]) : -1, b: knot(p.at(-1)) ? id.get(p.at(-1)) : -1, ring: p.length > 3 && p[0] === p.at(-1) && !knot(p[0]) }));
}

/** Way along the strokes between two discs of one letter, or far away when they only meet through other strokes. */
function along(p, q) {
  if (p[4] === q[4]) { const d = Math.abs(p[5] - q[5]); return p[9] ? Math.min(d, p[6] - d) : d; }
  let m = 9; for (const [e, s] of [[p[7], p[5]], [p[8], p[6] - p[5]]]) if (e >= 0) for (const [f, t] of [[q[7], q[5]], [q[8], q[6] - q[5]]]) if (e === f) m = Math.min(m, s + t); return m;
}
/** Bulbs that swell towards another stroke hold back, so that openings stay open and letters stay apart. */
function room(parts, more) {
  const all = parts.flat().sort((a, b) => a[0] - b[0]), f = new Map(), R = all.reduce((m, d) => Math.max(m, d[2]), 0), gap = .035 + more * 2, few = all.filter((d, i) => d.length > 5 && i % 2 === 0 || d.dot);
  for (let i = 0; i < few.length; i++) for (let j = i + 1; j < few.length; j++) {
    const p = few[i], q = few[j], dx = q[0] - p[0]; if (dx > R * 2 + gap) break; const dy = q[1] - p[1], D = Math.hypot(dx, dy), s = p[2] + q[2]; if (D > s + gap) continue;
    if (p.length > 5 && q.length > 5 && p[3] === q[3]) { const l = along(p, q); if (l < Math.max(D * 2.4, s * 2.6)) continue; }
    const c = Math.max(.42, (D - gap) / s); if (c < (f.get(p) ?? 1)) f.set(p, c); if (c < (f.get(q) ?? 1)) f.set(q, c);
  }
  if (!f.size) return parts;
  for (const L of parts) { // spread each squeeze along its stroke
    if (L[0].length < 5 && !L[0].dot) continue; if (L.length < 2) { L[0][2] *= f.get(L[0]) ?? 1; continue; }
    let v = L.map((d, i) => Math.min(f.get(d) ?? 1, f.get(L[i - 1]) ?? 1, f.get(L[i + 1]) ?? 1)); for (let t = 0; t < 60; t++) v = v.map((e, i) => { const a = L[i - 1]?.[4] === L[i][4] ? v[i - 1] : e, b = L[i + 1]?.[4] === L[i][4] ? v[i + 1] : e; return Math.min(e + .004, (a + 2 * e + b) / 4); }); L.forEach((d, i) => { d[2] *= v[i]; });
  }
  return parts;
}

/** Where the drops go, in em units from the middle of the picture: one list of discs per letter part. */
export function planDrops(a, W, H, k, g) {
  const sd = signed(a, W, H), m = new Uint8Array(W * H), id = new Int32Array(W * H), S = g.dropSeed || 0; for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; if (sd[i] > 0) m[i] = 1; }
  const parts = [null]; for (let i = 0; i < m.length; i++) if (m[i] && !id[i]) { const n = parts.length, st = [i], q = { n: 0, x: 0, y: 0, r: 0 }; id[i] = n; while (st.length) { const j = st.pop(); q.n++; q.x += j % W; q.y += j / W | 0; if (sd[j] > q.r) { q.r = sd[j]; q.at = j; } for (const e of [j - 1, j + 1, j - W, j + W]) if (m[e] && !id[e]) { id[e] = n; st.push(e); } } q.x /= q.n; q.y /= q.n; parts.push(q); }
  const solid = n => parts[n]?.r > .17 * k; // a filled heart or star has no strokes to pour: it keeps its outline
  let live = thin(m, W), R = runs(m, W, live);
  for (let t = 0; t < 3; t++) { // whiskers that only point at a corner of the old outline
    let cut = 0; for (const r of R) { const leaf = (r.a < 0) !== (r.b < 0); if (!leaf || solid(id[r.p[0]])) continue; const kn = r.a < 0 ? r.p.at(-1) : r.p[0]; if (r.p.length < sd[kn] * 1.25 + 2) { for (const i of r.p) if (i !== kn) m[i] = 0; cut++; } }
    if (!cut) break; live = thin(m, W); R = runs(m, W, live);
  }
  const by = parts.map(() => []); for (const r of R) by[id[r.p[0]]]?.push(r);
  const out = []; let runNo = 0;
  by.forEach((L, n) => {
    if (!n || parts[n].n < 12) return; const q = parts[n], discs = [];
    if (!L.length || L.every(r => r.p.length < q.r * .9)) { const c = Math.sqrt(q.n / Math.PI); out.push([[(q.x - W / 2) / k, (q.y - H / 2) / k, c / k]]); out.at(-1)[0].dot = true; return; } // full stops and dots stay one round drop
    if (solid(n)) { const d = [(q.at % W - W / 2) / k, ((q.at / W | 0) - H / 2) / k, q.r / k]; d.whole = true; out.push([d]); return; }
    let rs = 0, rn = 0; for (const r of L) for (const i of r.p) { rs += sd[i]; rn++; } const mean = rs / rn;
    for (const r of L) {
      const run = ++runNo; let P = r.p.map(i => [i % W, i / W | 0]), w = r.p.map(i => sd[i]);
      const blur = (v, t) => { for (let s = 0; s < t; s++) v = v.map((e, i) => { const l = v[i - 1] ?? (r.ring ? v.at(-2) : null), u = v[i + 1] ?? (r.ring ? v[1] : null); return l == null || u == null ? e : Array.isArray(e) ? [(l[0] + 2 * e[0] + u[0]) / 4, (l[1] + 2 * e[1] + u[1]) / 4] : (l + 2 * e + u) / 4; }); return v; };
      P = blur(P, Math.round(mean * mean * 1.6)); w = blur(w, Math.round(mean * mean * 3)); const free = [r.a < 0 && !r.ring, r.b < 0 && !r.ring];
      // free ends run on a little, bending as they go, until something else is in the way
      const grow = tail => { const c = P.length - 1, o = tail ? c : 0, i = tail ? Math.max(0, c - Math.round(mean * 2)) : Math.min(c, Math.round(mean * 2)); let dx = P[o][0] - P[i][0], dy = P[o][1] - P[i][1]; const l = Math.hypot(dx, dy); if (l < 1) return; dx /= l; dy /= l; const h = hsh(Math.round(P[o][0] / k * 40) + S * 17, Math.round(P[o][1] / k * 40) + 5), out2 = Math.max(0, (dx * (P[o][0] - q.x) + dy * (P[o][1] - q.y)) / Math.hypot(P[o][0] - q.x, P[o][1] - q.y, 1)), far = (g.dropTail ?? .3) * k * (.05 + .55 * h * h) * (.25 + .75 * out2) + mean * .3, turn = (hsh(Math.round(P[o][1] / k * 40) + S * 7, 91) - .5) * 1.1 / k; let x = P[o][0], y = P[o][1], an = Math.atan2(dy, dx);
        const add = []; for (let s = 0; s < far; s++) { an += turn; x += Math.cos(an); y += Math.sin(an); let hit = x < mean * 2 || y < mean * 2 || x > W - mean * 2 || y > H - mean * 2; const v = mean * 3; for (const t of [-.7, 0, .7]) { const X = Math.round(x + Math.cos(an + t) * v), Y = Math.round(y + Math.sin(an + t) * v), c2 = id[Y * W + X]; if (s > mean && c2) hit = true; if (c2 && c2 !== n) hit = true; } if (hit) break; add.push([x, y]); }
        if (tail) { P.push(...add); w.push(...add.map(() => w[c])); } else { P.unshift(...add.reverse()); w.unshift(...add.map(() => w[0])); } };
      if (free[0]) grow(0); if (free[1]) grow(1);
      const at = [0]; for (let i = 1; i < P.length; i++) at.push(at[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const T = at.at(-1), u = Math.min(mean, T / (free[0] && free[1] ? 11 : 6)), h0 = hsh(Math.round(P[0][0] / k * 30) + S, 3), h1 = hsh(Math.round(P.at(-1)[1] / k * 30) + S, 8);
      const end = (s, h) => { const b = 1.4 + .4 * h; return b + (.7 - b) * ss(1.5, 8, s) + (1.2 - .7) * ss(8, 15, s); }, both = free[0] && free[1], head = h0 < .5;
      P.forEach((p, i) => {
        const a2 = P[Math.max(0, i - 4)], b2 = P[Math.min(P.length - 1, i + 4)], an = Math.atan2(b2[1] - a2[1], b2[0] - a2[0]), slope = .8 + .34 * Math.abs(Math.sin(an + .35)); let f = 1;
        if (both) { const z = head ? at[i] / T : 1 - at[i] / T; f = 1.6 - 1 * ss(.1, .78, z) + .3 * ss(.8, 1, z); } else if (free[0]) f = Math.min(at[i] < u ? 9 : f, end(at[i] / u, h0)); if (!both && free[1]) { const e = end((T - at[i]) / u, h1); f = (T - at[i]) < T / 2 || !free[0] ? e : f; }
        const near = Math.min(free[0] ? at[i] : 1e9, free[1] ? T - at[i] : 1e9) / u; discs.push([(p[0] - W / 2) / k, (p[1] - H / 2) / k, Math.pow(mean, .7) * Math.pow(Math.max(.5, w[i]), .3) * f * (near < 2 ? 1 : slope) / k, n, run, at[i] / k, T / k, r.a, r.b, r.ring]);
      });
    }
    out.push(discs);
  });
  return room(out, (g.weight || 0));
}

/** Draw the drops at any size. Each letter's own crooks are filled softly; neighbours never run together. */
export function drawDrops(a, W, H, k, g, plan) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true }), res = new Float32Array(W * H), web = .016 * k;
  for (const L of plan) {
    if (L[0].whole) { // corners go round, the rest stays as it was drawn
      const m = new Float32Array(W * H), s = Math.round(L[0][1] * k + H / 2) * W + Math.round(L[0][0] * k + W / 2), st = [s], r = Math.min(.05, L[0][2] * .25) * k; m[s] = a[s];
      while (st.length) { const j = st.pop(); for (const e of [j - 1, j + 1, j - W, j + W]) if (a[e] > 0 && !m[e]) { m[e] = a[e]; st.push(e); } }
      const core = signed(m, W, H).map(v => Math.min(1, Math.max(0, v - r + .5))), o = signed(core, W, H); for (let i = 0; i < o.length; i++) res[i] = Math.max(res[i], Math.min(1, Math.max(0, o[i] + r + .5))); continue;
    }
    let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; cx.beginPath();
    for (const [x, y, r] of L) { const X = x * k + W / 2, Y = y * k + H / 2, q = r * k; cx.moveTo(X + q, Y); cx.arc(X, Y, q, 0, 7); x0 = Math.min(x0, X - q); y0 = Math.min(y0, Y - q); x1 = Math.max(x1, X + q); y1 = Math.max(y1, Y + q); } cx.fill();
    const pd = Math.ceil(web) + 4, X = Math.max(0, Math.floor(x0) - pd), Y = Math.max(0, Math.floor(y0) - pd), w = Math.min(W, Math.ceil(x1) + pd) - X, h = Math.min(H, Math.ceil(y1) + pd) - Y; if (w < 3 || h < 3) continue;
    const d = cx.getImageData(X, Y, w, h).data, m = new Float32Array(w * h); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255; cx.clearRect(X, Y, w, h);
    const o = signed(m, w, h), fat = o.map(v => Math.min(1, Math.max(0, v + web + .5))), back = signed(fat, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = (y + Y) * W + x + X; res[j] = Math.max(res[j], m[i], Math.min(1, Math.max(0, back[i] - web + .5))); }
  }
  const t = Math.min(1, g.drop); if (t > .99) return res;
  const p = signed(a, W, H), q = signed(res, W, H); return p.map((v, i) => Math.min(1, Math.max(0, v * (1 - t) + q[i] * t + .5)));
}
