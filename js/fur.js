// Combed fur: fine strands that leave the skin, lie down along a swirling comb direction and gather into tufts.
// Every strand carries its own colour, so one coat can hold patches, stripes, spots or a rainbow.
import * as THREE from 'three';
import { fbm2 } from './shape.js';
import { WIND } from './motion.js';

const V = WIND + `
 attribute vec3 iP,iN,iT,iQ,iC;attribute vec4 iR;attribute float iL;uniform float uT,uLen,uW,uMess,uLay,uClump,uPx,uWide;varying float vH,vRn;varying vec3 vFur;
 void strand(out vec3 pos,out vec3 nor){float y=position.y,z=iR.z;vH=y;vRn=iR.w;vFur=iC;vec3 r=iR.xyw*2.-1.;float a=uLay*min(1.,length(iT)),L=uLen*iL*(.62+.5*z+(iR.x>.985?.75:0.)),cl=uClump*iL;
  vec3 T=iT/max(length(iT),1e-4),D=T*a*1.05+r*uMess*.32;float up=1.-a*.82;
  pos=iP+L*(iN*(up*y+a*.2*y*(1.-y)*2.)+D*pow(y,1.35))+iQ*cl*y*y;
  vec3 t=normalize(iN*(up+a*.4*(1.-2.*y))+D*1.35*pow(max(y,.02),.35)+iQ*cl*2.*y/uLen);
  vec3 W3=windAt(iP,iN,z);pos=iP+lean(pos-iP,iN,W3,y,L);t=normalize(t+W3*1.5*pow(max(y,.001),.7));
  vec4 m=modelViewMatrix*vec4(pos,1.);bool sun=projectionMatrix[3][3]>.5;vec3 e=sun?vec3(0.,0.,1.):normalize(-m.xyz);vec3 s=normalize(cross((modelViewMatrix*vec4(t,0.)).xyz,e));
  float W=uW*uWide*(1.-y*y*.8);if(!sun)W=max(W,uPx*-m.z*(1.-y*.55));W*=.3+.7*iL*iL;pos+=(inverse(mat3(modelViewMatrix))*s)*position.x*W;
  nor=normalize(iN+r*.12-t*dot(iN,t)*.75);}`;
const F = `varying float vH,vRn;varying vec3 vFur;uniform float uRoot,uTip;`;
function geo(n, S, q, len) {
  const g = new THREE.InstancedBufferGeometry(), v = [], id = []; for (let i = 0; i < q; i++) v.push(-.5, i / q, 0, .5, i / q, 0); v.push(0, 1, 0);
  for (let i = 0; i < q; i++) { const a = i * 2; if (i < q - 1) id.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else id.push(a, a + 1, a + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 2 ? 1 : 0), 3)); g.setIndex(id); g.instanceCount = n;
  for (const [k, a, s] of [['iP', S.p, 3], ['iN', S.o, 3], ['iR', S.r, 4], ['iT', new Float32Array(n * 3), 3], ['iQ', new Float32Array(n * 3), 3], ['iC', new Float32Array(n * 3), 3], ['iL', len, 1]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s));
  return g;
}
export function makeFur(n, S, u, box, seed, grown) {
  const len = new Float32Array(n).fill(1); if (grown) for (let i = 0; i < n; i++) len[i] = S.f ? grown(S.f[i * 2], S.f[i * 2 + 1]) : grown(S.p[i * 3], S.p[i * 3 + 1]);
  Object.assign(u, { uLay: { value: 0 }, uClump: { value: 0 }, uPx: { value: .001 }, uWide: { value: 1 }, uRoot: { value: 0 }, uTip: { value: 0 } });
  const hook = (s, col) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V);
    if (!col) { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 bP,bN;strand(bP,bN);vec3 transformed=bP;'); return; }
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 bP,bN;strand(bP,bN);vec3 objectNormal=bN;').replace('#include <begin_vertex>', 'vec3 transformed=bP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F).replace('#include <color_fragment>', 'diffuseColor.rgb=mix(vFur,sqrt(vFur)*.92+.04,uTip*smoothstep(.45,1.,vH)*(.35+.65*fract(vRn*7.3)))*mix(1.-uRoot*.9,1.,smoothstep(0.,.75,vH))*(.78+.44*vRn);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 {float rim=pow(1.-saturate(dot(normal,geometryViewDir)),3.)*smoothstep(.2,1.,vH);for(int i=0;i<NUM_DIR_LIGHTS;i++){vec3 Ld=directionalLights[i].direction;reflectedLight.directDiffuse+=directionalLights[i].color*diffuseColor.rgb*rim*(.12+.3*pow(saturate(dot(-geometryViewDir,Ld)),2.));}}
#endif`); };
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .66 }); m.onBeforeCompile = s => hook(s, true); m.customProgramCacheKey = () => 'fur4';
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = s => hook(s, false); d.customProgramCacheKey = () => 'furD3';
  const o = new THREE.Mesh(geo(n, S, 5, len), m); o.customDepthMaterial = d; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.userData.fur = { box, seed }; return o;
}
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }, st = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** Which way each strand is combed, and which tuft it leans into. */
function comb(o, p) {
  const A = o.geometry.attributes, P = A.iP.array, N = A.iN.array, R = A.iR.array, T = A.iT.array, Q = A.iQ.array, n = P.length / 3, sd = o.userData.fur.seed * 3.7, a0 = p.comb * Math.PI / 180, c = Math.max(.02, p.len * .55);
  for (let i = 0; i < n; i++) { const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2], u = x + z * .6 + sd, v = y + z * .8;
    const n1 = fbm2(u * 1.5, v * 1.5 + 20), a = a0 + (n1 - .5) * 9 * p.swirl; let tx = Math.sin(a), ty = -Math.cos(a), tz = (fbm2(u * 2 + 50, v * 2) - .5) * 1.2;
    const d = tx * N[k] + ty * N[k + 1] + tz * N[k + 2]; tx -= N[k] * d; ty -= N[k + 1] * d; tz -= N[k + 2] * d; const l = Math.hypot(tx, ty, tz) || 1, w = Math.min(1, l * 1.6) * (1 - .55 * part(u, v, p)) / l; T[k] = tx * w; T[k + 1] = ty * w; T[k + 2] = tz * w;
    const b1 = (fbm2(u * 5 + 13, v * 5) - .5) * c * 5, b2 = (fbm2(u * 5, v * 5 + 31) - .5) * c * 5, jx = x + b1 + (R[i * 4] - .5) * c * .6, jy = y + b2 + (R[i * 4 + 1] - .5) * c * .6, jz = z + b1 - b2, gx = Math.floor(jx / c), gy = Math.floor(jy / c), gz = Math.floor(jz / c); // tufts share a tip
    Q[k] = (gx + .2 + .6 * h3(gx, gy, gz)) * c - x - b1; Q[k + 1] = (gy + .2 + .6 * h3(gy, gz, gx)) * c - y - b2; Q[k + 2] = (gz + .2 + .6 * h3(gz, gx, gy)) * c - z - b1 + b2; const q = Q[k] * N[k] + Q[k + 1] * N[k + 1] + Q[k + 2] * N[k + 2]; for (let j = 0; j < 3; j++) Q[k + j] -= N[k + j] * q; }
  A.iT.needsUpdate = A.iQ.needsUpdate = true;
}
/** Places where the coat is ruffled: strands stand up and the deeper colour shows. */
const part = (u, v, p) => st(.53, .68, fbm2(u * 1.7 + 70, v * 1.7 + 11));
function paint(o, p) {
  const A = o.geometry.attributes, P = A.iP.array, R = A.iR.array, C = A.iC.array, n = P.length / 3, { box, seed } = o.userData.fur, sd = seed * 3.7, a = new THREE.Color(p.g2), b = new THREE.Color(p.g3), c = new THREE.Color(p.g4), q = new THREE.Color(), hs = {}, f = p.furScale, H = box.max.y - box.min.y || 1, W = box.max.x - box.min.x || 1; a.getHSL(hs);
  for (let i = 0; i < n; i++) { const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2], u = x + z * .6 + sd, v = y + z * .8, r = R[i * 4 + 1] - .5, pt = part(u, v, p); q.copy(a);
    if (p.furPat === 0) q.lerp(b, Math.min(1, (pt * .85 + st(.55, .75, fbm2(u * 4 * f + 5, v * 4 * f)) * .4) * p.patch + r * .12));
    else if (p.furPat === 1 || p.furPat === 2) { const t = (p.furPat === 1 ? (box.max.y - y) / H : (x - box.min.x) / W) + (fbm2(u * 3 * f, v * 3 * f) - .5) * .5 * p.patch + r * .06; t < .5 ? q.lerp(b, st(0, .5, t)) : q.copy(b).lerp(c, st(.5, 1, t)); }
    else if (p.furPat === 3) { const t = fbm2(u * 2.2 * f + 3, v * 2.2 * f + 8) + r * .05, e = .012 + (1 - p.patch) * .1; q.lerp(b, st(.47 - e, .47 + e, t)).lerp(c, st(.58 - e, .58 + e, t)); }
    else if (p.furPat === 4) { const t = Math.sin(y * 19 * f + (fbm2(u * 2.6 * f, v * 2.6 * f) - .5) * 16 + r * .5), g = fbm2(u * 5 * f + 9, v * 2 * f); q.lerp(c, st(.7, 1, fbm2(u * 1.5 + 2, v * 1.5)) * .5).lerp(b, st(.25, .5, t - g * .5 + p.patch * .5)); }
    else if (p.furPat === 5) { const s = .17 / f, gx = Math.floor(u / s), gy = Math.floor(v / s); let d = 9, id = 0; for (let j = -1; j < 2; j++) for (let l = -1; l < 2; l++) { const X = gx + j, Y = gy + l, dx = (X + .5 + (h3(X, Y, 1) - .5) * .6) * s - u, dy = (Y + .5 + (h3(X, Y, 2) - .5) * .6) * s - v, e = Math.hypot(dx, dy) / s + (fbm2(u * 9 * f + X, v * 9 * f + Y) - .5) * .35; if (e < d) { d = e; id = h3(X, Y, 3) * 6.28 - Math.atan2(dy, dx); } } d += r * .05; const e = .2 + .2 * p.patch; q.lerp(c, st(e, e - .1, d) * .75); q.lerp(b, st(e + .06, e, d) * st(e - .16, e - .1, d) * st(-.95, -.7, Math.cos(id))); }
    else { const t = (x - box.min.x) / W * .75 + (box.max.y - y) / H * .25 + (fbm2(u * 2 * f, v * 2 * f) - .5) * .5 * p.patch + r * .03; q.setHSL((((hs.h + t * f) % 1) + 1) % 1, Math.max(.35, hs.s), hs.l); }
    C[k] = q.r; C[k + 1] = q.g; C[k + 2] = q.b; }
  A.iC.needsUpdate = true;
}
export function syncFur(o, u, p) {
  u.uLen.value = p.len; u.uW.value = p.width; u.uMess.value = p.mess; u.uSway.value = p.sway; u.uLay.value = p.lay; u.uClump.value = p.clump; u.uRoot.value = p.root; u.uTip.value = p.tip; const s = o.userData.fur;
  const k1 = [p.comb, p.swirl, p.len].join(), k2 = [p.g2, p.g3, p.g4, p.furPat, p.furScale, p.patch].join(); if (s.k1 !== k1) { s.k1 = k1; comb(o, p); } if (s.k2 !== k2) { s.k2 = k2; paint(o, p); }
}
/** The same strands as plain triangles, for the path tracer and for export. Fewer strands are drawn wider so the coat stays closed. */
export function bakeFur(mesh, max = 60000, q = 3, eye, shade = 1) {
  const g = mesh.geometry, A = g.attributes, U = mesh.parent.userData.u, all = g.instanceCount, n = Math.min(all, max), P = A.iP.array, N = A.iN.array, R = A.iR.array, T = A.iT.array, Q = A.iQ.array, K = A.iC.array, G = A.iL.array, tip = U.uTip.value, bv = q * 2 + 1, pos = new Float32Array(n * bv * 3), nor = new Float32Array(n * bv * 3), col = new Float32Array(n * bv * 3), idx = new Uint32Array(n * (q * 2 - 1) * 3), wide = Math.max(1, Math.sqrt(all / n)), t = [0, 0, 0], p = [0, 0, 0], e = [0, 0, 1], s = [0, 0, 0];
  const len = U.uLen.value, lay = U.uLay.value, mess = U.uMess.value, cl = U.uClump.value, root = U.uRoot.value * shade; let w = 0;
  for (let i = 0; i < n; i++) { const k = i * 3, r = [R[i * 4] * 2 - 1, R[i * 4 + 1] * 2 - 1, R[i * 4 + 3] * 2 - 1], l = Math.hypot(T[k], T[k + 1], T[k + 2]) || 1e-4, a = lay * Math.min(1, l), L = len * G[i] * (.62 + .5 * R[i * 4 + 2] + (R[i * 4] > .985 ? .75 : 0)), up = 1 - a * .82;
    for (let j = 0; j <= q; j++) { const y = j / q, yp = Math.pow(y, 1.35), yt = 1.35 * Math.pow(Math.max(y, .02), .35); let m = 0, dn = 0;
      for (let c = 0; c < 3; c++) { const D = T[k + c] / l * a * 1.05 + r[c] * mess * .32; p[c] = P[k + c] + L * (N[k + c] * (up * y + a * .4 * y * (1 - y)) + D * yp) + Q[k + c] * cl * G[i] * y * y; t[c] = N[k + c] * (up + a * .4 * (1 - 2 * y)) + D * yt + Q[k + c] * cl * G[i] * 2 * y / len; m += t[c] * t[c]; if (eye) e[c] = eye[c] - p[c]; }
      m = Math.sqrt(m); for (let c = 0; c < 3; c++) { t[c] /= m; dn += t[c] * N[k + c]; } s[0] = t[1] * e[2] - t[2] * e[1]; s[1] = t[2] * e[0] - t[0] * e[2]; s[2] = t[0] * e[1] - t[1] * e[0]; const sl = Math.hypot(...s) || 1, W = U.uW.value * wide * (.3 + .7 * G[i] * G[i]) * (1 - y * y * .8) * .5 / sl, sh = (1 - root * .9 * (1 - st(0, .75, y))) * (.78 + .44 * R[i * 4 + 3]), tp = tip * st(.45, 1, y) * (.35 + .65 * (R[i * 4 + 3] * 7.3 % 1));
      for (const d of j < q ? [-1, 1] : [0]) { const h = w * 3; let nl = 0; for (let c = 0; c < 3; c++) { pos[h + c] = p[c] + s[c] * W * d; const v = N[k + c] + r[c] * .12 - t[c] * dn * .75; nor[h + c] = v; nl += v * v; const kc = K[k + c]; col[h + c] = (kc + (Math.sqrt(kc) * .92 + .04 - kc) * tp) * sh; } nl = Math.sqrt(nl) || 1; for (let c = 0; c < 3; c++) nor[h + c] /= nl; w++; } }
    const b = i * bv, x = i * (q * 2 - 1) * 3; for (let j = 0, z = x; j < q; j++) { const v = b + j * 2; idx[z++] = v; idx[z++] = v + 1; idx[z++] = v + 2; if (j < q - 1) { idx[z++] = v + 1; idx[z++] = v + 3; idx[z++] = v + 2; } } }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setIndex(new THREE.BufferAttribute(idx, 1)); return o;
}
