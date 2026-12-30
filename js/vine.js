// Liquid metal that grows around the letters like a climbing plant: stems that loop over and under, hooked thorns, splashes, drips and a skin that creeps over the edges.
import * as THREE from 'three';
import { rng, mix, solid } from './deco.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
/** Slow random wandering between -1 and 1. */
const wander = r => { const a = [r() * TAU, r() * TAU, r() * TAU], f = [1, 1.9 + r() * .5, 3.4 + r()]; return t => (Math.sin(t * f[0] + a[0]) + .6 * Math.sin(t * f[1] + a[1]) + .35 * Math.sin(t * f[2] + a[2])) / 1.95; };
/** Cheap solid noise, 0..1. */
const noise = seed => { const H = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }, K = new Float64Array(8); let I = NaN, J = 0, L = 0; return (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); if (i !== I || j !== J || k !== L) { I = i; J = j; L = k; for (let n = 0; n < 8; n++) K[n] = H(i + (n & 1), j + (n >> 1 & 1), k + (n >> 2)); } const a = K[0] + (K[1] - K[0]) * u, b = K[2] + (K[3] - K[2]) * u, c = K[4] + (K[5] - K[4]) * u, d = K[6] + (K[7] - K[6]) * u, e = a + (b - a) * v; return e + (c + (d - c) * v - e) * w; }; };

/** All the metal as lines of [x, y, z, radius]. Laid out on the flat letters. */
function lines(P, T, o, seed) {
  const r = rng(seed * 31 + 7), h = P.h, k = o.size, L = [], O = new THREE.Vector3(), dn = new THREE.Vector3(0, 0, -1), up = new THREE.Vector3(0, 0, 1), ink = (x, y) => P.at(x, y), Z0 = P.list[0]?.z0 ?? 0, Z1 = P.list[0]?.z1 ?? 0, zm = (Z0 + Z1) / 2;
  const front = (x, y) => T.ray(O.set(x, y, 50), dn, 100)?.point.z ?? null, back = (x, y) => T.ray(O.set(x, y, -50), up, 100)?.point.z ?? null, tips = [];
  /** Lay a flat path over the letters: it hugs the front or the back and only changes sides where there is a gap. */
  const lay = (Q, side0, want) => {
    const n = Q.length, S = new Int8Array(n), Z = new Array(n).fill(null); let s = side0;
    for (let i = 0; i < n; i++) { const [x, y, R] = Q[i], w = want ? want(i / (n - 1)) : s; if (w !== s && ink(x, y) < -R * .35) s = w; S[i] = s; if (ink(x, y) > -R * .6) { let z = s > 0 ? front(x, y) : back(x, y); if (z != null) Z[i] = z + s * R * .62; } }
    let a = -1; for (let i = 0; i <= n; i++) { if (i < n && Z[i] == null) continue; const za = a < 0 ? null : Z[a], zb = i < n ? Z[i] : null; for (let j = a + 1; j < i; j++) { const t = (j - a) / (i - a), sm = t * t * (3 - 2 * t); Z[j] = za == null ? zb == null ? zm + side0 * h * .05 : mix(zb, zm + (zb - zm) * .6, Math.min(1, (i - j) * .03)) : zb == null ? mix(za, zm + (za - zm) * .6, Math.min(1, (j - a) * .03)) : mix(za, zb, sm); } a = i; }
    for (let q = 0; q < 10; q++) { const c = Z.slice(); for (let i = 1; i < n - 1; i++) { const v = (c[i - 1] + c[i] * 2 + c[i + 1]) / 4; Z[i] = ink(Q[i][0], Q[i][1]) > 0 ? S[i] > 0 ? Math.max(v, c[i] - Q[i][2] * .1) : Math.min(v, c[i] + Q[i][2] * .1) : v; } }
    return Q.map((q, i) => [q[0], q[1], Z[i], q[2], S[i]]);
  };
  const drip = (p, l, R) => { const pts = [], w = r() * TAU, n = 9; for (let j = 0; j <= n; j++) { const t = j / n; pts.push([p[0] + h * .004 * Math.sin(t * 3 + w), p[1] - l * t, p[2], R * (1.5 * (1 - t) ** 5 + .36 + 1.05 * Math.max(0, (t - .74) / .26) ** 1.4)]); } L.push(pts); if (r() < .35) { const y = p[1] - l - h * (.03 + .06 * r()), q = R * (.6 + .5 * r()); L.push([[p[0], y + q * .6, p[2], q * .7], [p[0], y, p[2], q]]); } };
  /** A hooked thorn that leaves the stem along its flow and curls away. */
  const thorn = (p, an, turn, l, R, deep = 0) => {
    const n = Math.max(8, Math.round(l / h * 40)), Q = []; let x = p[0], y = p[1], a = an; for (let j = 0; j <= n; j++) { const t = j / n; Q.push([x, y, Math.max(h * .0028, R * ((1 - t) ** 1.25 + .5 * (1 - t) ** 7))]); x += Math.cos(a) * l / n; y += Math.sin(a) * l / n; a += turn / n * (.35 + 1.3 * t); }
    const lift = h * (r() - .25) * .12, V = lay(Q, p[4] || 1).map((q, j) => [q[0], q[1], mix(p[2], q[2], Math.min(1, j / n * 3)) + lift * (j / n) ** 2, q[3]]); L.push(V);
    if (l > h * .2) { const m = V.map(q => [q[0], q[1], q[2], q[3] * .42]), f = r() * TAU; L.push(m.slice(0, Math.round(n * .7)).map((q, j) => { const b = f + j * .22, d = V[j][3] * .82; return [q[0] + Math.cos(b) * d * .6, q[1] + Math.sin(b) * d, q[2] + Math.cos(b) * d, q[3]]; })); } // a ridge of flow along it
    if (r() < .55 * o.drip) { const j = Math.round(n * (.3 + .35 * r())), q = V[j]; if (ink(q[0], q[1] - h * .05) < 0) drip(q, h * (.04 + .12 * r() ** 1.5) * Math.min(1.6, .6 + .4 * o.drip), Math.max(h * .0065, q[3] * .5)); }
    if (deep < 1 && l > h * .26 && r() < .6) { const j = Math.round(n * (.35 + .25 * r())), q = [...V[j].slice(0, 3), 0, p[4]]; thorn(q, an + turn * .4 - Math.sign(turn) * (.7 + .5 * r()), -turn * .8, l * (.3 + .25 * r()), V[j][3] * .8, 1); }
    return V.at(-1);
  };
  /** Metal thrown outwards: a knotted trunk that breaks into threads, beads and loose drops. */
  const splash = (p, an, l, R) => {
    const trunk = [], n = 12, bend = (r() - .5) * 1.1; let x = p[0], y = p[1], z = p[2], a = an; for (let j = 0; j <= n; j++) { const t = j / n; trunk.push([x, y, z, R * (1 - .62 * t) * (.86 + .28 * r())]); x += Math.cos(a) * l * .55 / n; y += Math.sin(a) * l * .55 / n; z += h * .006 * (r() - .4); a += bend / n; } L.push(trunk);
    for (let q = 0; q < 3; q++) { const f = r() * TAU, s = 2.5 + r() * 3; L.push(trunk.map((v, j) => { const b = f + j / n * s, d = v[3] * (.75 + .3 * Math.sin(j * 1.7 + f)); return [v[0] - Math.sin(an) * Math.cos(b) * d, v[1] + Math.cos(an) * Math.cos(b) * d, v[2] + Math.sin(b) * d, v[3] * .42]; })); }
    const m = 5 + Math.round(r() * 4);
    for (let q = 0; q < m; q++) {
      const b = trunk[Math.round(n * (.3 + .7 * Math.sqrt((q + r()) / m)))], len = l * (.2 + .55 * r() ** 1.3), N = 14, Q = []; let X = b[0], Y = b[1], ZZ = b[2], A = an + (r() - .5) * 2.1, cu = (r() - .5) * 2.4, vz = (r() - .5) * .9; const R0 = Math.max(h * .006, b[3] * (.34 + .3 * r()));
      for (let j = 0; j <= N; j++) { const t = j / N, bead = Math.max(0, Math.sin(t * (9 + 7 * r()) + q * 2)) ** 6 * .5; Q.push([X, Y, ZZ, Math.max(h * .0026, R0 * ((1 - t) ** 1.3 + .2 + bead * (1 - t * .4)) * (j === N ? 1.9 : 1))]); X += Math.cos(A) * len / N; Y += Math.sin(A) * len / N; ZZ += vz * len / N; A += cu / N + (r() - .5) * .5; } L.push(Q);
      if (r() < .4 * o.drip) drip(Q[Math.round(N * .6)], h * (.03 + .08 * r()), h * .0065);
      for (let d = Math.floor(r() * 3); d > 0; d--) { const g = len * (.15 + .5 * r()), s = h * (.0035 + .006 * r() ** 2), c = [X + Math.cos(A + (r() - .5)) * g, Y + Math.sin(A + (r() - .5)) * g, ZZ + (r() - .5) * h * .05]; L.push([[...c, s], [c[0] + Math.cos(A) * s, c[1] + Math.sin(A) * s, c[2], s * .7]]); }
    }
  };
  /** Dress a bare path: thickness, ridges, thorns, drips and a splash where it ends. */
  const grow = (path, R0, want, side0, e0, e1) => {
    const n = path.length - 1, w = wander(r), Q = path.map(([x, y], i) => { const t = i / n, s = i * .03; return [x, y, h * k * R0 * (.78 + .42 * w(s * 2.2)) * (e0 ? Math.min(1, .12 + ease(0, e0, t)) : 1) * (e1 ? Math.min(1, .12 + ease(0, e1, 1 - t)) : 1)]; }), V = lay(Q, side0, want); L.push(V);
    for (let q = 0; q < 3; q++) { const f = r() * TAU, sp = .05 + .05 * r(), g = wander(r), run = []; for (let i = 0; i <= n; i++) { const v = V[i], on = g(i * .035); if (on < -.1 || v[3] < h * .008) { if (run.length > 6) L.push(run.slice()); run.length = 0; continue; } const u = V[Math.min(n, i + 1)], p = V[Math.max(0, i - 1)], l = Math.hypot(u[0] - p[0], u[1] - p[1]) || 1, nx = -(u[1] - p[1]) / l, ny = (u[0] - p[0]) / l, b = f + i * sp, d = v[3] * (.7 + .22 * on); run.push([v[0] + nx * Math.cos(b) * d, v[1] + ny * Math.cos(b) * d, v[2] + Math.sin(b) * d, v[3] * (.3 + .26 * ease(-.1, .5, on))]); } if (run.length > 6) L.push(run); }
    let next = 6 + r() * 10, sd = r() < .5 ? 1 : -1; for (let i = 0; i < n - 3; i++) { if (i < next) continue; const v = V[i], u = V[i + 2], an = Math.atan2(u[1] - v[1], u[0] - v[0]); if (v[3] < h * .009) { next = i + 4; continue; }
      const out = s => { const a = an + s * .9, d = h * .16; return -ink(v[0] + Math.cos(a) * d, v[1] + Math.sin(a) * d); }, fr = v[4] > 0; let s = out(sd) > out(-sd) - h * .03 ? sd : -sd; const free = out(s) > h * .02; if (!free && (!fr || r() < .75)) { next = i + 3 + r() * 5; continue; } sd = -s;
      const len = h * (free ? .15 + .36 * r() ** 1.7 : .08 + .1 * r()) * o.long; thorn(v, an + s * (.35 + .3 * r()), s * (.9 + 1.1 * r()), len, v[3] * (.62 + .24 * r())); next = i + (9 + 20 * r()) / Math.max(.15, o.thorns); }
    for (let i = 3; i < n - 3; i++) { const v = V[i]; if (v[1] < V[i - 3][1] && v[1] <= V[i + 3][1] && ink(v[0], v[1] - h * .1) < 0 && r() < o.drip * .9) { drip([v[0], v[1] - v[3] * .4, v[2]], h * (.07 + .3 * r() ** 2) * Math.min(1.7, .5 + .5 * o.drip), h * (.008 + .006 * r())); i += 6; } }
    return V;
  };
  const flat = P.list, x0 = Math.min(...flat.map(p => p.x0)), x1 = Math.max(...flat.map(p => p.x1)), y0 = Math.min(...flat.map(p => p.y0)), y1 = Math.max(...flat.map(p => p.y1));
  const burst = (V, end, pw) => { const v = V[end ? V.length - 1 : 0], u = V[end ? V.length - 5 : 4]; splash([v[0], v[1], v[2]], Math.atan2(v[1] - u[1], v[0] - u[0]) + (r() - .5) * .3, h * (.26 + .26 * r()) * pw, v[3] * 1.05); };
  for (const p of flat) { // stems that coil along each line of letters
    const W = p.x1 - p.x0, H = p.y1 - p.y0, m = Math.max(1, Math.round(o.amount * 1.6 + r() * .4 - .2));
    for (let q = 0; q < m; q++) {
      const ext = h * (.02 + .12 * r()), turns = Math.max(1, W / h * (.5 + .16 * r())), f = r() * TAU, d = q % 2 ? -1 : 1, wa = wander(r), wb = wander(r), wc = wander(r), n = Math.round((W + ext * 2) / h * 95), path = [], ph = t => f + d * TAU * turns * t + .7 * wc(t * W / h * 1.6);
      for (let i = 0; i <= n; i++) { const t = i / n, a = ph(t), s = W / h * t; path.push([p.x0 - ext + (W + 2 * ext) * t + h * o.loop * (.36 + .12 * wa(s * 2)) * Math.sin(a), (p.y0 + p.y1) / 2 + H * (.05 * wb(s * 1.7) + (.5 + .1 * wa(s * 1.3 + 4)) * Math.cos(a))]); }
      const E = [0, 1].map(() => r() < .6 * o.splash), V = grow(path, q ? .021 + .008 * r() : .032, t => Math.sin(ph(t) * d) > .3 ? 1 : -1, 1, E[0] ? 0 : .1, E[1] ? 0 : .1); for (const e of [0, 1]) if (E[e]) burst(V, e, .7 + .4 * o.splash);
    }
  }
  if (o.stem > 0) { // the trunk that climbs from below through every line
    const n = Math.round((y1 - y0 + h * (.35 + .75 * o.stem)) / h * 80), wa = wander(r), a = r() < .5 ? 1 : -1, c = (x0 + x1) / 2, W = Math.min(x1 - x0, (y1 - y0) * 1.1), Y0 = y0 - h * .75 * o.stem, Y1 = y1 + h * .12, path = []; for (let i = 0; i <= n; i++) { const t = i / n, s = ease(.05, .5, t); path.push([c + a * W * s * .34 * Math.sin(t * 5.4 + .4) + h * .09 * wa(t * 6), mix(Y0, Y1, t)]); }
    const V = grow(path, .046, t => Math.sin(t * 11 + 1) > .45 ? 1 : -1, -1, 0, o.splash > 0 ? 0 : .16); if (o.splash > 0) burst(V, 1, .8 + .4 * o.splash);
  }
  for (let q = Math.round(o.splash * (x1 - x0) / h * .8); q > 0; q--) { const all = L.filter(l => l.length > 60), l = all[Math.floor(r() * all.length)]; if (!l) break; for (let g = 0; g < 30; g++) { const v = l[2 + Math.floor(r() * (l.length - 4))]; if (ink(v[0], v[1]) > -h * .05) continue; const c = [(x0 + x1) / 2, (y0 + y1) / 2], an = Math.atan2((v[1] - c[1]) * 1.4, v[0] - c[0]) + (r() - .5) * .8; if (ink(v[0] + Math.cos(an) * h * .25, v[1] + Math.sin(an) * h * .25) > 0) continue; splash(v, an, h * (.3 + .3 * r()) * (.7 + .3 * o.splash), Math.max(h * .02, v[3])); break; } }
  return L;
}

const B = 16, B3 = B * B * B;
/** Melt the lines into one skin, and let a film of the same metal creep over the letters. Works on small blocks, so fine threads cost little.
    Yields often, so the page stays alive meanwhile. shut: nobody can look into the letters, so metal buried in them is left out. */
function* skin(L, T, P, o, seed, c, shut) {
  const h = P.h, K = Math.max(h * .0085, c * 1.05), rad = K * 4.4, S = c * B, blocks = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, block = (x, y, z) => { const q = key(x, y, z); let b = blocks.get(q); if (!b) blocks.set(q, b = { x, y, z, v: new Float32Array(B3), t: null, id: null, C: null }); return b; };
  for (const l of L) {
    const hit = [];
    for (let s = 0; s < l.length - 1; s++) {
      const p = l[s], q = l[s + 1], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], len = dx * dx + dy * dy + dz * dz || 1e-12, R = Math.max(p[3], q[3]) + rad, lo = j => Math.ceil((Math.min(p[j], q[j]) - R) / c), hi = j => Math.floor((Math.max(p[j], q[j]) + R) / c), X0 = lo(0), X1 = hi(0), Y0 = lo(1), Y1 = hi(1), Z0 = lo(2), Z1 = hi(2);
      for (let bz = Math.floor(Z0 / B); bz <= Math.floor(Z1 / B); bz++) for (let by = Math.floor(Y0 / B); by <= Math.floor(Y1 / B); by++) for (let bx = Math.floor(X0 / B); bx <= Math.floor(X1 / B); bx++) {
        const b = block(bx, by, bz); if (!b.t) { b.t = new Float32Array(B3).fill(9); hit.push(b); } const D = b.t, a0 = Math.max(X0, bx * B), a1 = Math.min(X1, bx * B + B - 1);
        for (let z = Math.max(Z0, bz * B); z <= Math.min(Z1, bz * B + B - 1); z++) { const Z = z * c - p[2]; for (let y = Math.max(Y0, by * B); y <= Math.min(Y1, by * B + B - 1); y++) { const Y = y * c - p[1]; let i = ((z - bz * B) * B + y - by * B) * B + a0 - bx * B; for (let x = a0; x <= a1; x++, i++) { const X = x * c - p[0], t = Math.max(0, Math.min(1, (X * dx + Y * dy + Z * dz) / len)), ex = X - dx * t, ey = Y - dy * t, ez = Z - dz * t, d = Math.sqrt(ex * ex + ey * ey + ez * ez) - p[3] - (q[3] - p[3]) * t; if (d < D[i]) D[i] = d; } } }
      }
    }
    for (const b of hit) { const D = b.t, V = b.v; for (let i = 0; i < B3; i++) if (D[i] < rad) V[i] += Math.exp(-D[i] / K); b.t = null; }
    yield;
  }
  if (o.film > 0 && T) {
    const nz = noise(seed + 5), nz2 = noise(seed + 5), nz3 = noise(seed + 5), p = new THREE.Vector3(), w = new THREE.Vector3(), th = h * .011, bx = P.list, q0 = [Math.min(...bx.map(b => b.x0)), Math.min(...bx.map(b => b.y0)), bx[0].z0], q1 = [Math.max(...bx.map(b => b.x1)), Math.max(...bx.map(b => b.y1)), bx[0].z1], f = 2.1 / h, near = new Map();
    for (const l of L) if (l.length > 25) for (let i = 0; i < l.length; i += 3) { const a = l[i], g = h * .12, k = Math.floor(a[0] / g) * 4096 + Math.floor(a[1] / g); near.set(k, (near.get(k) || 0) + 1); } // where stems run the film is richer
    const rich = (x, y) => { const g = h * .12, u = x / g - .5, v = y / g - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, G = (m, n) => near.has(m * 4096 + n) ? 1 : 0; return mix(mix(G(i, j), G(i + 1, j), a), mix(G(i, j + 1), G(i + 1, j + 1), a), b); };
    const cover = (x, y, z) => { const a = nz(x * f, y * f, z * f + 3), b = nz2(x * f * 2.7, y * f * 2.7, z * f * 2.7), d = nz3(x * f * 9, y * f * 9, z * f * 9), edge = 1 - ease(0, h * .07, P.at(x, y)); return (a * .62 + b * .38 - .5) + .2 * rich(x, y) + .2 * edge - .47 + .34 * Math.min(2, o.film) - o.crust * .22 * ease(.52, .8, d) * ease(.35, .65, b); };
    const M = 9, D2 = c * 2, far = h * .06, a = q0.map(v => Math.floor((v - h * .03) / S)), b = q1.map(v => Math.floor((v + h * .03) / S)), rc = new Float32Array(M), rm = new Float32Array(M);
    // neighbouring blocks share their faces, so every point is measured once and kept: H how much metal there is, C the distance to the letters
    const bits = new Map(), bit = (x, y, z) => { const q = key(x, y, z); let v = bits.get(q); if (!v) bits.set(q, v = { C: new Float32Array(512).fill(9), H: new Float32Array(512).fill(9) }); return v; }, cap = far + D2 * 3.5, R = new Float32Array(M * M * M), at27 = [], on8 = [0, 2, 6, 8, 18, 20, 24, 26]; for (let i = 0; i < 27; i++) at27.push(((i / 9 | 0) * M + (i / 3 | 0) % 3) * M + i % 3);
    let lx = 0, ly = 0, lz = 0, ld = 9; // two points cannot differ in distance by more than they lie apart, which keeps each search short
    const gauge = (X, Y, Z) => { let d = T.at(p.set(X, Y, Z), Math.min(cap, ld + Math.hypot(X - lx, Y - ly, Z - lz) * 1.001 + 1e-6), w); lx = X; ly = Y; lz = Z; ld = Math.abs(d); if (d < 0 && P.at(X, Y) < -c) d = -d; /* past the outline nothing is inside */ return d > 1 ? P.at(X, Y) > h * .03 && Z > q0[2] && Z < q1[2] ? -cap : cap : d; };
    for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) {
      if (T.at(p.set((x + .5) * S, (y + .5) * S, (z + .5) * S), S, w) > S * .9) continue; let any = false; for (let i = 0; i < 27 && !any; i++) any = cover((x + (i % 3) / 2) * S, (y + (i / 3 % 3 | 0) / 2) * S, (z + (i / 9 | 0) / 2) * S) > -.05; if (!any) continue;
      const C = new Float32Array(M * M * M), H = new Float32Array(M * M * M); let ok = false;
      for (let k = 0, i = 0; k < M; k++) for (let j = 0; j < M; j++) { let u0 = bit(x, y + (j >> 3), z + (k >> 3)); for (let e = 0; e < M; e++, i++) { if (e === 8) u0 = bit(x + 1, y + (j >> 3), z + (k >> 3)); const u = ((k & 7) * 8 + (j & 7)) * 8 + (e & 7); if (u0.H[u] === 9) u0.H[u] = cover(x * S + e * D2, y * S + j * D2, z * S + k * D2); H[i] = u0.H[u]; R[i] = u0.C[u]; } }
      // letters are mostly smooth, so measure every other point and fill in between; where the middle disagrees, measure them all
      const m1 = n => R[n] === 9 ? R[n] = gauge(x * S + n % M * D2, y * S + (n / M | 0) % M * D2, z * S + (n / 81 | 0) * D2) : R[n];
      for (let k = 0; k < 8; k += 2) for (let j = 0; j < 8; j += 2) for (let e = 0; e < 8; e += 2) {
        const o = (k * M + j) * M + e; let need = false; for (let i = 0; i < 27 && !need; i++) need = H[o + at27[i]] >= -.2; if (!need) continue;
        let sum = 0, lo = 9, hi = -9; for (const i of on8) { const d = m1(o + at27[i]); sum += d; if (d < lo) lo = d; if (d > hi) hi = d; } if (lo >= cap * .999 || hi <= -cap * .999) { for (const q of at27) if (R[o + q] === 9) R[o + q] = lo; continue; }
        const same = Math.abs(m1(o + at27[13]) - sum / 8) < c * .3; for (let i = 0; i < 27; i++) { const n = o + at27[i]; if (R[n] !== 9) continue; if (!same) { if (H[n] >= -.2) m1(n); continue; } const X = i % 3 / 2, Y = (i / 3 | 0) % 3 / 2, Z = (i / 9 | 0) / 2, r = q => R[o + at27[q]]; R[n] = mix(mix(mix(r(0), r(2), X), mix(r(6), r(8), X), Y), mix(mix(r(18), r(20), X), mix(r(24), r(26), X), Y), Z); }
      }
      for (let k = 0, i = 0; k < M; k++) for (let j = 0; j < M; j++) { let u0 = bit(x, y + (j >> 3), z + (k >> 3)); for (let e = 0; e < M; e++, i++) { if (e === 8) u0 = bit(x + 1, y + (j >> 3), z + (k >> 3)); u0.C[((k & 7) * 8 + (j & 7)) * 8 + (e & 7)] = R[i]; if (H[i] < -.2) { H[i] = -.3; C[i] = far; } else { C[i] = Math.max(-far, Math.min(far, R[i])); if (Math.abs(C[i]) < h * .05) ok = true; else H[i] = -.3; } } }
      yield; if (!ok) continue; const bl = block(x, y, z), V = bl.v; if (shut) bl.C = C;
      for (let k = 0, i = 0; k < B; k++) for (let j = 0; j < B; j++) {
        const u = (k >> 1) * M * M + (j >> 1) * M, fy = (j & 1) / 2, fz = (k & 1) / 2, g0 = (1 - fy) * (1 - fz), g1 = fy * (1 - fz), g2 = (1 - fy) * fz, g3 = fy * fz, u2 = u + M * M;
        for (let e = 0; e < M; e++) { rc[e] = C[u + e] * g0 + C[u + M + e] * g1 + C[u2 + e] * g2 + C[u2 + M + e] * g3; rm[e] = H[u + e] * g0 + H[u + M + e] * g1 + H[u2 + e] * g2 + H[u2 + M + e] * g3; }
        for (let e = 0; e < B; e++, i++) { const v = e >> 1, d = e & 1 ? (rc[v] + rc[v + 1]) / 2 : rc[v], m = e & 1 ? (rm[v] + rm[v + 1]) / 2 : rm[v], t = m > 0 ? th * Math.sqrt(Math.min(1, m * 5)) * (1 + m) : m * h * .25, sd = Math.max(d - t, -d - h * .022); if (sd < rad) V[i] += Math.exp(-sd / K); }
      }
    }
  }
  const FAR = K * 4.5, list = [...blocks.values()]; for (const b of list) { const V = b.v; for (let i = 0; i < B3; i++) V[i] = V[i] > .0112 ? -K * Math.log(V[i]) : FAR; } yield;
  // surface nets. Each block is read together with one layer of its neighbours, and blocks without any surface are passed over
  const Q = B + 1, pad = new Float32Array(Q * Q * Q), v8 = new Float32Array(8), ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], off = [0, 1, Q, Q + 1, Q * Q, Q * Q + 1, Q * Q + Q, Q * Q + Q + 1], step = Array.from({ length: 256 }, (_, m) => ed.filter(([p, q]) => (m >> p & 1) !== (m >> q & 1)));
  let pos = [], idx = []; const deep = []; let cnt = 0;
  for (const b of list) {
    let lo = false, hi = false; for (let n = 0; n < 8; n++) { const nx = n & 1, ny = n >> 1 & 1, nz = n >> 2, o = n ? blocks.get(key(b.x + nx, b.y + ny, b.z + nz)) : b; for (let z = nz ? B : 0; z < (nz ? Q : B); z++) for (let y = ny ? B : 0; y < (ny ? Q : B); y++) for (let x = nx ? B : 0; x < (nx ? Q : B); x++) { const v = o ? o.v[((z & 15) * B + (y & 15)) * B + (x & 15)] : FAR; pad[(z * Q + y) * Q + x] = v; if (v < 0) lo = true; else hi = true; } }
    if (!lo || !hi) continue; b.id = new Int32Array(B3).fill(-1); b.cell = []; if (++cnt % 24 === 0) yield;
    for (let z = 0, i = 0; z < B; z++) for (let y = 0; y < B; y++) for (let x = 0, u = (z * Q + y) * Q; x < B; x++, i++, u++) {
      let m = 0; for (let j = 0; j < 8; j++) if (pad[u + off[j]] < 0) m |= 1 << j; if (!m || m === 255) continue; for (let j = 0; j < 8; j++) v8[j] = pad[u + off[j]]; let X = 0, Y = 0, Z = 0; const E = step[m], n = E.length;
      for (const [p, q] of E) { const t = v8[p] / (v8[p] - v8[q]); X += (p & 1) + t * ((q & 1) - (p & 1)); Y += (p >> 1 & 1) + t * ((q >> 1 & 1) - (p >> 1 & 1)); Z += (p >> 2) + t * ((q >> 2) - (p >> 2)); }
      b.id[i] = deep.length; b.cell.push(i, m); deep.push(b.C && b.C[((z >> 1) * 9 + (y >> 1)) * 9 + (x >> 1)] < -h * .013 ? 1 : 0); pos.push((b.x * B + x + X / n) * c, (b.y * B + y + Y / n) * c, (b.z * B + z + Z / n) * c);
    }
  }
  const id = (b, x, y, z) => { if (x >= 0 && y >= 0 && z >= 0) return b.id[(z * B + y) * B + x]; const n = blocks.get(key(b.x + (x >> 4), b.y + (y >> 4), b.z + (z >> 4))); return n?.id ? n.id[((z & 15) * B + (y & 15)) * B + (x & 15)] : -1; }, quad = (a, b, d, e, f) => { if (a < 0 || b < 0 || d < 0 || e < 0 || deep[a] && deep[b] && deep[d] && deep[e]) return; f ? idx.push(a, b, d, a, d, e) : idx.push(a, d, b, a, e, d); };
  for (const b of list) if (b.cell) for (let q = 0; q < b.cell.length; q += 2) {
    const i = b.cell[q], m = b.cell[q + 1], x = i & 15, y = i >> 4 & 15, z = i >> 8, s = (m & 1) === 1, me = b.id[i]; if (s !== !!(m & 2)) quad(id(b, x, y - 1, z - 1), id(b, x, y, z - 1), me, id(b, x, y - 1, z), s); if (s !== !!(m & 4)) quad(id(b, x - 1, y, z - 1), id(b, x - 1, y, z), me, id(b, x, y, z - 1), s); if (s !== !!(m & 16)) quad(id(b, x - 1, y - 1, z), id(b, x, y - 1, z), me, id(b, x - 1, y, z), s);
  }
  if (!idx.length) return null; yield;
  { const to = new Int32Array(deep.length).fill(-1), I = new Uint32Array(idx.length); let n = 0; for (let i = 0; i < I.length; i++) { const a = idx[i]; if (to[a] < 0) to[a] = n++; I[i] = to[a]; } const p = new Float32Array(n * 3); for (let i = 0; i < to.length; i++) if (to[i] >= 0) for (let q = 0; q < 3; q++) p[to[i] * 3 + q] = pos[i * 3 + q]; pos = p; idx = I; } yield;
  // on a closed skin every edge is walked once each way, so half of them is all of them
  let ne = 0; for (let i = 0; i < idx.length; i++) if (idx[i] < idx[i % 3 === 2 ? i - 2 : i + 1]) ne++; const EG = new Uint32Array(ne * 2), n = pos.length / 3, sum = new Float32Array(n * 3), num = new Float32Array(n); ne = 0; for (let i = 0; i < idx.length; i++) { const a = idx[i], b = idx[i % 3 === 2 ? i - 2 : i + 1]; if (a < b) { EG[ne++] = a; EG[ne++] = b; num[a]++; num[b]++; } } yield;
  const spread = (A, k) => { for (let i = 0; i < ne; i += 2) { const a = EG[i] * 3, b = EG[i + 1] * 3; sum[a] += A[b] * k; sum[a + 1] += A[b + 1] * k; sum[a + 2] += A[b + 2] * k; sum[b] += A[a] * k; sum[b + 1] += A[a + 1] * k; sum[b + 2] += A[a + 2] * k; } };
  for (let g = 0; g < 20; g++) { const k = g % 2 ? -.52 : .5; sum.fill(0); spread(pos, 1); for (let i = 0, j = 0; i < n; i++, j += 3) { const m = num[i]; if (m) { pos[j] += (sum[j] / m - pos[j]) * k; pos[j + 1] += (sum[j + 1] / m - pos[j + 1]) * k; pos[j + 2] += (sum[j + 2] / m - pos[j + 2]) * k; } } yield; }
  const G = solid(pos, new Float32Array(n * 3), idx); yield; G.computeVertexNormals(); yield;
  const N = G.attributes.normal.array; for (let g = 0; g < 12; g++) { sum.set(N); spread(N, .32); for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(sum[i], sum[i + 1], sum[i + 2]) || 1; N[i] = sum[i] / l; N[i + 1] = sum[i + 1] / l; N[i + 2] = sum[i + 2] / l; } yield; } // a mirror shows every ripple of the grid, so the shading is ironed as well
  return G;
}
/** P: flat patches of the letters; T: a tree of the flat letters. Run it to the end, or a little at a time. */
export function* vineRun(P, T, d, fine, shut) { if (!P?.list.length || !T) return null; const L = lines(P, T, d.vine, d.seed); yield; return yield* skin(L, T, P, d.vine, d.seed, P.h * (fine ? .0068 : .0125), shut); }
