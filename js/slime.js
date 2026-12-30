// Slime drawn out between the letters: strands that meet in thin webs, with a thick shining rim and bubbles caught in the film.
// Planned on a grid of fixed size like the gel, so the preview and an export get the very same strands.
import * as THREE from 'three';
import { fbm2 } from './shape.js';
import { NOISE } from './material.js';
import { rng } from './deco.js';
import { gooU, blur, rise, filmMesh, hold, sway, swung, filmFling, filmRims } from './goo.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** F: distance field of the letters, > 0 inside. ray(x, y): height of their front there, or null. */
export function slimeMesh(F, ray, H, seed, o) {
  const r = rng(seed * 47 + 11), bw = F.w * F.c, bh = F.h * F.c; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let j = 0; j < F.h; j += 2) for (let i = 0; i < F.w; i += 2) { if (F.d[j * F.w + i] <= 0) continue; const x = (i - (F.w - 1) / 2) * F.c, y = ((F.h - 1) / 2 - j) * F.c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null; const pad = H * .08; x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const c = Math.max(H / 195, Math.sqrt((x1 - x0) * (y1 - y0) / 1.8e6)), w = Math.ceil((x1 - x0) / c) + 1, h = Math.ceil((y1 - y0) / c) + 1, N = w * h, X = i => x0 + i * c, Y = j => y1 - j * c;
  const D = (x, y) => { const u = clamp(x / F.c + (F.w - 1) / 2, 0, F.w - 1.001), v = clamp((F.h - 1) / 2 - y / F.c, 0, F.h - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * F.w + i, out = Math.hypot(Math.max(0, Math.abs(x) - bw / 2), Math.max(0, Math.abs(y) - bh / 2)); return (F.d[k] * (1 - p) + F.d[k + 1] * p) * (1 - q) + (F.d[k + F.w] * (1 - p) + F.d[k + F.w + 1] * p) * q - out; };
  // where a strand shot from here at this angle lands on a letter
  const shoot = (x, y, a, max) => { const dx = Math.cos(a), dy = Math.sin(a); let t = 0; for (let n = 0; n < 90 && t < max; n++) { const d = D(x + dx * t, y + dy * t); if (d > -H * .004) return [x + dx * (t + H * .012), y + dy * (t + H * .012), t]; t += Math.max(-d, H * .005); } return null; };
  const reach = H * .85 * o.reach, gap = H * .34 / Math.sqrt(o.amount), hubs = [], S = [], R = () => H * (.0078 + .006 * r()) * Math.max(.75, o.thick);
  const strand = (ax, ay, bx, by) => { const l = Math.hypot(bx - ax, by - ay); if (l < H * .02) return; const q = [ax, ay, (ax + bx) / 2 + (r() - .5) * l * .03, (ay + by) / 2 + (r() - .62) * l * .07, bx, by, R()]; S.push(q); return q; };
  for (let n = 0, T = Math.round(2600 * Math.max(1, (x1 - x0) * (y1 - y0) / H / H / 6)); n < T; n++) {
    const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), d = -D(x, y), a0 = (r() - .5) * .3; if (d < H * .035 || d > H * .42) continue;
    if (hubs.some(q => Math.hypot((q[0] - x) * .8, q[1] - y) < gap)) continue;
    const L = shoot(x, y, Math.PI, reach), Q = shoot(x, y, 0, reach); /* a letter on either side, on the same line */ if (!L || !Q || L[2] + Q[2] < H * .09) continue; hubs.push([x, y]);
    for (const [side, first] of [[Math.PI, L], [0, Q]]) {
      const far = first[2], n2 = far < H * .1 ? 1 : r() < .7 ? 2 : r() < .6 ? 3 : 1, wide = .26 + .3 * r();
      for (let i = 0; i < n2; i++) {
        const a = side + a0 + (n2 < 2 ? 0 : (i / (n2 - 1) - .5) * 2 * wide) + (r() - .5) * .16, p = shoot(x, y, a, reach * 1.2) || (i ? null : first); if (!p) continue; const z = strand(x, y, p[0], p[1]);
        if (z && p[2] > H * .2 && r() < .62) { const t = .42 + .3 * r(), u = 1 - t, fx = u * u * x + 2 * u * t * z[2] + t * t * p[0], fy = u * u * y + 2 * u * t * z[3] + t * t * p[1], q = shoot(fx, fy, a + (r() < .5 ? -1 : 1) * (.22 + .3 * r()), reach * .7); if (q) strand(fx, fy, q[0], q[1]); } // it forks before it lands
      }
    }
  }
  for (let i = 0; i < hubs.length; i++) for (let j = 0; j < i; j++) { const [ax, ay] = hubs[i], [bx, by] = hubs[j], l = Math.hypot(bx - ax, by - ay); if (l > H * .62 * o.reach || r() > .55) continue; const q = shoot(ax, ay, Math.atan2(by - ay, bx - ax), l); if (!q) strand(ax, ay, bx, by); }
  // every strand adds to one soft field, so they melt together where they come close and spread where they touch a letter
  const K = H * .019 * o.web, E = new Float32Array(N), m = new Float32Array(N), d = new Float32Array(N), s1 = seed * 7.3;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, x = X(i), y = Y(j), v = d[k] = D(x, y); if (v < -K * 7) continue; const n = v > H * .06 ? 0 : fbm2(x * 5 / H + s1, y * 5 / H + 9); E[k] = Math.exp(Math.min(v + H * .017 * Math.max(0, n - .4) - H * .001, H * .05) / K); }
  for (const [ax, ay, mx, my, bx, by, rad] of S) {
    const P = []; for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t; P.push(u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by); }
    const e = rad + K * 6, u0 = Math.max(0, Math.floor((Math.min(ax, bx, mx) - e - x0) / c)), u1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx, mx) + e - x0) / c)), v0 = Math.max(0, Math.floor((y1 - Math.max(ay, by, my) - e) / c)), v1 = Math.min(h - 1, Math.ceil((y1 - Math.min(ay, by, my) + e) / c));
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) { const px = X(u), py = Y(v); let b = 1e9; for (let i = 0; i < 16; i += 2) { const sx = P[i + 2] - P[i], sy = P[i + 3] - P[i + 1], t = clamp(((px - P[i]) * sx + (py - P[i + 1]) * sy) / (sx * sx + sy * sy), 0, 1), q = (px - P[i] - sx * t) ** 2 + (py - P[i + 1] - sy * t) ** 2; if (q < b) b = q; } b = Math.sqrt(b); if (b < e) E[v * w + u] += Math.exp((rad - b) / K); }
  }
  for (let k = 0; k < N; k++) m[k] = clamp(Math.min(E[k] > 0 ? K * Math.log(E[k]) : -1, H * .04 - d[k]) / (3 * c) + .5, 0, 1);
  blur(m, w, h, 1); for (let i = 0; i < w; i++) m[i] = m[w + i] = m[N - 1 - i] = m[N - 1 - w - i] = 0; for (let j = 0; j < h; j++) m[j * w] = m[j * w + 1] = m[j * w + w - 1] = m[j * w + w - 2] = 0;
  { const seen = new Uint8Array(N), Q = []; for (let q = 0; q < N; q++) if (m[q] > .5 && !seen[q]) { Q.length = 0; Q.push(q); seen[q] = 1; for (let a = 0; a < Q.length; a++) for (const e of [1, -1, w, -w]) { const t = Q[a] + e; if (m[t] > .5 && !seen[t]) { seen[t] = 1; Q.push(t); } } if (Q.length * c * c < H * H * .004) for (const t of Q) m[t] = Math.min(m[t], .3); } } // crumbs
  const film = rise(m, w, h, c, H * .019); if (!film) return null;
  // it hangs from the front edge of the letters
  const Z = []; for (let n = 0; n < 4000 && Z.length < 60; n++) { const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), e = D(x, y); if (e < H * .004 || e > H * .02) continue; const z = ray(x, y); if (z != null) Z.push(z); } if (!Z.length) return null; Z.sort((a, b) => a - b);
  const z = Z[Z.length >> 1] - H * .045, base = new Float32Array(N); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (m[k] <= 0) continue; base[k] = z + (fbm2(X(i) * 2.2 / H + s1, Y(j) * 2.2 / H) - .5) * H * .09 * clamp(-d[k] / (H * .12), 0, 1); }
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; if (!base[k]) base[k] = base[k - 1] || base[k + 1] || base[k - w] || base[k + w] || z; }
  const T = H * .026 * Math.sqrt(o.thick); return hold(filmMesh(m, film, base, w, h, c, X, Y, H, T, T, .74), D, 2.2);
}

const LIB = NOISE + `
uniform sampler2D tB;uniform vec2 uRes;uniform vec4 uGo;uniform vec4 uGs;uniform vec3 uGc;uniform mat3 normalMatrix;uniform mat4 projectionMatrix;varying vec4 vG;varying vec2 vB2;varying vec3 vQ,vNv;
vec4 behind(vec2 u,float l){return textureLod(tB,clamp(u,vec2(.002),vec2(.998)),l);}
/* bubbles of every size: xy bends the light, z the bright ring, w the glint */
vec4 bub(vec2 p,float dens){vec2 i=floor(p),f=fract(p);vec4 s=vec4(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec2 g=vec2(x,y);vec3 r=h33(vec3(i+g,3.7));if(fract(r.x*31.7)>dens)continue;float R=.1+.34*r.z*r.z;vec2 o=(f-g-.1-.8*r.xy)/R;float e=dot(o,o);if(e<1.){s.xy+=o*(1.-e)*2.;s.z=max(s.z,smoothstep(.3,.8,e)*smoothstep(1.,.86,e));s.w=max(s.w,smoothstep(.3,.05,length(o-vec2(-.34,.38))));}}return s;}`;
function slimeMat(air) {
  const U = { ...air, tB: gooU.tB, uRes: gooU.uRes, uGo: { value: new THREE.Vector4(1, 1, 0, 1) }, uGs: { value: new THREE.Vector4(.1, 1, 1, 0) }, uGc: { value: new THREE.Color() } };
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: .09, metalness: 0, ior: 1.45, side: THREE.FrontSide }); m.userData.g = U;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = sway(s.vertexShader).replace('#include <common>', '#include <common>\nattribute vec4 aG;attribute vec2 aB,aInfo;uniform vec4 uGs;varying vec4 vG;varying vec2 vB2;varying vec3 vQ,vNv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=uGs.w>.5?aG:vec4(aInfo.x,0.,0.,aInfo.y*2.-1.);vB2=aB;vQ=position;vNv=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LIB)
      .replace('#include <normal_fragment_begin>', `float U0=clamp(vG.x,0.,1.),S0=sqrt(U0*(2.-U0));vec3 n0=normalize(vNv);
       if(uGs.w>.5){float q=clamp((U0-.25)/.65,0.,1.),G=1.-uGs.y*q*q*(3.-2.*q),sl=(1.-U0)*G-S0*S0*uGs.y*6.*q*(1.-q)/.65;n0=normalize(vec3(-uGs.x*sl*vG.yz-vG.w*S0*vB2,vG.w*max(S0,.01)));}
       float edge=1.-abs(n0.z);vec4 bb=vec4(0.);
       if(uGo.z>0.){vec2 p=vQ.xy*uGs.z;float px=max(length(dFdx(p)),length(dFdy(p))),in0=smoothstep(.1,.34,U0),cl=smoothstep(.3,.62,vn(vQ*uGs.z*.13+4.));
        bb=bub(p,uGo.z*(.18+.55*cl))*(1.-smoothstep(.1,.32,px));vec4 b2=bub(p*2.3+7.,uGo.z*(.2+.6*cl))*(1.-smoothstep(.1,.32,px*2.3))*.8;bb=(bb+b2*step(bb.z+bb.w,.001))*in0;n0=normalize(n0+vec3(bb.xy*.42*sign(n0.z),0.));}
       n0=normalize(n0+(vec3(vn(vQ*uGs.z*.8),vn(vQ*uGs.z*.8+7.),.5)-.5)*.16*smoothstep(.08,.4,U0));
       vec3 normal=normalize(normalMatrix*n0),nonPerturbedNormal=normal;float faceDirection=1.;`)
      .replace('#include <opaque_fragment>', `vec3 V=normalize(vViewPosition),Rf=refract(-V,normal,1./1.45);float nv=saturate(dot(normal,V));
       vec4 a=projectionMatrix*vec4(-vViewPosition+Rf*uGs.x*2.2*uGo.w,1.);vec2 u=a.xy/a.w*.5+.5;vec4 B=behind(u,log2(max(1.,uRes.y*.0012)));
       vec3 Ld=vec3(-.5,.62,.6),Lc=vec3(1.);
#if NUM_DIR_LIGHTS > 0
       Ld=directionalLights[0].direction;Lc=directionalLights[0].color/max(max(directionalLights[0].color.r,directionalLights[0].color.g),max(directionalLights[0].color.b,.001));
#endif
       float lit=.5+.5*dot(normal,Ld),rim=smoothstep(.12,.62,edge);
       vec3 col=B.rgb*mix(vec3(1.),uGc,min(1.,uGo.x*.7))*(1.-.42*S0*uGo.x-.3*rim);
       col+=uGc*Lc*(uGo.x*S0*.05*(.4+lit)+rim*(.3+.7*lit)*uGo.y*.6+(bb.z*.3+bb.w*.55)*(.35+lit)*uGo.y);
       vec3 sp=totalSpecular*uGo.y+Lc*pow(saturate(dot(reflect(-V,normal),Ld)),42.)*1.6*uGo.y+Lc*uGc*pow(1.-nv,3.)*.35*uGo.y;
       gl_FragColor=vec4(col+sp,clamp(max(B.a,.16*S0*uGo.x+dot(sp+uGc*rim*.5,vec3(.35))),0.,1.));`);
  };
  m.customProgramCacheKey = () => 'slime2'; return m;
}
export class Slime {
  constructor(air) { this.air = air; this.fling = filmFling(air); this.m = new THREE.Mesh(new THREE.BufferGeometry(), slimeMat(air)); this.m.add(this.fling.m); this.g = this.m; this.m.name = 'MangNhot'; this.m.castShadow = true; this.K = { rate: 1 }; this.p = { amount: 1 }; }
  set(G, bent) { this.m.geometry.dispose(); this.m.geometry = G || new THREE.BufferGeometry(); this.has = !!G; if (G) { this.D = G.gd || G.userData; this.bent = bent; filmRims(this.fling, G, this.D.H, 30, this.D.H * .0085, 7); } }
  look(o, s = 1) { this.o = o; const u = this.m.material.userData.g; if (!this.has) return; u.uGo.value.set(o.tint, o.shine, o.bub, 1); u.uGs.value.set(this.D.T * s, this.D.dish, 52 / this.D.H, this.bent ? 0 : 1); u.uGc.value.set(o.color); this.fling.m.material.color.set(o.color).multiplyScalar(.22); }
  bake() { const G = this.fling.join(swung(this.m.geometry.clone(), this.air)); G.deleteAttribute('aSw'); G.deleteAttribute('aG'); G.deleteAttribute('aB'); G.deleteAttribute('aInfo'); return G; }
  plain() { const o = this.o, m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(o.color).multiplyScalar(.05 + .05 * o.tint), roughness: .12, ior: 1.6, clearcoat: 1, clearcoatRoughness: .05, transparent: true, opacity: .55, side: THREE.DoubleSide }); m.name = 'MangNhot'; return m; }
  dispose() { this.fling.dispose(); this.m.geometry.dispose(); this.m.material.dispose(); }
}
