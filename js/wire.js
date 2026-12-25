// Barbed wire: the automatic wrap, the hand-bent path, and how that path rests on or threads through the body.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { frames, tube, rng } from './shape.js';

/* A hand-bent wire is { closed, p: [[x, y, z, m], ...] }.
   m 0: untouched point of the automatic wrap, 3: free point; z is its depth.
   m 1 / -1: rests on the front / back, z is the extra height above the surface. m 2: passes through, z is its depth. */
export const wireR = g => .0075 * g.wireSize;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/** Centre lines of the automatic wrap around a box. */
function autoCurves(box, g) {
  const R = rng(g.wireSeed * 7919 + 13), k = g.wireSize, r = .0075 * k, c = box.getCenter(new THREE.Vector3()), S = box.getSize(new THREE.Vector3()), hx = S.x / 2, hy = S.y / 2, hz = S.z / 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const gap = (g.wireGap - 1) * .12, ax = hx + r * 3 + gap, az = hz + r * 2.6 + gap * .5, sq = (v, p) => Math.sign(v) * Math.abs(v) ** (2 / p), mess = g.wireMess, curves = [];
  // the centre line of each wire
  if (g.wireKind === 'spiral') {
    const turns = g.wireCount * .75 + .5, ay = hy + r * 3 + gap, x0 = hx + r * 10, n = Math.ceil((2 * x0 + turns * 4 * (ay + az)) / (r * 1.3)), ph = R() * 6.28;
    const P = []; for (let i = 0; i <= n; i++) { const u = i / n, t = u * turns * Math.PI * 2 + ph, w = mess * r * 3 * (1 + Math.sin(t * 2.3 + ph)); P.push(V(c.x + (u * 2 - 1) * x0, c.y + sq(Math.cos(t), 3.2) * (ay + w) + g.wireTilt * hy * .3 * (u * 2 - 1), c.z + sq(Math.sin(t), 3.2) * (az + w))); }
    curves.push({ P, closed: false });
  } else {
    const tangle = g.wireKind === 'tangle', n = g.wireCount;
    for (let i = 0; i < n; i++) {
      const yc = c.y + hy * (n === 1 ? 0 : ((i + .5) / n * 2 - 1) * .78) + (R() - .5) * hy * (tangle ? .9 : .25) / Math.sqrt(n), sl = (tangle ? (R() * 2 - 1) * 1.4 : g.wireTilt * (i % 2 ? -1 : 1) * (.6 + .8 * R())) * hy / Math.max(hx, .01), ph = R() * 6.28, m2 = mess * (tangle ? 2 : 1), p = tangle ? 3 : 4;
      const per = 4 * (ax + az) * 1.1, N = Math.ceil(per / (r * 1.3)), P = [];
      for (let j = 0; j < N; j++) { const t = j / N * Math.PI * 2, x = sq(Math.cos(t), p) * ax, w = m2 * r * 2.5 * (1 + Math.sin(5 * t + ph)), z = sq(Math.sin(t), p) * (az + w); P.push(V(c.x + x, yc + sl * x + m2 * hy * .1 * (Math.sin(2 * t + ph) + .5 * Math.sin(3 * t + ph * 2)), c.z + z)); }
      curves.push({ P, closed: true });
    }
  }
  return curves;
}

/** Front and back height of the body on a coarse grid, read from the finished meshes. */
export class Surface {
  constructor(meshes, extra = 0) {
    const b = new THREE.Box3(); for (const m of meshes) b.union(m.geometry.boundingBox.clone().translate(m.position)); const c = this.c = Math.max(.012, Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 420), pad = .3;
    this.x0 = b.min.x - pad; this.y0 = b.min.y - pad; const w = this.w = Math.ceil((b.max.x - b.min.x + 2 * pad) / c) + 1, h = this.h = Math.ceil((b.max.y - b.min.y + 2 * pad) / c) + 1; this.zf = b.max.z + extra; this.zb = b.min.z - extra;
    const hi = this.hi = new Float32Array(w * h).fill(-99), lo = this.lo = new Float32Array(w * h).fill(99);
    for (const m of meshes) { const P = m.geometry.attributes.position.array, o = m.position; for (let i = 0; i < P.length; i += 3) { const k = Math.round((P[i + 1] + o.y - this.y0) / c) * w + Math.round((P[i] + o.x - this.x0) / c), z = P[i + 2] + o.z; if (z + extra > hi[k]) hi[k] = z + extra; if (z - extra < lo[k]) lo[k] = z - extra; } }
  }
  /** Grow the body sideways by the wire radius, so a height read under the centre line clears the whole wire. */
  grow(r) {
    if (this.r === r) return this; this.r = r; const { w, h, c, hi, lo } = this, n = Math.ceil(r / c), H = this.H = hi.slice(), L = this.L = lo.slice();
    for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { if ((!x && !y) || Math.hypot(x, y) > r / c + .3) continue; for (let j = Math.max(0, -y); j < Math.min(h, h - y); j++) for (let i = Math.max(0, -x), a = j * w + i, b = (j + y) * w + i + x, e = Math.min(w, w - x); i < e; i++, a++, b++) { if (hi[b] > H[a]) H[a] = hi[b]; if (lo[b] < L[a]) L[a] = lo[b]; } }
    return this;
  }
  solid(x, y) { const i = Math.round((x - this.x0) / this.c), j = Math.round((y - this.y0) / this.c); return i >= 0 && j >= 0 && i < this.w && j < this.h && this.hi[j * this.w + i] > -90; }
  /** Depth of a wire centre resting on side s, or null over a gap. */
  z(x, y, s) {
    const fx = (x - this.x0) / this.c, fy = (y - this.y0) / this.c, i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= this.w - 1 || j >= this.h - 1) return null; const A = s > 0 ? this.H : this.L; let t = 0, k = 0;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const v = A[(j + b) * this.w + i + a]; if (Math.abs(v) > 90) continue; const q = (a ? fx - i : 1 - fx + i) * (b ? fy - j : 1 - fy + j) + 1e-6; t += v * q; k += q; }
    return k ? t / k + s * this.r : null;
  }
  /** Where a point resting on side s sits; over a gap it sinks part of the way in. */
  rest(x, y, s) { return this.z(x, y, s) ?? (s > 0 ? this.zf : this.zb) * .3 + s * this.r; }
  /** Left and right edge of the grown body near a height. */
  extent(y) {
    const { w, h, c, H } = this, j = Math.round((y - this.y0) / c); for (let k = 0; k < h; k++) for (const r of [j - k, j + k]) { if (r < 0 || r >= h) continue; let a = 0, b = w - 1; while (a < w && H[r * w + a] < -90) a++; if (a === w) continue; while (H[r * w + b] < -90) b--; return [this.x0 + (a - 1) * c, this.x0 + (b + 1) * c]; }
    return null;
  }
  /** Nearest opening the wire can pass, preferring one wide enough. */
  gap(x, y, R) {
    const { c, w, h } = this, n = Math.ceil(R / c), ci = Math.round((x - this.x0) / c), cj = Math.round((y - this.y0) / c); let best = null, bs = 1e9;
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const d = Math.hypot(a, b) * c; if (d > R) continue; const i = ci + a, j = cj + b, k = j * w + i, out = i < 0 || j < 0 || i >= w || j >= h; if (!out && this.hi[k] > -90) continue; const s = d + (out || this.H[k] < -90 ? 0 : .12); if (s < bs) { bs = s; best = [a, b]; } }
    return best && (best[0] || best[1] ? [this.x0 + (ci + best[0]) * c, this.y0 + (cj + best[1]) * c] : [x, y]);
  }
}

const near0 = (S, z) => Math.abs(z) < Math.max(S.zf, -S.zb) * .5;
/** 1 in front, -1 behind, 0 while passing through or turning around an edge. */
export const sideOf = (S, q) => q[3] === 2 ? 0 : Math.abs(q[3]) === 1 ? q[3] : near0(S, q[2]) ? 0 : Math.sign(q[2]);
const spline = (p, closed) => new THREE.CatmullRomCurve3(p, closed, 'centripetal');

/** Turn control points into a smooth centre line that stays outside the body except where it is told to pass through. */
export function resolveWire(path, S, r) {
  const closed = path.closed, p = path.p, n = p.length, ctrl = p.map(([x, y, z, m]) => V3(x, y, Math.abs(m) === 1 ? S.rest(x, y, m) + m * z : z));
  // a point in front next to one behind: the wire takes the closest opening between them
  const K = []; for (let i = 0; i < n; i++) { K.push({ v: ctrl[i], s: sideOf(S, p[i]), m: p[i][3] % 3, i, u: 0 }); const j = (i + 1) % n; if (!closed && j === 0) break; const a = sideOf(S, p[i]), b = sideOf(S, p[j]); if (a * b < 0 && (p[i][3] % 3 || p[j][3] % 3)) { const x = (ctrl[i].x + ctrl[j].x) / 2, y = (ctrl[i].y + ctrl[j].y) / 2, q = S.gap(x, y, .35) || [x, y]; K.push({ v: V3(q[0], q[1], 0), s: 0, m: 2, i, u: .5 }); } }
  const N = K.length, segs = closed ? N : N - 1, C = spline(K.map(k => k.v), closed), side = []; let prev = 0;
  for (let q = 0; q < segs * 2; q++) { const i = q % segs, a = K[i], b = K[(i + 1) % N]; prev = side[i] = a.s || b.s || (a.m === 2 && b.m === 2 ? -prev : 0); }
  let P = [], I = [], hold = []; const holes = K.filter(k => k.m === 2).map(k => k.v), ds = r * 1.3;
  for (let i = 0; i < segs; i++) {
    const a = K[i], b = K[(i + 1) % N], c = Math.min(4000, Math.max(4, Math.ceil(a.v.distanceTo(b.v) * 1.15 / ds))), hit = a.m || b.m ? side[i] : 0, u1 = b.i === a.i ? b.u : 1;
    for (let k = 0; k < c + (!closed && i === segs - 1 ? 1 : 0); k++) { const u = k / c; P.push(C.getPoint(Math.min(1, (i + u) / segs))); I.push(a.i + a.u + (u1 - a.u) * u); hold.push(hit); }
  }
  const L = P.length;
  if (hold.some(Boolean)) {
    const free = P.map(v => holes.some(q => Math.hypot(v.x - q.x, v.y - q.y) < r * 4)), T = P.map(v => v.clone());
    const push = () => { for (let i = 0; i < L; i++) { const s = hold[i]; if (!s || free[i]) continue; const z = S.z(P[i].x, P[i].y, s); if (z != null && s * P[i].z < s * z) P[i].z = z; } };
    const relax = () => { for (let i = 0; i < L; i++) { const a = i ? i - 1 : closed ? L - 1 : -1, b = i < L - 1 ? i + 1 : closed ? 0 : -1; T[i].copy(P[i]); if (hold[i] && a >= 0 && b >= 0) T[i].multiplyScalar(.5).addScaledVector(P[a], .25).addScaledVector(P[b], .25); } for (let i = 0; i < L; i++) P[i].copy(T[i]); };
    for (let k = 0; k < 14; k++) { push(); relax(); } push(); relax(); relax();
  }
  // even spacing again: pushing out of the body stretches some steps
  const Q = closed ? [...P, P[0]] : P, J = closed ? [...I, n] : I, D = [0]; for (let i = 1; i < Q.length; i++) D.push(D[i - 1] + Q[i].distanceTo(Q[i - 1])); const len = D.at(-1), M = Math.max(8, Math.min(9000, Math.round(len / ds))), O = [], at = []; let k = 0;
  for (let i = 0; i < (closed ? M : M + 1); i++) { const s = i / M * len; while (k < Q.length - 2 && D[k + 1] < s) k++; const f = Math.min(1, (s - D[k]) / Math.max(1e-9, D[k + 1] - D[k])); O.push(Q[k].clone().lerp(Q[k + 1], f)); at.push(J[k] + (J[k + 1] - J[k]) * f); }
  return { P: O, at, closed, ctrl };
}

/** Control points that reproduce the automatic wrap, ready to be dragged. */
export function wirePaths(box, g) {
  if (g.wirePath) return g.wirePath;
  return autoCurves(box, g).map(({ P, closed }) => {
    const n = P.length, L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1])); const len = L[n - 1] + (closed ? P[0].distanceTo(P[n - 1]) : 0), at = s => { let a = 0, b = n - 1; while (a < b) { const m = (a + b) >> 1; L[m] < s ? a = m + 1 : b = m; } return a; };
    const N = Math.max(10, Math.min(60, Math.round(len / .42))), I = [...new Set(Array.from({ length: closed ? N : N + 1 }, (_, i) => at(i / N * len)))], top = Math.round(I.length * 1.8), t = V3(0, 0, 0);
    while (I.length < top) { const C = spline(I.map(i => P[i]), closed), m = closed ? I.length : I.length - 1; let w = .016, wi = -1; for (let q = 0; q < m; q++) { const a = I[q], b = q + 1 < I.length ? I[q + 1] : n; if (b - a < 4) continue; const E = b === n ? len : L[b]; for (let j = 1; j < 8; j++) { const e = Math.round(a + (b - a) * j / 8); C.getPoint((q + (L[e] - L[a]) / Math.max(1e-6, E - L[a])) / m, t); const d = t.distanceTo(P[e]); if (d > w && e > a && e < b) { w = d; wi = e; } } } if (wi < 0) break; I.push(wi); I.sort((a, b) => a - b); }
    return { closed, p: I.map(i => [...P[i].toArray().map(v => +v.toFixed(3)), 0]) };
  });
}

/** Two twisted strands with a coiled barb and four points every so often. */
export function buildWire(box, g, S) {
  const k = g.wireSize, r = wireR(g), V = V3, curves = g.wirePath ? g.wirePath.map(p => resolveWire(p, S.grow(r * 2.4), r)) : autoCurves(box, g);
  const parts = [], a = r * 1.02, pitch = r * 15, D = .19 * g.wireBarb * Math.max(.6, k ** .5), d = new THREE.Vector3(), q = new THREE.Vector3();
  for (const [ci, { P, closed }] of curves.entries()) {
    const R = rng(g.wireSeed * 7919 + 131 * ci + 57);
    const { T, N, B } = frames(P, closed), n = P.length, L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1])); const len = L[n - 1];
    for (const j of [0, 1]) { const Q = P.map((p, i) => { const f = L[i] / pitch * Math.PI * 2 + j * Math.PI; return p.clone().addScaledVector(N[i], Math.cos(f) * a).addScaledVector(B[i], Math.sin(f) * a); }); parts.push(tube(Q, i => closed ? r : r * Math.min(1, .35 + Math.min(i, n - 1 - i) * .3), closed)); }
    // barbs
    let i = 0; for (let s = closed ? D / 2 : D * .8; s < len - (closed ? D / 2 : D * .8); s += D * (.9 + .2 * R())) {
      while (i < n - 2 && L[i + 1] < s) i++; const p = P[i], t = T[i], nn = N[i], bb = B[i], rc = r * 2.15, Lc = r * 5.5, w0 = R() * 6.28;
      const C = []; for (let e = 0; e <= 36; e++) { const u = e / 36, f = w0 + u * Math.PI * 2 * 2.6; C.push(p.clone().addScaledVector(t, (u - .5) * Lc).addScaledVector(nn, Math.cos(f) * rc).addScaledVector(bb, Math.sin(f) * rc)); }
      parts.push(tube(C, e => r * .78 * Math.min(1, .3 + Math.min(e, 36 - e) * .25), false, 7));
      const al = R() * 6.28; for (const [da, sd] of [[0, 1], [0, -1], [Math.PI / 2 + (R() - .5) * .5, 1], [Math.PI / 2 + (R() - .5) * .5, -1]]) {
        d.copy(nn).multiplyScalar(Math.cos(al + da) * sd).addScaledVector(bb, Math.sin(al + da) * sd); const Ls = .055 * k * (.8 + .4 * R()), tilt = (R() - .5) * .7, o = (da ? 1 : -1) * Lc * .25, Sp = [];
        for (let e = 0; e <= 6; e++) { const u = e / 6; Sp.push(p.clone().addScaledVector(t, o + tilt * Ls * u).addScaledVector(d, rc * .6 + Ls * u)); }
        parts.push(tube(Sp, e => r * (.82 * (1 - (e / 6) ** 1.4) + .03), false, 6));
      }
    }
  }
  const G = mergeGeometries(parts); parts.forEach(p => p.dispose()); const info = new Float32Array(G.attributes.position.count * 2); for (let i = 0; i < info.length; i += 2) info[i] = 9; G.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2)); G.computeBoundingBox(); G.computeBoundingSphere(); G.userData.fitBox = box.clone(); G.userData.curves = curves; return G;
}
