// Liquid standing inside hollow glass letters. It is the letter's own solid drawn a little smaller and cut off at a level
// that stays flat to the ground; where the cut opens it up, the inside faces are lit as the liquid's surface.
import * as THREE from 'three';
import { rng } from './shape.js';

const TAU = Math.PI * 2, V = new THREE.Vector3(), Q = new THREE.Quaternion();
const VARS = `attribute vec3 aVe,aVs;varying vec3 vVe,vVs,vOb;uniform float uWall;`, LV = `
varying vec3 vVe,vVs,vOb;uniform vec4 uF,uPh;uniform vec3 uUp;uniform mat3 normalMatrix;uniform float uDens;
vec3 fillUp(){float s=uF.y*.2;return normalize(uUp+vec3(sin(uPh.x+vVs.z*6.283)*s,0.,sin(uPh.y+vVs.z*9.)*s*.7));}
float fillAt(vec3 u){float e=abs(u.x)*vVs.x+abs(u.y)*vVs.y+abs(u.z)*uF.z,w=(vVe.x+vVe.z*.6)/max(vVs.y,.01);
 float l=(2.*uF.x-1.+(vVs.z-.5)*.1*uF.w)*e-dot(vVe,u)+uF.y*vVs.y*.022*(sin(w*5.+uPh.z+vVs.z*20.)+.5*sin(w*11.-uPh.w));return uF.x>.995?max(l,vVs.y*.05):l;}`;
function liquidMat(U) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, transparent: true, roughness: .06, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VARS).replace('#include <begin_vertex>', 'vec3 transformed=position-normal*uWall;vVe=aVe;vVs=aVs;vOb=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LV).replace('#include <color_fragment>', 'vec3 fU=fillUp();float fL=fillAt(fU);if(fL<0.)discard;')
      .replace('#include <normal_fragment_maps>', 'if(!gl_FrontFacing)normal=normalize(normalMatrix*fU);')
      .replace('#include <opaque_fragment>', `
       vec3 Vv=normalize(vViewPosition),C=diffuseColor.rgb;float nv=saturate(abs(dot(normal,Vv))),fr=pow(1.-nv,2.5),h=max(vVs.y,.01);vec3 T=vec3(.6);
       #ifdef USE_ENVMAP
       T=textureCubeUV(envMap,envMapRotation*inverseTransformDirection(refract(-Vv,normal,.75),viewMatrix),.35).rgb*envMapIntensity;
       #endif
       float lum=clamp(dot(T,vec3(.3,.59,.11)),0.,2.5),deep=clamp(fL/h*.5,0.,1.);
       if(gl_FrontFacing){vec3 K=pow(max(C,vec3(.004)),vec3(.55+uDens*(2.6*deep+1.5*fr)));vec3 b=K*(1.-.45*deep)*(1.-.4*fr)*(.34+.9*lum+.55*smoothstep(0.,-1.,normal.y)*(1.-fr)+.3*exp(-deep*7.));
        float line=smoothstep(.034*h,.0,fL);b+=mix(C,vec3(1.),.45)*line*(.35+.5*lum);float a=clamp(1.-exp(-(.25+uDens*2.6)*(.55+.6*nv+.8*fr)),0.,.97);gl_FragColor=vec4(b+totalSpecular*.55,max(a,line*.8));}
       else{vec3 b=mix(C,vec3(1.),.16)*(.4+.4*lum)+totalSpecular*.8;gl_FragColor=vec4(b,clamp(.45+uDens*.55,0.,.97));}`);
  };
  m.customProgramCacheKey = () => 'fill2'; return m;
}
/** Air rising through the liquid: bright at the rim, with a small window glint. They are drawn over the liquid that hides them. */
const bubbleMat = U => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, c: { value: new THREE.Color() }, back: { value: .2 } },
  vertexShader: 'uniform float back;varying vec3 n,v;void main(){vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);n=normalize(normalMatrix*mat3(instanceMatrix)*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;vec4 q=projectionMatrix*(p+vec4(v*back,0.));gl_Position.z=q.z/q.w*gl_Position.w;}',
  fragmentShader: 'uniform vec3 c;varying vec3 n,v;void main(){vec3 N=normalize(n);float k=1.-max(dot(N,v),0.),r=smoothstep(.45,.95,k)*(1.-smoothstep(.97,1.,k)*.5),g=smoothstep(.93,.97,dot(N,normalize(vec3(-.45,.6,.66)))),l=smoothstep(.55,1.,dot(N,normalize(vec3(.4,-.75,.4))))*.35;gl_FragColor=vec4(mix(c,vec3(1.),.35+.5*g)*(.55+r*.7+g*1.6+l),clamp(.1+r*.62+g+l,0.,1.));}' });

/** Every closed outline is a vessel of its own: where it is, how big, and which cells belong to it. */
function vessels(F) {
  const { w, h, d, c } = F, id = new Int32Array(w * h), L = [null], st = [];
  for (let i = 0; i < d.length; i++) { if (d[i] <= 0 || id[i]) continue; const n = L.length, b = { x0: w, x1: 0, y0: h, y1: 0, n: 0 }; L.push(b); id[i] = n; st.push(i); while (st.length) { const q = st.pop(), y = q / w | 0, x = q - y * w; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; if (x > 0 && d[q - 1] > 0 && !id[q - 1]) { id[q - 1] = n; st.push(q - 1); } if (x < w - 1 && d[q + 1] > 0 && !id[q + 1]) { id[q + 1] = n; st.push(q + 1); } if (y > 0 && d[q - w] > 0 && !id[q - w]) { id[q - w] = n; st.push(q - w); } if (y < h - 1 && d[q + w] > 0 && !id[q + w]) { id[q + w] = n; st.push(q + w); } } }
  for (const b of L) if (b) { b.hw = (b.x1 - b.x0 + 1) * c / 2; b.hh = (b.y1 - b.y0 + 1) * c / 2; b.cx = ((b.x0 + b.x1) / 2 - (w - 1) / 2) * c; b.cy = ((h - 1) / 2 - (b.y0 + b.y1) / 2) * c; const s = Math.sin(b.cx * 91.7 + b.cy * 47.3) * 4375.5; b.s = s - Math.floor(s); }
  return { L, at: (x, y) => { const X = Math.round(x / c + (w - 1) / 2), Y = Math.round((h - 1) / 2 - y / c); for (let r = 0; r < 14; r += r < 3 ? 1 : 3) for (let k = 0; k < (r ? 8 : 1); k++) { const a = X + [1, -1, 0, 0, 1, 1, -1, -1][k] * r, b = Y + [0, 0, 1, -1, 1, -1, 1, -1][k] * r; if (a >= 0 && b >= 0 && a < w && b < h && id[b * w + a]) return L[id[b * w + a]]; } return null; } };
}

export class Fill {
  constructor() {
    this.g = new THREE.Group(); this.K = { rate: 1 }; this.key = ''; const U = this.U = { uF: { value: new THREE.Vector4() }, uPh: { value: new THREE.Vector4() }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uWall: { value: .02 }, uDens: { value: .7 } };
    this.mat = liquidMat(U); this.m = [0, 1].map(() => { const o = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); o.renderOrder = -2; o.frustumCulled = false; o.visible = false; this.g.add(o); return o; }); this.bm = bubbleMat({}); this.sheet = { material: this.mat }; this.shell = { material: this.bm };
  }
  /** src: the solids that hold liquid. F: the flat outline they were built from. S: how the words are bent, if they are. */
  sync(src, F, p, S, seed) {
    this.p = p; this.S = S; const key = src.map(m => m.geometry.uuid + m.geometry.index.count).join() + F.w; let hh = 0;
    if (this.key !== key) {
      this.key = key; this.F = F; const W = this.W = vessels(F), z = this.zf = new Float32Array(Math.ceil(F.w / 4) * Math.ceil(F.h / 4)); let hz = 0;
      this.m.forEach((o, i) => { const m = src[i]; o.visible = !!m; if (!m) return; const G = m.geometry, P = G.userData.flat || G.attributes.position.array, n = P.length / 3, A = new Float32Array(n * 3), B = new Float32Array(n * 3), N = G.attributes.normal.array, zw = Math.ceil(F.w / 4), zh = Math.ceil(F.h / 4);
        for (let k = 0; k < n; k++) { const x = P[k * 3], y = P[k * 3 + 1], Z = P[k * 3 + 2], b = W.at(x, y) || W.L[1]; if (!b) continue; A[k * 3] = x - b.cx; A[k * 3 + 1] = y - b.cy; A[k * 3 + 2] = Z; B[k * 3] = b.hw; B[k * 3 + 1] = b.hh; B[k * 3 + 2] = b.s; hz = Math.max(hz, Math.abs(Z)); const a = Math.min(zw - 1, Math.max(0, (x / F.c + (F.w - 1) / 2) / 4 | 0)), c = Math.min(zh - 1, Math.max(0, ((F.h - 1) / 2 - y / F.c) / 4 | 0)), j = c * zw + a; if (Z > z[j]) z[j] = Z; }
        o.geometry.dispose(); const g = o.geometry = new THREE.BufferGeometry(); g.setAttribute('position', G.attributes.position); g.setAttribute('normal', G.attributes.normal); g.setIndex(G.index); g.setAttribute('aVe', new THREE.BufferAttribute(A, 3)); g.setAttribute('aVs', new THREE.BufferAttribute(B, 3)); g.userData.src = N; });
      this.hz = hz; this.kb = '';
    }
    const big = this.W.L.filter(b => b && b.n > 60).map(b => b.hh).sort((a, b) => a - b); hh = this.hh = big[big.length >> 1] || .3;
    this.U.uF.value.set(p.fill, p.fillSlosh, this.hz, p.fill > .97 ? 0 : 1); this.U.uWall.value = this.wall = hh * .11 * p.fillWall; this.U.uDens.value = p.fillDens; this.mat.color.set(p.fillColor); this.bm.uniforms.c.value.set(p.fillColor).lerp(new THREE.Color('#fff'), .35); this.bm.uniforms.back.value = this.hz * 2.2;
    const kb = [p.fillBub, seed, p.fillWall].join(); if (this.kb !== kb) { this.kb = kb; this.blow(p.fillBub, seed); }
  }
  /** Pick where each bubble starts and how far up the glass lets it go. */
  blow(amt, seed) {
    if (this.b) { this.g.remove(this.b); this.b.dispose(); this.b = null; } this.list = []; if (amt <= 0 || this.S?.run.spiral) return; const { F, W } = this, R = rng(seed * 31 + 7), zw = Math.ceil(F.w / 4), D = (x, y) => { const X = Math.round(x / F.c + (F.w - 1) / 2), Y = Math.round((F.h - 1) / 2 - y / F.c); return X < 0 || Y < 0 || X >= F.w || Y >= F.h ? -1 : F.d[Y * F.w + X]; };
    for (const b of W.L) { if (!b || b.n < 60) continue; const n = Math.min(160, Math.round(amt * 90 * b.n * F.c * F.c / (4 * b.hh * b.hh)));
      for (let i = 0; i < n; i++) for (let t = 0; t < 12; t++) { const r = this.hh * (.018 + .012 * R() + .07 * R() ** 5), x = b.cx + (R() * 2 - 1) * b.hw, y = b.cy + (R() * 2 - 1) * b.hh, gap = r + this.wall * 1.3; if (D(x, y) < gap || W.at(x, y) !== b) continue; let y0 = y, y1 = y; const e = this.hh * .03; while (D(x, y0 - e) > gap) y0 -= e; while (D(x, y1 + e) > gap) y1 += e; const Z = this.zf[Math.min(this.zf.length - 1, Math.max(0, ((F.h - 1) / 2 - y / F.c) / 4 | 0) * zw + Math.max(0, (x / F.c + (F.w - 1) / 2) / 4 | 0))]; this.list.push({ b, x, z: (R() * 1.3 - .5) * Math.max(0, Z - this.wall - r), y0, y1, r, o: R(), v: .6 + R(), top: R() < .22 }); break; } }
    const S = this.S; this.put = []; if (S) S.put.forEach(p => this.list.forEach(q => { let k = 0; while (k < S.cuts.length && q.x > S.cuts[k]) k++; if (k === p.k && this.put.length < 2500) this.put.push([q, p]); })); else this.put = this.list.map(q => [q]);
    this.b = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), this.bm, Math.max(1, this.put.length)); this.b.frustumCulled = false; this.b.renderOrder = -1; this.g.add(this.b);
  }
  up(b) { const s = this.p.fillSlosh * .2, u = this.U.uUp.value, h = this.U.uPh.value; return V.set(u.x + Math.sin(h.x + b.s * TAU) * s, u.y, u.z + Math.sin(h.y + b.s * 9) * s * .7).normalize(); }
  /** t runs the liquid when the clip is still; in a clip every wave and bubble comes back where it began. */
  tick(t, pose, dur) {
    const h = this.U.uPh.value, f = [.42, .31, .7, 1.1]; h.fromArray(f.map(v => pose == null ? t * v * TAU % TAU : TAU * (pose * Math.max(1, Math.round(v * dur)) % 1)));
    if (this.S) this.U.uUp.value.set(0, 1, 0); else { this.g.getWorldQuaternion(Q); this.U.uUp.value.set(0, 1, 0).applyQuaternion(Q.invert()); }
    if (!this.b) return; const A = this.b.instanceMatrix.array, o = [0, 0, 0], lv = 2 * this.p.fill - 1, vary = this.U.uF.value.w * .1;
    this.put.forEach(([q, p], i) => { const b = q.b, u = this.up(b), e = Math.abs(u.x) * b.hw + Math.abs(u.y) * b.hh + Math.abs(u.z) * this.hz, L = u.y < .35 ? -9 : b.cy + ((lv + (b.s - .5) * vary) * e - u.x * (q.x - b.cx) - u.z * q.z) / u.y, top = Math.min(q.y1, L - q.r * .5), a = pose == null ? q.o + t * .16 * q.v : q.o + pose * Math.max(1, Math.round(.16 * q.v * dur)), k = q.top ? 1 : a - Math.floor(a), y = q.y0 + (top - q.y0) * k; let r = top <= q.y0 ? 0 : q.r * (q.top ? 1 : Math.min(1, k * 14, (1 - k) * 22)); if (p) this.S.map(p, q.x, y, q.z, o); else { o[0] = q.x; o[1] = y; o[2] = q.z; } A.fill(0, i * 16, i * 16 + 16); A[i * 16] = A[i * 16 + 5] = A[i * 16 + 10] = r; A[i * 16 + 12] = o[0]; A[i * 16 + 13] = o[1]; A[i * 16 + 14] = o[2]; A[i * 16 + 15] = 1; }); this.b.instanceMatrix.needsUpdate = true;
  }
  /** The liquid as a closed solid at this moment, for the path tracer and for export. `dry` gives the empty room above it instead, inside out. */
  bake(_, dry) {
    const P = [], N = [], I = [], p = this.p, h = this.U.uPh.value, vary = this.U.uF.value.w * .1, add = (a, n) => { P.push(a[0], a[1], a[2]); N.push(n[0], n[1], n[2]); return P.length / 3 - 1; };
    for (const o of this.m) { if (!o.visible) continue; const G = o.geometry, X = G.attributes.position.array, M = G.attributes.normal.array, A = G.attributes.aVe.array, B = G.attributes.aVs.array, id = G.index.array, n = X.length / 3, lv = new Float32Array(n), map = new Int32Array(n).fill(-1), seg = [], pt = [], keys = new Map();
      for (let i = 0; i < n; i++) { const s = B[i * 3 + 2], hh = B[i * 3 + 1], u = this.up({ s }), e = Math.abs(u.x) * B[i * 3] + Math.abs(u.y) * hh + Math.abs(u.z) * this.hz, w = (A[i * 3] + A[i * 3 + 2] * .6) / Math.max(hh, .01); lv[i] = p.fill > .995 ? 1 : (2 * p.fill - 1 + (s - .5) * vary) * e - A[i * 3] * u.x - A[i * 3 + 1] * u.y - A[i * 3 + 2] * u.z + p.fillSlosh * hh * .022 * (Math.sin(w * 5 + h.z + s * 20) + .5 * Math.sin(w * 11 - h.w)); if (dry) lv[i] = -lv[i]; if (lv[i] === 0) lv[i] = 1e-7; }
      const at = i => [0, 1, 2].map(k => X[i * 3 + k] - M[i * 3 + k] * this.wall), nr = i => [M[i * 3], M[i * 3 + 1], M[i * 3 + 2]], get = i => map[i] < 0 ? map[i] = add(at(i), nr(i)) : map[i], cut = (a, b) => { const t = lv[a] / (lv[a] - lv[b]), x = at(a), y = at(b), q = nr(a), r = nr(b), c = x.map((v, k) => v + (y[k] - v) * t); return { c, i: add(c, q.map((v, k) => v + (r[k] - v) * t)) }; }, node = c => { const k = c.map(v => Math.round(v * 2e4)).join(); let j = keys.get(k); if (j == null) { j = pt.length; pt.push(c); keys.set(k, j); } return j; };
      for (let i = 0; i < id.length; i += 3) { const v = [id[i], id[i + 1], id[i + 2]], k = v.filter(q => lv[q] > 0).length; if (k === 3) I.push(get(v[0]), get(v[1]), get(v[2])); else if (k) { const one = k === 1, j = v.findIndex(q => lv[q] > 0 === one), a = v[j], b = v[(j + 1) % 3], c = v[(j + 2) % 3], s = cut(a, b), t = cut(a, c); if (one) I.push(get(a), s.i, t.i); else I.push(s.i, get(b), get(c), s.i, get(c), t.i); const x = node(s.c), y = node(t.c); if (x !== y) seg.push([x, y]); } }
      if (dry) continue; const near = pt.map(() => []); for (const [a, b] of seg) { near[a].push(b); near[b].push(a); } const seen = new Uint8Array(pt.length), up = this.S ? [0, 1, 0] : this.U.uUp.value.toArray();
      for (let s = 0; s < pt.length; s++) { if (seen[s]) continue; const L = [], st = [s]; seen[s] = 1; while (st.length) { const q = st.pop(); L.push(q); for (const r of near[q]) if (!seen[r]) { seen[r] = 1; st.push(r); } } const m = [0, 0, 0]; for (const q of L) for (let k = 0; k < 3; k++) m[k] += pt[q][k] / L.length; const mi = add(m, up), ix = new Map(L.map(q => [q, add(pt[q], up)])); for (const q of L) for (const r of near[q]) if (r > q) { const a = pt[q].map((v, k) => v - m[k]), b = pt[r].map((v, k) => v - m[k]), f = (a[1] * b[2] - a[2] * b[1]) * up[0] + (a[2] * b[0] - a[0] * b[2]) * up[1] + (a[0] * b[1] - a[1] * b[0]) * up[2]; I.push(mi, ...(f > 0 ? [ix.get(q), ix.get(r)] : [ix.get(r), ix.get(q)])); } } }
    if (dry) { for (let i = 0; i < N.length; i++) N[i] = -N[i]; for (let i = 0; i < I.length; i += 3) { const a = I[i]; I[i] = I[i + 1]; I[i + 1] = a; } }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setIndex(new THREE.Uint32BufferAttribute(I, 1)); return G;
  }
  plain() { const c = new THREE.Color(this.p.fillColor), m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .03, metalness: 0, transmission: 1, ior: 1.34, side: THREE.DoubleSide, attenuationColor: c, attenuationDistance: this.hh * (3.4 - 2.4 * this.p.fillDens) }); m.name = 'ChatLongTrongKinh'; return m; }
  /** The room above the liquid, so a path tracer sees a hollow vessel and not a solid block of glass. */
  hollow() { return [this.bake(0, true), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .02, transmission: 1, ior: this.p.ior, side: THREE.DoubleSide, attenuationDistance: 1e3 })]; }
  dispose() { this.g.removeFromParent(); this.m.forEach(o => o.geometry.dispose()); this.mat.dispose(); this.b?.dispose(); this.b?.geometry.dispose(); this.bm.dispose(); }
}
