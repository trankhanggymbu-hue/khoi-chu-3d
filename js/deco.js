// Things around the letters: liquid metal behind them, bead chains and spikes, flying shards, and letters that glow on their own.
import { tag, code } from './fly.js';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const DECO = {
  own: false, hide: false, seed: 1,
  metal: { on: false, amount: 1, size: .85, drip: 1 }, beads: { on: false, amount: 1, size: 1, spikes: 1, len: 1 },
  glow: { on: false, pick: [], color: '#ffffff', power: 1.8 }, shards: { on: false, count: 34, size: 1, spread: 1, dust: 260 },
  screws: { on: false, amount: 1, size: 1 }, web: { on: false, amount: 1, size: 1, thick: 1, spiders: 5, body: 1 }, tint: { on: false, pick: [], color: '#ff2f45' }, drip: { on: false, amount: 1, len: 1, size: 1 },
  goo: { on: false, amount: 1, size: 1, lobes: 1, long: 1, thick: 1, color: '#a8ada0', tint: .5, haze: .55, specks: .5, bend: 1 },
  core: { on: false, kind: 'board', rams: 1, hoses: 1, armor: .15, wear: 1, steel: '#d6dae0', frame: '#3a3e45', paint: '#d8481a', trace: 0, traceColor: '#ff3a14', traceColor2: '#ffb03a', traceGlow: 1, pulse: .6, amount: 1, size: 1, wires: 1, leds: 1, wall: 1, bright: 1, hot: .5, gold: .5, glow: 1, star: 1, blink: .5, board: '#1c5c3c', led1: '#ff2350', led2: '#ff8a1e', led3: '#3dff9a', led4: '#1a86ff', wire1: '#8c1026', wire2: '#7a2c10', wire3: '#125a50', wire4: '#34204e', print: 1, ink: '#ffffff', words: 'NL-01, INPUT 3.7V, DRIVE/VOLT 3.7, LOOP, ENDPOINT/REV 1.0, LINK PAIRING, SURGE, NODE 07' },
  vine: { on: false, amount: 1, size: 1, thorns: 1, long: 1, loop: 1, splash: 1, drip: 1, film: .8, crust: .5, stem: 0 },
  slime: { on: false, amount: 1, reach: 1, thick: 1, web: 1, bub: 1, shine: 1, tint: .5, color: '#dff5ea' },
};
export const rng = s => { let a = (s * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** Characters that can be lit, in reading order. */
export const glyphs = t => [...(t || '').normalize('NFC')].filter(c => c.trim());

/** Where the letters are: one patch per line, or per word when the words are bent onto a shape. */
export function patches(F, box, S, rows) {
  const at = (x, y) => { const u = Math.round(x / F.c + (F.w - 1) / 2), v = Math.round((F.h - 1) / 2 - y / F.c); return u < 0 || v < 0 || u >= F.w || v >= F.h ? -9 : F.d[v * F.w + u]; };
  const z0 = box.min.z, z1 = box.max.z, H = box.max.y - box.min.y;
  if (S) return { at, h: H, tiny: S.run.spiral, list: S.put.filter(p => !p.back && !p.turn).map(p => ({ x0: p.m - p.w / 2, x1: p.m + p.w / 2, y0: box.min.y, y1: box.max.y, z0, z1, ext: S.gap * .62, map: (x, y, z) => { const o = [0, 0, 0]; S.map(p, x, y, z, o); return o; } })) };
  const list = [], h = H / rows; for (let i = 0; i < rows; i++) { const y1 = box.max.y - i * h, y0 = y1 - h; let a = 1e9, b = -1e9; for (let x = box.min.x; x <= box.max.x; x += H / 90) for (let y = y0 + h * .15; y < y1; y += h * .12) if (at(x, y) > 0) { a = Math.min(a, x); b = Math.max(b, x); } if (b > a) list.push({ x0: a, x1: b, y0, y1, z0, z1, ext: 0, map: (x, y, z) => [x, y, z] }); }
  return { at, h, list };
}
/** A random spot well inside the ink of a patch. */
function spot(P, p, r, lo = 0, hi = 1) { for (let i = 0; i < 60; i++) { const x = mix(p.x0, p.x1, r()), y = mix(p.y0, p.y1, mix(lo, hi, r())); if (P.at(x, y) > P.h * .015) return [x, y]; } return [mix(p.x0, p.x1, r()), mix(p.y0, p.y1, mix(lo, hi, r()))]; }

/* ---------- liquid metal ---------- */
/** Every rope, web and drop is a line of [x, y, z, radius]; they melt together where they meet. */
export function metalLines(P, d) {
  const r = rng(d.seed * 7 + 3), m = d.metal, L = [], h = P.h, k = m.size, few = P.tiny ? .35 : P.list.length > 14 ? .55 : 1;
  for (const p of P.list) {
    const zb = p.z0 + (p.z1 - p.z0) * .3 - h * .03 * k, W = p.x1 - p.x0 + p.ext * 2, a = p.x0 - p.ext, n = Math.max(10, Math.round(W / h * 26)), at = (x, y, z, R) => p.map(x, y, Math.min(z, p.z1 - R * 1.2 - h * .11)), ropes = m.amount > .6 && !P.tiny ? 3 : P.tiny ? 1 : 2, low = [];
    for (let q = 0; q < ropes; q++) {
      const lv = mix(p.y0, p.y1, ropes === 3 ? [.2, .5, .8][q] : ropes === 1 ? .35 : [.28, .7][q]), f1 = 2 + r() * 2.4, f2 = 5 + r() * 4, s1 = r() * TAU, s2 = r() * TAU, pts = [];
      for (let i = 0; i <= n; i++) { const t = i / n, x = a + W * t, e = Math.min(1, Math.min(t, 1 - t) * W / h * 2.5), X = x / h, y = lv + e * h * (.17 * Math.sin(X * f1 + s1) + .06 * Math.sin(X * f2 + s2)), R = h * k * (.055 + .062 * (.5 + .5 * Math.sin(X * f2 * .8 + s1)) ** 2 + .018 * Math.sin(X * f1 * 2 + s2)); pts.push([...at(x, y, zb + h * .05 * Math.sin(X * f2 + s2) * e, R), Math.max(h * .022, R)]); if (q === 0) low.push(pts.at(-1)); }
      L.push(pts);
    }
    const blobs = Math.round(W / h * 5 * m.amount * few); // pools that creep out from behind the strokes
    for (let i = 0; i < blobs; i++) { const [x, y] = spot(P, p, r), an = r() * TAU, l = h * (.1 + .22 * r()), R = h * k * (.045 + .085 * r()), pts = []; for (let j = 0; j <= 5; j++) { const t = j / 5; pts.push([...at(x + Math.cos(an + t * 1.2) * l * t, y + Math.sin(an + t * 1.2) * l * t, zb - h * .03 * t, R), R * (1 - .72 * t)]); } L.push(pts); }
    const hooks = Math.round(W / h * 2.8 * m.amount * few); // tongues licking upwards and out
    for (let i = 0; i < hooks; i++) { const x = a + W * r(), up = r() < .6 ? 1 : -1, y = up > 0 ? mix(p.y0, p.y1, .72 + .2 * r()) : mix(p.y0, p.y1, .3 * r()), l = h * (.24 + .38 * r()), cu = (r() - .5) * 2.6, pts = []; let X = x, Y = y, an = up * Math.PI / 2 + (r() - .5) * .9; for (let j = 0; j <= 9; j++) { const t = j / 9; pts.push([...at(X, Y, zb + h * .06 * Math.sin(t * 3), h * k * .1), h * k * (.085 * (1 - t) ** 1.4 + .014 + (j === 9 ? .012 : 0))]); X += Math.cos(an) * l / 9; Y += Math.sin(an) * l / 9; an += cu / 9; } L.push(pts); }
    const drops = Math.round(W / h * 2.6 * m.drip * few); // drops always hang straight down, whatever the shape does
    for (let i = 0; i < drops; i++) { const b = low[Math.floor(r() * low.length)], l = h * (.22 + .75 * r() ** 1.6) * Math.min(1.6, .6 + .4 * m.drip), R = h * k * (.03 + .03 * r()), pts = [], wob = r() * TAU; for (let j = 0; j <= 12; j++) { const t = j / 12; pts.push([b[0] + h * .012 * Math.sin(t * 4 + wob), b[1] - l * t, b[2], R * (1.5 * (1 - t) ** 5 + .42 + .2 * Math.sin(t * 9 + wob) * t * (1 - t) + 1.15 * Math.max(0, (t - .72) / .28) ** 1.5)]); } L.push(pts); if (r() < .3) { const y = b[1] - l - h * (.09 + .12 * r()); L.push([[b[0], y + R * .5, b[2], R * .75], [b[0], y, b[2], R * 1.15]]); } }
  }
  return L;
}
/** Melt lines into one smooth skin (surface nets over a soft minimum of distances). */
export function melt(L, h, cells, body) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const l of L) for (const p of l) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], p[j] - p[3]); hi[j] = Math.max(hi[j], p[j] + p[3]); }
  if (lo[0] > hi[0]) return null; const pad = h * .12, c = Math.max(h * .017, Math.cbrt((hi[0] - lo[0] + pad * 2) * (hi[1] - lo[1] + pad * 2) * (hi[2] - lo[2] + pad * 2) / cells)), K = Math.max(h * .02, c * .8), rad = K * 4.2, O = lo.map(v => v - rad - c * 2), N = lo.map((v, j) => Math.ceil((hi[j] - v + rad * 2) / c) + 5), [nx, ny, nz] = N, V = new Float32Array(nx * ny * nz), sy = nx, sz = nx * ny;
  for (const l of L) {
    const a = [1e9, 1e9, 1e9], b = [-1, -1, -1]; for (const p of l) for (let j = 0; j < 3; j++) { a[j] = Math.min(a[j], Math.floor((p[j] - p[3] - rad - O[j]) / c)); b[j] = Math.max(b[j], Math.ceil((p[j] + p[3] + rad - O[j]) / c)); }
    for (let j = 0; j < 3; j++) { a[j] = Math.max(0, a[j]); b[j] = Math.min(N[j] - 1, b[j]); } const w = b[0] - a[0] + 1, u = b[1] - a[1] + 1, T = new Float32Array(w * u * (b[2] - a[2] + 1)).fill(9);
    for (let s = 0; s < l.length - 1; s++) { // nearest point of the whole line, so joints do not swell
      const p = l[s], q = l[s + 1], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], len = dx * dx + dy * dy + dz * dz || 1e-9, R = Math.max(p[3], q[3]) + rad, g = j => [Math.max(a[j], Math.floor((Math.min(p[j], q[j]) - R - O[j]) / c)), Math.min(b[j], Math.ceil((Math.max(p[j], q[j]) + R - O[j]) / c))], [x0, x1] = g(0), [y0, y1] = g(1), [z0, z1] = g(2);
      for (let z = z0; z <= z1; z++) { const Z = O[2] + z * c - p[2]; for (let y = y0; y <= y1; y++) { const Y = O[1] + y * c - p[1]; let i = ((z - a[2]) * u + y - a[1]) * w + x0 - a[0]; for (let x = x0; x <= x1; x++, i++) { const X = O[0] + x * c - p[0], t = Math.max(0, Math.min(1, (X * dx + Y * dy + Z * dz) / len)), ex = X - dx * t, ey = Y - dy * t, ez = Z - dz * t, D = Math.sqrt(ex * ex + ey * ey + ez * ez) - p[3] - (q[3] - p[3]) * t; if (D < T[i]) T[i] = D; } } }
    }
    let i = 0; for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) { let g = z * sz + y * sy + a[0]; for (let x = 0; x < w; x++, i++, g++) if (T[i] < rad) V[g] += Math.exp(-T[i] / K); }
  }
  for (let i = 0; i < V.length; i++) V[i] = V[i] > .012 ? -K * Math.log(V[i]) : K * 4.43;
  if (body) { // near a letter the metal spreads a little, so it leaves the wall in a curve instead of a cut
    const A = h * .045, r = h * .11, mx = (nx >> 1) + 2, my = (ny >> 1) + 2, D = new Float32Array(mx * my * ((nz >> 1) + 2)).fill(NaN), p = new THREE.Vector3(), w = new THREE.Vector3();
    const dl = (x, y, z) => { const i = (z * my + y) * mx + x; if (D[i] !== D[i]) D[i] = Math.min(r, body.at(p.set(O[0] + x * 2 * c, O[1] + y * 2 * c, O[2] + z * 2 * c), r, w)); return D[i]; };
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { if (V[i] > A + c * 2.5 || V[i] < -A - c * 3) continue; const X = x >> 1, Y = y >> 1, Z = z >> 1, u = (x & 1) / 2, v = (y & 1) / 2, s = (z & 1) / 2, q = (a, b) => u ? (dl(X, a, b) + dl(X + 1, a, b)) / 2 : dl(X, a, b), e = b => v ? (q(Y, b) + q(Y + 1, b)) / 2 : q(Y, b), d = s ? (e(Z) + e(Z + 1)) / 2 : e(Z); if (d < r) V[i] -= A * (1 - Math.max(0, d) / r) ** 2; }
  }
  const id = new Int32Array(V.length).fill(-1), pos = [], idx = [], co = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1], ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0, i = z * sz + y * sy; x < nx - 1; x++, i++) {
    let m = 0; for (let j = 0; j < 8; j++) if (V[i + co[j]] < 0) m |= 1 << j; if (!m || m === 255) continue; let X = 0, Y = 0, Z = 0, n = 0;
    for (const [p, q] of ed) { if ((m >> p & 1) === (m >> q & 1)) continue; const A = V[i + co[p]], t = A / (A - V[i + co[q]]); X += (p & 1) + t * ((q & 1) - (p & 1)); Y += (p >> 1 & 1) + t * ((q >> 1 & 1) - (p >> 1 & 1)); Z += (p >> 2) + t * ((q >> 2) - (p >> 2)); n++; }
    id[i] = pos.length / 3; pos.push(O[0] + (x + X / n) * c, O[1] + (y + Y / n) * c, O[2] + (z + Z / n) * c);
  }
  const quad = (a, b, d, e, f) => f ? idx.push(a, b, d, a, d, e) : idx.push(a, d, b, a, e, d);
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1, i = z * sz + y * sy + 1; x < nx - 1; x++, i++) {
    const s = V[i] < 0; if (s !== V[i + 1] < 0) quad(id[i - sy - sz], id[i - sz], id[i], id[i - sy], s); if (s !== V[i + sy] < 0) quad(id[i - 1 - sz], id[i - 1], id[i], id[i - sz], s); if (s !== V[i + sz] < 0) quad(id[i - 1 - sy], id[i - sy], id[i], id[i - 1], s);
  }
  if (!idx.length) return null;
  { const n = pos.length / 3, s = new Float32Array(n * 3), m = new Float32Array(n); for (const k of [.5, -.52, .5, -.52]) { s.fill(0); m.fill(0); for (let i = 0; i < idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = idx[i + j], b = idx[i + (j + 1) % 3]; for (let q = 0; q < 3; q++) { s[a * 3 + q] += pos[b * 3 + q]; s[b * 3 + q] += pos[a * 3 + q]; } m[a]++; m[b]++; } for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) pos[i * 3 + q] += (s[i * 3 + q] / m[i] - pos[i * 3 + q]) * k; } } // irons out the grid without shrinking
  const nor = new Float32Array(pos.length), g3 = (X, Y, Z) => { const x = Math.floor(X), y = Math.floor(Y), z = Math.floor(Z), u = X - x, v = Y - y, w = Z - z, i = z * sz + y * sy + x; return mix(mix(mix(V[i], V[i + 1], u), mix(V[i + sy], V[i + sy + 1], u), v), mix(mix(V[i + sz], V[i + sz + 1], u), mix(V[i + sz + sy], V[i + sz + sy + 1], u), v), w); };
  for (let i = 0; i < pos.length; i += 3) { const X = clamp((pos[i] - O[0]) / c, 1, nx - 3), Y = clamp((pos[i + 1] - O[1]) / c, 1, ny - 3), Z = clamp((pos[i + 2] - O[2]) / c, 1, nz - 3), a = g3(X + .9, Y, Z) - g3(X - .9, Y, Z), b = g3(X, Y + .9, Z) - g3(X, Y - .9, Z), d = g3(X, Y, Z + .9) - g3(X, Y, Z - .9), l = Math.hypot(a, b, d) || 1; nor[i] = a / l; nor[i + 1] = b / l; nor[i + 2] = d / l; }
  return solid(new Float32Array(pos), nor, new Uint32Array(idx));
}
export function solid(pos, nor, idx) {
  const G = new THREE.BufferGeometry(), n = pos.length / 3, inf = new Float32Array(n * 2); for (let i = 0; i < n; i++) inf[i * 2] = .2; G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('aInfo', new THREE.BufferAttribute(inf, 2)); G.setIndex(new THREE.BufferAttribute(idx, 1)); G.computeBoundingBox(); G.computeBoundingSphere(); return G;
}
/** Many small solids in one mesh. */
export class Pile {
  constructor() { this.p = []; this.n = []; this.i = []; }
  add(P, N, I, f, g = f) { const b = this.p.length / 3; for (let k = 0; k < P.length; k += 3) { f(P[k], P[k + 1], P[k + 2], this.p, 1); g(N[k], N[k + 1], N[k + 2], this.n, 0); } for (const j of I) this.i.push(b + j); }
  mesh() { return this.i.length ? solid(new Float32Array(this.p), new Float32Array(this.n), new Uint32Array(this.i)) : null; }
}

/* ---------- resting on the letters ---------- */
/** A quick way to ask how far a point is from the letters. */
export function bodyTree(meshes) {
  const L = meshes.filter(m => m?.visible && m.geometry.index.count > 3); if (!L.length) return null; const n = L.reduce((a, m) => a + m.geometry.index.count, 0), I = new Uint32Array(n); let o = 0; for (const m of L) { I.set(m.geometry.index.array, o); o += m.geometry.index.count; } // parts cut from one solid share its corners
  const pa = L[0].geometry.attributes.position; let PA = pa; if (L.some(m => m.geometry.attributes.position.count !== pa.count)) { const q = new Float32Array(L.reduce((a, m) => a + m.geometry.attributes.position.array.length, 0)); let b = 0, k = 0; for (const m of L) { const c = m.geometry.index.count; for (let i = 0; i < c; i++) I[k + i] += b / 3; q.set(m.geometry.attributes.position.array, b); b += m.geometry.attributes.position.array.length; k += c; } PA = new THREE.BufferAttribute(q, 3); }
  const G = new THREE.BufferGeometry(), ry = new THREE.Ray(); G.setAttribute('position', PA); G.setIndex(new THREE.BufferAttribute(I, 1)); const T = new MeshBVH(G, { maxLeafTris: 8 }), P = G.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = {};
  return { near(p, max) { const h = T.closestPointToPoint(p, hit, 0, max); return h ? h.point.clone() : null; }, ray(o, d, far) { ry.origin.copy(o); ry.direction.copy(d); const h = T.raycastFirst(ry, THREE.DoubleSide, 0, far); if (!h) return null; const f = h.faceIndex * 3; a.fromBufferAttribute(P, I[f]); b.fromBufferAttribute(P, I[f + 1]).sub(a); c.fromBufferAttribute(P, I[f + 2]).sub(a); return { point: h.point.clone(), distance: h.distance, normal: new THREE.Vector3().crossVectors(b, c).normalize() }; }, at(p, max, N) { const h = T.closestPointToPoint(p, hit, 0, max); if (!h) return 1e9; const f = h.faceIndex * 3; a.fromBufferAttribute(P, I[f]); b.fromBufferAttribute(P, I[f + 1]).sub(a); c.fromBufferAttribute(P, I[f + 2]).sub(a); N.crossVectors(b, c).normalize(); const s = (p.x - h.point.x) * N.x + (p.y - h.point.y) * N.y + (p.z - h.point.z) * N.z; return s < 0 ? -h.distance : h.distance; } };
}
/** Let whatever grows out of a letter widen into a foot where it meets it, the way liquid clings to a wall. */
export function seat(G, body, r) {
  if (!G || !body) return G; const P = G.attributes.position, N = G.attributes.normal, p = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3(), out = new Float32Array(P.array); let hit = false;
  for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); const d = body.at(p, r, w); if (d > r) continue; n.fromBufferAttribute(N, i); const f = n.dot(w), g = Math.max(0, 1 - f * f * 2); if (!g) continue; n.addScaledVector(w, -f); const k = .5 * g * g * r * (1 - Math.max(0, d) / r) ** 2; out[i * 3] += n.x * k; out[i * 3 + 1] += n.y * k; out[i * 3 + 2] += n.z * k; hit = true; }
  if (hit) { P.array.set(out); P.needsUpdate = true; G.computeVertexNormals(); G.computeBoundingBox(); G.computeBoundingSphere(); } return G;
}
/** The rim of the ink above (s = 1) or below (s = -1) a spot, so things take root in a letter and not in a gap. */
export function rim(P, p, r, s) {
  for (let i = 0; i < 50; i++) { const x = mix(p.x0, p.x1, r()), e = s > 0 ? p.y1 : p.y0; for (let k = 0; k < 14; k++) { const y = e - s * (p.y1 - p.y0) * k * .03; if (P.at(x, y) > P.h * .012) return [x, y]; } }
  const q = spot(P, p, r); return q;
}

/* ---------- beads and spikes ---------- */
const BALLS = {}; function ball(k) { return BALLS[k] ||= (() => { const G = new THREE.SphereGeometry(1, k * 2, k); return { p: G.attributes.position.array, n: G.attributes.normal.array, i: G.index.array }; })(); }
export function beadMesh(P, d, body) {
  const r = rng(d.seed * 13 + 5), b = d.beads, h = P.h, O = new Pile(), Q = new Pile(), all = [], few = Math.min(P.tiny ? .4 : 1, 9 / P.list.length), fine = P.tiny ? 5 : P.list.length > 14 ? 7 : 14;
  const bead = (c, s) => { all.push([c[0], c[1], c[2], s]); const B = ball(s < h * .02 ? Math.max(4, fine - 3) : fine); O.add(B.p, B.n, B.i, (x, y, z, o, t) => t ? o.push(c[0] + x * s, c[1] + y * s, c[2] + z * s) : o.push(x, y, z)); };
  for (const p of P.list) {
    const W = p.x1 - p.x0, zb = p.z0 + (p.z1 - p.z0) * .25, side = () => r() < .55 ? 1 : -1;
    for (let q = Math.round(W / h * 1.5 * b.amount * few + r() * .6); q > 0; q--) { // a string that swings out from behind a letter and comes back
      const s = side(), [x0, y0] = rim(P, p, r, s); let x1 = x0, y1 = y0; for (let k = 0; k < 12; k++) { const q = rim(P, p, r, s), g = Math.abs(q[0] - x0) / h; if (g > .3 && g < 1) { [x1, y1] = q; break; } } if (x1 === x0) x1 += h * .4 * (r() < .5 ? -1 : 1);
      const out = h * (.22 + .34 * r()) * b.len, sk = .55 + r() * 1.3, zz = h * (r() - .6) * .25, C = t => p.map(mix(x0, x1, t) + h * .06 * Math.sin(t * 7 + x0 * 9), mix(y0, y1, t) + s * out * Math.sin(Math.PI * t ** sk), zb + zz * Math.sin(Math.PI * t));
      const size = t => h * b.size * (.013 + .03 * Math.sin(Math.PI * t ** sk) ** 2); let t = 0, A = C(0), sz = size(0); bead(A, sz);
      for (let n = 0; n < 80; n++) { let lo = t, hi = Math.min(1, t + .5); const gap = u => { const B = C(u); return Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) - sz - size(u); }; while (hi < 1 && gap(hi) < 0) hi = Math.min(1, hi + .1); let u = lo; while (u < hi && gap(u) < 0) u += .004; if (u >= 1) break; t = u; A = C(t); sz = size(t); bead(A, sz); } // each bead just touches the last
    }
    for (let q = Math.round(W / h * 3.4 * b.amount * few); q > 0; q--) { // a cluster that grew bead by bead, big ones first, none inside another
      const s = side(), [x, y] = rim(P, p, r, s), n = 9 + Math.floor(r() * 14), L = [], c0 = p.map(x, y + s * h * .02, zb), r0 = h * b.size * (.045 + .02 * r()); L.push([...c0, r0]);
      const up = p.map(x, y + s * h * .12, zb), U = new THREE.Vector3(up[0] - c0[0], up[1] - c0[1], up[2] - c0[2]).normalize(), D = new THREE.Vector3();
      for (let j = 1; j < n; j++) { const R = h * b.size * (.05 * (1 - j / n) ** 1.2 + .011 + .008 * r()); for (let k = 0; k < 24; k++) { const o = L[Math.floor(r() ** 1.5 * L.length)]; D.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().addScaledVector(U, .35).normalize(); const e = (o[3] + R) * 1.005, c = [o[0] + D.x * e, o[1] + D.y * e, o[2] + D.z * e, R]; if (L.every(v => v === o || Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) > (v[3] + R) * .99) && all.every(v => Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) > (v[3] + R) * .99)) { L.push(c); break; } } }
      if (all.every(v => Math.hypot(v[0] - c0[0], v[1] - c0[1], v[2] - c0[2]) > (v[3] + r0) * .9)) for (const v of L) bead(v, v[3]); }
    for (let q = Math.round(W / h * 6.5 * b.spikes * few); q > 0; q--) spike(Q, p, P, r, h, b, zb);
  }
  const T = seat(Q.mesh(), body, h * .09); if (T) O.add(T.attributes.position.array, T.attributes.normal.array, T.index.array, (x, y, z, o) => o.push(x, y, z)); T?.dispose();
  return O.mesh();
}
function spike(O, p, P, r, h, b, zb) {
  const s = r() < .55 ? 1 : -1, [x, e] = rim(P, p, r, s), y = e - s * h * (.05 + .04 * r()), u = (x - (p.x0 + p.x1) / 2) / Math.max(h, p.x1 - p.x0), A = p.map(x, y, zb), l = h * (.36 + .62 * r() ** 1.6) * b.len, B = p.map(x + l * (u * .8 + (r() - .5) * .9), y + s * l, zb - l * .25 * r()), bend = (r() - .5) * .22, R = h * (.034 + .036 * r()) * b.size;
  const a = new THREE.Vector3(...A), D = new THREE.Vector3(...B).sub(a), len = D.length(), T = D.clone().normalize(), X = new THREE.Vector3(0, 0, 1).cross(T); if (X.lengthSq() < .01) X.set(1, 0, 0); X.normalize(); const Y = T.clone().cross(X), n = 18, m = 18, p3 = [], nn = [], id = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) ** 1.7, w = R * ((1 - t) ** 1.5 + .004), sl = R * 1.5 * (1 - t) ** .5 / len, off = bend * len * t * t; for (let j = 0; j < m; j++) { const c = Math.cos(j / m * TAU), e = Math.sin(j / m * TAU), q = a.clone().addScaledVector(T, len * t).addScaledVector(X, off + c * w).addScaledVector(Y, e * w), N = new THREE.Vector3().addScaledVector(X, c).addScaledVector(Y, e).addScaledVector(T, sl).normalize(); p3.push(q.x, q.y, q.z); nn.push(N.x, N.y, N.z); if (i < n) { const g = i * m + j, k = i * m + (j + 1) % m; id.push(g, k, g + m, k, k + m, g + m); } } }
  O.add(p3, nn, id, (x, y, z, o) => o.push(x, y, z)); const K = ball(7); O.add(K.p, K.n, K.i, (x, y, z, o, t) => t ? o.push(A[0] + x * R, A[1] + y * R, A[2] + z * R) : o.push(x, y, z)); // rounded root
}

/* ---------- shards ---------- */
/** Three loose groups, so they can drift past each other. Each is centred on `c`. */
export function shardMeshes(B, h, d) {
  const r = rng(d.seed * 29 + 11), s = d.shards, c = B.getCenter(new THREE.Vector3()), e = B.getSize(new THREE.Vector3()).multiplyScalar(.5), out = [new Pile(), new Pile(), new Pile()], E = new THREE.Euler(), M = new THREE.Matrix3(), M4 = new THREE.Matrix4(), v = new THREE.Vector3(), ex = Math.max(e.x, e.y * .6) + h * .1, ey = Math.max(e.y, e.x * .6) + h * .1;
  const place = (lo, hi) => { const a = r() * TAU, k = mix(lo, hi, r()); return [Math.cos(a) * ex * k, Math.sin(a) * ey * k, (r() - .5) * 2 * (e.z * .8 + h * .5)]; };
  const who = [[], [], []]; let np = 0;
  const shard = (o, C, len, wide, thin) => { const n0 = o.p.length / 3, id = np++; // a sliver with flat, sharp faces
    const n = 4 + Math.floor(r() * 3), rim = [], tip = [[0, 0, thin * (.6 + r() * .4)], [0, 0, -thin * (.4 + r() * .6)]]; for (let i = 0; i < n; i++) { const a = (i + (r() - .5) * .6) / n * TAU, k = .55 + .45 * r(); rim.push([Math.cos(a) * len * k * (i ? 1 : 1.35), Math.sin(a) * wide * k, (r() - .5) * thin * .5]); } for (const t of tip) { t[0] = (r() - .5) * len * .7; t[1] = (r() - .5) * wide * .6; }
    M.setFromMatrix4(M4.makeRotationFromEuler(E.set(r() * TAU, r() * TAU, r() * TAU))); const P = [], N = [], I = [], a3 = new THREE.Vector3(), b3 = new THREE.Vector3(); const tri = (a, b, d3) => { a3.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); b3.set(d3[0] - a[0], d3[1] - a[1], d3[2] - a[2]); a3.cross(b3).normalize(); for (const q of [a, b, d3]) { I.push(P.length / 3); P.push(...q); N.push(a3.x, a3.y, a3.z); } };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(tip[0], rim[i], rim[j]); tri(tip[1], rim[j], rim[i]); }
    o.add(P, N, I, (x, y, z, q, t) => { v.set(x, y, z).applyMatrix3(M); t ? q.push(v.x + C[0], v.y + C[1], v.z + C[2]) : q.push(v.x, v.y, v.z); }); who[out.indexOf(o)].push([n0, o.p.length / 3, C, code(6, id), C, len]); };
  for (let i = 0; i < s.count; i++) { const L = h * s.size * (.05 + .2 * r() ** 2); shard(out[i % 3], place(.96, 1.02 + .34 * s.spread), L, L * (.22 + .4 * r()), L * (.07 + .1 * r())); }
  for (let i = 0; i < s.dust; i++) { const L = h * (.005 + .012 * r() ** 2); shard(out[i % 3], place(.15, 1.05 + .45 * s.spread), L, L * .8, L * .5); }
  return { c, list: out.map((o, i) => { const G = o.mesh(); if (G) { const [F, O] = tag(G.attributes.position.count, who[i]); G.setAttribute('aFly', new THREE.BufferAttribute(F, 4)); G.setAttribute('aFrom', new THREE.BufferAttribute(O, 4)); } return G; }) };
}

/** Words in a tunnel repeat for ever, so whatever hangs on the first phrase is copied to all of them. */
export function repeatTurns(G, S) {
  const r = S.run, T = [...new Set(S.put.map(p => p.turn))], P = G.attributes.position.array, N = G.attributes.normal.array, I = G.index.array, n = P.length / 3, pos = new Float32Array(P.length * T.length), nor = new Float32Array(pos.length), idx = new Uint32Array(I.length * T.length), trn = new Float32Array(n * T.length), v = new THREE.Vector3(), q = new THREE.Quaternion();
  T.forEach((t, k) => { q.setFromAxisAngle(r.axis, -r.d * t); const s = r.z ** t; for (let i = 0; i < n; i++) { const o = (k * n + i) * 3; v.fromArray(P, i * 3).sub(r.apex).multiplyScalar(s).applyQuaternion(q).add(r.apex).toArray(pos, o); v.fromArray(N, i * 3).applyQuaternion(q).toArray(nor, o); trn[k * n + i] = t; } for (let i = 0; i < I.length; i++) idx[k * I.length + i] = I[i] + k * n; });
  const o = solid(pos, nor, idx); o.setAttribute('aTurn', new THREE.BufferAttribute(trn, 1)); o.userData.fitBox = S.fit; G.dispose(); return o;
}
/** Take the triangles of lit letters out of a solid; both parts keep sharing its vertices. */
export function splitGlow(G, lit) {
  const I = G.index.array, a = [], b = []; for (let i = 0; i < I.length; i += 3) (lit[I[i]] + lit[I[i + 1]] + lit[I[i + 2]] > 1.5 ? b : a).push(I[i], I[i + 1], I[i + 2]); if (!b.length) return null;
  const o = new THREE.BufferGeometry(); for (const k in G.attributes) o.setAttribute(k, G.attributes[k].clone()); o.setIndex(b); o.boundingBox = G.boundingBox.clone(); o.boundingSphere = G.boundingSphere?.clone() || null; o.userData.fitBox = G.userData.fitBox; G.setIndex(a.length ? a : [0, 0, 0]); return o;
}

/** Note on every triangle which letter it belongs to (4 per letter on top of the side value), so each can wear its own style. A separate piece is one letter as a whole. */
export function ownLetters(G, at) {
  const I = G.index.array, P = G.userData.flat || G.attributes.position.array, n = P.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < I.length; i += 3) { const a = root(I[i]), b = root(I[i + 1]), c = root(I[i + 2]); up[b] = a; up[c] = a; } const T = new Int16Array(I.length / 3), V = new Map();
  for (let t = 0; t < T.length; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3; T[t] = at((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3); const r = root(I[t * 3]), v = V.get(r) || V.set(r, new Map()).get(r); v.set(T[t], (v.get(T[t]) || 0) + 1); }
  const whole = new Map(); for (const [r, v] of V) { let s = 0, m = 0, k = 0; for (const [id, c] of v) { s += c; if (c > m) { m = c; k = id; } } if (m > s * .8) whole.set(r, k); }
  const own = new Int16Array(n).fill(-1), from = [], twin = new Map(), J = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) { const v = I[i], id = whole.get(root(v)) ?? T[i / 3 | 0]; if (own[v] < 0) own[v] = id; if (own[v] === id) J[i] = v; else { const k = v * 256 + id; let q = twin.get(k); if (q === undefined) { q = n + from.length; from.push([v, id]); twin.set(k, q); } J[i] = q; } }
  const wide = (a, s) => { const o = new a.constructor((n + from.length) * s); o.set(a); from.forEach(([v], i) => { for (let j = 0; j < s; j++) o[(n + i) * s + j] = a[v * s + j]; }); return o; };
  if (from.length) { for (const k in G.attributes) { const a = G.attributes[k]; G.setAttribute(k, new THREE.BufferAttribute(wide(a.array, a.itemSize), a.itemSize, a.normalized)); } if (G.userData.flat) G.userData.flat = wide(G.userData.flat, 3); }
  const A = G.attributes.aInfo; for (let i = 0; i < A.count; i++) A.setY(i, A.getY(i) + 4 * ((i < n ? Math.max(0, own[i]) : from[i - n][1]) + 1)); G.setIndex(new THREE.BufferAttribute(J, 1)); return G;
}
