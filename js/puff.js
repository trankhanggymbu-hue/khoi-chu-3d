// Real inflation: the letters become a sewn cloth bag that is pumped up. Seams, dents and wrinkles come out of the simulation,
// where the skin has more material than room: around holes, in notches and at corners.
import * as THREE from 'three';
import { vn2 } from './shape.js';
import { organic } from './organic.js';

const A = .3; // a lattice node closer than this to the outline moves onto it, so no sliver triangles
/** Flat triangle lattice clipped to the letter shape. */
function sheet(F, p) {
  const { d, w, h, c } = F, X0 = -(w - 1) / 2 * c, Y0 = (h - 1) / 2 * c, W = w * c, H = h * c, nx = Math.ceil(W / p) + 2, ry = p * .8660254, ny = Math.ceil(H / ry) + 1, n = nx * ny;
  const at = (x, y) => { const fx = Math.max(0, Math.min(w - 1.001, (x - X0) / c)), fy = Math.max(0, Math.min(h - 1.001, (Y0 - y) / c)), i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, k = j * w + i; return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 1] * a) * b; };
  const px = new Float64Array(n), py = new Float64Array(n), v = new Float64Array(n), best = new Float64Array(n).fill(A);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; px[k] = X0 + (i - .5 + (j & 1) * .5) * p; py[k] = Y0 - j * ry; v[k] = at(px[k], py[k]); if (Math.abs(v[k]) < 1e-9) v[k] = 1e-9; }
  const T = []; for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, e = a + nx, f = e + 1; if (j & 1) T.push(a, e, f, a, f, b); else T.push(a, e, b, b, e, f); }
  const ox = px.slice(), oy = py.slice(), v0 = v.slice(), snap = (a, b) => { if (v0[a] * v0[b] >= 0) return; const t = v0[a] / (v0[a] - v0[b]); for (const [q, r, s] of [[a, b, t], [b, a, 1 - t]]) if (s < best[q]) { best[q] = s; px[q] = ox[q] + (ox[r] - ox[q]) * s; py[q] = oy[q] + (oy[r] - oy[q]) * s; v[q] = 0; } };
  for (let i = 0; i < T.length; i += 3) { snap(T[i], T[i + 1]); snap(T[i + 1], T[i + 2]); snap(T[i + 2], T[i]); }
  const P = [], id = new Int32Array(n).fill(-1), cut = new Map(), tri = [], node = k => id[k] >= 0 ? id[k] : (P.push(px[k], py[k]), id[k] = P.length / 2 - 1);
  const mid = (a, b) => { const k = a < b ? a * n + b : b * n + a; let q = cut.get(k); if (q === undefined) { const t = v[a] / (v[a] - v[b]); P.push(px[a] + (px[b] - px[a]) * t, py[a] + (py[b] - py[a]) * t); cut.set(k, q = P.length / 2 - 1); } return q; };
  for (let i = 0; i < T.length; i += 3) { const t = [T[i], T[i + 1], T[i + 2]]; if (!(v[t[0]] > 0 || v[t[1]] > 0 || v[t[2]] > 0)) continue; const o = []; for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3]; if (v[a] >= 0) o.push(node(a)); if (v[a] * v[b] < 0) o.push(mid(a, b)); } for (let j = 1; j < o.length - 1; j++) tri.push(o[0], o[j], o[j + 1]); }
  return { P, tri };
}
/** Front and back sheets joined by a side strip: one closed bag. side = 0 front, 1 back, 2 strip. */
function bag(F, p, depth) {
  const { P, tri } = sheet(F, p), n = P.length / 2, z = depth / 2, pos = [], idx = [], side = []; if (!n) return null;
  for (let i = 0; i < n; i++) { pos.push(P[i * 2], P[i * 2 + 1], z); side.push(0); } const E = new Map(); for (let i = 0; i < tri.length; i += 3) for (let j = 0; j < 3; j++) { const a = tri[i + j], b = tri[i + (j + 1) % 3], k = b * n + a; if (E.has(k)) E.delete(k); else E.set(a * n + b, [a, b]); }
  const rim = new Set(); for (const [a, b] of E.values()) { rim.add(a); rim.add(b); }
  const rows = Math.max(1, Math.round(depth / p)), at = Array.from({ length: rows + 1 }, () => new Map()); for (const a of rim) { at[0].set(a, a); for (let r = 1; r <= rows; r++) { at[r].set(a, pos.length / 3); pos.push(P[a * 2], P[a * 2 + 1], z - depth * r / rows); side.push(r === rows ? 1 : 2); } }
  const back = new Int32Array(n); for (let i = 0; i < n; i++) if (rim.has(i)) back[i] = at[rows].get(i); else { back[i] = pos.length / 3; pos.push(P[i * 2], P[i * 2 + 1], -z); side.push(1); }
  for (const t of tri) idx.push(t); for (let i = 0; i < tri.length; i += 3) idx.push(back[tri[i]], back[tri[i + 2]], back[tri[i + 1]]);
  const B0 = new Set(at[rows].values()); let s = 0; for (const [a, b] of E.values()) for (let r = 0; r < rows; r++) { const a0 = at[r].get(a), b0 = at[r].get(b), a1 = at[r + 1].get(a), b1 = at[r + 1].get(b); if ((r + s++) & 1) idx.push(a0, a1, b1, a0, b1, b0); else idx.push(a0, a1, b0, b0, a1, b1); }
  return { pos: Float32Array.from(pos), rest: Float32Array.from(pos), idx: Uint32Array.from(idx), side: Uint8Array.from(side), rim: Uint8Array.from(side, (s, i) => +(s === 2 || rim.has(i) || s === 1 && B0.has(i))) };
}
/** Every edge once, with the two corners facing it across its triangles. */
function edges(idx, n) {
  const m = new Map(), e = [], o = []; for (let i = 0; i < idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = idx[i + j], b = idx[i + (j + 1) % 3], c = idx[i + (j + 2) % 3], k = a < b ? a * n + b : b * n + a, q = m.get(k); if (q === undefined) { m.set(k, o.length / 2); e.push(a, b); o.push(c, -1); } else o[q * 2 + 1] = c; }
  return { m, e: Uint32Array.from(e), o: Int32Array.from(o) };
}
function split(B) { // each triangle into four, for the fine wrinkles
  const n = B.pos.length / 3, { m, e } = edges(B.idx, n), k = e.length / 2, grow = a => { const r = new Float32Array((n + k) * 3); r.set(a); for (let i = 0; i < k; i++) for (let j = 0; j < 3; j++) r[(n + i) * 3 + j] = (a[e[i * 2] * 3 + j] + a[e[i * 2 + 1] * 3 + j]) / 2; return r; };
  const side = new Uint8Array(n + k); side.set(B.side); for (let i = 0; i < k; i++) { const a = B.side[e[i * 2]], b = B.side[e[i * 2 + 1]]; side[n + i] = a === b ? a : 2; }
  const rim = new Uint8Array(n + k); rim.set(B.rim); for (let i = 0; i < k; i++) rim[n + i] = B.rim[e[i * 2]] & B.rim[e[i * 2 + 1]];
  const idx = new Uint32Array(B.idx.length * 4), q = (a, b) => n + m.get(a < b ? a * n + b : b * n + a); let w = 0; for (let i = 0; i < B.idx.length; i += 3) { const a = B.idx[i], b = B.idx[i + 1], c = B.idx[i + 2], x = q(a, b), y = q(b, c), z = q(c, a); for (const t of [a, x, z, x, b, y, z, y, c, x, y, z]) idx[w++] = t; }
  return { pos: grow(B.pos), rest: grow(B.rest), idx, side, rim };
}
/** Which way each stroke runs, and where its skin is gathered crosswise: stretches of spare length with a tight waist, never at the ends or the joints. */
function gathers(F, seed = 0) {
  const { d, w, h, c } = F, q = Math.max(1, Math.round(Math.max(w, h) / 200)), W = Math.ceil(w / q), H = Math.ceil(h / q), at = (x, y) => d[Math.min(h - 1, Math.max(0, y * q)) * w + Math.min(w - 1, Math.max(0, x * q))], top = d.reduce((m, v) => v > m ? v : m, 0), r = Math.max(1, Math.round(top * .75 / (c * q)));
  let T = [0, 1, 2].map(() => new Float32Array(W * H)), O = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x, y) > 0) { const gx = at(x + 1, y) - at(x - 1, y), gy = at(x, y - 1) - at(x, y + 1), l = Math.hypot(gx, gy) || 1, i = y * W + x; T[0][i] = (gx * gx - gy * gy) / l / l; T[1][i] = 2 * gx * gy / l / l; O[i] = 1; }
  const blur = a => { for (const [n, m, s, t] of [[H, W, 1, W], [W, H, W, 1]]) { const b = new Float32Array(W * H); for (let j = 0; j < n; j++) { let v = 0; for (let i = -r; i < m; i++) { if (i + r < m) v += a[j * t + (i + r) * s]; if (i - r - 1 >= 0) v -= a[j * t + (i - r - 1) * s]; if (i >= 0) b[j * t + i * s] = v; } } a = b; } return a; };
  const X = blur(blur(T[0])), Y = blur(blur(T[1])), N = blur(blur(O)), u = 1 / Math.max(.02, top);
  return (x, y, o) => { const i = Math.min(H - 1, Math.max(0, Math.round(((h - 1) / 2 - y / c) / q))) * W + Math.min(W - 1, Math.max(0, Math.round((x / c + (w - 1) / 2) / q))), n = N[i] || 1, a = X[i] / n, b = Y[i] / n, k = Math.hypot(a, b), t = Math.atan2(b, a) / 2, s = (v, l, g) => { v = Math.min(1, Math.max(0, (v - l) / (g - l))); return v * v * (3 - 2 * v); };
    o[0] = -Math.sin(t); o[1] = Math.cos(t); o[2] = s(k, .42, .8) * s(vn2(x * u * .55 + 31 + seed, y * u * .55 + 7), .44, .64); return o; };
}
function* pump(B, F, p, steps, iters, o) {
  const { pos: x, rest, idx, side } = B, n = x.length / 3, { e, o: op } = edges(idx, n), ne = e.length / 2, L = new Float32Array(ne), K = new Float32Array(ne), vel = new Float32Array(n * 3), f = new Float32Array(n * 3), prev = new Float32Array(n * 3), R = a => { a *= 3; return [rest[a], rest[a + 1], rest[a + 2]]; };
  const dist = (a, b) => { const p = R(a), q = R(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  for (let i = 0; i < ne; i++) { L[i] = dist(e[i * 2], e[i * 2 + 1]) * o.slack; const a = op[i * 2], b = op[i * 2 + 1]; K[i] = b < 0 ? 0 : dist(a, b) * o.slack; }
  if (o.dir) for (let i = 0, t = [0, 0, 0]; i < ne; i++) { const a = R(e[i * 2]), b = R(e[i * 2 + 1]), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-9; o.dir((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, t); const v = (dx * t[0] + dy * t[1]) ** 2 / l2, k = 1 + o.gather * t[2] * (.62 * v - .15 * (1 - v)); L[i] *= k; K[i] *= k; }
  if (o.dir) { const t = [0, 0, 0]; B.along = new Float32Array(n * 2); B.out = new Float32Array(n * 2); B.hold = new Float32Array(n); for (let i = 0; i < n; i++) if (B.rim[i]) { o.dir(rest[i * 3], rest[i * 3 + 1], t); B.along[i * 2] = t[0]; B.along[i * 2 + 1] = t[1];
    const u = Math.max(2, Math.min(F.w - 3, Math.round(rest[i * 3] / F.c + (F.w - 1) / 2))), v = Math.max(2, Math.min(F.h - 3, Math.round((F.h - 1) / 2 - rest[i * 3 + 1] / F.c))), k = v * F.w + u, gx = F.d[k - 2] - F.d[k + 2], gy = F.d[k + 2 * F.w] - F.d[k - 2 * F.w], l = Math.hypot(gx, gy) || 1, z = rest[i * 3 + 2] * 2 / o.deep, q = o.deep * (.5 * Math.sqrt(Math.max(0, 1 - z * z * .72)) - .36); B.hold[i] = .05 * (1 - .9 * z * z); B.out[i * 2] = gx / l * q; B.out[i * 2 + 1] = gy / l * q; } } // the seam stands out, the skin above and below it curves in: a tube, not a box
  const push = o.push * p, bend = o.bend, { d, w, h, c } = F, X0 = (w - 1) / 2, Y0 = (h - 1) / 2, rad = p * .95, head = new Int32Array(65536), next = new Int32Array(n), out = new Int32Array(n), hash = (a, b, c) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 5 & 65535;
  for (let s = 0; s < steps; s++) {
    f.fill(0); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, g = idx[i + 2] * 3, ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[g] - x[a], vy = x[g + 1] - x[a + 1], vz = x[g + 2] - x[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; f[a] += nx; f[a + 1] += ny; f[a + 2] += nz; f[b] += nx; f[b + 1] += ny; f[b + 2] += nz; f[g] += nx; f[g + 1] += ny; f[g + 2] += nz; }
    const k = push / (p * p * 5.2), damp = s > steps * .7 ? .8 : .93; prev.set(x); for (let i = 0; i < n * 3; i++) x[i] += vel[i] * damp + f[i] * k;
    for (let it = 0; it < iters; it++) {
      if (it) yield;
      for (let q = 0; q < ne; q++) { const i = (it + s) & 1 ? ne - 1 - q : q, a = e[i * 2] * 3, b = e[i * 2 + 1] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, g = (l - L[i]) / l * (l > L[i] ? .5 : .5 * o.press); x[a] += dx * g; x[a + 1] += dy * g; x[a + 2] += dz * g; x[b] -= dx * g; x[b + 1] -= dy * g; x[b + 2] -= dz * g; }
      if (bend) for (let i = 0; i < ne; i++) { if (!K[i]) continue; const a = op[i * 2] * 3, b = op[i * 2 + 1] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (l > K[i]) continue; const g = (l - K[i]) / l * .5 * bend; x[a] += dx * g; x[a + 1] += dy * g; x[a + 2] += dz * g; x[b] -= dx * g; x[b + 1] -= dy * g; x[b + 2] -= dz * g; }
    }
    if (o.dir) for (let i = 0; i < n; i++) if (B.rim[i]) { const a = B.along[i * 2], b = B.along[i * 2 + 1], g = ((rest[i * 3] - x[i * 3]) * a + (rest[i * 3 + 1] - x[i * 3 + 1]) * b) * .2; x[i * 3] += a * g + (rest[i * 3] + B.out[i * 2] - x[i * 3]) * B.hold[i]; x[i * 3 + 1] += b * g + (rest[i * 3 + 1] + B.out[i * 2 + 1] - x[i * 3 + 1]) * B.hold[i]; } // the seam keeps the letter's length, so the spare skin has to fold
    if (s % 3 === 2) { // skin that left its own outline may meet the skin across the gap: keep them apart
      let m = 0; head.fill(-1); for (let i = 0; i < n; i++) { const fx = Math.round(x[i * 3] / c + X0), fy = Math.round(Y0 - x[i * 3 + 1] / c); if (fx < 0 || fy < 0 || fx >= w || fy >= h || d[fy * w + fx] < -p * .1) { const k = hash(Math.floor(x[i * 3] / rad), Math.floor(x[i * 3 + 1] / rad), Math.floor(x[i * 3 + 2] / rad)); out[m] = i; next[m] = head[k]; head[k] = m++; } }
      for (let q = 0; q < m; q++) { const i = out[q], a = i * 3, cx = Math.floor(x[a] / rad), cy = Math.floor(x[a + 1] / rad), cz = Math.floor(x[a + 2] / rad); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let t = -1; t < 2; t++) for (let l = head[hash(cx + u, cy + v, cz + t)]; l >= 0; l = next[l]) { const b = out[l] * 3; if (b <= a) continue; const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], r2 = dx * dx + dy * dy + dz * dz; if (r2 > rad * rad || r2 < 1e-14) continue; const rx = rest[b] - rest[a], ry = rest[b + 1] - rest[a + 1], rz = rest[b + 2] - rest[a + 2]; if (rx * rx + ry * ry + rz * rz < rad * rad * 5) continue; const y = Math.sqrt(r2), g = (y - rad) / y * .5; x[a] += dx * g; x[a + 1] += dy * g; x[a + 2] += dz * g; x[b] -= dx * g; x[b + 1] -= dy * g; x[b + 2] -= dz * g; } }
    }
    for (let i = 0; i < n * 3; i++) vel[i] = x[i] - prev[i];
    yield;
  }
}
/** Taubin smoothing: takes out triangle-sized jitter, keeps volume and folds. */
function relax(x, idx, rounds) {
  const n = x.length / 3, s = new Float32Array(n * 3), k = new Uint16Array(n); for (let r = 0; r < rounds * 2; r++) { s.fill(0); k.fill(0); for (let i = 0; i < idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = idx[i + j], b = idx[i + (j + 1) % 3]; k[a]++; for (let q = 0; q < 3; q++) s[a * 3 + q] += x[b * 3 + q]; } const m = r & 1 ? -.52 : .5; for (let i = 0; i < n; i++) if (k[i]) for (let q = 0; q < 3; q++) x[i * 3 + q] += (s[i * 3 + q] / k[i] - x[i * 3 + q]) * m; }
}
/** g.puffP how hard it is pumped, g.puffW how much spare skin there is to wrinkle. quick = rough preview while dragging. Yields between steps so the page stays alive. */
export function* puffing(F, g, quick) {
  if (g.org) return yield* organic(F, g, quick);
  let area = 0; for (const v of F.d) if (v > 0) area++; area *= F.c * F.c; const depth = Math.max(.02, g.depth), p = Math.max(.012, Math.sqrt((area * 2 + .001) / (quick ? 7000 : g.puffG > 0 ? 26000 : 17000) / .866)); let B = bag(F, p, depth); if (!B) return new THREE.BufferGeometry();
  const n0 = B.pos.length / 3; for (let i = 0; i < n0 * 3; i++) B.pos[i] += (Math.sin(i * 12.9898) * 43758.5453 % 1) * p * .03; // paper-flat skin would never choose where to fold
  const W = g.puffW, o = { slack: 1 + W * .24, push: .006 + g.puffP * .058, bend: .6, press: 1, ...(g.puffG > 0 ? { gather: g.puffG, dir: gathers(F), deep: depth } : {}) };
  yield* pump(B, F, p, quick ? 60 : 100, 3, o); if (!quick) { B = split(B); yield; yield* pump(B, F, p / 2, 54, 4, { ...o, slack: 1 + W * .165, bend: g.puffG > 0 ? .3 : .012 + Math.max(0, .4 - W) * .9, push: .0025 + g.puffP * .0065 }); } relax(B.pos, B.idx, quick ? 1 : g.puffG > 0 ? 5 : 2);
  const n = B.pos.length / 3, info = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const fx = Math.max(0, Math.min(F.w - 1, Math.round(B.rest[i * 3] / F.c + (F.w - 1) / 2))), fy = Math.max(0, Math.min(F.h - 1, Math.round((F.h - 1) / 2 - B.rest[i * 3 + 1] / F.c))); info[i * 2] = B.side[i] === 2 ? 0 : Math.max(0, F.d[fy * F.w + fx]); info[i * 2 + 1] = B.side[i] === 1 ? .5 : 0; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(B.pos, 3)); G.setAttribute('aInfo', new THREE.BufferAttribute(info, 2)); G.setIndex(new THREE.BufferAttribute(B.idx, 1)); G.computeVertexNormals(); G.computeBoundingBox(); G.computeBoundingSphere(); return G;
}
export function buildPuff(F, g, quick) { const j = puffing(F, g, quick); let r; while (!(r = j.next()).done); return r.value; }
/** Fisheye: the middle swells toward the viewer and the ends fall away, as on the front of a ball. */
export function fisheye(G, k, R, z0 = 0) {
  const P = G.attributes.position, N = G.attributes.normal, f = (x, y, z, o) => { const r = (x * x + y * y) / (R * R), s = (1 + k * .3) / (1 + k * .6 * r); o[0] = x * s; o[1] = y * s; o[2] = (z + z0) * s - k * R * .55 * r - z0; return o; }, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], q = [0, 0, 0], e = 1e-3;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i); f(x, y, z, q); f(x + e, y, z, a); f(x, y + e, z, b); f(x, y, z + e, c); for (let j = 0; j < 3; j++) { a[j] -= q[j]; b[j] -= q[j]; c[j] -= q[j]; }
    const m = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0], c[1] * a[2] - c[2] * a[1], c[2] * a[0] - c[0] * a[2], c[0] * a[1] - c[1] * a[0], a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], X = m[0] * nx + m[3] * ny + m[6] * nz, Y = m[1] * nx + m[4] * ny + m[7] * nz, Z = m[2] * nx + m[5] * ny + m[8] * nz, l = Math.hypot(X, Y, Z) || 1; P.setXYZ(i, q[0], q[1], q[2]); N.setXYZ(i, X / l, Y / l, Z / l); }
  P.needsUpdate = N.needsUpdate = true; G.computeBoundingBox(); G.computeBoundingSphere(); return G;
}
