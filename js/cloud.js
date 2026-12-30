// Point cloud: the letter is only a thin shell of round beads with a lamp burning inside, and the whole shell drifts like something soft.
import * as THREE from 'three';
import { fbm2 } from './shape.js';

const TAU = Math.PI * 2, BALL = {};
/** A round bead. `d` cuts per edge; every vertex sits on the sphere and is shared, so shading is exact at any size. */
function ball(d) {
  if (BALL[d]) return BALL[d]; const s = new THREE.IcosahedronGeometry(1, d).attributes.position.array, P = [], I = [], seen = new Map();
  for (let i = 0; i < s.length; i += 3) { const k = [0, 1, 2].map(j => Math.round(s[i + j] * 1e4)).join(); let v = seen.get(k); if (v == null) { seen.set(k, v = P.length / 3); P.push(s[i], s[i + 1], s[i + 2]); } I.push(v); }
  const g = new THREE.BufferGeometry(), a = new THREE.Float32BufferAttribute(P, 3); g.setAttribute('position', a); g.setAttribute('normal', a); g.setIndex(I); return BALL[d] = g;
}
/** Sheets of laser light thrown at the beads from in front and a little to the side, so a line bends over every bead it crosses. Shared with the path tracer. */
export const BEAMS = 10, BEAM_GLSL = /* glsl */`
vec3 beamLight(vec4 bm[10],vec4 at,vec4 kn,vec3 col,vec3 p,vec3 n,float size,float front,float px){ // at: tilt x, tilt y, front z, how many | kn: width, glow, spill reach, strength
 vec3 P=normalize(vec3(at.xy,1.)),sum=vec3(0.);float face=smoothstep(-.12,.55,dot(n,P)),open=mix(.3,1.,front),gap=1.-.8*size,z=p.z-at.z;
 for(int i=0;i<10;i++){if(float(i)>=at.w)break;vec4 b=bm[i];float d=abs((b.x<.5?p.x-z*at.x:p.y-z*at.y)-b.y),w=max(kn.x,px*.75);
  float core=exp(-d*d/(w*w))*min(1.,kn.x/w+.25),halo=exp(-d/(kn.x*2.6))*.7+exp(-d/(kn.z*.3))*.22,far=exp(-d*d/(kn.z*kn.z));
  sum+=b.z*((col*1.6+vec3(1.,.72,.66)*core*core*2.4)*core*face*open*2.+col*halo*kn.y*mix(.3,1.,face)*open*1.1+col*far*kn.y*gap*gap*(.2+.5*face)*mix(1.2,.8,front));}
 return sum*kn.w;}
`;
const LIT = /* glsl */`#include <emissivemap_fragment>
 vec3 cbB=normalize(vCbN);float cbH=dot(normal,cbB),cbIn=smoothstep(.2,-.7,cbH),cbLeak=smoothstep(.85,-.2,cbH)*vCbQ.x,cbSide=pow(1.-abs(vCbZ),1.4),cbUp=saturate(.62-.55*vCbO.y-.3*vCbO.z);
 float cbE=uCb.x*vCbQ.y*(cbIn*1.35+cbLeak*.5+uCb.y*(cbSide*(.25+.55*cbUp)+vCbQ.y*vCbQ.y*(.05+.3*cbUp*cbUp)));
 totalEmissiveRadiance+=mix(uCbA,uCbB,vCbQ.w)*cbE+vec3(1.,.95,.98)*.3*cbE*cbE;
 if(uBmAt.w>.5){vec3 cbF=vec3(dFdx(vCbP.x),dFdx(vCbP.y),0.),cbG=vec3(dFdy(vCbP.x),dFdy(vCbP.y),0.);totalEmissiveRadiance+=beamLight(uBm,uBmAt,uBmK,uBmC,vCbP,normalize(vCbO),vCbS.x,vCbS.y,max(length(cbF),length(cbG)));}`;
const DIM = /* glsl */`#include <aomap_fragment>
 {float ao=mix(.45,1.,smoothstep(-.35,.7,cbH));reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao;reflectedLight.directDiffuse*=mix(.7,1.,smoothstep(-.4,.4,cbH));}`;
function beadMat() {
  const m = new THREE.MeshPhysicalMaterial(), u = m.userData.u = { uCb: { value: new THREE.Vector2(1, 1) }, uCbA: { value: new THREE.Color() }, uCbB: { value: new THREE.Color() }, uBm: { value: Array.from({ length: BEAMS }, () => new THREE.Vector4()) }, uBmAt: { value: new THREE.Vector4() }, uBmK: { value: new THREE.Vector4() }, uBmC: { value: new THREE.Color() }, uCbR: { value: 1 } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aN;attribute vec4 aQ;varying vec3 vCbN;varying vec4 vCbQ;varying float vCbZ;varying vec3 vCbO,vCbP;varying vec2 vCbS;uniform float uCbR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCbP=(instanceMatrix*vec4(position,1.)).xyz;vCbS=vec2(instanceMatrix[0].x/uCbR,smoothstep(-.3,.35,aN.z));vCbN=normalMatrix*aN;vCbQ=aQ;vCbZ=aN.z;vCbO=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCbN;varying vec4 vCbQ;varying float vCbZ;varying vec3 vCbO,vCbP;varying vec2 vCbS;uniform vec2 uCb;uniform vec3 uCbA,uCbB,uBmC;uniform vec4 uBm[10],uBmAt,uBmK;' + BEAM_GLSL).replace('#include <emissivemap_fragment>', LIT).replace('#include <aomap_fragment>', DIM); };
  m.customProgramCacheKey = () => 'cloud3'; return m;
}
const areaOf = G => { const P = G.attributes.position.array, I = G.index.array; let s = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; } return s; };
export const MAX_BEADS = 30000;
/** Beads on an even lattice: one for every cell the surface really passes through. Rows are a little further apart than the beads in them. */
function lattice(G, p, seed, sample, keep) {
  for (let k = Math.sqrt(2.5 / p.cbCover), A = areaOf(G); ; k *= 1.12) {
    const px = p.cbSize * 1.3 * k, py = p.cbSize * 1.62 * k, n = Math.round(Math.min(9e5, A / (px * py) * 16)), S = sample(G, n, seed + 23, false, keep), M = new Map(), off = [0, 0, 0], B = G.boundingBox; off[0] = (B.min.x + B.max.x) / 2; off[1] = (B.min.y + B.max.y) / 2; off[2] = B.max.z;
    for (let i = 0; i < n; i++) { const j = i * 3, x = Math.round((S.p[j] - off[0]) / px), y = Math.round((S.p[j + 1] - off[1]) / py), z = Math.round((S.p[j + 2] - off[2]) / px), key = ((x + 1024) * 2048 + y + 1024) * 2048 + z + 1024; let c = M.get(key); if (!c) M.set(key, c = [x, y, z, 0, 0, 0, 0, 0]); c[3]++; c[4] += S.o[j]; c[5] += S.o[j + 1]; c[6] += S.o[j + 2]; c[7] += S.p[j + 2]; }
    const L = [...M.values()].filter(c => c[3] > 5); if (L.length > MAX_BEADS) continue; const P = new Float32Array(L.length * 3), O = new Float32Array(L.length * 3), R = new Float32Array(L.length * 4);
    L.forEach((c, i) => { const l = Math.hypot(c[4], c[5], c[6]) || 1, h = Math.sin(c[0] * 127.1 + c[1] * 311.7 + c[2] * 74.7 + seed) * 43758.5453, f = Math.max(0, Math.min(1, (Math.abs(c[6]) / l - .5) * 4)); P.set([off[0] + c[0] * px, off[1] + c[1] * py, (off[2] + c[2] * px) * (1 - f) + c[7] / c[3] * f], i * 3); O.set([c[4] / l, c[5] / l, c[6] / l], i * 3); R[i * 4 + 1] = h - Math.floor(h); }); return { p: P, o: O, r: R };
  }
}
export function makeCloud(G, p, seed, sample, keep) {
  G.computeBoundingBox(); const R = p.cbSize, even = p.cbLay === 'grid' && lattice(G, p, seed, sample, keep), n = even ? Math.max(1, even.p.length / 3) : Math.max(1, Math.min(MAX_BEADS, Math.round(p.cbCover * areaOf(G) / (Math.PI * R * R)))), S = even ? even.p.length ? even : { p: [0, 0, 0], o: [0, 0, 1], r: [0, 0, 0, 0] } : sample(G, n, seed + 23, false, keep), aN = new Float32Array(n * 3), aQ = new Float32Array(n * 4), at = new Float32Array(n * 4), cell = new Map(), f = v => Math.floor(v / (R * 2)), key = (x, y, z) => x * 73856093 ^ y * 19349663 ^ z * 83492791;
  const B = G.boundingBox, H = Math.max(1e-3, B.max.y - B.min.y), W = new THREE.Color(1, 1, 1);
  for (let i = 0; i < n; i++) { const k = key(f(S.p[i * 3]), f(S.p[i * 3 + 1]), f(S.p[i * 3 + 2])); (cell.get(k) || cell.set(k, []).get(k)).push(i); }
  const o = new THREE.InstancedMesh(ball(3), beadMat(), n);
  for (let i = 0; i < n; i++) {
    const j = i * 3, x = S.p[j], y = S.p[j + 1], z = S.p[j + 2], l = Math.hypot(S.o[j], S.o[j + 1], S.o[j + 2]) || 1, N = [S.o[j] / l, S.o[j + 1] / l, S.o[j + 2] / l], r = S.r[i * 4 + 1]; let c = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) for (const q of cell.get(key(f(x) + a, f(y) + b, f(z) + d)) || []) if ((S.p[q * 3] - x) ** 2 + (S.p[q * 3 + 1] - y) ** 2 + (S.p[q * 3 + 2] - z) ** 2 < 4 * R * R) c++;
    const low = Math.max(0, Math.min(1, 1 - (y - B.min.y) / H)), patch = fbm2(x * 1.7 + seed + 3, y * 1.7 + z), hue = fbm2(x * 1.1 + 40 + seed, y * 1.1 - z);
    aN.set(N, j); at.set([x, y, z, R * (1 + (r - .5) * 2 * p.cbVar)], i * 4);
    aQ.set([Math.max(0, Math.min(1, 1.35 - c / (4 * p.cbCover))), Math.max(.12, (1 - p.cbLow * .85 * (1 - low) ** 1.2 + p.cbLow * .35 * low) * (.35 + 1.3 * patch)), r, Math.max(0, Math.min(1, (hue - .5) * 3 + .5))], i * 4); o.setColorAt(i, W);
  }
  o.userData = { kind: 'cloud', at, R, box: [(B.min.x + B.max.x) / 2, (B.min.y + B.max.y) / 2, (B.max.x - B.min.x) / 2, H / 2, B.max.z], attrs: { aN: new THREE.InstancedBufferAttribute(aN, 3), aQ: new THREE.InstancedBufferAttribute(aQ, 4) }, lods: {}, low: ball(n > 9000 ? 1 : 2) };
  { const d = o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position*.84;'); }; d.customProgramCacheKey = () => 'cloudD'; } // a slightly smaller caster keeps a bead from scratching its own edge
  o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.material.userData.u.uCbR.value = R; lod(o, 3); drift(o, p, 0, 0, 0, 0); return o;
}
function lod(o, d) { const u = o.userData; if (u.d === d) return; u.d = d; if (!u.lods[d]) { const b = ball(d), g = u.lods[d] = new THREE.BufferGeometry(); g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal); g.setIndex(b.index); g.setAttribute('aN', u.attrs.aN); g.setAttribute('aQ', u.attrs.aQ); } o.geometry = u.lods[d]; }
/** Slow waves carry every bead; `a` and `b` are angles, so a clip that ends on whole turns repeats without a jump. */
function drift(o, p, a, b, c, e) {
  const u = o.userData, k = p.cbHollow ? p.cbFlow : 0, w = p.cbWave, G = p.cbGrow, g = 1.7 / p.cbGrowSize, dir = p.cbGrowDir, cut = .55 + 2.6 * p.cbGrowCut, [cx, cy] = u.box, sin = Math.sin, key = [k, w, a, b, G, g, dir, cut, c, e].join(); if (u.key === key) return; u.key = key; const M = o.instanceMatrix.array, P = u.at, A = .085 * k;
  for (let i = 0; i < o.count; i++) { let x = P[i * 4], y = P[i * 4 + 1], z = P[i * 4 + 2], s = P[i * 4 + 3], j = i * 16;
    if (G > 0) { // patches where the beads swell and patches where they shrink to dots, wandering over the letters
      const X = x * g, Y = y * g, Z = z * g, q = X + .8 * sin(Y * 1.4 + c + 1), v = Y + .8 * sin(X * 1.2 - e + 2.6); let f = (sin(q * 2.1 + Z * 1.6 - c) + sin(v * 2.4 - Z * 1.3 + e) + .8 * sin((q - v) * 1.7 + Z + c + 4)) / 2;
      if (dir) f = .45 * f + sin((dir === 1 ? q : dir === 2 ? v : Math.hypot(x - cx, y - cy) * g + .35 * sin(q * 1.6)) * 2.4 - c * 2); f = Math.max(0, Math.min(1, .5 + f * cut * .5)); s *= 1 - .84 * G * (1 - f * f * (3 - 2 * f)); }
    if (k > 0) { const X = x * w, Y = y * w, Z = z * w, dx = Math.sin(Y * 2.3 + Z * 1.7 + a) + .5 * Math.sin(Y * 4.1 - X * 1.3 - b + 1.7), dy = Math.sin(X * 2.9 + Z * 2.1 - a + .6) + .5 * Math.sin(X * 4.7 + Y * 1.9 + b), dz = Math.sin(X * 2.1 - Y * 2.6 + a + 2.4) + .5 * Math.sin(Y * 3.7 + X * 2.2 - b + 4); x += dx * A * .6; y += dy * A; z += dz * A * .9; }
    M[j] = M[j + 5] = M[j + 10] = s; M[j + 12] = x; M[j + 13] = y; M[j + 14] = z; M[j + 15] = 1; }
  o.instanceMatrix.needsUpdate = true;
}
/** `px` = how many pixels one unit covers. Beads get rounder as they get bigger on screen, never by more than the eye needs. */
export function tickCloud(g, p, t, pose, dur, px, fine) {
  const f = v => !v ? 0 : pose == null ? t * v * TAU % TAU : TAU * (pose * Math.max(1, Math.round(v * dur)) % 1);
  for (const o of g.children) { if (o.userData.kind !== 'cloud') continue; drift(o, p, f(.22 * p.cbSpeed), f(.38 * p.cbSpeed), f(.13 * p.cbGrowSp), f(.2 * p.cbGrowSp)); const r = o.userData.R * px, d = Math.sqrt(r * .197 / (fine ? .22 : .6)) - 1, top = o.count > 12000 && !fine ? 3 : 11; lod(o, Math.max(2, Math.min(top, Math.ceil(d))));
    o.material.userData.u.uCb.value.set(p.cbGlow * (1 - p.cbPulse * (.5 - .5 * Math.cos(f(.5)))), p.cbHalo); beams(o, p, f); }
}
/** Where the laser sheets stand at this moment. Places are kept as shares of the letters' half size, so they survive a change of text. */
function beams(o, p, f) {
  const u = o.material.userData.u, [cx, cy, hx, hy, z] = o.userData.box, L = p.cbLz > 0 ? (p.cbBeams || []).slice(0, BEAMS) : [], T = Math.PI / 180;
  u.uBmAt.value.set(Math.tan(p.cbLzAng * T), Math.tan(p.cbLzAng * .6 * T), z, L.length); u.uBmK.value.set(p.cbLzW, p.cbLzGlow, Math.min(hx, hy) * .14, p.cbLz); u.uBmC.value.set(p.cbLzC);
  L.forEach(([ax, at], i) => { const s = i * 2.4, go = p.cbLzMove * .5 * Math.sin(f(.16 * p.cbLzSp * (1 + i % 2)) + s) - p.cbLzMove * .5 * Math.sin(s), t = f(1.3) , q = .5 + .5 * Math.sin(t * (1 + i % 3) + s) * Math.sin(t * (2 + i % 2) + s * 2); u.uBm.value[i].set(ax, ax ? cy + (at + go) * hy : cx + (at + go) * hx, 1 - p.cbLzBlink * q, 0); });
}
/** The beads are made of whatever the letters are made of. */
export function dressCloud(g, m, p) { for (const o of g.children) { const q = o.material, u = q.userData.u; q.color.copy(m.color); for (const k of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'envMapIntensity', 'iridescence', 'iridescenceIOR', 'sheen', 'sheenRoughness']) q[k] = m[k]; q.sheenColor.copy(m.sheenColor); q.iridescenceThicknessRange = m.iridescenceThicknessRange; u.uCbA.value.set(p.cbC1); u.uCbB.value.set(p.cbC2); } }
/** The same light as the shader's, worked out per corner, for the path tracer. */
export function lightCloud(o, G) {
  const u = o.material.userData.u, k = u.uCb.value, A = u.uCbA.value, C = u.uCbB.value, aN = o.userData.attrs.aN.array, aQ = o.userData.attrs.aQ.array, b = o.userData.low.attributes.position, m = b.count, c = new Float32Array(o.count * m * 4), S = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  for (let i = 0; i < o.count; i++) { const n = [aN[i * 3], aN[i * 3 + 1], aN[i * 3 + 2]], q = aQ.subarray(i * 4, i * 4 + 4), side = (1 - Math.abs(n[2])) ** 1.4, own = Math.round(S(-.3, .35, n[2]) * 20) + .05 + .9 * Math.min(1, o.instanceMatrix.array[i * 16] / u.uCbR.value);
    for (let v = 0; v < m; v++) { const x = b.getX(v), y = b.getY(v), z = b.getZ(v), h = x * n[0] + y * n[1] + z * n[2], up = Math.max(0, Math.min(1, .62 - .55 * y - .3 * z)), e = k.x * q[1] * (S(.2, -.7, h) * 1.35 + S(.85, -.2, h) * q[0] * .5 + k.y * (side * (.25 + .55 * up) + q[1] * q[1] * (.05 + .3 * up * up))), w = .3 * e * e, j = (i * m + v) * 4; c[j + 3] = own; c[j] = (A.r + (C.r - A.r) * q[3]) * e + w; c[j + 1] = (A.g + (C.g - A.g) * q[3]) * e + w * .95; c[j + 2] = (A.b + (C.b - A.b) * q[3]) * e + w * .98; } }
  G.setAttribute('color', new THREE.BufferAttribute(c, 4)); return G;
}
/** The laser as table rows for the path tracer; `M` takes a point of the world into the layer. */
export function beamRows(o, d, M) {
  const u = o.material.userData.u, e = M.elements, C = u.uBmC.value; for (let r = 0; r < 3; r++) d.set([e[r], e[r + 4], e[r + 8], e[r + 12]], (17 + r) * 4);
  u.uBm.value.forEach((b, i) => d.set(b.toArray(), (20 + i) * 4)); d.set(u.uBmAt.value.toArray(), 12); d.set([C.r, C.g, C.b, 0], 16); d.set(u.uBmK.value.toArray(), 20);
}
