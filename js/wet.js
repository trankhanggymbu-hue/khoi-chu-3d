// How a liquid answers when the letters move. What hangs is a weight on a thread: it lags, swings outward, and swings past when the letters stop.
// Where a rim is turned hard enough to beat surface tension it throws gobs: a heavy head pulls out a thread, which breaks into drops that fly on straight and fall.
// All of it is a function of `pose` alone, from where the letters were over the last moments (fly.js), so a loop closes.
import * as THREE from 'three';
import { FLOW, SWING } from './fly.js';
import { rng } from './shape.js';

const N = 24, M = 20, RINGS = 11, SIDES = 12;
const K = SWING.n, DEEP = SWING.deep.toFixed(2);
/* uWet: how much, how far, seconds a thread lives, how much is thrown off. Curves are smooth between the samples of the past, or threads would show corners. */
export const WET = FLOW + `uniform vec4 uWet;
 vec4 cr(vec4 a,vec4 b,vec4 c,vec4 d,float f){return b+.5*f*(c-a+f*(2.*a-5.*b+4.*c-d+f*(3.*(b-c)+d-a)));}
 vec3 relS(float lag,vec3 v){float x=clamp(lag/uFy.z,0.,${N - 2}.999);int i=int(x);float f=x-float(i);vec4 q0=i>0?uFlQ[i-1]:2.*uFlQ[0]-uFlQ[1];vec3 t0=i>0?uFlT[i-1]:2.*uFlT[0]-uFlT[1];
  return qr(normalize(cr(q0,uFlQ[i],uFlQ[i+1],uFlQ[i+2],f)),v-uFlC)+uFlC+cr(vec4(t0,0.),vec4(uFlT[i],0.),vec4(uFlT[i+1],0.),vec4(uFlT[i+2],0.),f).xyz;}
 uniform vec3 uSw[${K * 4}],uDn;uniform vec4 uHg;
 /* where a weight on a thread of length d (in letter heights) has swung to, as an offset from its hold: worked out in fly.js, read here between lengths */
 vec3 swg(vec3 B,int i){i*=4;return uSw[i]*B.x+uSw[i+1]*B.y+uSw[i+2]*B.z+uSw[i+3];}
 vec3 bend(vec3 P,float d){d/=uFl2.x;if(uWet.x<=0.||d<=.0005)return P;float H=uFl2.x;
#ifdef WARPED
  vec3 g0=uDn,g=uDn;
#else
  vec3 g0=vec3(0.,-1.,0.),g=normalize(g0+uHg.xyz);
#endif
  vec3 B=P-g0*d*H;
#ifndef WARPED
  d*=uHg.w;
#endif
  float x=min(sqrt(d/${DEEP})*${K - 1}.,${K - 1}.);int i=int(min(x,${K - 2}.));float f=x-float(i);vec3 b=swg(B,i),c=swg(B,i+1),a=i>0?swg(B,i-1):c,e=i<${K - 2}?swg(B,i+2):2.*c-b;
  vec3 o=(b+.5*f*(c-a+f*(2.*a-5.*b+4.*c-e+f*(3.*(b-c)+e-a))))*uWet.x;o-=uDn*dot(o,uDn)*.75;float m=length(o)/H,k=m/(d*.92);o/=sqrt(1.+k*k);m=length(o)/H;return B+g*H*sqrt(max(0.,d*d-m*m))+o;}
`;
const LINK = `attribute vec4 aO;attribute vec2 aS;
 float sst(float a,float b,float x){return smoothstep(a,b,x);}
 float hsh(float x){return fract(sin(x*12.9898)*4375.5453);}
 /* a: seconds since it left. It keeps the speed of its rim, the air hardly slows it, it falls. */
 vec3 thr(float a,vec3 r){a=max(a,0.);float h=max(.03,uFy.z*.35),H=uFl2.x;vec3 p=relS(a,aO.xyz),v=(p-relS(a+h,aO.xyz))/h;float g=(1.-exp(-.5*a))/.5;
  return p+v*g*uWet.y*(.75+.5*r.x)+uFlR*(vec3(0.,-1.5*a*a,0.)+(r-.5)*.3*g*min(1.5,length(v)/H))*H;}
 /* which gob of this rim a moment belongs to, and how far into it (0 its head, 1 the next one) */
 float gobs(float s){return max(1.,floor(uFy.y/1.15+.5))+floor(hsh(s+5.3)*2.);}
 float when(float a,float s){return (uFy.x-a/uFy.y+1.)*gobs(s)+hsh(s+3.1);}
 float thk(float a,float s,float c,vec3 r){float x=(when(a,s)-c)/(.24+.3*r.z);a=max(a,0.);if(x<=0.||x>=1.||r.y<.2)return 0.;float h=max(.1,uFy.z);vec3 A=relS(a,aO.xyz)-2.*relS(a+h,aO.xyz)+relS(a+2.*h,aO.xyz);
  return aO.w*uWet.w*sst(.4+3.6*r.x,1.3+3.9*r.x,length(A)/(h*h*uFl2.x)*(.4+.6*uWet.w))*(.45+.95*r.y)*sst(0.,.07,x)*(1.-sst(.5,1.,x))*(.55+1.15*exp(-x*6.))*(1.+1.5*exp(-a*18.));}
 void link(vec2 q,out vec3 P,out vec3 n,out float w){
  float s=aS.x,L=uWet.z,cnt=max(1.,floor(uFy.y*${M}./L+.5)),dl=uFy.y/cnt,ph=(fract(uFy.x)+s)*cnt,c=mod(floor(ph)-aS.y,cnt),a0=(aS.y+fract(ph))*dl;float gc=floor(when(a0,s)),gm=mod(gc,gobs(s))*.173+s;vec3 r=vec3(hsh(gm+.1),hsh(gm+1.7),hsh(gm+3.1));
  float v=length(thr(a0+.02,r)-thr(a0-.02,r))/(min(a0,.02)+.02),r0=thk(a0,s,gc,r),rn=hsh(c*.137+s),R=clamp(pow(.75*r0*r0*v*dl,.3333),.6*r0,2.1*r0)*(rn<.2?0.:.3+1.25*rn*rn);
  float jt=(r.z-.5)*.24,sh=sst(.34,.58,a0/L+jt),hl=mix(dl*.5,min(R*1.08/max(v,1e-4),dl*.5),sh),a=max(0.,a0+q.x*hl+sh*(hsh(c*.311+s)-.5)*dl*.7),b=sst(.24,.46,a/L+jt),S=sqrt(max(0.,1.-q.x*q.x));
  float e=mix(thk(a,s,gc,r),R*S,b)*(1.-sst(.84,1.,a0/L));vec3 A=thr(a-.015,r),B=thr(a+.015,r),T=B-A;T=length(T)>1e-7?normalize(T):vec3(0.,1.,0.);
  vec3 u=normalize(cross(T,abs(T.y)<.9?vec3(.1,1.,.2):vec3(1.,.1,.2))),y=cross(T,u),o=u*cos(q.y)+y*sin(q.y);P=(A+B)*.5+o*e;n=normalize(o*(hl*v*mix(1.,S,b)+1e-5)+T*b*R*q.x);w=e;}
`;
export const BEADV = WET + LINK;

/* ---------- the same sums on the CPU, for the path tracer and for export ---------- */
const V3 = THREE.Vector3, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, fr = x => x - Math.floor(x), mix = (a, b, t) => a + (b - a) * t, cl = (x, a, b) => Math.min(b, Math.max(a, x)), hsh = x => fr(Math.sin(x * 12.9898) * 4375.5453);
export const wet = U => U.uWet.value.x > 0;
function past(U) {
  const Q = U.uFlQ.value, T = U.uFlT.value, C = U.uFlC.value, step = U.uFy.value.z, q = new THREE.Quaternion(), cr = (a, b, c, d, f) => b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  return (lag, v) => { const x = cl(lag / step, 0, N - 2 + .999), i = Math.floor(x), f = x - i, g = (A, k) => cr(i ? A[i - 1][k] : 2 * A[0][k] - A[1][k], A[i][k], A[i + 1][k], A[i + 2][k], f); q.set(g(Q, 'x'), g(Q, 'y'), g(Q, 'z'), g(Q, 'w')).normalize(); const o = v.clone().sub(C).applyQuaternion(q).add(C); o.x += g(T, 'x'); o.y += g(T, 'y'); o.z += g(T, 'z'); return o; };
}
/** Bend a finished mesh. hang(x, y, i): how far below its hold that point hangs. `laid`: the mesh already hangs along the true down (rings, ribbons). */
export function bakeBend(G, U, hang, laid) {
  if (!wet(U)) return G; const P = G.attributes.position, H = U.uFl2.value.x, amt = U.uWet.value.x, dn = U.uDn.value, g0 = laid ? dn.clone() : new V3(0, -1, 0), g = laid ? g0 : g0.clone().add(U.uHg.value).normalize(), sh = laid ? 1 : U.uHg.value.w, W = U.uSw.value, B = new V3(), o = new V3(); let any = false;
  const swg = i => new V3().addScaledVector(W[i * 4], B.x).addScaledVector(W[i * 4 + 1], B.y).addScaledVector(W[i * 4 + 2], B.z).add(W[i * 4 + 3]);
  for (let n = 0; n < P.count; n++) {
    B.fromBufferAttribute(P, n); let d = hang(B.x, B.y, n) / H; if (!(d > .0005)) continue; any = true; B.addScaledVector(g0, -d * H); d *= sh; const x = Math.min(Math.sqrt(d / SWING.deep) * (K - 1), K - 1), i = Math.floor(Math.min(x, K - 2)), f = x - i, b = swg(i), c = swg(i + 1), a = i > 0 ? swg(i - 1) : c, e = i < K - 2 ? swg(i + 2) : c.clone().multiplyScalar(2).sub(b);
    for (const k of ['x', 'y', 'z']) o[k] = (b[k] + .5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - e[k] + f * (3 * (b[k] - c[k]) + e[k] - a[k])))) * amt;
    o.addScaledVector(dn, -.75 * o.dot(dn)); let m = o.length() / H; const k = m / (d * .92); o.multiplyScalar(1 / Math.sqrt(1 + k * k)); m = o.length() / H; B.addScaledVector(g, H * Math.sqrt(Math.max(0, d * d - m * m))).add(o); P.setXYZ(n, B.x, B.y, B.z);
  }
  if (any) G.computeVertexNormals(); return G;
}
const tube = () => { const p = [], id = []; for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) p.push(Math.sin((i / (RINGS - 1) - .5) * Math.PI), j / SIDES * Math.PI * 2, 0); for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES, c = a + SIDES, d = b + SIDES; id.push(a, b, c, b, d, c); } return [new Float32Array(p), id]; };

/** Threads thrown off the rims. Its material and shadow come from flow.js. */
export class Fling {
  constructor(U, mat, shade) { this.U = U; this.m = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat); this.m.customDepthMaterial = shade; this.m.castShadow = this.m.receiveShadow = true; this.m.frustumCulled = false; this.m.renderOrder = 3; this.m.raycast = () => { }; this.n = 0; }
  /** list: [x, y, z, radius] of every place a thread can leave from */
  set(list, seed = 1) {
    const g = new THREE.InstancedBufferGeometry(), [p, id] = tube(), R = rng(seed * 19 + 3), n = this.n = list.length, O = new Float32Array(n * M * 4), S = new Float32Array(n * M * 2); this.list = list; this.seeds = list.map(() => R());
    list.forEach((o, i) => { for (let j = 0; j < M; j++) { O.set(o, (i * M + j) * 4); S.set([this.seeds[i], j], (i * M + j) * 2); } });
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length).fill(.577), 3)); g.setIndex(id); g.setAttribute('aO', new THREE.InstancedBufferAttribute(O, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(S, 2)); g.instanceCount = n * M; this.m.geometry.dispose(); this.m.geometry = g;
  }
  tick() { this.m.visible = this.n > 0 && this.U.uWet.value.w > 0; }
  bake(P, Nn, I) {
    if (!this.m.visible) return; const { U } = this, rel = past(U), H = U.uFl2.value.x, { x: pose, y: dur, z: step } = U.uFy.value, W = U.uWet.value, L = W.z, RM = U.uFlR.value, cnt = Math.max(1, Math.floor(dur * M / L + .5)), dl = dur / cnt, [tp, id] = tube(), up = new V3();
    this.list.forEach((q, i) => {
      const s = this.seeds[i], O = new V3(q[0], q[1], q[2]), ph = (fr(pose) + s) * cnt, h = Math.max(.03, step * .35), jt = (hsh(s + 3.1) - .5) * .24, gobs = Math.max(1, Math.floor(dur / 1.15 + .5)) + Math.floor(hsh(s + 5.3) * 2), when = a => (pose - a / dur + 1) * gobs + hsh(s + 3.1); let r, gc;
      const thr = a => { a = Math.max(0, a); const p = rel(a, O), v = p.clone().sub(rel(a + h, O)).divideScalar(h), g = (1 - Math.exp(-.5 * a)) / .5, f = .3 * g * Math.min(1.5, v.length() / H); up.set((r[0] - .5) * f, -1.5 * a * a + (r[1] - .5) * f, (r[2] - .5) * f).multiplyScalar(H).applyMatrix3(RM); return p.addScaledVector(v, g * W.y * (.75 + .5 * r[0])).add(up); };
      const thk = a => { const x = (when(a) - gc) / (.24 + .3 * r[2]); a = Math.max(0, a); if (x <= 0 || x >= 1 || r[1] < .2) return 0; const e = Math.max(.1, step), A = rel(a, O).addScaledVector(rel(a + e, O), -2).add(rel(a + 2 * e, O)).length() / (e * e * H); return q[3] * W.w * ss(.4 + 3.6 * r[0], 1.3 + 3.9 * r[0], A * (.4 + .6 * W.w)) * (.45 + .95 * r[1]) * ss(0, .07, x) * (1 - ss(.5, 1, x)) * (.55 + 1.15 * Math.exp(-x * 6)) * (1 + 1.5 * Math.exp(-a * 18)); };
      for (let j = 0; j < M; j++) {
        const c = ((Math.floor(ph) - j) % cnt + cnt) % cnt, a0 = (j + fr(ph)) * dl; gc = Math.floor(when(a0)); const gm = gc % gobs * .173 + s, rn = hsh(c * .137 + s); r = [hsh(gm + .1), hsh(gm + 1.7), hsh(gm + 3.1)]; const v = thr(a0 + .02).distanceTo(thr(a0 - .02)) / (Math.min(a0, .02) + .02), r0 = thk(a0), R = cl(Math.cbrt(.75 * r0 * r0 * v * dl), .6 * r0, 2.1 * r0) * (rn < .2 ? 0 : .3 + 1.25 * rn * rn), sh = ss(.34, .58, a0 / L + jt), hl = mix(dl * .5, Math.min(R * 1.08 / Math.max(v, 1e-4), dl * .5), sh), end = 1 - ss(.84, 1, a0 / L); if (r0 * end < H * 2e-4) continue; const base = P.length / 3;
        for (let k = 0; k < RINGS; k++) { const x = tp[k * SIDES * 3], a = Math.max(0, a0 + x * hl + sh * (hsh(c * .311 + s) - .5) * dl * .7), b = ss(.24, .46, a / L + jt), S = Math.sqrt(Math.max(0, 1 - x * x)), e = mix(thk(a), R * S, b) * end, A = thr(a - .015), B = thr(a + .015), T = B.clone().sub(A); T.length() > 1e-7 ? T.normalize() : T.set(0, 1, 0); const u = new V3().crossVectors(T, Math.abs(T.y) < .9 ? new V3(.1, 1, .2) : new V3(1, .1, .2)).normalize(), y = new V3().crossVectors(T, u), C = A.add(B).multiplyScalar(.5);
          for (let l = 0; l < SIDES; l++) { const f = l / SIDES * Math.PI * 2, o = u.clone().multiplyScalar(Math.cos(f)).addScaledVector(y, Math.sin(f)); P.push(C.x + o.x * e, C.y + o.y * e, C.z + o.z * e); o.multiplyScalar(hl * v * mix(1, S, b) + 1e-5).addScaledVector(T, b * R * x).normalize(); Nn.push(o.x, o.y, o.z); } }
        for (const k of id) I.push(base + k);
      }
    });
  }
  /** Add the threads to a finished mesh. */
  join(G) { if (!this.m.visible) return G; const P = Array.from(G.attributes.position.array), Q = Array.from(G.attributes.normal.array), I = Array.from(G.index ? G.index.array : Array(P.length / 3).keys()); this.bake(P, Q, I); const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); o.setIndex(new THREE.Uint32BufferAttribute(I, 1)); return o; }
  dispose() { this.m.removeFromParent(); this.m.geometry.dispose(); this.m.material.dispose(); this.m.customDepthMaterial?.dispose(); }
}
/** Pick n places out of many so that they are spread evenly. */
export function spread(C, n, R) { const got = []; if (!C.length) return got; for (let i = 0; i < n; i++) { let b = null, far = -1; for (let k = 0; k < 9; k++) { const q = C[R() * C.length | 0]; let d = 1e9; for (const o of got) d = Math.min(d, (o[0] - q[0]) ** 2 + (o[1] - q[1]) ** 2 + (o[2] - q[2]) ** 2); if (d > far) { far = d; b = q; } } got.push(b); } return got; }
