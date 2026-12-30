// Art shapes: a flat row of words is built once, then every word is copied and bent onto a ring, a ribbon, a tunnel or a ball.
import * as THREE from 'three';
import { thread, roomOf, LETTERED } from './chain.js';

const D = Math.PI / 180, TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const WARPS = { ring: 'Vòng nhẫn', ribbon: 'Dải lụa xoắn', tunnel: 'Đường hầm xoáy', ball: 'Quả cầu chữ', eight: 'Chuỗi số 8', helix: 'Xoắn ốc DNA', tower: 'Tháp chữ', board: 'Bảng lật domino', burst: 'Bung ra ráp lại', orbit: 'Quỹ đạo', snake: 'Rắn chữ', box: 'Tháp hộp' };
export const WARP = { kind: '', rep: 0, gap: .4, sep: '', tilt: 0, lean: 0, turn: 0, face: true, core: false, coreW: 1.35, twist: 1, wave: .25, deep: .9, rows: 1.15, path: 'eight', let: .035, lift: 1.25, roll: 0, wring: 0, many: 2, wide: 1, coil: 2.4 };
/** Angles that show each shape well when it is first picked. */
export const WARP_POSE = { ring: { tilt: 34, lean: 16, turn: 0 }, ribbon: { tilt: 30, lean: 10, turn: 0 }, tunnel: { tilt: 0, lean: 0, turn: 0 }, ball: { tilt: 14, lean: -10, turn: 0 }, eight: { tilt: -90, lean: 0, turn: 0, gap: .3 },
  helix: { tilt: 0, lean: 0, turn: 0, gap: .4, roll: 0, many: 2, wide: 1, rows: 1.15, coil: 2.4 }, tower: { tilt: 0, lean: 0, turn: 0, gap: .4, many: 6, wide: 1, rows: 1.15 }, board: { tilt: 0, lean: 0, turn: 0, gap: .35, many: 7, wide: 1, rows: 1.15 }, burst: { tilt: 0, lean: 0, turn: 0, gap: .35, many: 1, rows: 1.1 }, orbit: { tilt: 0, lean: 0, turn: 0, gap: .4, many: 2, wide: 1 }, snake: { tilt: 0, lean: 0, turn: 0, gap: .35, roll: 0, many: 1, wide: 1 }, box: { tilt: 0, lean: 0, turn: 0, gap: .3, many: 6, wide: 1, rows: 1.04 } };
export const warpOf = l => l.warp?.kind && !(l.geo.plate && l.geo.plateShape === 'emboss') ? l.warp : null;

const lines = l => (l.text || '').split('\n').map(s => s.split(/\s+/).filter(Boolean)).filter(a => a.length);
/** How much finer the moving letters are cut when the camera comes close. In steps, so that dragging the slider does not recut them all the time; broken and overgrown letters are too heavy for it. */
export function fineOf(l, w, a, res) {
  if (!LETTERED[w.kind] || res < 900 || l.geo.chip || l.grow.kind !== 'none') return 1;
  const near = a.type === 'chain' && a.fly3 ? a.shotIn || 1 : 1, base = WARP_POSE[w.kind].many || 1;
  return Math.max(1, (near > 1.8 ? res === 900 ? 2 : 2.4 : near > 1.15 ? 2 : 1.5) * Math.min(1, Math.sqrt(base / Math.max(1, w.many || 1))) / Math.max(1, res / 960)); // 900 is the traced picture, which needs memory for its light
}
/** The same layer with all its words on one row, no finer than the many copies can afford. */
export function rowLayer(l, w, res, up = 1) {
  const kmax = { ring: 340, ribbon: 300, tunnel: 190, ball: 180, eight: 300, helix: 230, tower: 170, board: 230, burst: 700, orbit: 300, snake: 290, box: 190 }[w.kind] * up * Math.min(1.25, Math.max(.35, res / 900)), geo = { ...l.geo, arc: 0 }; if (l.type !== 'text') return { ...l, geo, kmax: kmax * 1.2 };
  const L = lines(l), words = L.flat(), half = Math.ceil(L.length / 2), split = w.kind === 'ring' && w.face && L.length > 1 ? L.slice(0, half).flat().length : 0; if (!words.length) words.push(' ');
  const seps = []; if (w.sep) { words.push(w.sep); if (split) { words.splice(split, 0, w.sep); seps.push(split); } seps.push(words.length - 1); }
  return { ...l, geo, kmax, kup: up, words, seps, text: words.join(' '), repeat: 1, align: 'left', ...(LETTERED[w.kind] ? { tracking: Math.max(l.tracking, 0) + .16 + 2 * Math.max(0, geo.weight) } : {}) }; // letters that will move on their own may not touch
}
export const splitAt = (l, w) => { if (l.type !== 'text') return 0; const L = lines(l); return w.kind === 'ring' && w.face && L.length > 1 ? L.slice(0, Math.ceil(L.length / 2)).flat().length + (w.sep ? 1 : 0) : 0; };

/** Sort the triangles of a flat mesh into words. */
export function pieces(G, cuts) {
  const P = G.attributes.position.array, I = G.index.array, n = cuts.length + 1, tri = Array.from({ length: n }, () => []);
  for (let i = 0; i < I.length; i += 3) { const x = (P[I[i] * 3] + P[I[i + 1] * 3] + P[I[i + 2] * 3]) / 3; let k = 0; while (k < cuts.length && x > cuts[k]) k++; tri[k].push(i); }
  return tri.map(T => { const map = new Map(), v = [], idx = new Uint32Array(T.length * 3); let q = 0, a = 1e9, b = -1e9; for (const t of T) for (let j = 0; j < 3; j++) { const i = I[t + j]; let m = map.get(i); if (m === undefined) { map.set(i, m = v.length); v.push(i); const x = P[i * 3]; if (x < a) a = x; if (x > b) b = x; } idx[q++] = m; } return { v, idx, a, b, w: Math.max(0, b - a) }; });
}
/** The same, sorted into letters. A loose part goes with the letter most of it belongs to; parts that run on into the next letter are cut between them. */
function byLetter(G, at, n) {
  const P = G.userData.flat || G.attributes.position.array, I = G.index.array, m = P.length / 3, up = Int32Array.from({ length: m }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, tri = Array.from({ length: n }, () => []), T = new Int16Array(I.length / 3), C = new Map();
  for (let i = 0; i < I.length; i += 3) { const a = root(I[i]); up[root(I[i + 1])] = a; up[root(I[i + 2])] = a; }
  for (let t = 0; t < T.length; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3; T[t] = Math.min(n - 1, Math.max(0, at((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3))); const r = root(I[t * 3]), v = C.get(r) || C.set(r, new Map()).get(r); v.set(T[t], (v.get(T[t]) || 0) + 1); }
  const own = new Map(); for (const [r, v] of C) { let s = 0, k = 0, b = 0; for (const [id, c] of v) { s += c; if (c > b) { b = c; k = id; } } if (b > s * .72) own.set(r, k); }
  for (let t = 0; t < T.length; t++) tri[own.get(root(I[t * 3])) ?? T[t]].push(t * 3);
  return tri.map(T => { const map = new Map(), v = [], idx = new Uint32Array(T.length * 3); let q = 0, a = 1e9, b = -1e9; for (const t of T) for (let j = 0; j < 3; j++) { const i = I[t + j]; let k = map.get(i); if (k === undefined) { map.set(i, k = v.length); v.push(i); const x = P[i * 3]; if (x < a) a = x; if (x > b) b = x; } idx[q++] = k; } return { v, idx, a, b, w: Math.max(0, b - a) }; });
}
/** What the chain needs to know about a drawn row: whose point is whose, and which word every letter is in. */
export function lettersOf(mask, l, w) {
  if (!LETTERED[w?.kind]) return null; if (l.type !== 'text' || !mask.letter) return { at: () => 0, word: [0], line: [0] };
  const r = rowLayer(l, w, 560), word = []; r.words.forEach((s, i) => { if (!r.seps.includes(i)) for (const _ of s.normalize('NFC')) word.push(i); }); const line = lines(l).flatMap((a, i) => a.map(() => i)); return word.length ? { at: mask.letter(), word, line } : { at: () => 0, word: [0], line: [0] };
}
/** Lay whole words along a closed length, stretching a little so that they meet without a hole. */
function lay(words, len, gap, from, count) {
  const out = []; let sum = 0, i = from; const stop = () => count ? out.length >= count : out.length && sum + words[i % words.length].w * .5 + (out.length + .5) * gap > len; while (!stop() && out.length < 400) { const w = words[i % words.length]; out.push(w); sum += w.w; i++; }
  const s = clamp((len - out.length * gap) / Math.max(sum, 1e-4), count ? 1 : .6, count ? 1 : 1.3), g = (len - sum * s) / out.length; let x = 0; return out.map(w => { const c = x + w.w * s / 2 + g / 2; x += w.w * s + g; return { w, c, s }; });
}
const E = new THREE.Euler(), V = new THREE.Vector3();
/** Where every word goes. `at(x, y, z, o)` bends a point of the flat word; x runs from the middle of the word. */
export function plan(core, cuts, w, split, own) {
  if (LETTERED[w.kind]) return chained(core, w, own);
  const band = w.core && (w.kind === 'ring' || w.kind === 'ribbon');
  const W = pieces(core, cuts), words = W.filter(p => p.w > 1e-4), B = core.boundingBox, h = Math.max(.05, B.max.y - B.min.y), cy = (B.max.y + B.min.y) / 2, gap = w.gap * h, T = new THREE.Matrix4().makeRotationFromEuler(E.set(w.tilt * D, 0, w.lean * D, 'ZXY')), put = [], R0 = { ring: 1.7, ribbon: 2, tunnel: 2.1, ball: 3 }[w.kind], turn = w.turn * D, dz0 = B.max.z - B.min.z, zs = w.kind === 'ribbon' ? 1 / (1 + Math.max(0, dz0 / h - .12) * 3) : 1, dz = dz0 * zs, /* thick letters would hide a ribbon */ thick = Math.max(.03, h * .06), off = band ? thick / 2 + dz * .42 : 0; let path = null, solid = null;
  if (!words.length) return null; const unit = a => a.reduce((s, p) => s + p.w + gap, 0), add = (p, at, back) => { const k = W.indexOf(p.w), m = (p.w.a + p.w.b) / 2; put.push({ k, m, w: p.w.w, at: (x, y, z, o) => at(p.c + x * p.s, y, z * zs + off, o) }); if (back) put.push({ k, m, w: p.w.w, back, at: (x, y, z, o) => at(p.c - x * p.s, y, -z * zs - off, o) }); }, rep = (U, r) => w.rep > 0 ? w.rep : Math.max(1, Math.round(TAU * r * h / U)); let R, fit = null, run;
  if (w.kind === 'ring' && w.face) {
    const cut = split ? W[split - 1]?.b ?? 0 : 0, A = split ? words.filter(p => p.b <= cut + 1e-4) : words, C = split ? words.filter(p => p.b > cut + 1e-4) : words, uA = unit(A), uC = unit(C), n = w.rep > 0 ? w.rep : Math.max(1, Math.round(Math.PI * (split ? 1 : R0) * h / Math.max(uA, uC))); R = n * Math.max(uA, uC) / Math.PI;
    path = (x, y, z, o) => { const a = x / R; o[0] = Math.sin(a) * (R + z); o[1] = y; o[2] = Math.cos(a) * (R + z); };
    // both halves read from left to right: the far one faces inwards, the near one outwards
    for (const [q, z0] of [[A, -1], [C, 1]]) { if (!q.length) continue; const k = Math.max(1, Math.round(Math.PI * R / unit(q))), L = Math.PI * R, sm = q.reduce((s, p) => s + p.w, 0) * k, s = clamp((L - q.length * k * gap) / sm, .8, 1.25), g = (L - sm * s) / (q.length * k); let x = 0;
      for (let i = 0; i < k * q.length; i++) { const p = q[i % q.length], c = x + p.w * s / 2 + g / 2; x += p.w * s + g; add({ w: p, c, s }, (x, y, z, o) => { const a = x / R, r = R + z * z0; o[0] = -Math.cos(a) * r; o[1] = y; o[2] = z0 * Math.sin(a) * r; }); } }
  } else if (w.kind === 'ring' || w.kind === 'ribbon') {
    const U = unit(words), n = rep(U, R0), L = n * U; R = L / TAU; const tw = w.twist / 2, wv = w.wave * R * .55, c = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3(), up = new THREE.Vector3(), half = U / 2; path = w.kind === 'ribbon' ? (x, y, z, o) => {
      const a = (x - half) / R, sa = Math.sin(a), ca = Math.cos(a); c.set(sa * R, wv * Math.sin(2 * a), ca * R); t.set(ca * R, 2 * wv * Math.cos(2 * a), -sa * R).normalize(); r.set(sa, 0, ca).addScaledVector(t, -(sa * t.x + ca * t.z)).normalize(); up.crossVectors(r, t);
      const q = a * tw, cq = Math.cos(q), sq = Math.sin(q), u = y * cq - z * sq, v = y * sq + z * cq; o[0] = c.x + up.x * u + r.x * v; o[1] = c.y + up.y * u + r.y * v; o[2] = c.z + up.z * u + r.z * v;
    } : (x, y, z, o) => { const a = (x - half) / R; o[0] = Math.sin(a) * (R + z); o[1] = y; o[2] = Math.cos(a) * (R + z); };
    for (const p of lay(words, L, gap, 0, n * words.length)) add(p, path, band);
  } else if (w.kind === 'ball') {
    const U = unit(words), n = w.rep > 0 ? w.rep : Math.max(2, rep(U, R0)); R = n * U / TAU; const rows = Math.max(1, Math.round(2.75 * R / (w.rows * h))), da = 2.75 / rows, sy = clamp(da * R / (w.rows * h), .75, 1.3); if (w.core) solid = R - dz * .4; const mid = (rows - 1) / 2;
    for (let i = 0; i < rows; i++) { const la = (mid - i) * da, cr = Math.cos(la), L = TAU * R * cr, eq = Math.abs(la) < 1e-6; const P = lay(words, L, gap * Math.max(.5, cr), 0, eq ? n * words.length : 0), f = P.slice(0, words.length), mid0 = f.length ? (f[0].c - f[0].w.w * f[0].s / 2 + f.at(-1).c + f.at(-1).w.w * f.at(-1).s / 2) / 2 : 0;
      for (const p of P) add(p, (x, y, z, o) => { const a = (x - mid0) / (R * cr), l = la + y * sy / R, r = R + z, k = Math.cos(l) * r; o[0] = Math.sin(a) * k; o[1] = Math.sin(l) * r; o[2] = Math.cos(a) * k; }); }
  } else {
    // a true logarithmic spiral keeps letter shapes, and sliding along it is only a turn and a zoom, so it can run for ever
    const U = unit(words), n = w.rep > 0 ? w.rep : Math.max(2, rep(U, R0)); R = n * U / TAU; const sn = Math.min(.8, w.rows * h / (TAU * R)), cs = Math.sqrt(1 - sn * sn), k = w.deep, nl = 1 / Math.hypot(1, k), first = Math.ceil(-Math.log(3.5) * R / sn / U), last = Math.min(first + 280, Math.ceil(-Math.log(.035) * R / sn / U)), row = lay(words, U, gap, 0, words.length);
    for (let i = first; i <= last; i++) for (const p of row) { add(p, (x, y, z, o) => { const u = (x + i * U) / R, v = y / R, r = Math.exp(v * cs - u * sn), a = u * cs + v * sn, q = r * (1 - k * nl * z / R) * R, sc = r * nl * z; o[0] = Math.sin(a) * q; o[1] = Math.cos(a) * q; o[2] = k * (r - 1) * R + sc; }); put.at(-1).turn = i; }
    fit = new THREE.Box3(new THREE.Vector3(-R, -R, -.25 * R), new THREE.Vector3(R, R, 0)); run = { spiral: true, d: U / R * cs, z: Math.exp(-U / R * sn), apex: new THREE.Vector3(0, 0, -k * R).applyMatrix4(T) };
  }
  const M = T.clone().multiply(w.kind === 'tunnel' ? new THREE.Matrix4().makeRotationZ(-turn) : new THREE.Matrix4().makeRotationY(turn)), e = M.elements, cz = (B.max.z + B.min.z) / 2; if (fit) fit.applyMatrix4(M);
  const axis = (w.kind === 'tunnel' ? V.set(0, 0, 1) : V.set(0, 1, 0)).clone().applyMatrix4(T);
  return { put, cuts, fit, gap, M, path: band ? path : null, solid, R, thick, high: h * w.coreW, run: { ...run, axis, face: w.kind === 'ring' && w.face }, map: (p, x, y, z, o) => { p.at(x - p.m, y - cy, z - cz, o); const a = o[0], b = o[1], c = o[2]; o[0] = e[0] * a + e[4] * b + e[8] * c; o[1] = e[1] * a + e[5] * b + e[9] * c; o[2] = e[2] * a + e[6] * b + e[10] * c; } };
}
function chained(core, w, own) {
  const L = byLetter(core, own.at, own.word.length), B = core.boundingBox, h = Math.max(.05, B.max.y - B.min.y), cy = (B.max.y + B.min.y) / 2, cz = (B.max.z + B.min.z) / 2, C = thread(L, own.word, w, h, B.max.z - B.min.z, own.line); if (!C) return null;
  const M = new THREE.Matrix4().makeRotationFromEuler(E.set(w.tilt * D, 0, w.lean * D, 'ZXY')), fit = roomOf(C).applyMatrix4(M);
  const put = C.list.map((o, i) => { const e = new THREE.Matrix4().multiplyMatrices(M, o.M).elements; return { k: o.k, m: (L[o.k].a + L[o.k].b) / 2, w: L[o.k].w, i: i + 1, at: (x, y, z, q) => { q[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; q[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; q[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } }; });
  return { put, cuts: [], own, chain: C, fit, gap: w.gap * h, M, path: null, solid: null, R: C.R || h, thick: 0, high: h, run: { chain: true, axis: new THREE.Vector3(0, 1, 0) }, map: (p, x, y, z, o) => p.at(x - p.m, y - cy, z - cz, o) };
}
const q0 = [0, 0, 0], qa = [0, 0, 0], qb = [0, 0, 0], qc = [0, 0, 0], H = 1e-3;
/** Position into q0, and the cofactors that carry a normal along with the bend. */
function frame(S, p, x, y, z) {
  S.map(p, x, y, z, q0); S.map(p, x + H, y, z, qa); S.map(p, x, y + H, z, qb); S.map(p, x, y, z + H, qc); for (let j = 0; j < 3; j++) { qa[j] -= q0[j]; qb[j] -= q0[j]; qc[j] -= q0[j]; }
}
function turnN(nx, ny, nz, o, i) {
  const a = qa, b = qb, c = qc, X = (b[1] * c[2] - b[2] * c[1]) * nx + (c[1] * a[2] - c[2] * a[1]) * ny + (a[1] * b[2] - a[2] * b[1]) * nz, Y = (b[2] * c[0] - b[0] * c[2]) * nx + (c[2] * a[0] - c[0] * a[2]) * ny + (a[2] * b[0] - a[0] * b[2]) * nz, Z = (b[0] * c[1] - b[1] * c[0]) * nx + (c[0] * a[1] - c[1] * a[0]) * ny + (a[0] * b[1] - a[1] * b[0]) * nz, l = Math.hypot(X, Y, Z) || 1; o[i] = X / l; o[i + 1] = Y / l; o[i + 2] = Z / l;
}
/** Copy and bend one solid. userData.flat keeps where each vertex was in the flat row, for anything that asks about the outline. */
export function warpMesh(G, S, z0 = 0) {
  const W = S.chain ? byLetter(G, S.own.at, S.own.word.length) : pieces(G, S.cuts), A = G.attributes, P = A.position.array, N = A.normal.array, I = A.aInfo.array; let nv = 0, ni = 0; for (const p of S.put) { nv += W[p.k].v.length; ni += W[p.k].idx.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), inf = new Float32Array(nv * 2), flat = new Float32Array(nv * 3), trn = S.run.spiral && new Float32Array(nv), lt = S.chain && new Float32Array(nv * 3), idx = new Uint32Array(ni), parts = []; let b = 0, q = 0;
  for (const p of S.put) { const w = W[p.k]; if (lt && w.idx.length) parts.push({ i: p.i, k: p.k, b, nv: w.v.length, q, nq: w.idx.length }); if (trn) trn.fill(p.turn, b, b + w.v.length); if (lt) for (let j = 0; j < w.v.length; j++) lt[(b + j) * 3] = p.i; for (let j = 0; j < w.v.length; j++) { const i = w.v[j], k = (b + j) * 3, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; frame(S, p, x, y, z + z0); pos[k] = q0[0]; pos[k + 1] = q0[1]; pos[k + 2] = q0[2]; turnN(N[i * 3], N[i * 3 + 1], N[i * 3 + 2], nor, k); flat[k] = x; flat[k + 1] = y; flat[k + 2] = z; inf[(b + j) * 2] = I[i * 2]; inf[(b + j) * 2 + 1] = I[i * 2 + 1]; } for (let j = 0; j < w.idx.length; j++) idx[q++] = w.idx[j] + b; b += w.v.length; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); o.setAttribute('aInfo', new THREE.BufferAttribute(inf, 2)); if (trn) o.setAttribute('aTurn', new THREE.BufferAttribute(trn, 1)); if (lt) o.setAttribute('aLt', new THREE.BufferAttribute(lt, 3)); o.setIndex(new THREE.BufferAttribute(idx, 1)); o.computeBoundingBox(); o.computeBoundingSphere(); o.userData.flat = flat; if (G.userData.cell) o.userData.cell = G.userData.cell; if (parts.length) o.userData.parts = parts; if (S.fit) o.userData.fitBox = S.fit;
  for (const n of G.userData.carry || []) { const a = A[n], s = a.itemSize, v = new Float32Array(nv * s); let b = 0; for (const p of S.put) { const w = W[p.k].v; for (let j = 0; j < w.length; j++) for (let k = 0; k < s; k++) v[(b + j) * s + k] = a.array[w[j] * s + k]; b += w.length; } o.setAttribute(n, new THREE.BufferAttribute(v, s)); }
  for (const n of G.userData.points || []) { const a = A[n].array, v = new Float32Array(nv * 4); let b = 0; for (const p of S.put) { const w = W[p.k].v; let k0 = -1; for (let j = 0; j < w.length; j++) { const i = w[j] * 4, k = (b + j) * 4; if (k0 >= 0 && a[i] === a[k0] && a[i + 1] === a[k0 + 1] && a[i + 2] === a[k0 + 2] && a[i + 3] === a[k0 + 3]) { v.copyWithin(k, k - 4, k); continue; } k0 = i; S.map(p, a[i], a[i + 1], a[i + 2] + z0, q0); v[k] = q0[0]; v[k + 1] = q0[1]; v[k + 2] = q0[2]; v[k + 3] = a[i + 3]; } b += w.length; } o.setAttribute(n, new THREE.BufferAttribute(v, 4)); }
  return o;
}
/** The body the words sit on: a ball, or a flat band with round edges that follows the ring or ribbon. */
export function coreMesh(S) {
  if (S.solid) { const G = new THREE.SphereGeometry(S.solid, 192, 120), n = G.attributes.position.count; G.deleteAttribute('uv'); G.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => i & 1 ? 0 : .5), 2)); return done(G.applyMatrix4(S.M)); }
  if (!S.path) return null; const sec = [], t = S.thick / 2, b = S.high / 2 - t, N = 720, p = { at: S.path, m: 0 }, map = (_, x, y, z, o) => { S.path(x, y, z, o); }, e = S.M.elements;
  for (let i = 0; i <= 10; i++) sec.push([-b + 2 * b * i / 10, t, 0, 1]); for (let i = 1; i < 8; i++) { const a = i * Math.PI / 8; sec.push([b + Math.sin(a) * t, Math.cos(a) * t, Math.sin(a), Math.cos(a)]); }
  for (let i = 0; i <= 10; i++) sec.push([b - 2 * b * i / 10, -t, 0, -1]); for (let i = 1; i < 8; i++) { const a = i * Math.PI / 8; sec.push([-b - Math.sin(a) * t, -Math.cos(a) * t, -Math.sin(a), -Math.cos(a)]); }
  const m = sec.length, pos = new Float32Array((N + 1) * m * 3), nor = new Float32Array(pos.length), inf = new Float32Array((N + 1) * m * 2), idx = []; let k = 0;
  for (let i = 0; i <= N; i++) for (const [y, z, ny, nz] of sec) { frame({ map }, p, i / N * TAU * S.R, y, z); pos.set(q0, k * 3); turnN(0, ny, nz, nor, k * 3); inf[k * 2] = Math.max(0, S.high / 2 - Math.abs(y)); inf[k++ * 2 + 1] = 0; }
  for (let i = 0; i < N; i++) for (let j = 0; j < m; j++) { const a = i * m + j, c = i * m + (j + 1) % m; idx.push(a, a + m, c, c, a + m, c + m); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('aInfo', new THREE.BufferAttribute(inf, 2)); G.setIndex(idx); return done(G.applyMatrix4(S.M));
}
const done = G => { G.computeBoundingBox(); G.computeBoundingSphere(); return G; };
/** The same for set stones. */
export function warpInst(m, S) {
  const M = new THREE.Matrix4(), J = new THREE.Matrix4(), C = new THREE.Color(1, 1, 1), of = S.put.map(() => []), by = new Map(); S.put.forEach((p, i) => by.set(p.k, [...(by.get(p.k) || []), i])); let n = 0;
  for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); let k = 0; if (S.chain) k = Math.max(0, S.own.at(M.elements[12], M.elements[13])); else while (k < S.cuts.length && M.elements[12] > S.cuts[k]) k++; for (const q of by.get(k) || []) { of[q].push(i); n++; } }
  const o = new THREE.InstancedMesh(m.geometry, m.material, Math.max(1, n)); o.count = n; o.userData = m.userData; o.castShadow = m.castShadow; o.receiveShadow = true; o.frustumCulled = false; let j = 0;
  S.put.forEach((p, q) => { for (const i of of[q]) { m.getMatrixAt(i, M); const e = M.elements; frame(S, p, e[12], e[13], e[14]); J.set(qa[0] / H, qb[0] / H, qc[0] / H, 0, qa[1] / H, qb[1] / H, qc[1] / H, 0, qa[2] / H, qb[2] / H, qc[2] / H, 0, 0, 0, 0, 1); M.setPosition(0, 0, 0).premultiply(J).setPosition(q0[0], q0[1], q0[2]); if (m.instanceColor) m.getColorAt(i, C); o.setMatrixAt(j, M); o.setColorAt(j++, C); } });
  if (S.chain) { const L = new Float32Array(o.instanceMatrix.count * 3); let c = 0; of.forEach((v, q) => v.forEach(() => { L[c * 3] = L[c * 3 + 1] = q + 1; c++; })); const g = m.geometry.clone(); g.userData = m.geometry.userData; g.setAttribute('aLt', new THREE.InstancedBufferAttribute(L, 3)); o.geometry = g; } // each stone keeps the letter it was set in
  m.dispose(); return o;
}
/** Send the words round their own shape. `t` counts whole laps, or whole phrases in a tunnel. */
export function runWarp(piv, S, t) {
  const r = S?.run; if (!r || !t || r.chain) { piv.position.set(0, 0, 0); piv.quaternion.identity(); piv.scale.setScalar(1); return; }
  if (r.spiral) { const k = Math.pow(r.z, t); piv.quaternion.setFromAxisAngle(r.axis, -r.d * t); piv.scale.setScalar(k); piv.position.copy(r.apex).sub(V.copy(r.apex).multiplyScalar(k).applyQuaternion(piv.quaternion)); }
  else piv.quaternion.setFromAxisAngle(r.axis, r.face ? Math.sin(t * TAU) * .42 : t * TAU);
}
