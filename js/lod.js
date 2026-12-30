// Moving letters, drawn sparingly: a letter outside the picture is skipped, a small one is drawn with a coarser net, and the nearest go first so that what they hide costs nothing.
// Only what reaches the screen is thinned. The mesh itself stays whole for the path tracer, exports and picking.
import * as THREE from 'three';

const STEP = [1, 2, 4, 8, 16], P0 = new THREE.Matrix4(), F = new THREE.Frustum(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), B = new THREE.Sphere();
/** The same letter with fewer corners: wherever the surface hardly turns, a whole patch shares one; rims and bends keep theirs. `s` is the smallest patch (0: leave as is), `cos` how far a patch may turn.
 Rim and wall pick the same corner, so no gap opens between them. */
function thin(X, N, I, base, n, idx, cell, s, cos, bent) {
  const rep = Uint32Array.from({ length: n }, (_, j) => j), better = (a, b) => { const ea = I[(base + a) * 2] === 0, eb = I[(base + b) * 2] === 0; if (ea !== eb) return ea; const i = (base + a) * 3, j = (base + b) * 3; return (X[i] - X[j] || X[i + 1] - X[j + 1]) < 0; };
  let left = Uint32Array.from(rep); const cells = z => { const by = new Map(); for (const j of left) { const i = (base + j) * 3, q = I[(base + j) * 2 + 1], k = ((Math.floor(X[i] / z) + 4096) * 8192 + Math.floor(X[i + 1] / z) + 4096) * 8192 + (Math.floor(X[i + 2] / z) & 1023) * 8 + (q === 0 ? 0 : q === .5 ? 1 : q === 1 ? 2 : q === 2 ? 3 : 4), g = by.get(k); if (g) g.push(j); else by.set(k, [j]); } return by.values(); };
  for (const f of [16, 8, 4, 2]) { const z = cell * f * Math.max(1, s); if (f * s > 48) continue; const rest = [];
    for (const g of cells(z)) { let x = 0, y = 0, w = 0, ok = g.length > 1; for (const j of g) { const i = (base + j) * 3; if (bent[j] || I[(base + j) * 2] < z * .5) { ok = false; break; } x += N[i]; y += N[i + 1]; w += N[i + 2]; }
      if (ok) { const l = Math.hypot(x, y, w) || 1; for (const j of g) { const i = (base + j) * 3; if (N[i] * x + N[i + 1] * y + N[i + 2] * w < cos * l) { ok = false; break; } } } if (ok) for (const j of g) rep[j] = g[0]; else for (const j of g) rest.push(j); } left = rest; }
  if (s > 0) for (const g of cells(cell * s)) { let k = g[0]; for (const j of g) if (better(j, k)) k = j; for (const j of g) rep[j] = k; }
  const out = []; for (let t = 0; t < idx.length; t += 3) { const a = rep[idx[t]], b = rep[idx[t + 1]], c = rep[idx[t + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); } return out;
}
/** Corners on a bend, and those right beside one: a patch that reached them would smear the bend over its whole width. */
function bends(N, base, n, idx) {
  let on = new Uint8Array(n); const dot = (a, b) => { const i = (base + a) * 3, j = (base + b) * 3; return N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2]; };
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (Math.min(dot(a, b), dot(b, c), dot(a, c)) < .9992) on[a] = on[b] = on[c] = 1; }
  for (let k = 0; k < 2; k++) { const w = on.slice(); for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (on[a] | on[b] | on[c]) w[a] = w[b] = w[c] = 1; } on = w; } return on;
}
/** Machinery seen from afar: corners of one colour that share a cell of size `z` become one, so parts smaller than that are gone. */
function crowd(X, K, base, n, idx, z) {
  const by = new Map(), rep = new Uint32Array(n), out = []; for (let j = 0; j < n; j++) { const i = (base + j) * 3, k = (((Math.floor(X[i] / z) + 4096) * 8192 + Math.floor(X[i + 1] / z) + 4096) * 1024 + (Math.floor(X[i + 2] / z) & 1023)) * 128 + (Math.round(K[i + 1]) & 15) * 8 + (Math.floor(K[i + 2] * 7.99) & 7), g = by.get(k); if (g === undefined) { by.set(k, j); rep[j] = j; } else rep[j] = g; }
  for (let t = 0; t < idx.length; t += 3) { const a = rep[idx[t]], b = rep[idx[t + 1]], c = rep[idx[t + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); } return out;
}
/** Everything needed to draw geometry `o`, whose copies are listed in userData.parts, piece by piece. */
function build(o) {
  const { parts, flat } = o.userData, X = o.attributes.position.array, I = o.attributes.aInfo.array, src = o.index.array, kinds = new Map(); let e = 0, ne = 0;
  { const p = parts[0], m = Math.max(3, Math.floor(p.nq / 1500) * 3); for (let t = p.q; t < p.q + p.nq; t += m) { const a = src[t] * 3, b = src[t + 1] * 3; e += Math.hypot(flat[a] - flat[b], flat[a + 1] - flat[b + 1]); ne++; } } const cell = o.userData.whole || o.userData.cell || Math.max(1e-4, e / Math.max(1, ne));
  for (const p of parts) if (!kinds.has(p.k)) { const own = new Uint32Array(p.nq); for (let j = 0; j < p.nq; j++) own[j] = src[p.q + j] - p.b; if (o.userData.whole) { const L = [own], K = o.attributes.aK.array; for (let s = 1; s < STEP.length; s++) { const c = crowd(flat, K, p.b, p.nv, own, cell * STEP[s]); if (c.length < L.at(-1).length * .85) L.push(c); else L.push(L.at(-1)); } kinds.set(p.k, L); continue; }
    if (o.attributes.aFly) { /* loose pieces are never merged with each other: each gets fewer corners, and is left out once it is too small to see */ const W = o.attributes.aFly.array, R = o.attributes.aFrom.array, L = [own], ids = new Map(), id = new Uint32Array(p.nv); for (let j = 0; j < p.nv; j++) { const w = W[(p.b + j) * 4 + 3]; let v = ids.get(w); if (v === undefined) ids.set(w, v = ids.size); id[j] = v; }
      for (let s = 1; s < STEP.length; s++) { const c = [], z = cell * STEP[s], by = new Map(), rep = new Uint32Array(p.nv); for (let j = 0; j < p.nv; j++) { const i = (p.b + j) * 3, k = ((id[j] * 2048 + (Math.floor(flat[i] / z) & 2047)) * 2048 + (Math.floor(flat[i + 1] / z) & 2047)) * 256 + (Math.floor(flat[i + 2] / z) & 255), g = by.get(k); if (g === undefined) { by.set(k, j); rep[j] = j; } else rep[j] = g; }
        for (let t = 0; t < own.length; t += 3) { const j = (p.b + own[t]) * 4 + 3; if (W[j] >= 1 && R[j] <= z * .5) continue; const a = rep[own[t]], b = rep[own[t + 1]], d = rep[own[t + 2]]; if (a !== b && b !== d && a !== d) c.push(a, b, d); } L.push(c.length < 60 ? L.at(-1) : c); } kinds.set(p.k, L); continue; }
    const N = o.attributes.normal.array, bent = bends(N, p.b, p.nv, own), L = [thin(flat, N, I, p.b, p.nv, own, cell, 0, .9996, bent)]; for (let s = 1; s < STEP.length; s++) { const c = thin(flat, N, I, p.b, p.nv, own, cell, STEP[s], [1, .998, .995, .985, .97][s], bent); if (c.length > L.at(-1).length * .8 || c.length < 60) break; L.push(c); } kinds.set(p.k, L); }
  let n = 0; for (const p of parts) for (const l of kinds.get(p.k)) n += l.length; const all = new Uint32Array(n); let q = 0;
  const list = parts.map(p => { const v = V.set(0, 0, 0).clone(); for (let j = 0; j < p.nv; j++) { const i = (p.b + j) * 3; v.x += X[i]; v.y += X[i + 1]; v.z += X[i + 2]; } v.multiplyScalar(1 / Math.max(1, p.nv)); let r = 0; for (let j = 0; j < p.nv; j++) { const i = (p.b + j) * 3; r = Math.max(r, (X[i] - v.x) ** 2 + (X[i + 1] - v.y) ** 2 + (X[i + 2] - v.z) ** 2); }
    return { i: p.i - 1, c: v, r: Math.sqrt(r), at: kinds.get(p.k).map(l => { const s = q; for (let j = 0; j < l.length; j++) all[q++] = l[j] + p.b; return [s * 4, l.length]; }) }; });
  const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(all, 1)); g.boundingBox = o.boundingBox; g.boundingSphere = o.boundingSphere;
  g.userData.lod = { list, cell, from: o.index, ver: o.index.version, C: new Int32Array(list.length), S: new Int32Array(list.length), n: 0 }; o.addEventListener('dispose', () => g.dispose()); return g;
}
/** Choose the pieces for one look through `cam`, `px` pixels high. A net finer than `fine` pixels is a waste. */
function pick(L, tab, mesh, cam, px, fine, cull, sort) {
  const d = tab.image.data, W = mesh.matrixWorld, sc = W.getMaxScaleOnAxis(), pe = cam.projectionMatrix.elements, ortho = pe[15] === 1, E = cam.matrixWorldInverse.elements; if (cull) F.setFromProjectionMatrix(P0.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const seen = [];
  for (const p of L.list) {
    const o = p.i * 16, k = 1 + d[o + 7]; if (k <= .002) continue; Q.fromArray(d, o); B.center.copy(p.c).applyQuaternion(Q).multiplyScalar(k); B.center.x += d[o + 4]; B.center.y += d[o + 5]; B.center.z += d[o + 6]; B.center.applyMatrix4(W); B.radius = p.r * k * sc * 1.02; if (cull && !F.intersectsSphere(B)) continue;
    const c = B.center, z = -(E[2] * c.x + E[6] * c.y + E[10] * c.z + E[14]), near = Math.max(.02, z - B.radius), u = L.cell * k * sc * pe[5] * px / 2 / (ortho ? 1 : near); let s = 0; while (s < p.at.length - 1 && u * STEP[s + 1] <= fine) s++; seen.push([near, p.at[s]]);
  }
  if (sort) seen.sort((a, b) => a[0] - b[0]); L.n = seen.length; seen.forEach((q, i) => { L.S[i] = q[1][0]; L.C[i] = q[1][1]; });
}
/** Teach the context to draw a list of pieces where three.js asks for one whole mesh. */
function teach(gl) {
  if (gl.pieces !== undefined) return; gl.pieces = null; const one = gl.drawElements.bind(gl), many = gl.getExtension('WEBGL_multi_draw');
  gl.drawElements = (mode, n, type, at) => { const L = gl.pieces; if (!L) return one(mode, n, type, at); if (!L.n) return; if (many) many.multiDrawElementsWEBGL(mode, L.C, 0, type, L.S, 0, L.n); else for (let i = 0; i < L.n; i++) one(mode, L.C[i], type, L.S[i]); };
}
/** Swap the thin nets in, run `go`, and put the whole ones back. `items`: [mesh, table]. */
export function sparing(renderer, items, height, fine, go) {
  const gl = renderer.getContext(), back = []; teach(gl);
  for (const [m, tab] of items) {
    const o = m.geometry; if (!o.userData.parts || !o.index || o.index.array.length < 3000 || !tab?.image?.data) continue; let g = o.userData.net; if (g && (g.userData.lod.from !== o.index || g.userData.lod.ver !== o.index.version)) { g.dispose(); g = null; } g ||= o.userData.net = build(o);
    for (const k in o.attributes) if (g.attributes[k] !== o.attributes[k]) g.setAttribute(k, o.attributes[k]); const L = g.userData.lod; m.geometry = g; back.push([m, o]);
    m.onBeforeRender = (r, s, cam, geo, mat) => { if (geo !== g) return; const t = r.getRenderTarget(); pick(L, tab, m, cam, t ? t.height : height, fine > 2 && t && t.height < height * .9 ? fine * 4 : fine, true, !mat.transparent); gl.pieces = L; }; m.onAfterRender = () => { gl.pieces = null; };
    m.onBeforeShadow = (r, ob, cam, sh, geo) => { if (geo !== g) return; pick(L, tab, m, sh, r.getRenderTarget()?.height || 1024, 3, false, true); gl.pieces = L; }; m.onAfterShadow = () => { gl.pieces = null; };
  }
  try { go(); } finally { gl.pieces = null; for (const [m, o] of back) { m.geometry = o; delete m.onBeforeRender; delete m.onAfterRender; delete m.onBeforeShadow; delete m.onAfterShadow; } }
}
