// A clear, thick gel poured over the letters: runs along the strokes with its own wavy outline, leaves gaps, and hangs past the edges in rounded lobes.
// Its outline and height are planned on a grid of fixed size, so the preview and an export get the very same gel. Normals are worked out for every pixel.
import * as THREE from 'three';
import { fbm2 } from './shape.js';
import { NOISE } from './material.js';
import { rng } from './deco.js';
import { LIQUIDS, flinger } from './flow.js';
import { WET, bakeBend, spread } from './wet.js';

/** The picture behind the gel, filled in by the renderer just before the gel is drawn. */
export const gooU = { tB: { value: null }, uRes: { value: new THREE.Vector2(1, 1) } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function blur(s, w, h, r) { // three box passes, close to a round brush
  const t = new Float32Array(s.length); r = Math.max(1, Math.round(r));
  const pass = (a, b, n, m, st, sk) => { for (let j = 0; j < m; j++) { const o = j * sk; let q = 0; const at = i => a[o + clamp(i, 0, n - 1) * st]; for (let i = -r; i <= r; i++) q += at(i); for (let i = 0; i < n; i++) { b[o + i * st] = q / (2 * r + 1); q += at(i + r + 1) - at(i - r); } } };
  for (let k = 0; k < 3; k++) { pass(s, t, w, h, 1, w); pass(t, s, h, w, w, 1); } return s;
}
/** A film laid over a mask m (.5 is its outline), as a height u that climbs from the outline over the distance L and then levels off. */
export function rise(m, w, h, c, L) {
  const N = w * h;
  // height: rises quickly from the outline, then levels off, with no ridge along the middle
  const u = new Float32Array(N), inn = [], L2 = (L / c) ** 2, cut = (a, b) => Math.max(.12, (m[a] - .5) / (m[a] - m[b])), E = [1, -1, w, -w]; for (let k = 0; k < N; k++) if (m[k] > .5) inn.push(k);
  if (!inn.length) return null; const dg = new Float32Array(inn.length); inn.forEach((k, q) => { let s = 4 + 1 / L2; for (const e of E) if (m[k + e] <= .5) { const t = cut(k, k + e); s += (1 - t) / t; } dg[q] = s; });
  for (let it = 0; it < 90; it++) { const odd = it & 1; for (let z = 0; z < inn.length; z++) { const q = odd ? inn.length - 1 - z : z, k = inn[q], v = (u[k - 1] + u[k + 1] + u[k - w] + u[k + w] + 1 / L2) / dg[q]; u[k] += 1.55 * (v - u[k]); } }
  let gx = new Float32Array(N), gy = new Float32Array(N); const val = (k, e) => m[k + e] > .5 ? u[k + e] : -u[k] * (1 - cut(k, k + e)) / cut(k, k + e);
  for (const k of inn) { gx[k] = (val(k, 1) - val(k, -1)) / (2 * c); gy[k] = (val(k, -w) - val(k, w)) / (2 * c); }
  const spread = a => { let b = a.slice(); for (let p = 0; p < 2; p++) { const t = b.slice(); for (const k of inn) { let s = b[k] * 2, n = 2; for (const e of E) if (m[k + e] > .5) { s += b[k + e]; n++; } t[k] = s / n; } b = t; } return b; }; gx = spread(gx); gy = spread(gy);
  return { u, gx, gy };
}
/** That film as a mesh, both sides. dish: how far the middle sinks back, leaving a thick rim. */
export function filmMesh(m, { u, gx, gy }, base, w, h, c, X, Y, H, T, low, dish = 0) {
  const N = w * h;
  const pos = [], nor = [], gA = [], gB = [], inf = [], idx = [];
  const put = (x, y, zb, U, ux, uy, bx, by, s) => { const S = Math.sqrt(Math.max(0, U * (2 - U))), k = s > 0 ? T : low, q = dish ? clamp((U - .25) / .65, 0, 1) : 0, G = 1 - dish * q * q * (3 - 2 * q), sl = (1 - U) * G - S * S * dish * 6 * q * (1 - q) / .65, nx = -k * sl * ux - s * S * bx, ny = -k * sl * uy - s * S * by, nz = s * S, l = Math.hypot(nx, ny, nz) || 1; pos.push(x, y, zb + s * S * G * k); nor.push(nx / l, ny / l, nz / l); gA.push(U, ux, uy, s); gB.push(bx, by); inf.push(U, s > 0 ? 1 : 0); return pos.length / 3 - 1; };
  for (const s of [1, -1]) {
    const node = new Int32Array(N).fill(-1), eh = new Int32Array(N).fill(-1), ev = new Int32Array(N).fill(-1), P = [];
    const bxy = k => [(base[k + 1] - base[k - 1]) / (2 * c), (base[k - w] - base[k + w]) / (2 * c)];
    const V = k => node[k] >= 0 ? node[k] : node[k] = put(X(k % w), Y(k / w | 0), base[k], u[k], gx[k], gy[k], ...bxy(k), s);
    const G = (k, vert) => { const M = vert ? ev : eh; if (M[k] >= 0) return M[k]; const b = k + (vert ? w : 1), t = (m[k] - .5) / (m[k] - m[b]), q = m[k] > .5 ? k : b, i = k % w, j = k / w | 0; return M[k] = put(X(i + (vert ? 0 : t)), Y(j + (vert ? t : 0)), base[k] * (1 - t) + base[b] * t, 0, gx[q], gy[q], 0, 0, s); };
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i, A = m[k] > .5, B = m[k + 1] > .5, C2 = m[k + w + 1] > .5, D2 = m[k + w] > .5; if (!(A || B || C2 || D2)) continue; P.length = 0;
      if (A) P.push(V(k)); if (A !== B) P.push(G(k, 0)); if (B) P.push(V(k + 1)); if (B !== C2) P.push(G(k + 1, 1)); if (C2) P.push(V(k + w + 1)); if (C2 !== D2) P.push(G(k + w, 0)); if (D2) P.push(V(k + w)); if (D2 !== A) P.push(G(k, 1));
      for (let q = 1; q < P.length - 1; q++) s > 0 ? idx.push(P[0], P[q + 1], P[q]) : idx.push(P[0], P[q], P[q + 1]); }
  }
  const O = new THREE.BufferGeometry(); O.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); O.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); O.setAttribute('aG', new THREE.Float32BufferAttribute(gA, 4)); O.setAttribute('aInfo', new THREE.Float32BufferAttribute(inf, 2)); O.setAttribute('aB', new THREE.Float32BufferAttribute(gB, 2)); O.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); O.computeBoundingBox(); O.userData.T = T; O.userData.dish = dish; O.userData.low = low; O.userData.H = H; return O;
}
/** Note for every point how far it is from the letters. */
export function hold(G, D, k) { const P = G.attributes.position, a = new Float32Array(P.count); for (let i = 0; i < a.length; i++) a[i] = Math.max(0, -D(P.getX(i), P.getY(i))) * k; G.setAttribute('aSw', new THREE.BufferAttribute(a, 1)); G.userData.carry = ['aSw']; return G; }
/** F: distance field of the letters. ray(x, y): height of their front there, or null. */
export function gooMesh(F, ray, H, seed, o) {
  const r = rng(seed * 31 + 7), pad = H * .34, bw = F.w * F.c, bh = F.h * F.c; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, hw = 0;
  for (let j = 0; j < F.h; j += 2) for (let i = 0; i < F.w; i += 2) { const d = F.d[j * F.w + i]; if (d <= 0) continue; const x = (i - (F.w - 1) / 2) * F.c, y = ((F.h - 1) / 2 - j) * F.c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); hw = Math.max(hw, d); }
  if (x1 < x0) return null; x0 -= pad; x1 += pad; y0 -= pad; y1 += pad; hw = Math.min(hw, H * .16);
  const c = Math.max(H / 130, Math.sqrt((x1 - x0) * (y1 - y0) / 7e5)), w = Math.ceil((x1 - x0) / c) + 1, h = Math.ceil((y1 - y0) / c) + 1, N = w * h, X = i => x0 + i * c, Y = j => y1 - j * c;
  const D = (x, y) => { const u = clamp(x / F.c + (F.w - 1) / 2, 0, F.w - 1.001), v = clamp((F.h - 1) / 2 - y / F.c, 0, F.h - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * F.w + i, out = Math.hypot(Math.max(0, Math.abs(x) - bw / 2), Math.max(0, Math.abs(y) - bh / 2)); return (F.d[k] * (1 - p) + F.d[k + 1] * p) * (1 - q) + (F.d[k + F.w] * (1 - p) + F.d[k + F.w + 1] * p) * q - out; };
  const d = new Float32Array(N), m = new Float32Array(N), f = 3.1 / H / o.size, s1 = seed * 13.7, wob = H * .055;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = X(i), y = Y(j), k = j * w + i, n = fbm2(x * f + s1 + 40, y * f + 70), a = fbm2(x * f * 1.7 + 9, y * f * 1.7 + s1) - .5, b = fbm2(x * f * 1.7 + s1, y * f * 1.7 + 51) - .5;
    d[k] = D(x, y); const g = D(x + a * wob * 3, y + b * wob * 3) - hw * (1.12 - .66 * o.amount + 3.4 * (n - .5)); m[k] = g;
  }
  const K = H * .07, join = (a, b) => { const q = Math.max(0, 1 - Math.abs(a - b) / K); return Math.max(a, b) + q * q * K * .25; };
  // lobes: they start inside a stroke, cross its edge and end in a round, slightly swollen tip
  const C = []; let per = 0; for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) { const k = j * w + i; if (d[k] < 0 || d[k] > c) continue; per++; C.push([i, j, r()]); } C.sort((a, b) => a[2] - b[2]);
  const got = [], want = Math.round(per * c / H * .75 * o.lobes);
  for (const [i, j] of C) {
    if (got.length >= want) break; const x = X(i), y = Y(j), k = j * w + i; if (got.some(q => Math.hypot(q[0] - x, q[1] - y) < H * .32)) continue;
    let gx = -(d[k + 2] - d[k - 2]), gy = d[k + 2 * w] - d[k - 2 * w], l = Math.hypot(gx, gy) || 1; { const nx = gx / l, ny = gy / l, t = (r() < .5 ? -1 : 1) * (.35 + .75 * r()); gx = nx - ny * t; gy = ny + nx * t - .35; } l = Math.hypot(gx, gy); if (l < .35) continue; gx /= l; gy /= l;
    const R = Math.min(H * .082, hw * .95) * (.7 + .6 * r()) * Math.sqrt(o.size), L = H * (.02 + .12 * r() ** 1.4) * o.long, ex = x + gx * L, ey = y + gy * L; if (D(ex, ey) > -R * .3 || D(x + gx * (L + R * 1.6), y + gy * (L + R * 1.6)) > 0) continue; got.push([x, y]);
    const ax = x - gx * hw * 1.5, ay = y - gy * hw * 1.5, bx = ex - ax, by = ey - ay, q = bx * bx + by * by, e = R * 1.3 + K; { const u = Math.round((ax - x0) / c), v = Math.round((y1 - ay) / c); if (!(m[v * w + u] > 0)) { got.pop(); continue; } }
    for (let v = Math.max(1, Math.floor((y1 - Math.max(ay, ey) - e) / c)); v <= Math.min(h - 2, Math.ceil((y1 - Math.min(ay, ey) + e) / c)); v++) for (let u = Math.max(1, Math.floor((Math.min(ax, ex) - e - x0) / c)); u <= Math.min(w - 2, Math.ceil((Math.max(ax, ex) + e - x0) / c)); u++) { const px = X(u) - ax, py = Y(v) - ay, t = clamp((px * bx + py * by) / q, 0, 1), g = R * (.8 + .35 * t * t) - Math.hypot(px - bx * t, py - by * t); m[v * w + u] = join(m[v * w + u], g); }
  }
  for (let k = 0; k < N; k++) m[k] = clamp(m[k] / c + .5, 0, 1);
  // surface tension: round every corner, fill thin gaps, drop crumbs
  blur(m, w, h, H * .026 / c); for (let i = 0; i < w; i++) m[i] = m[N - 1 - i] = 0; for (let j = 0; j < h; j++) m[j * w] = m[j * w + w - 1] = 0;
  const seen = new Uint8Array(N), Q = []; for (let s = 0; s < N; s++) if (m[s] > .5 && !seen[s]) { Q.length = 0; Q.push(s); seen[s] = 1; for (let a = 0; a < Q.length; a++) for (const e of [1, -1, w, -w]) { const t = Q[a] + e; if (m[t] > .5 && !seen[t]) { seen[t] = 1; Q.push(t); } } if (Q.length * c * c < H * H * .007) for (const t of Q) m[t] = Math.min(m[t], .3); }
  const film = rise(m, w, h, c, H * .065); if (!film) return null;
  // the letters' own front underneath, carried on past the outline and sinking a little there
  const st = Math.max(1, Math.round(H * .022 / c)), W2 = Math.ceil(w / st) + 2, H2 = Math.ceil(h / st) + 2; let z = new Float32Array(W2 * H2), a = new Float32Array(W2 * H2); let any = false;
  for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) { const x = X(i * st), y = Y(j * st); if (D(x, y) < H * .004) continue; const v = ray(x, y); if (v == null) continue; z[j * W2 + i] = v; a[j * W2 + i] = 1; any = true; } if (!any) return null;
  for (let p = 0; p < 60; p++) { const z2 = z.slice(), a2 = a.slice(); let left = 0; for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) { const k = j * W2 + i; if (a[k]) continue; let s = 0, n = 0; for (let q = -1; q <= 1; q++) for (let e = -1; e <= 1; e++) { const I = i + e, J = j + q; if (I < 0 || J < 0 || I >= W2 || J >= H2 || !a[J * W2 + I]) continue; s += z[J * W2 + I]; n++; } if (n) { z2[k] = s / n - st * c * .22; a2[k] = 1; } else left++; } z = z2; a = a2; if (!left) break; }
  blur(z, W2, H2, 1); const zt = (i, j) => { const p = i / st, q = j / st, I = p | 0, J = q | 0, s = p - I, t = q - J, k = J * W2 + I, g = v => v * v * (3 - 2 * v), S = g(s), T = g(t); return (z[k] * (1 - S) + z[k + 1] * S) * (1 - T) + (z[k + W2] * (1 - S) + z[k + W2 + 1] * S) * T; };
  const base = new Float32Array(N); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) base[j * w + i] = zt(i, j); blur(base, w, h, st * .6);
  const T = H * .085 * o.thick; return hold(filmMesh(m, film, base, w, h, c, X, Y, H, T, T * .5), D, 1.6);
}

const LIB = NOISE + `
uniform sampler2D tB;uniform vec2 uRes;uniform vec4 uGo;uniform vec4 uGs;uniform vec3 uGc;uniform mat3 normalMatrix;uniform mat4 projectionMatrix;varying vec4 vG;varying vec2 vB2;varying vec3 vQ,vNv;
vec4 behind(vec2 u,float l){return textureLod(tB,clamp(u,vec2(.002),vec2(.998)),l);}
/* tiny bumps caught in the gel, far apart */
vec3 speck(vec3 p){vec3 q=p,i=floor(q),f=fract(q);vec3 s=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec3 g=vec3(x,y,0.),r=h33(vec3((i+g).xy,3.7));if(r.z>.34)continue;vec2 o=(g+r-f).xy;float R=.09+.45*r.z*fract(r.x*17.);o/=R;float e=dot(o,o);if(e<1.)s+=vec3(o*(1.-e)*2.2,0.);}return s;}`;
/** Threads thrown off a film: a clear liquid of its colour. */
export function filmFling(air) { const f = flinger({ ...air, r0: { value: .02 }, uLook: { value: new THREE.Vector3(...LIQUIDS.gel.look) }, uHeat: { value: 0 }, uFilm: { value: 0 }, uTint: { value: new THREE.Vector3() }, uSoak: { value: -1 }, uMerc: { value: 0 }, uFrost: { value: 0 }, uClear: { value: 1 }, R: { value: new THREE.Vector4(0, 0, 1, 1) }, tQ: { value: null }, tZ: { value: null }, tC: { value: null } }); f.m.material.roughness = .05; f.m.material.envMapIntensity = .5; f.m.material.specularIntensity = .6; return f; }
/** ... leaving from its outline. */
export function filmRims(f, G, H, n, r, seed) { const P = G.attributes.position, I = G.attributes.aInfo, C = [], R = rng(seed + 5); if (!I) return f.set([]); for (let i = 0; i < P.count; i++) if (I.getX(i) < .02) C.push([P.getX(i), P.getY(i), P.getZ(i)]); f.U.r0.value = r * 2; f.set(spread(C, n, R).map(q => [...q, r * (.5 + R() ** 2)]), seed); }
/** A film lags behind a turn the further it is from the letters. */
export const sway = s => s.replace('#include <common>', '#include <common>\n' + WET + 'attribute float aSw;').replace('#include <project_vertex>', 'transformed=bend(transformed,aSw);\n#include <project_vertex>');
export const swung = (G, U) => { const a = G.attributes.aSw; return a ? bakeBend(G, U, (x, y, i) => a.getX(i)) : G; };
export function gooMat(air) {
  const U = { ...air, tB: gooU.tB, uRes: gooU.uRes, uGo: { value: new THREE.Vector4(1, 1, 0, 1) }, uGs: { value: new THREE.Vector4(.1, .05, 1, 1) }, uGc: { value: new THREE.Color() } };
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: .06, metalness: 0, ior: 1.42, side: THREE.FrontSide }); m.userData.g = U;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = sway(s.vertexShader).replace('#include <common>', '#include <common>\nattribute vec4 aG;attribute vec2 aB,aInfo;uniform vec4 uGs;varying vec4 vG;varying vec2 vB2;varying vec3 vQ,vNv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=uGs.w>.5?aG:vec4(aInfo.x,0.,0.,aInfo.y*2.-1.);vB2=aB;vQ=position;vNv=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LIB)
      .replace('#include <normal_fragment_begin>', `float U0=clamp(vG.x,0.,1.),S0=sqrt(U0*(2.-U0));vec3 n0=normalize(vNv);
       if(uGs.w>.5){float k=vG.w>0.?uGs.x:uGs.y;n0=normalize(vec3(-k*(1.-U0)*vG.yz-vG.w*S0*vB2,vG.w*max(S0,.01)));}
       if(uGo.z>0.)n0=normalize(n0+speck(vQ*uGs.z)*uGo.z*.5*smoothstep(.25,.6,U0)*(1.-smoothstep(.06,.2,fwidth(vQ.x*uGs.z)+fwidth(vQ.y*uGs.z))));
       vec3 normal=normalize(normalMatrix*n0),nonPerturbedNormal=normal;float faceDirection=1.;`)
      .replace('#include <opaque_fragment>', `vec3 V=normalize(vViewPosition),Rf=refract(-V,normal,1./1.42);float nv=saturate(dot(normal,V)),th=uGs.x*(.35+S0)*uGo.w;
       vec4 a=projectionMatrix*vec4(-vViewPosition+Rf*th*1.5,1.);vec2 u=a.xy/a.w*.5+.5;float lod=log2(max(1.,uRes.y*.0035))*uGo.y*(.4+.6*S0);
       vec4 B=behind(u,lod);{vec2 e=(u-gl_FragCoord.xy/uRes)*.03;B.r=behind(u+e,lod).r;B.b=behind(u-e,lod).b;}
       float len=S0*(.55+.45/max(nv,.3))*uGo.x;vec3 tr=pow(max(uGc,vec3(.02)),vec3(len*1.25));vec3 col=B.rgb*tr;
       vec3 Ld=vec3(-.5,.62,.6),Lc=vec3(1.);
#if NUM_DIR_LIGHTS > 0
       Ld=directionalLights[0].direction;Lc=directionalLights[0].color/max(max(directionalLights[0].color.r,directionalLights[0].color.g),max(directionalLights[0].color.b,.001))*min(1.6,.4+max(directionalLights[0].color.r,directionalLights[0].color.g)*.3);
#endif
       float far=smoothstep(.1,-.75,dot(normal.xy,normalize(Ld.xy+1e-4)));col*=1.+far*.7*(1.-S0*.4);col*=1.-.42*smoothstep(.45,.0,nv);
       col=mix(col,uGc*(.13+.22*saturate(dot(normal,Ld)))*Lc,B.a*S0*min(.75,uGo.y*.8));
       vec3 rl=reflect(-V,normal),ax=normalize(cross(vec3(0.,1.,0.),Ld)),ay=cross(Ld,ax);float f=dot(rl,Ld);vec2 q=vec2(dot(rl,ax),dot(rl,ay))/max(f,.01);float aa=min(.2,fwidth(q.x)+fwidth(q.y)+.02);
       vec2 b=smoothstep(vec2(.21+aa,.15+aa),vec2(.21-aa,.15-aa),abs(q));float win=f>.45?b.x*b.y*(1.-.75*smoothstep(.02+aa,.01,abs(q.x-.05))):0.;
       vec2 q2=vec2(q.x+1.15,q.y+.9);vec2 b2=smoothstep(vec2(.16+aa),vec2(.16-aa),abs(q2));win+=f>.45?b2.x*b2.y*.3:0.;
       float rim=pow(1.-nv,3.2);vec3 sp=totalSpecular*.8+Lc*vec3(1.,.97,.88)*win*1.5+Lc*rim*vec3(.8,.95,.92)*.22;
       gl_FragColor=vec4(col+sp,clamp(max(B.a,dot(sp,vec3(.4))+.12*S0),0.,1.));`);
  };
  m.customProgramCacheKey = () => 'goo2'; return m;
}
export class Goo {
  constructor(air) { this.air = air; this.fling = filmFling(air); this.m = new THREE.Mesh(new THREE.BufferGeometry(), gooMat(air)); this.m.add(this.fling.m); this.g = this.m; this.m.name = 'GelPhu'; this.K = { rate: 1 }; this.p = { amount: 1 }; this.m.receiveShadow = false; }
  set(G, bent) { this.m.geometry.dispose(); this.m.geometry = G || new THREE.BufferGeometry(); this.has = !!G; if (G) { this.D = G.gd || G.userData; this.bent = bent; filmRims(this.fling, G, this.D.H, 34, this.D.H * .011, 3); } }
  look(o, s = 1) { this.o = o; const u = this.m.material.userData.g; if (!this.has) return; u.uGo.value.set(o.tint, o.haze, o.specks, o.bend); u.uGs.value.set(this.D.T * s, this.D.low * s, 34 / this.D.H, this.bent ? 0 : 1); u.uGc.value.set(o.color); this.fling.m.material.color.set(o.color).multiplyScalar(.22); }
  bake() { const G = this.fling.join(swung(this.m.geometry.clone(), this.air)); G.deleteAttribute('aSw'); G.deleteAttribute('aG'); G.deleteAttribute('aB'); G.deleteAttribute('aInfo'); return G; }
  plain() { const o = this.o, m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .03 + .12 * o.haze, transmission: 1, ior: 1.38, side: THREE.DoubleSide, attenuationColor: new THREE.Color(o.color), attenuationDistance: this.D.T * .8 / Math.max(.05, o.tint + o.haze) }); m.name = 'GelPhu'; return m; }
  dispose() { this.fling.dispose(); this.m.geometry.dispose(); this.m.material.dispose(); }
}
