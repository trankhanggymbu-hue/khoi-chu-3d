// Pavé setting: real cut stones, the beads that hold them, and the bright frame around every face.
import * as THREE from 'three';

import { glassU } from './glass.js';

let BEAD; const RAD = Math.PI / 180, GIRD = .025, MOST = 60;
/* A cut stone is the space inside a set of flat cuts, kept as planes [nx, ny, nz, distance]. The same planes give the mesh its facets and tell the light where to turn, so what is seen inside is what the cutter would get. Half the width of a stone is 1, its girdle sits at z = 0. */
const through = (A, B, C) => { let u = [0, 1, 2].map(i => B[i] - A[i]), v = [0, 1, 2].map(i => C[i] - A[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); n = n.map(x => x / l); let d = n[0] * A[0] + n[1] * A[1] + n[2] * A[2]; if (d < 0) { n = n.map(x => -x); d = -d; } return [...n, d]; };
/** Round brilliant in the proportions GIA draws: table 57 %, crown 34.5°, pavilion 40.75°, stars 50 %, lower halves 77 %. */
function round() {
  const at = (r, a, z) => [r * Math.cos(a * RAD), r * Math.sin(a * RAD), z], tc = Math.tan(34.5 * RAD), tp = Math.tan(40.75 * RAD), g = GIRD, zt = g + .43 * tc, c = Math.cos(22.5 * RAD), rs = (.57 * c + 1) / 2, zs = g + (1 - rs * c) * tc, rl = .23, zl = -g - (1 - rl * c) * tp, L = [[0, 0, 1, zt]];
  for (let k = 0; k < 8; k++) { const a = k * 45, sc = Math.sin(34.5 * RAD), cc = Math.cos(34.5 * RAD), sp = Math.sin(40.75 * RAD), cp = Math.cos(40.75 * RAD);
    L.push([sc * Math.cos(a * RAD), sc * Math.sin(a * RAD), cc, sc + g * cc], [sp * Math.cos(a * RAD), sp * Math.sin(a * RAD), -cp, sp + g * cp], through(at(.57, a, zt), at(.57, a + 45, zt), at(rs, a + 22.5, zs)));
    for (const e of [-22.5, 22.5]) L.push(through(at(1, a, g), at(1, a + e, g), at(rs, a + e, zs)), through(at(1, a, -g), at(1, a + e, -g), at(rl, a + e, zl))); }
  return { L, side: Array.from({ length: 16 }, (_, i) => { const a = (i * 22.5 + 11.25) * RAD; return [Math.cos(a), Math.sin(a), 0, Math.cos(11.25 * RAD)]; }), wall: [0, 0] };
}
/** Princess: every facet runs from a corner of the square to the middle line of a side, which makes the crossed arrows. */
function princess() {
  const L = [[0, 0, 1, GIRD + .24]], turn = ([x, y, z, d], k) => { for (let i = 0; i < k; i++) [x, y] = [-y, x]; return [x, y, z, d]; };
  for (const [z, M] of [[GIRD, [[1, GIRD], [.86, .16], [.66, GIRD + .24]]], [-GIRD, [[1, -GIRD], [.74, -.42], [.38, -.82], [0, -1.12]]]]) for (let i = 0; i + 1 < M.length; i++) for (const y of i ? [1, -1] : [1]) { const P = through([1, y, z], [M[i][0], 0, M[i][1]], [M[i + 1][0], 0, M[i + 1][1]]); for (let k = 0; k < 4; k++) L.push(turn(P, k)); }
  return { L, side: [[1, 0, 0, 1], [-1, 0, 0, 1], [0, 1, 0, 1], [0, -1, 0, 1]], wall: [1, 1] };
}
/** Step cuts: baguette with square corners, emerald with the corners taken off. Long flat steps, few flashes, deep mirrors. */
function step(long, corner) {
  const L = [], D = [[1, 0, 1], [-1, 0, 1], [0, 1, long], [0, -1, long]], q = Math.SQRT1_2; if (corner) for (const [x, y] of [[q, q], [-q, q], [-q, -q], [q, -q]]) D.push([x, y, (1 + long - corner) * q]);
  const C = corner ? [[0, GIRD], [.12, .15], [.24, .25], [.36, .31]] : [[0, GIRD], [.15, .15], [.34, .25]], V = corner ? [[0, -GIRD], [.26, -.4], [.58, -.76], [1, -1.06]] : [[0, -GIRD], [.34, -.44], [1, -.98]];
  L.push([0, 0, 1, C.at(-1)[1]]); for (const M of [C, V]) for (let i = 0; i + 1 < M.length; i++) { const dz = Math.abs(M[i + 1][1] - M[i][1]), dx = M[i + 1][0] - M[i][0], l = Math.hypot(dz, dx), sz = M === C ? 1 : -1; for (const [x, y, h] of D) L.push([x * dz / l, y * dz / l, sz * dx / l, (h - M[i][0]) * dz / l + sz * dx / l * M[i][1]]); }
  return { L, side: D.map(([x, y, h]) => [x, y, 0, h]), wall: [1, long] };
}
/** Cut every face out of its plane with all the others. `flat` stops at the girdle, for stones laid on top of metal. */
function carve({ L, side }, flat) {
  const A = [...L, ...side, ...(flat ? [[0, 0, -1, GIRD]] : [])], t = [], N = [];
  A.forEach(([x, y, z, d], i) => { const n = new THREE.Vector3(x, y, z), u = new THREE.Vector3(Math.abs(z) > .7 ? 1 : 0, 0, Math.abs(z) > .7 ? 0 : 1).cross(n).normalize(), v = n.clone().cross(u), o = n.clone().multiplyScalar(d); let P = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([a, b]) => o.clone().addScaledVector(u, a).addScaledVector(v, b));
    for (let j = 0; j < A.length && P.length; j++) { if (j === i) continue; const q = A[j], f = p => p.x * q[0] + p.y * q[1] + p.z * q[2] - q[3], R = []; for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length], fa = f(a), fb = f(b); if (fa <= 1e-6) R.push(a); if ((fa < -1e-6 && fb > 1e-6) || (fa > 1e-6 && fb < -1e-6)) R.push(a.clone().lerp(b, fa / (fa - fb))); } P = R; }
    for (let k = 1; k + 1 < P.length; k++) { for (const p of [P[0], P[k], P[k + 1]]) { t.push(p.x, p.y, p.z); N.push(x, y, z); } } });
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(t, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return G;
}
const CUTS = new Map();
/** `kind`: round, sq, bag:<length>, em:<length>. */
function cut(kind) { let c = CUTS.get(kind); if (!c) { const [k, l] = kind.split(':'); c = k === 'round' ? round() : k === 'sq' ? princess() : step(+l, k === 'em' ? .5 : 0); c.G = carve(c); c.P = [...c.L, ...(c.wall[0] ? c.side : [])].map(q => new THREE.Vector4(...q)); c.n = c.P.length; while (c.P.length < MOST) c.P.push(new THREE.Vector4()); CUTS.set(kind, c); } return c; }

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
const reader = F => (x, y) => { const u = Math.round(x / F.c + (F.w - 1) / 2), v = Math.round((F.h - 1) / 2 - y / F.c); return u < 0 || v < 0 || u >= F.w || v >= F.h ? -9 : F.d[v * F.w + u]; };
/* What each square-cornered setting is laid with, biggest first: [cut, width, height] in quarters of a stone. */
const TILES = { princess: [['sq', 4, 4], ['sq', 2, 2], ['sq', 1, 1]], baguette: [['bag:2.5', 4, 10], ['bag:1.5', 4, 6], ['bag:2', 2, 4], ['sq', 2, 2], ['sq', 1, 1]], emerald: [['em:1.4', 10, 14], ['em:1.4', 14, 10], ['em:1.5', 6, 9], ['bag:2', 3, 6], ['bag:2', 6, 3], ['sq', 3, 3], ['bag:2', 1, 2], ['sq', 1, 1]] };
/** Lay stones edge to edge like tiles: whole ones first, then smaller ones cut to what is left. Each stem starts its own rows, so they follow the letter. */
function packTiles(F, q, rim, tiles) {
  const at = reader(F), W = Math.ceil(F.w * F.c / q), H = Math.ceil(F.h * F.c / q), x0 = -W * q / 2, y0 = H * q / 2, used = new Uint8Array(W * H), out = [], edge = rim * .9;
  const fits = (i, j, w, h, em) => { for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) if (used[(j + b) * W + i + a]) return false; const X = x0 + i * q, Y = y0 - j * q, e = em ? Math.min(w, h) * q * .25 : q * .04, n = Math.max(2, Math.ceil(Math.max(w, h) / 2)); for (let k = 0; k <= n; k++) { const a = X + e + (w * q - 2 * e) * k / n, b = Y - e - (h * q - 2 * e) * k / n; if (at(a, Y) < edge || at(a, Y - h * q) < edge || at(X, b) < edge || at(X + w * q, b) < edge) return false; } return true; };
  for (const [c, w, h] of tiles) for (let j = 0; j + h <= H; j++) for (let i = 0; i + w <= W; i++) if (fits(i, j, w, h, c[0] === 'e')) { for (let b = 0; b < h; b++) used.fill(1, (j + b) * W + i, (j + b) * W + i + w); out.push([x0 + (i + w / 2) * q, y0 - (j + h / 2) * q, Math.min(w, h) * q / 2, c, w > h]); i += w - 1; }
  return out;
}
/** The last gaps are too small for a stone: they take a bead of metal. */
const studs = (L, r) => ({ stones: L.filter(s => s[2] > r * .25), beads: L.filter(s => s[2] <= r * .25) });
/** Large stones scattered first, then ever smaller ones pushed between them. */
function packMix(F, r, gap, rim) {
  const at = reader(F), W = F.w * F.c / 2, H = F.h * F.c / 2, big = r * 2.7, S = big * 2, out = [], cell = new Map(), key = (a, b) => (a + 4096) * 8192 + b + 4096, rnd = n => { const v = Math.sin(n * 127.1 + 11.3) * 43758.5453; return v - Math.floor(v); };
  const free = (x, y, q) => { const a = Math.floor(x / S), b = Math.floor(y / S); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of cell.get(key(a + i, b + j)) || []) if (Math.hypot(s[0] - x, s[1] - y) < (s[2] + q) * (1 + gap * .6)) return false; return true; };
  for (const k of [2.7, 2, 1.45, 1, .7, .48, .33, .2]) { const q = r * k, st = Math.max(r * .26, q * .3), P = []; for (let y = -H; y < H; y += st) for (let x = -W; x < W; x += st) if (at(x, y) > rim + q * .96) P.push([x, y, k > .9 ? rnd(x * 91.7 + y * 37.3) : 0]); if (k > .9) P.sort((a, b) => a[2] - b[2]); for (const [x, y] of P) if (free(x, y, q)) { out.push([x, y, q]); const c = key(Math.floor(x / S), Math.floor(y / S)); cell.has(c) ? cell.get(c).push([x, y, q]) : cell.set(c, [[x, y, q]]); } }
  return out;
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

const GEM = /* glsl */`
varying vec3 vL,vNl;varying mat3 vTm;uniform float uFire,uKs;uniform vec4 uPl[${MOST}];uniform int uPn;uniform vec3 uSeat;uniform float uDeep,uHead;
#ifdef USE_ENVMAP
vec3 gemRoom(vec3 d,vec3 v,float r,float key){vec3 w=vTm*d,c=min(textureCubeUV(envMap,envMapRotation*inverseTransformDirection(w,viewMatrix),r).rgb*envMapIntensity,vec3(16.));
 c*=1.-uHead*smoothstep(.9,.98,dot(d,v)); // whoever looks at a stone stands in its light: that shadow is what draws the dark arrows
 #if NUM_DIR_LIGHTS > 0
 c+=directionalLights[0].color*pow(max(dot(w,directionalLights[0].direction),0.),1400.)*7.*key;
 #endif
 if(d.z<0.)c=c*uSeat*.16;return c;}
vec3 gemWalk(vec3 o,vec3 d,vec3 v,vec3 dim,float r){vec3 c=vec3(0.),T=vec3(1.);int most=uKs<1.?5:8;
 for(int b=0;b<8;b++){if(b>=most)break;float t=1e9;vec3 n=vec3(0.,0.,1.);
  for(int i=0;i<${MOST};i++){if(i>=uPn)break;vec4 p=uPl[i];float k=dot(p.xyz,d);if(k>1e-4){float s=(p.w-dot(p.xyz,o))/k;if(s<t){t=s;n=p.xyz;}}}
  t=max(t,0.);o+=d*t;T*=exp(-dim*t);float k=dot(d,n),q=1.-k*k;
  vec3 e=vec3(2.418)+vec3(-.026,0.,.036)*uFire,s2=e*e*q;
  if(min(s2.r,min(s2.g,s2.b))<1.){vec3 tn=(d-n*k);vec3 g=vec3(0.);float f=1.;
   for(int j=0;j<3;j++){if(s2[j]>=1.)continue;float ct=sqrt(1.-s2[j]);vec3 x=tn*e[j]+n*ct;float a=(e[j]*k-ct)/(e[j]*k+ct),h=(k-e[j]*ct)/(k+e[j]*ct),R=.5*(a*a+h*h);if(j==1)f=R;g[j]=(1.-R)*gemRoom(x,v,r,1.)[j];}
   c+=T*g;T*=f;if(max(T.r,max(T.g,T.b))<.02)break;}
  d=reflect(d,n);}
 return c+T*.05;}
#endif
`;
const FIRE = /* glsl */`
 #ifdef USE_ENVMAP
 { mat3 W=transpose(vTm);vec3 v=normalize(W*normalize(vViewPosition)),n=normalize(vNl),px=dFdx(vL),py=dFdy(vL),dim=-log(clamp(diffuseColor.rgb,vec3(.004),vec3(1.)))*uDeep;float fw=length(px)+length(py),r=clamp(.01+fw*.1,.0,.12);
  if(dot(n,v)<.002)n=normalize(n+v*(.004-dot(n,v)));vec3 c=vec3(0.);int ns=max(1,int(uKs));if(fw>.09&&ns<3)ns++;
  for(int i=0;i<ns;i++){vec2 j=ns<2?vec2(0.):vec2(fract(float(i)*.5+.25),fract(float(i)*.7549+.13))-.5;vec3 o=vL+px*j.x+py*j.y;c+=gemWalk(o-n*1e-4,refract(-v,n,1./2.418),v,dim,r);}
  float co=1.-saturate(dot(n,v)),fr=.172+.828*co*co*co*co*co;outgoingLight=c/float(ns)*(1.-fr)+min(gemRoom(reflect(-v,n),v,r,0.),vec3(5.))*fr; }
 #endif`;
/** One material for each cut, since each carries its own facets. */
export function gemMaterial(kind = 'round') {
  const c = cut(kind), m = new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: .05 }), u = m.userData.u = { uFire: { value: 1 }, uKs: glassU.uKs, uPl: { value: c.P }, uPn: { value: c.n }, uSeat: { value: new THREE.Color(1, 1, 1) }, uDeep: { value: .3 }, uHead: { value: c.wall[1] > 1 ? .4 : .9 } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL,vNl;varying mat3 vTm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;vNl=normal;mat3 iq=mat3(modelViewMatrix)*mat3(instanceMatrix);iq[2]=normalize(iq[2]);iq[0]=normalize(iq[0]-iq[2]*dot(iq[0],iq[2]));iq[1]=cross(iq[2],iq[0]);vTm=iq;'); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + GEM).replace('#include <opaque_fragment>', FIRE + '\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'gem2'; return m;
}
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), N = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), Sc = new THREE.Vector3(), WHITE = new THREE.Color(1, 1, 1);
const X = new THREE.Vector3(), Y = new THREE.Vector3(), B4 = new THREE.Matrix4(), CO = new THREE.Color(), CP = new THREE.Color();
/* A seat is [x, y, z, normal x, y, z, size, turned]. Square-cornered stones keep their sides along the letter; round ones are set at any angle. */
function fill(geo, mat, list, kind, wobble, square, tone) {
  const o = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); o.count = list.length; o.userData.kind = kind;
  list.forEach(([x, y, z, nx, ny, nz, s, turned], i) => { const h = Math.abs(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5) % 1, k = Math.abs(Math.sin(x * 269.5 + y * 183.3 + z * 21.1) * 24634.6) % 1; N.set(nx + (h - .5) * wobble, ny + (k - .5) * wobble, nz).normalize();
    if (square) { Y.set(0, Math.abs(nz) > .5 ? 1 : 0, Math.abs(nz) > .5 ? 0 : 1); X.crossVectors(Y, N).normalize(); Y.crossVectors(N, X); if (turned) { const t = X.clone(); X.copy(Y); Y.copy(t).negate(); } Q.setFromRotationMatrix(B4.makeBasis(X, Y, N)); } else { Q.setFromUnitVectors(Z, N); Q2.setFromAxisAngle(Z, h * 6.283); Q.multiply(Q2); }
    o.setMatrixAt(i, M4.compose(P.set(x, y, z), Q, Sc.setScalar(s))); o.setColorAt(i, tone ? tone(x, y, h, k) : WHITE); });
  o.castShadow = kind === 'metal'; o.receiveShadow = true; o.frustumCulled = false; return o;
}
/** The colour of each stone. One colour is left to the material, so it can change without setting them all again. */
function toning(p, F) {
  if (p.gemMix === 'rainbow') { const W = F.w * F.c * .46; return (x, y, h, k) => CO.setHSL((((x + y * .35) / W * .42 + .46 + (h - .5) * .05) % 1 + 1) % 1, .92, .5 + (k - .5) * .14); }
  if (p.gemMix === 'two') { const a = CP.set(p.gemColor).clone(), b = new THREE.Color(p.gemColor2); return (x, y, h, k) => CO.copy(k < p.gemShare ? b : a); }
  return null;
}
/** Sizes shared by the body mesh and the stones, so the recess always fits. */
export const setting = (p, D = 1) => { const h = p.gem * .6; return { r: p.gem / 2, h, rim: p.gemRim, H: Math.max(h, ['cluster', 'emerald'].includes(p.gemCut) ? Math.min(p.gem * 1.2, D * .36) : h) }; }; // H: how far the face is dug out, deeper where big stones go
export function makeGems(F, core, geo, p, chain, back) {
  const g = new THREE.Group(), { r, h, rim, H } = setting(p, geo.depth), D = geo.depth, seat = new Map(), beads = [], zf = D / 2 - h + r * .92, kind = p.gemCut, tiles = TILES[kind], put = (c, ...q) => seat.has(c) ? seat.get(c).push(q) : seat.set(c, [q]);
  const face = tiles ? { stones: packTiles(F, r / 2, rim, tiles), beads: [] } : kind === 'cluster' ? { stones: [], beads: [], ...studs(packMix(F, r, p.gemGap, rim), r) } : packFace(F, r, p.gemGap, rim), tight = 1 - Math.max(.03, p.gemGap * .7);
  for (const sg of back ? [1, -1] : [1]) { for (const [x, y, q, c, turned] of face.stones) put(c || 'round', x, y, sg * (zf - (r - Math.min(q, r * 1.5)) * .1), 0, 0, sg, tiles ? q * tight : q, turned); for (const [x, y] of face.beads) beads.push([x, y, sg * (zf + r * .1), 0, 0, sg, r * .2]); }
  const posts = [], S = r * 2 * (1 + (tiles ? .02 : p.gemGap)), room = D - 2 * (H + .004), long = kind === 'baguette' || kind === 'emerald' ? Math.min(3, Math.max(1, Math.floor(room / S * 2) / 2)) : 1, rows = Math.floor(room / (S * long * .9));
  if (p.gemSide && rows > 0) for (const L of core.userData.loops || []) {
    const { runs, corners, at } = walkLoop(L, r); for (const c of corners) posts.push(c); const hz = tiles ? room / rows : Math.min(S, room / rows);
    for (const [a, b, closed] of runs) { const n = Math.max(1, Math.round((b - a) / S)), st = (b - a) / n; for (let q = 0; q < rows; q++) { const odd = !tiles && q & 1 && n > 2; for (let i = 0; i < n - (odd && !closed ? 1 : 0); i++) { const c = at(a + (i + .5 + (odd ? .5 : 0)) * st), z = (q - (rows - 1) / 2) * hz, w = Math.min(1, st / S, hz / S / long * (tiles ? 1 : 1.06)); put(!tiles ? 'round' : long > 1 ? 'bag:' + long : 'sq', c[0] + c[2] * r * .9, c[1] + c[3] * r * .9, z, c[2], c[3], 0, r * w * (tiles ? tight : 1)); if (!tiles && q < rows - 1) { const e = at(a + (i + 1) * st); beads.push([e[0] + e[2] * r * .95, e[1] + e[3] * r * .95, z + hz * .5, e[2], e[3], 0, r * .17]); } } } }
  }
  const steel = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: .1 }), tone = toning(p, F); g.userData.steel = steel; g.userData.dia = []; g.userData.one = !tone; let n = 0;
  const lay = (c, G, L, wob) => { const m = gemMaterial(c); g.userData.dia.push(m); g.add(fill(G, m, L, 'gem', wob, c !== 'round', tone)); n += L.length; };
  for (const [c, L] of seat) lay(c, cut(c).G, L, c === 'round' ? .1 : .035); const flat = chain?.userData.seats || []; if (flat.length) { const R = cut('round'); lay('round', R.flat ||= carve(R, true), flat, .12); }
  g.add(fill(BEAD ||= new THREE.IcosahedronGeometry(1, 2), steel, beads, 'metal', 0));
  if (posts.length) g.add(fill(new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2), steel, posts.map(c => [c[0], c[1], 0, 0, 0, 1, 1]), 'metal', 0)); // scaled below
  if (posts.length) { const o = g.children.at(-1), w = Math.max(rim * .55, h * .5); posts.forEach((c, i) => o.setMatrixAt(i, M4.compose(P.set(c[0] + c[2] * (h - w) * .9, c[1] + c[3] * (h - w) * .9, 0), Q.identity(), Sc.set(w, w, D - h)))); }
  g.userData.stones = n; return g;
}
export function syncGems(g, p, m) { const d = g.userData; d.steel.color.set(m.color); d.steel.roughness = Math.max(.05, m.rough); for (const M of d.dia) { M.color.set(d.one ? p.gemColor : '#ffffff'); const u = M.userData.u; u.uFire.value = p.gemFire; u.uDeep.value = p.gemDeep; u.uSeat.value.set(m.color); } }
