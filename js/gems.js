// Pavé setting: real cut stones, the beads that hold them, and the bright frame around every face.
import * as THREE from 'three';

let CUT, FLAT, BEAD;
/** Round brilliant, girdle radius 1, girdle at z = 0. The flat version stops at the girdle, for stones laid on top of metal. */
function brilliant(flat) {
  const ring = (n, r, z, o = 0) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
  const T = ring(8, .55, .33), M = ring(8, .8, .19, .5), G = ring(16, 1, .03), g = ring(16, 1, -.03), t = [], tri = (a, b, c) => t.push(...a, ...b, ...c);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, k = (i + 7) % 8, a = G[i * 2], b = G[i * 2 + 1], c = G[(i * 2 + 2) % 16]; if (i > 0 && i < 7) tri(T[0], T[i], T[i + 1]);
    tri(T[i], M[i], T[j]); tri(T[i], M[k], a); tri(T[i], a, M[i]); tri(M[i], a, b); tri(M[i], b, c);
  }
  for (let i = 0; i < 16; i++) { const j = (i + 1) % 16; tri(G[i], g[i], g[j]); tri(G[i], g[j], G[j]); if (flat) tri(g[i], [0, 0, -.03], g[j]); }
  if (!flat) { const L = ring(8, .26, -.66, .5), C = [0, 0, -.88]; for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, a = g[i * 2], b = g[i * 2 + 1], c = g[(i * 2 + 2) % 16]; tri(a, L[i], b); tri(b, L[i], c); tri(c, L[i], L[j]); tri(L[i], C, L[j]); } }
  const G3 = new THREE.BufferGeometry(); G3.setAttribute('position', new THREE.Float32BufferAttribute(t, 3)); G3.computeVertexNormals(); return G3;
}

/** Stones packed on the front face: a staggered grid first, then smaller ones pushed into what is left along the edge. */
function packFace(F, r, gap, rim) {
  const at = (x, y) => { const u = Math.round(x / F.c + (F.w - 1) / 2), v = Math.round((F.h - 1) / 2 - y / F.c); return u < 0 || v < 0 || u >= F.w || v >= F.h ? -9 : F.d[v * F.w + u]; };
  const W = F.w * F.c / 2, H = F.h * F.c / 2, S = r * 2 * (1 + gap), out = [], cell = new Map(), key = (x, y) => (Math.floor(x / S) + 4096) * 8192 + Math.floor(y / S) + 4096;
  const add = (x, y, q) => { out.push([x, y, q]); const k = key(x, y); cell.has(k) ? cell.get(k).push([x, y, q]) : cell.set(k, [[x, y, q]]); };
  const free = (x, y, q) => { const a = Math.floor(x / S), b = Math.floor(y / S); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of cell.get((a + i + 4096) * 8192 + b + j + 4096) || []) if (Math.hypot(s[0] - x, s[1] - y) < (s[2] + q) * (1 + gap * .8)) return false; return true; };
  const beads = [], hy = S * .866; let row = 0;
  for (let y = -H; y < H; y += hy, row++) for (let x = -W + (row & 1) * S / 2; x < W; x += S) { if (at(x, y) > rim + r * .94) { add(x, y, r); } if (at(x + S / 2, y + hy / 3) > rim + r * .25) beads.push([x + S / 2, y + hy / 3]); if (at(x, y + hy * 2 / 3) > rim + r * .25) beads.push([x, y + hy * 2 / 3]); }
  for (const k of [.72, .5, .36]) { const q = r * k, st = r * .3; for (let y = -H; y < H; y += st) for (let x = -W; x < W; x += st) { const d = at(x, y); if (d > rim + q * .95 && d < rim + r * 3.2 && free(x, y, q)) add(x, y, q); } }
  return { stones: out, beads: beads.filter(b => free(b[0], b[1], r * .02)) };
}
/** Walk an outline loop, find its corners and hand back evenly spread seats between them. */
function walkLoop(L, r) {
  const n = L.length; if (n < 8) return { runs: [], corners: [] }; const s = [0]; for (let i = 1; i <= n; i++) s.push(s[i - 1] + Math.hypot(L[i % n][0] - L[i - 1][0], L[i % n][1] - L[i - 1][1])); const len = s[n], w = Math.max(2, Math.round(.014 / (len / n)));
  const turn = L.map((_, i) => { const a = L[(i - w + n) % n], b = L[(i + w) % n]; return Math.acos(Math.max(-1, Math.min(1, a[2] * b[2] + a[3] * b[3]))); }), corners = [];
  for (let i = 0; i < n; i++) if (turn[i] > .7) { let top = true; for (let j = -w * 2; j <= w * 2; j++) { const t = turn[(i + j + n) % n]; if (t > turn[i] || (t === turn[i] && j < 0)) { top = false; break; } } if (top) corners.push(i); }
  const at = q => { q = ((q % len) + len) % len; let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; s[m] <= q ? lo = m : hi = m; } const f = (q - s[lo]) / Math.max(1e-9, s[lo + 1] - s[lo]), a = L[lo], b = L[(lo + 1) % n]; return [0, 1, 2, 3].map(k => a[k] * (1 - f) + b[k] * f); };
  const runs = corners.length ? corners.map((c, i) => { const a = s[c], b = i + 1 < corners.length ? s[corners[i + 1]] : s[corners[0]] + len; return [a + r * .75, b - r * .75, false]; }) : [[0, len, true]];
  return { runs: runs.filter(q => q[1] - q[0] > r * 1.6), corners: corners.map(i => L[i]), at };
}

const FIRE = /* glsl */`
 { vec3 V=normalize(vViewPosition),N=normalize(normal);float f0=.17,fr=f0+(1.-f0)*pow(1.-saturate(dot(N,V)),5.);vec3 I=refract(-V,N,1./2.42);
  float a0=atan(vL.y,vL.x),st=.7853982;float k=floor(a0/st+.5)*st+(fract(sin(dot(vSd,vec2(12.98,78.23)))*43758.5)-.5)*.2;
  vec3 n1=normalize(vTm*vec3(cos(k)*.66,sin(k)*.66,.75)),n2=normalize(vTm*vec3(-cos(k+.39)*.66,-sin(k+.39)*.66,.75));
  vec3 r=reflect(reflect(I,n1),n2),up=normalize(vTm*vec3(0.,0.,1.));vec3 c=vec3(0.);
  #ifdef USE_ENVMAP
  for(int i=0;i<3;i++){vec3 o=refract(r,-N,2.36+float(i)*.06*uFire);if(dot(o,o)<.01)o=reflect(r,-up);if(dot(o,up)<0.)o=reflect(o,up);vec3 d=inverseTransformDirection(normalize(o),viewMatrix);vec3 e=textureCubeUV(envMap,envMapRotation*d,.03).rgb;c[i]=e[i];}
  c*=envMapIntensity;vec3 m=textureCubeUV(envMap,envMapRotation*inverseTransformDirection(reflect(-V,N),viewMatrix),.03).rgb*envMapIntensity;
  float lm=dot(c,vec3(.33));c*=1.25*smoothstep(.0,.9,lm)+.18;c=c*1.2+vec3(.02);outgoingLight=mix(c*diffuseColor.rgb,m,fr)+outgoingLight*.12;
  #endif
 }`;
export function gemMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: .05 }), u = m.userData.u = { uFire: { value: 1 } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;varying vec2 vSd;varying mat3 vTm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;vSd=instanceMatrix[3].xy;mat3 iq=mat3(instanceMatrix);iq[0]=normalize(iq[0]);iq[1]=normalize(iq[1]);iq[2]=normalize(iq[2]);vTm=normalMatrix*iq;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;varying vec2 vSd;varying mat3 vTm;uniform float uFire;').replace('#include <opaque_fragment>', FIRE + '\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'gem1'; return m;
}
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), N = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), Sc = new THREE.Vector3(), WHITE = new THREE.Color(1, 1, 1);
function fill(geo, mat, list, kind, wobble) {
  const o = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); o.count = list.length; o.userData.kind = kind;
  list.forEach(([x, y, z, nx, ny, nz, s], i) => { const h = Math.abs(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5) % 1, k = Math.abs(Math.sin(x * 269.5 + y * 183.3 + z * 21.1) * 24634.6) % 1; N.set(nx + (h - .5) * wobble, ny + (k - .5) * wobble, nz).normalize(); Q.setFromUnitVectors(Z, N); Q2.setFromAxisAngle(Z, h * 6.283); Q.multiply(Q2); o.setMatrixAt(i, M4.compose(P.set(x, y, z), Q, Sc.setScalar(s))); o.setColorAt(i, WHITE); });
  o.castShadow = kind === 'metal'; o.receiveShadow = true; o.frustumCulled = false; return o;
}
/** Sizes shared by the body mesh and the stones, so the recess always fits. */
export const setting = p => ({ r: p.gem / 2, h: p.gem * .6, rim: p.gemRim });
export function makeGems(F, core, geo, p, chain) {
  const g = new THREE.Group(), { r, h, rim } = setting(p), D = geo.depth, seat = [], flat = [], beads = [], zf = D / 2 - h + r * .92;
  const face = packFace(F, r, p.gemGap, rim); for (const [x, y, q] of face.stones) seat.push([x, y, zf - (r - q) * .1, 0, 0, 1, q]); for (const [x, y] of face.beads) beads.push([x, y, zf + r * .1, 0, 0, 1, r * .2]);
  const posts = [], S = r * 2 * (1 + p.gemGap), room = D - 2 * (h + .004), rows = Math.floor(room / (S * .9));
  if (p.gemSide && rows > 0) for (const L of core.userData.loops || []) {
    const { runs, corners, at } = walkLoop(L, r); for (const c of corners) posts.push(c); const hz = Math.min(S, room / rows);
    for (const [a, b, closed] of runs) { const n = Math.max(1, Math.round((b - a) / S)), st = (b - a) / n; for (let q = 0; q < rows; q++) { const odd = q & 1 && n > 2; for (let i = 0; i < n - (odd && !closed ? 1 : 0); i++) { const c = at(a + (i + .5 + (odd ? .5 : 0)) * st), z = (q - (rows - 1) / 2) * hz, w = Math.min(1, st / S, hz / S * 1.06); seat.push([c[0] + c[2] * r * .9, c[1] + c[3] * r * .9, z, c[2], c[3], 0, r * w]); if (q < rows - 1) { const e = at(a + (i + 1) * st), y = c; beads.push([e[0] + e[2] * r * .95, e[1] + e[3] * r * .95, z + hz * .5, e[2], e[3], 0, r * .17]); } } } }
  }
  for (const s of chain?.userData.seats || []) flat.push(s);
  const steel = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: .1 }); g.userData.steel = steel; const dia = g.userData.dia = gemMaterial();
  g.add(fill(CUT ||= brilliant(false), dia, seat, 'gem', .1)); if (flat.length) g.add(fill(FLAT ||= brilliant(true), dia, flat, 'gem', .12));
  g.add(fill(BEAD ||= new THREE.IcosahedronGeometry(1, 2), steel, beads, 'metal', 0));
  if (posts.length) g.add(fill(new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2), steel, posts.map(c => [c[0], c[1], 0, 0, 0, 1, 1]), 'metal', 0)); // scaled below
  if (posts.length) { const o = g.children.at(-1), w = Math.max(rim * .55, h * .5); posts.forEach((c, i) => o.setMatrixAt(i, M4.compose(P.set(c[0] + c[2] * (h - w) * .9, c[1] + c[3] * (h - w) * .9, 0), Q.identity(), Sc.set(w, w, D - h)))); }
  g.userData.stones = seat.length + flat.length; return g;
}
export function syncGems(g, p, m) { g.userData.steel.color.set(m.color); g.userData.steel.roughness = Math.max(.05, m.rough); g.userData.dia.color.set(p.gemColor); g.userData.dia.userData.u.uFire.value = p.gemFire; }
