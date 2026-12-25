// Hardware and guests: slotted screws driven into the faces, cobwebs strung between the letters, and the spiders that made them.
import * as THREE from 'three';
import { tube, sheetBend } from './shape.js';
import { Pile, rng, rim, mix } from './deco.js';

const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ---------- hardened drips ---------- */
/** Metal that ran off the lower edges and set: a wide foot, a long thin stem and a bead at the end. One that reaches a letter below runs into it. */
export function dripMesh(P, d, g, flat) {
  const r = rng(d.seed * 23 + 13), o = d.drip, h = P.h, O = new Pile(), W = P.list.reduce((a, p) => a + p.x1 - p.x0, 0), C = [], got = [];
  for (const p of P.list) for (let x = p.x0; x < p.x1; x += h * .022) { let was = false; for (let y = p.y0 - h * .1; y < p.y1; y += h * .014) { const q = P.at(x, y) > 0; if (q && !was && P.at(x, y + h * .045) > 0) C.push([p, x, y, r()]); was = q; } }
  C.sort((a, b) => a[3] - b[3]); const n = Math.round(W / h * 3.4 * o.amount), long = Math.round(n * .42);
  for (const [p, x, y] of C) {
    if (got.length >= n) break; if (got.some(q => Math.abs(q[0] - x) < h * .13 && Math.abs(q[1] - y) < h * .6)) continue; const big = got.length < long; if (P.at(x, y - h * .1) > -h * .035 && P.at(x, y - h * .05) <= 0 && P.at(x, y - h * .16) <= 0) continue; got.push([x, y]);
    let xl = 0, xr = 0; while (xl < h * .16 && P.at(x - xl - h * .008, y + h * .02) > 0) xl += h * .008; while (xr < h * .16 && P.at(x + xr + h * .008, y + h * .02) > 0) xr += h * .008; let len = h * (big ? .26 + .62 * r() ** 1.3 : .05 + .1 * r()) * (big ? o.len : 1), join = false; if (flat) for (let t = h * .06; t < len; t += h * .012) if (P.at(x, y - t) > h * .02) { len = t + h * .02; join = true; break; }
    const R = h * o.size * (big ? .0125 + .007 * r() : .008 + .004 * r()), z = (p.z0 + p.z1) / 2 + (flat ? sheetBend(g, x, y) : 0), A = p.map(x, y, z), up = h * .04, foot = h * (big ? .13 : .055), T = len + up, N = big ? 46 : 20, M = 14, P3 = [], I = [], w1 = r() * TAU, w2 = r() * TAU, room = Math.max(h * .012, Math.min(xl, xr) * .9 + Math.abs(xr - xl) * .12), side = Math.max(-1, Math.min(1, (xr - xl) / (h * .1))), bead = big ? 1.55 + .5 * r() : 1.15;
    for (let i = 0; i <= N; i++) {
      const s = T * (1 - Math.cos(Math.PI * i / N)) / 2, k = Math.max(0, 1 - s / foot) ** 2.2, e = Math.max(0, 1 - (T - s) / (h * .085)), lump = 1 + .13 * Math.sin(s / h * 31 + w1) + .09 * Math.sin(s / h * 67 + w2); let q = R * lump * (1 - .28 * s / T); if (join) q *= 1 + 2.4 * Math.max(0, 1 - (T - s) / (h * .07)) ** 2; else q *= 1 + (bead - 1) * e * e * (3 - 2 * e);
      const cap = join ? 1 : Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (T - s) / (R * bead * 1.25)) ** 2)), inn = Math.min(1, .25 + .75 * s / up), rx = Math.max(Math.min(q * cap, room), Math.min(room, q * cap * (1 + (big ? 6 : 4) * k)) * inn), rz = q * cap * (1 + 1.2 * k) * inn, cx = A[0] + side * h * .02 * k + h * .006 * Math.sin(s / h * 6 + w2);
      for (let j = 0; j < M; j++) { const a = j / M * TAU; P3.push(cx + Math.cos(a) * rx, A[1] + up - s, A[2] + Math.sin(a) * rz); if (i < N) { const a0 = i * M + j, b0 = i * M + (j + 1) % M; I.push(a0, b0, a0 + M, b0, b0 + M, a0 + M); } }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); G.setIndex(I); G.computeVertexNormals(); O.add(P3, G.attributes.normal.array, I, (a, b, c, q) => q.push(a, b, c)); G.dispose();
  }
  const M = O.mesh(); if (M) M.userData.fitBox = M.boundingBox.clone(); return M;
}

/* ---------- screws ---------- */
/** A pan head of radius 1 with a real slot cut through it. */
const HEAD = (() => {
  const p = [], n = [], idx = [], H = .46, S = .13, f = .16, zz = q => H * Math.sqrt(Math.max(0, 1 - Math.min(1, q) ** 2.8));
  const sheet = (nu, nv, at, flip) => { const b = p.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [q, m] = at(i / nu, j / nv); p.push(...q); n.push(...V(...m).normalize().toArray()); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = b + i * (nv + 1) + j, c = a + nv + 1; flip ? idx.push(a, a + 1, c, a + 1, c + 1, c) : idx.push(a, c, a + 1, a + 1, c, c + 1); } };
  for (const s of [1, -1]) {
    sheet(20, 28, (u, v) => { const x = S + (1 - S) * Math.sin(u * Math.PI / 2), w = Math.sqrt(Math.max(0, 1 - x * x)), y = Math.sin((v - .5) * Math.PI) * w, q = Math.min(.9995, Math.hypot(x, y)), g = H * 1.4 * q ** 1.8 / Math.sqrt(Math.max(1e-4, 1 - q ** 2.8)), lip = Math.max(0, 1 - (x - S) / .05); return [[s * x, y, zz(q) - .035 * lip * lip], [s * (g * x / q - lip * 1.1), g * y / q, 1]]; }, s < 0);
    sheet(1, 14, (u, v) => { const y = (v * 2 - 1) * Math.sqrt(1 - S * S), t = zz(Math.hypot(S, y)) - .035; return [[s * S, y, mix(Math.min(f, t), t, u)], [-s, 0, .15]]; }, s < 0);
  }
  sheet(2, 14, (u, v) => { const x = (u * 2 - 1) * S, y = (v * 2 - 1) * Math.sqrt(1 - S * S); return [[x, y, Math.min(f, zz(Math.hypot(S, y)))], [0, 0, 1]]; });
  return { p, n, i: idx };
})();
/** Screws go where a fitter would put them: near the ends and corners of every letter, then evenly between. */
export function screwMesh(F, tree, h, seed, o, edge) {
  const r = rng(seed * 17 + 9), R0 = h * .042 * o.size, st = Math.max(1, Math.round(h * .018 / F.c)), W = Math.ceil(F.w / st), H = Math.ceil(F.h / st), at = (i, j) => F.d[Math.min(F.h - 1, j * st) * F.w + Math.min(F.w - 1, i * st)], seen = new Uint8Array(W * H), O = new Pile(), gap = h * .5 / Math.sqrt(Math.max(.05, o.amount));
  for (let k = 0; k < W * H; k++) {
    if (seen[k] || at(k % W, k / W | 0) <= 0) continue; const Q = [k], C = []; seen[k] = 1; let mx = 0, cx = 0, cy = 0;
    while (Q.length) { const q = Q.pop(), i = q % W, j = q / W | 0, d = at(i, j); C.push([i, j, d]); mx = Math.max(mx, d); cx += i; cy += j; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b, w = y * W + x; if (x >= 0 && y >= 0 && x < W && y < H && !seen[w] && at(x, y) > 0) { seen[w] = 1; Q.push(w); } } }
    const R = Math.min(R0, (mx - edge) * .8); if (C.length < 12 || R < R0 * .4) continue; const need = Math.min(edge + R * 1.3, mx * .96), L = C.filter(c => c[2] >= need); if (!L.length) continue; cx /= C.length; cy /= C.length;
    const far = new Float32Array(L.length).fill(1e9); let best = 0, bd = -1; L.forEach((c, i) => { const d = Math.hypot(c[0] - cx, c[1] - cy); if (d > bd) { bd = d; best = i; } });
    for (let m = 0; m < 60; m++) {
      const c = L[best], x = (c[0] * st - (F.w - 1) / 2) * F.c, y = ((F.h - 1) / 2 - c[1] * st) * F.c, A = r() * TAU;
      for (const s of [1, -1]) { const hit = tree?.ray(V(x, y, s * 50), V(0, 0, -s), 100); if (!hit) continue; const N = hit.normal; if (N.dot(V(0, 0, s)) < 0) N.negate(); if (Math.abs(N.z) > .95) N.set(0, 0, s); const X = V(Math.cos(A), Math.sin(A), 0).addScaledVector(N, -N.x * Math.cos(A) - N.y * Math.sin(A)).normalize(), Y = N.clone().cross(X), B = hit.point.clone().addScaledVector(N, -R * .03);
        O.add(HEAD.p, HEAD.n, HEAD.i, (a, b, e, out, t) => { const k = t ? R : 1, g = t ? B : V(); out.push(g.x + (X.x * a + Y.x * b + N.x * e) * k, g.y + (X.y * a + Y.y * b + N.y * e) * k, g.z + (X.z * a + Y.z * b + N.z * e) * k); }); }
      bd = -1; L.forEach((q, i) => { far[i] = Math.min(far[i], Math.hypot(q[0] - c[0], q[1] - c[1]) * st * F.c); if (far[i] > bd) { bd = far[i]; best = i; } }); if (bd < gap) break;
    }
  }
  return O.mesh();
}

/* ---------- cobwebs ---------- */
const put = (O, G) => O.add(G.attributes.position.array, G.attributes.normal.array, G.index.array, (x, y, z, o) => o.push(x, y, z));
/** Silk and spiders, as two meshes. */
export function webMesh(P, d, body) {
  const r = rng(d.seed * 41 + 7), w = d.web, h = P.h, T = h * .0012 * w.thick, O = new Pile(), Z = new Pile(), hubs = [], tmp = V(), few = Math.min(1, 14 / P.list.length);
  const thread = (a, b, sag, dir, t = 1, n = 5) => { const L = []; for (let i = 0; i <= n; i++) { const k = i / n; L.push(a.clone().lerp(b, k).addScaledVector(dir, sag * 4 * k * (1 - k))); } put(O, tube(L, () => T * t, false, 4)); };
  const M = (p, x, y, z) => V(...p.map(x, y, z)), basis = (p, x, y, z) => { const e = h * .02, c = M(p, x, y, z); return [M(p, x + e, y, z).sub(c).normalize(), M(p, x, y + e, z).sub(c).normalize(), M(p, x, y, z + e).sub(c).normalize(), c]; }, down = V(0, -1, 0);
  for (const p of P.list) {
    const W = p.x1 - p.x0, n = Math.round(W / h * 1.5 * w.amount * few + r() * .5);
    for (let q = 0; q < n; q++) { // a wheel in a gap: spokes to whatever they reach, then the spiral across them
      let best = null; for (let k = 0; k < 26; k++) {
        const x = mix(p.x0, p.x1, r()), y = mix(p.y0, p.y1, r()), e = P.at(x, y); if (e > -h * .012 || e < -h * .2) continue; const [X, Y, N, c] = basis(p, x, y, mix(p.z0, p.z1, .62 + .42 * r())); if (hubs.some(u => u.c.distanceTo(c) < h * .3)) continue;
        X.addScaledVector(N, (r() - .5) * .9).normalize(); Y.addScaledVector(N, (r() - .5) * .9).normalize(); const S = [], m = 16 + Math.floor(r() * 9), R = h * (.28 + .3 * r()) * w.size; for (let i = 0; i < m; i++) { const a = (i + (r() - .5) * .55) / m * TAU, D = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(Y, Math.sin(a)).normalize(), t = body?.ray(c, D, R); S.push(t && t.distance > h * .025 ? { D, l: t.distance } : null); }
        const got = S.filter(Boolean).length, sc = got + S.reduce((s, v) => s + (v?.l || 0), 0) / h * 3; if (got > 6 && got < m + .5 && (!best || sc > best.sc)) best = { sc, S, c, N: X.clone().cross(Y).normalize(), X }; }
      if (!best) continue; hubs.push(best); const { S, c } = best, step = h * (.024 + .012 * r()) * Math.sqrt(w.size), at = (s, t) => c.clone().addScaledVector(s.D, t);
      for (const s of S) if (s) thread(c, at(s, s.l + T * 2), s.l * .02 * r(), down, 1.15);
      S.forEach((s, i) => { const u = S[(i + 1) % S.length]; if (!s || !u) return; const end = Math.min(s.l, u.l) * (.75 + .25 * r()); for (let t = step * (1.2 + r() * .3); t < end; t += step * (.85 + .35 * r())) { if (r() < .16) continue; const a = at(s, t), b = at(u, t + step * .9 * (r() - .5) * (.3 + t / end)), L = a.distanceTo(b); tmp.copy(c).sub(a.clone().lerp(b, .5)).normalize(); thread(a, b, L * (.1 + .08 * r()), tmp.clone(), .72, 4); } });
      for (let i = 0; i < 14; i++) { const u = S[Math.floor(r() * S.length)], v = S[Math.floor(r() * S.length)]; if (!u || !v || u === v || u.D.dot(v.D) < -.2) continue; thread(at(u, u.l * (.35 + .65 * r())), at(v, v.l * (.35 + .65 * r())), h * .02 * r(), down, .55 + .5 * r(), 7); } // stray lines make it look lived in
    }
    const m = Math.round(W / h * 2 * w.amount * few + r() * .4);
    for (let q = 0; q < m; q++) for (let k = 0; k < 24; k++) { // long lines from one letter to the next, fanning out
      const s = r() < .75 ? 1 : -1, a = rim(P, p, r, s), b = rim(P, p, r, s), g = Math.abs(a[0] - b[0]) / h; if (g < .3 || g > 1.5 * w.size) continue; const z = () => mix(p.z0, p.z1, .45 + .5 * r()), A = M(p, a[0], a[1], z()), B = M(p, b[0], b[1], z()), N = V(); if (body && [.25, .5, .75].some(t => { const e = body.at(tmp.copy(A).lerp(B, t), h * .04, N); return e < h * .012; })) continue;
      const c = 4 + Math.floor(r() * 4), L = []; for (let i = 0; i < c; i++) { const e = () => V(r() - .5, r() - .5, r() - .5), on = q => body?.near(q, h) || q, u = on(A.clone().addScaledVector(e(), h * .05)), v = on(B.clone().addScaledVector(e(), h * .22)), sg = h * (.012 + .06 * r()); L.push([u, v, sg]); thread(u, v, sg, down, .9, 12); }
      const on = (l, t) => l[0].clone().lerp(l[1], t).addScaledVector(down, l[2] * 4 * t * (1 - t)); for (let i = 0; i < c * 3; i++) { const t = .15 + .8 * r(), j = Math.floor(r() * (c - 1)); thread(on(L[j], t), on(L[j + 1], Math.min(.98, t + (r() - .5) * .1)), h * .004, down, .65, 3); } break; }
  }
  for (let q = 0; q < Math.round(w.spiders); q++) { // some sit in their web, the rest walk on the letters
    const s = h * .072 * w.body * (.75 + .6 * r()), u = q % 3 === 0 && hubs.length ? hubs.splice(Math.floor(r() * hubs.length), 1)[0] : null, F = V(r() - .5, r() - .5, r() - .5); if (u) { spider(Z, u.c, u.N, F, s, r); continue; }
    for (let k = 0; k < 60; k++) { const p = P.list[Math.floor(r() * P.list.length)], x = mix(p.x0, p.x1, r()), y = mix(p.y0, p.y1, r()), e = P.at(x, y), front = q % 2; let t; if (front) { if (e < s * 1.1) continue; const [, , N, c] = basis(p, x, y, p.z1 + h * .3); t = body?.ray(c, N.negate(), h); } else { if (e > -h * .02 || e < -h * .3) continue; const [X, Y, , c] = basis(p, x, y, mix(p.z0, p.z1, .25 + .5 * r())), a = r() * TAU; t = body?.ray(c, X.multiplyScalar(Math.cos(a)).addScaledVector(Y, Math.sin(a)), h * .4); if (t && t.distance < h * .02) continue; }
      if (t) { spider(Z, t.point, t.normal, F, s, r); break; } }
  }
  return [O.mesh(), Z.mesh()];
}
const EGG = new THREE.SphereGeometry(1, 20, 14);
function spider(O, c, up, f, s, r) {
  const N = up.clone().normalize(), Y = f.clone().addScaledVector(N, -f.dot(N)).normalize(), X = Y.clone().cross(N), to = (x, y, z) => c.clone().addScaledVector(X, x * s).addScaledVector(Y, y * s).addScaledVector(N, z * s);
  const egg = (x, y, z, a, b, e, tip = 0) => O.add(EGG.attributes.position.array, EGG.attributes.normal.array, EGG.index.array, (u, v, w, o, t) => { const k = 1 + tip * v; let q; if (t) q = to(x + u * a * k, y + v * b, z + w * e * k); else q = V().addScaledVector(X, u / a).addScaledVector(Y, v / b).addScaledVector(N, w / e).normalize(); o.push(q.x, q.y, q.z); });
  egg(0, -.52, .36, .36, .5, .34, -.18); egg(0, .16, .28, .24, .3, .18, -.12); egg(0, .44, .27, .13, .12, .11);
  const leg = (P, R) => put(O, tube(new THREE.CatmullRomCurve3(P.map(q => to(...q)), false, 'catmullrom', .25).getPoints(16), i => s * R * (1.15 - i / 16 * .85) * (1 + .25 * Math.exp(-(((i - 6) / 1.4) ** 2))), false, 7));
  for (const e of [1, -1]) { for (let i = 0; i < 4; i++) { const a = [.95, .35, -.3, -.9][i] + (r() - .5) * .22, l = [1.5, 1.2, 1.15, 1.5][i] * (.92 + .16 * r()), ca = Math.cos(a) * e, sa = Math.sin(a), b = [.14 * e, .3 - i * .11, .27], q = (t, z) => [b[0] + ca * l * t, b[1] + sa * l * t, z]; leg([b, q(.2, .5), q(.42, .74 + r() * .1), q(.7, .4), q(.92, .06), q(1, .015)], .05); } leg([[.07 * e, .5, .25], [.12 * e, .62, .3], [.1 * e, .74, .12]], .035); }
}
