// Magnetic liquid: spikes with wide, flowing feet, spread evenly over the letters, that swell and sink as if a magnet passed behind them.
import * as THREE from 'three';
import { fbm2 } from './shape.js';

const TAU = Math.PI * 2; let geo;
/** One spike, 1 wide at the foot and 1 high, thinning fast so neighbours melt into each other. */
function spike() {
  if (geo) return geo; const R = 22, A = 18, P = [], N = [], I = [], H = r => .72 * Math.max(0, 1 - Math.sqrt(r * r + .0009)) ** 2.8 + .28 * (1 - r * r) ** 2.4;
  for (let i = 0; i <= R; i++) { const r = (i / R) ** 1.7, d = (H(Math.min(1, r + 1e-3)) - H(Math.max(0, r - 1e-3))) / (Math.min(1, r + 1e-3) - Math.max(0, r - 1e-3)); for (let j = 0; j < A; j++) { const a = j / A * TAU, k = i ? -d : 0, l = Math.hypot(k, 1); P.push(Math.cos(a) * r, Math.sin(a) * r, H(r)); N.push(Math.cos(a) * k / l, Math.sin(a) * k / l, 1 / l); } }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const a = i * A + j, b = i * A + (j + 1) % A; I.push(a, a + A, b, b, a + A, b + A); }
  geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setIndex(I); return geo;
}
/** How the surface curves at sample i, from its neighbours: the direction it bends most, and how much along and across. */
function bend(S, i, near, N, X, Y, r) {
  let a = 1e-9, b = 0, c = 1e-9, p = 0, q = 0, t = 0, u = 0;
  for (const j of near) { const o = i * 3, k = j * 3, dx = S.p[k] - S.p[o], dy = S.p[k + 1] - S.p[o + 1], dz = S.p[k + 2] - S.p[o + 2]; if (dx * dx + dy * dy + dz * dz > r * r || S.o[k] * N.x + S.o[k + 1] * N.y + S.o[k + 2] * N.z < .25) continue;
    const x = dx * X.x + dy * X.y + dz * X.z, y = dx * Y.x + dy * Y.y + dz * Y.z, l = Math.hypot(S.o[k], S.o[k + 1], S.o[k + 2]) || 1, m = (S.o[k] * X.x + S.o[k + 1] * X.y + S.o[k + 2] * X.z) / l, n = (S.o[k] * Y.x + S.o[k + 1] * Y.y + S.o[k + 2] * Y.z) / l; a += x * x; b += x * y; c += y * y; p += m * x; q += m * y; t += n * x; u += n * y; }
  const D = a * c - b * b + 1e-14, xx = (p * c - q * b) / D, yy = (u * a - t * b) / D, xy = ((q * a - p * b) / D + (t * c - u * b) / D) / 2, m = (xx + yy) / 2, d = Math.hypot((xx - yy) / 2, xy); return [Math.atan2(2 * xy, xx - yy) / 2, m + d, m - d];
}
export function makeFerro(G, p, seed, sample, keep) {
  const gap = .5 / Math.sqrt(Math.max(4, p.count)), n0 = Math.min(60000, 8000 + p.count * 220 | 0), S = sample(G, n0, seed + 11, false, keep), all = new Map(), cell = new Map(), key = (x, y, z) => x * 73856093 ^ y * 19349663 ^ z * 83492791, f = v => Math.floor(v / gap), at = [], q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), N = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), M = new THREE.Matrix4(), P = new THREE.Vector3(), W = new THREE.Color(1, 1, 1);
  const round = (H, x, y, z) => { const o = []; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) o.push(...(H.get(key(f(x) + u, f(y) + v, f(z) + w)) || [])); return o; }, put1 = (H, i) => { const k = key(f(S.p[i * 3]), f(S.p[i * 3 + 1]), f(S.p[i * 3 + 2])); (H.get(k) || H.set(k, []).get(k)).push(i); }, field = (x, y, z) => fbm2(x * 3.2 + seed, y * 3.2 + z * 2) - .24 - .3 * Math.min(1, p.mess);
  for (let i = 0; i < n0; i++) { put1(all, i); const x = S.p[i * 3], y = S.p[i * 3 + 1], z = S.p[i * 3 + 2]; if (field(x, y, z) < 0 || round(cell, x, y, z).some(j => (S.p[j * 3] - x) ** 2 + (S.p[j * 3 + 1] - y) ** 2 + (S.p[j * 3 + 2] - z) ** 2 < gap * gap)) continue; put1(cell, i); at.push(i); }
  const g = spike().clone(), K = new Float32Array(Math.max(1, at.length) * 2), o = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial(), Math.max(1, at.length)), base = o.userData.base = []; o.count = at.length; o.userData.kind = 'ferro'; o.userData.bend = K;
  let c = 0; at.forEach(i => { const j = c;
    P.fromArray(S.p, i * 3); N.fromArray(S.o, i * 3).normalize(); const r = S.r.subarray(i * 4, i * 4 + 4), near = round(all, P.x, P.y, P.z); q.setFromUnitVectors(Z, N); X.set(1, 0, 0).applyQuaternion(q); Y.set(0, 1, 0).applyQuaternion(q); const [ang, k1, k2] = bend(S, i, near, N, X, Y, gap * .8), x = X.clone().multiplyScalar(Math.cos(ang)).addScaledVector(Y, Math.sin(ang)); Y.crossVectors(N, x);
    let h = p.len * Math.min(1.3, .3 + 2.6 * Math.max(0, field(P.x, P.y, P.z))) * (.85 + r[0] * .3); for (let t = 1; t * gap < h * 2.6; t++) if (round(all, P.x + N.x * t * gap, P.y + N.y * t * gap, P.z + N.z * t * gap).some(j => S.o[j * 3] * N.x + S.o[j * 3 + 1] * N.y + S.o[j * 3 + 2] * N.z < -.4 && (S.p[j * 3] - P.x) * N.x + (S.p[j * 3 + 1] - P.y) * N.y + (S.p[j * 3 + 2] - P.z) * N.z > gap * .5)) { h = Math.min(h, t * gap * .3); break; } // no room across a narrow hole
    h *= .42 + .58 * Math.min(1, 1.25 * Math.hypot(N.x, N.y)); if (h < p.len * .16) return; c++; // the outline bristles, the face stays readable
    const w = gap * (.62 + .3 * Math.min(1, h / p.len)), lim = .75 / w; K[j * 2] = Math.max(-lim, Math.min(lim, k1)); K[j * 2 + 1] = Math.max(-lim, Math.min(lim, k2)); M.makeBasis(x.multiplyScalar(w), Y.multiplyScalar(w), N).setPosition(P.addScaledVector(N, -gap * .012)); base.push({ m: M.toArray(), h, x: P.x, y: P.y, r: r[3] }); o.setColorAt(j, W);
  });
  o.count = c; g.setAttribute('aK', new THREE.InstancedBufferAttribute(K, 2)); const cut = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aK;').replace('#include <beginnormal_vertex>', `vec2 sz=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));vec3 objectNormal=normalize(normal+vec3(aK*position.xy*sz.x*sz.x/sz.y,0.)*smoothstep(0.,.4,length(position.xy)));`).replace('#include <begin_vertex>', `vec2 sy=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));vec3 transformed=position;transformed.z-=.5*dot(aK,position.xy*position.xy)*sy.x*sy.x/sy.y;`); };
  o.material.onBeforeCompile = cut; o.material.customProgramCacheKey = () => 'ferro1'; o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); o.customDepthMaterial.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aK;').replace('#include <begin_vertex>', 'vec2 sy=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));vec3 transformed=position;transformed.z-=.5*dot(aK,position.xy*position.xy)*sy.x*sy.x/sy.y;'); };
  o.castShadow = o.receiveShadow = true; o.frustumCulled = false; put(o, 0, 0, 0); return o;
}
/** Where a vertex of one spike really is, with its foot laid along the surface. For anything that reads the spikes as plain triangles. */
export function footed(m, i, v, n) { const e = m.instanceMatrix.array, o = i * 16, w2 = e[o] ** 2 + e[o + 1] ** 2 + e[o + 2] ** 2, h = Math.hypot(e[o + 8], e[o + 9], e[o + 10]), a = m.userData.bend[i * 2], b = m.userData.bend[i * 2 + 1], f = Math.min(1, Math.hypot(v.x, v.y) / .4); n.set(n.x + a * v.x * w2 / h * f, n.y + b * v.y * w2 / h * f, n.z).normalize(); v.z -= .5 * (a * v.x * v.x + b * v.y * v.y) * w2 / h; }
function put(o, sway, a, b) {
  const A = o.instanceMatrix.array; o.userData.base.forEach((s, i) => { const k = 1 - sway * .85 * (.5 + .32 * Math.sin(a + s.x * 3.4 - s.y * 2.1) + .18 * Math.sin(b + s.r * TAU)), h = s.h * Math.max(.06, k); for (let j = 0; j < 16; j++) A[i * 16 + j] = j > 7 && j < 11 ? s.m[j] * h : s.m[j]; }); o.instanceMatrix.needsUpdate = true;
}
export function breathe(g, p, t, pose, dur) { const f = v => pose == null ? t * v * TAU % TAU : TAU * (pose * Math.max(1, Math.round(v * dur)) % 1); g.children.forEach(o => o.userData.base && put(o, Math.min(1, p.sway), f(.35), f(.6))); }
/** The spikes are the same liquid as the letter they stand on. */
export function dressFerro(g, m) { for (const o of g.children) { const q = o.material; q.color.copy(m.color); for (const k of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'envMapIntensity', 'iridescence', 'iridescenceIOR']) q[k] = m[k]; q.iridescenceThicknessRange = m.iridescenceThicknessRange; } }
