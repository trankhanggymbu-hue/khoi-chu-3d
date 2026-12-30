// Loose things in the air, each on a path of its own: chips, cubes, molten beads, shards, puffs of smoke.
// A piece is let go somewhere on the letters, keeps their speed for a moment, is then held by the air while the letters turn on,
// and is carried along by a swirling field that has no sources or sinks, so neighbours curl round each other and never bunch up.
// With a trail on, pieces leave one root one after another and all take the same way, so they form strands that lag behind a turn and wave like hair in wind.
// Everything is a function of `pose` alone and lives a whole number of lives per clip, so a loop closes.
import * as THREE from 'three';
import { poseAt, closed } from './motion.js';
import { runWarp } from './warp.js';
import { none, HEAD, pastChain } from './chain.js';
export { HEAD as LETTERS };

const N = 24, D = Math.PI / 180;
/** Hanging liquid: at how many lengths the swing is worked out, the longest of them in letter heights, how hard it is pulled down, seconds looked back. */
export const SWING = { n: 7, deep: 2.4, g: 17, back: 3.2, hz: 72 };
export const flyU = () => ({ uFlQ: { value: Array.from({ length: N + 1 }, () => new THREE.Vector4(0, 0, 0, 1)) }, uFlT: { value: Array.from({ length: N + 1 }, () => new THREE.Vector3()) }, uFy: { value: new THREE.Vector4(0, 4, .2, 1) }, uFl2: { value: new THREE.Vector4(1, 0, 1, 1) }, uFlR: { value: new THREE.Matrix3() }, uFlC: { value: new THREE.Vector3() }, uAir: { value: new THREE.Vector4(0, 0, 0, 0) }, uFl3: { value: new THREE.Vector4(0, 3, 0, 0) }, uWnd: { value: new THREE.Vector4(1, 0, 0, 0) }, uWet: { value: new THREE.Vector4(0, 1, 1.3, 1) }, uDn: { value: new THREE.Vector3(0, -1, 0) }, uHg: { value: new THREE.Vector4(0, 0, 0, 1) }, uSw: { value: Array.from({ length: SWING.n * 4 }, () => new THREE.Vector3()) }, tChn: { value: none }, tPst: { value: none } });
/* uFy: pose, seconds per clip, seconds between two samples of where the letters were, how much the air holds on. uFl2: letter height, how far, how curly, how fast.
   uFl3: seconds a strand is long (0: every piece on its own), waves per clip. uWnd: where the wind blows in the room, how hard. */
export const FLOW = `uniform vec4 uFlQ[${N + 1}],uFy,uFl2,uAir,uFl3,uWnd;uniform vec3 uFlT[${N + 1}],uFlC;uniform mat3 uFlR;uniform highp sampler2D tPst;float gCl=0.,gS=1.; /* the letter this piece came from, and how big it was then */
 vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
 vec4 qm(vec4 a,vec4 b){return vec4(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz),a.w*b.w-dot(a.xyz,b.xyz));}
 vec4 wasQ(float x){int i=int(x),r=int(gCl)-1;return normalize(mix(texelFetch(tPst,ivec2(2*i,r),0),texelFetch(tPst,ivec2(2*i+2,r),0),x-float(i)));}
 vec3 was(float x,vec3 v){int i=int(x),r=int(gCl)-1;vec4 t=mix(texelFetch(tPst,ivec2(2*i+1,r),0),texelFetch(tPst,ivec2(2*i+3,r),0),x-float(i));gS=max(0.,1.+t.w);return qr(wasQ(x),v-texelFetch(tPst,ivec2(${2 * N + 2},r),0).xyz)*gS+t.xyz;}
 vec3 nowN(vec3 n){return gCl<.5?n:qr(wasQ(0.),n);}
 vec4 relQ(float lag){float x=clamp(lag/uFy.z,0.,${N - .001});int i=int(x);vec4 q=normalize(mix(uFlQ[i],uFlQ[i+1],x-float(i)));return gCl<.5?q:qm(q,wasQ(x));}
 vec3 rel(float lag,vec3 v){float x=clamp(lag/uFy.z,0.,${N - .001});int i=int(x);float f=x-float(i);if(gCl>.5)v=was(x,v);return qr(normalize(mix(uFlQ[i],uFlQ[i+1],f)),v-uFlC)+uFlC+mix(uFlT[i],uFlT[i+1],f);}
 float held(float a){return (a-(1.-exp(-2.5*a))/2.5)*uFy.w;}
 vec3 eddy(vec3 p){return vec3(sin(p.z*1.3+.7)+cos(p.y*1.1),sin(p.x*1.2+1.9)+cos(p.z*1.25),sin(p.y*1.15+3.1)+cos(p.x*1.05));}
 vec3 curl(vec3 p){return eddy(p)+.55*eddy(p.yzx*2.3+4.);}
 float slip(float a){return a-(1.-exp(-2.2*a))/2.2;}
 /* Strands that start near each other draw together into a lock. xyz: where to, w: a seed they share. */
 vec4 lock(vec3 o,float f){vec3 i=floor(o/uFl2.x*vec3(6.5,6.5,3.)*f+.5),h=fract(sin(vec3(dot(i,vec3(12.9,78.2,37.7)),dot(i,vec3(39.3,11.1,83.1)),dot(i,vec3(73.1,52.2,9.1))))*vec2(4375.5,1758.2).xyx);return vec4((i+(h-.5)*.7)/vec3(6.5,6.5,3.)/f*uFl2.x,h.x);}
 /* How far the air has carried what left o a moment ago, in letter heights and room directions. The wave belongs to the moment of leaving, so it runs down the strand; neighbours share it. */
 vec3 ride(float a,vec3 o,float s,float light){vec3 w=transpose(uFlR)*(rel(a,o)-uFlC)/uFl2.x;float g=slip(a),p=6.28318*uFl3.y*(uFy.x-a/uFy.y)+dot(w,vec3(1.1,1.7,.9))+(s-.5)*.8;
  return uWnd.xyz*uWnd.w*g*light+uFl2.z*g*(.15*vec3(.4*sin(p+1.3),sin(p),.9*cos(p+.6))+.06*vec3(.5*cos(2.*p+w.y*2.),sin(2.*p+w.x*2.3+2.),sin(2.*p+w.z*2.+4.))+.035*eddy(w*1.7+s*.7));}
`;
const LIFE = `
 void fly(vec4 F,vec4 O,float e,out vec3 at,out vec4 q,out float sc,out vec4 st,out float k){
  int md=int(F.w);float lv=1.;if(md==3){md=5;lv=.05;} /* 3: like 5, but it slides and hardly turns */ float s=fract(F.w),H=uFl2.x,amt=uFl2.y,sw=uFl2.z,sp=uFl2.w;q=vec4(0.,0.,0.,1.);st=vec4(0.);sc=1.;k=0.;at=F.xyz;if(md==0||amt<=0.)return;
  vec3 r=fract(s*vec3(17.13,31.77,53.91));float big=O.w/H;
  if(uFl3.x>0.){vec3 h=fract(r*7.3+e*vec3(5.618,9.4142,7.732)),up=vec3(0.);mat3 W=transpose(uFlR);
   if(md==6){float ez=e>0.?clamp(e+(h.y-.5)*.16,.01,1.):0.,a=.3+ez*uFl3.x*.8,ph=6.28318*uFy.x*max(1.,floor(uFy.y/5.+.5));vec4 q0=relQ(held(a));at=rel(held(a),F.xyz)+uFlR*((ride(a,F.xyz,r.x,.8)-(e>0.?0.:1.)*ride(.3,F.xyz,r.x,.8)*.5)*amt+amt*(.02+.03*r.z)*(sin(ph+r.yzx*6.283)-sin(r.yzx*6.283))+(h.zxy-.5)*(.05+.16*ez)*step(.001,e)*amt)*H;k=e;sc=e>0.?.6*pow(1.-ez,1.2)*h.x*h.x*step(h.z,.62):1.;
    float g=.5*amt*(sin(ph+r.x*6.)-sin(r.x*6.))+e*3.*r.y+step(.001,e)*h.y*6.;q=qm(vec4(normalize(mix(r,h,step(.001,e))-.5+.013)*sin(g*.5),cos(g*.5)),q0);return;}
   float ro=step(float(md),2.5);vec4 K=lock(O.xyz,1.-.38*ro);float ks=mix(K.w,r.x,.18);float L=uFl3.x*(.6+.75*ks)*(md==4?.7:1.),n=max(1.,floor(uFy.y/L+.5)),u=fract(s*7.77)+uFy.x*n+e,c=mod(floor(u),n);k=fract(u);float a=k*uFy.y/n,g=slip(a),lt=md==5?1.1:md==2?.95:.85;h=fract(h+c*vec3(.618,.4142,.732));
   vec4 q0=relQ(held(a));up.y=md==5?.05*g:md==4?.1*g-.3*g*g:-.07*g*g;float dr=smoothstep(.0,.55,a);vec3 jit=(h-.5)*(.02+.022*ro+.035*k),b0=qr(q0,F.xyz-O.xyz)*.6*(1.-exp(-5.*a))*(1.-(.8+.15*ro)*dr)+qr(q0,K.xyz-O.xyz)*(.82+.12*ro)*dr;
   at=rel(held(a),O.xyz)+b0+uFlR*(ride(a,K.xyz,ks,lt)+up+jit*step(.001,k))*amt*H;sc=smoothstep(0.,.05,k)*pow(1.-k,.75)*(e>0.?(.3+.7*h.y*h.y)*(md==5?1.:max(1.,(md==4?.0045:.0095)/big)):1.);
   float t=(a*sp*(md==4?0.:md==2?2.6:1.3)*(.35+h.z)+h.x*step(.001,e)*5.)*lv;q=qm(vec4(normalize(h.zxy-.5+.013)*sin(t*.5),cos(t*.5)),q0);
   if(md==4){float z=a+.05;vec3 v=(W*(rel(held(z),O.xyz)-rel(held(a),O.xyz))/H+(ride(z,K.xyz,ks,lt)-ride(a,K.xyz,ks,lt)+vec3(0.,.1*(slip(z)-g)-.3*(slip(z)*slip(z)-g*g),0.))*amt)/.05;float l=length(v);st=vec4(uFlR*v/max(l,1e-5),min(1.6,l*1.6));}
   return;}
  if(md==6){float a=6.28318*uFy.x,n=max(1.,floor(uFy.y*sp/7.+.5));vec3 m=n*(1.+floor(r*2.)),h=r.yzx*6.28318;vec3 e=sin(a*m+h)-sin(h)+sw*.45*(sin(a*(m+n)+h.zxy)-sin(h.zxy));at+=uFlR*e*H*amt*(.022+.05*r.z);
   vec3 ax=normalize(r-.5+.013);float g=big<.07?a*n*(r.x>.5?1.:-1.):(.35+.4*r.y)*amt*(sin(a*n+h.x)-sin(h.x));q=vec4(ax*sin(g*.5),cos(g*.5));return;}
  float life=(md==5?4.2:md==4?1.7:md==2?3.4:3.8)*(.7+.6*r.x),n=max(1.,floor(uFy.y*sp/life+.5)),u=fract(s*7.77)+uFy.x*n,c=mod(floor(u),n);k=fract(u);float age=k*uFy.y/n,T=age*sp,lag=held(age);
  r=fract(r+c*vec3(.618,.4142,.732));vec4 q0=relQ(lag);mat3 W=transpose(uFlR);vec3 L=W*qr(q0,F.xyz-O.xyz)/H,w0=W*(rel(age,O.xyz)-uFlC)/H*6.+(r-.5)*3.;
  float A=md==5?.085:md==2?.095:md==4?.03:.06*(1.-min(.7,big*14.)),B=md==5?.075:md==2?-.13:md==4?0.:-.085,h=T/8.;vec3 d=vec3(0.),v=vec3(0.);
  for(int i=0;i<8;i++){float t=(float(i)+.5)*h;v=amt*(curl(w0+d*6.)*A*sw*min(1.,t*1.5)+vec3(0.,md==4?.36*(.5+r.y)-.62*t:B*(1.-exp(-1.4*t))+(md==1?.07*exp(-2.*t):0.),0.))+L*(md==4?2.4:1.6)*exp(-1.6*t);d+=v*h;}
  if(md==2)d+=amt*sw*normalize(r-.5+.017)*.05*sin(T*3.6+r.x*6.)*min(1.,T);
  at=rel(lag,O.xyz)+uFlR*d*H;sc=smoothstep(0.,md==4?.05:.1,k)*(1.-(md==5?pow(smoothstep(.35,1.,k),1.4):smoothstep(.72,1.,k)));
  float g=lv*T*(md==5?.75:md==2?2.6:md==4?0.:1.35)*(.35+r.z)*(1.-min(.6,big*8.));vec3 ax=normalize(r.zxy-.5+.013);q=qm(vec4(ax*sin(g*.5),cos(g*.5)),q0);
  if(md==4){float l=length(v);st=vec4(uFlR*v/max(l,1e-5),min(1.4,l*2.2));}}
`;
const VERT = `attribute vec4 aFly,aFrom;attribute float aEcho;${FLOW}${LIFE}
 vec3 fA;vec4 fQ,fS;float fC,fK;vec3 flown(vec3 p){vec3 e=qr(fQ,p-aFly.xyz)*fC;return fA+e+fS.xyz*dot(e,fS.xyz)*fS.w;}`;
const RUN = '\n#ifdef CHN\n gCl=aLt.x;gFree=uFl2.y>0.&&int(aFly.w)!=0;\n#endif\nfly(aFly,aFrom,aEcho,fA,fQ,fC,fS,fK);';
/** Let the pieces of one mesh go their own ways. Its geometry says what they are: aFly (middle, kind + seed), aFrom (where they left, size). */
export function letFly(m, U) {
  if (m.userData.fly) return; m.userData.fly = 1; m.frustumCulled = false; const M = m.material, base = M.onBeforeCompile, key = M.customProgramCacheKey(); Object.assign(M.userData.u, U);
  M.onBeforeCompile = s => { base(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <beginnormal_vertex>', RUN + '\n#include <beginnormal_vertex>\nif(uFl2.y>0.)objectNormal=qr(fQ,objectNormal);').replace('vP=aTurn', 'if(uFl2.y>0.){transformed=flown(position);vS0=qr(fQ,vS0);vS1=qr(fQ,vS1);vS2=qr(fQ,vS2);}vP=aTurn').replace('vCh=aChip;', 'vCh=aChip;if(uFl2.y>0.&&int(aFly.w)==4)vCh.x=mix(max(.3,vCh.x-.16),1.,fK*fK*.75);'); };
  M.customProgramCacheKey = () => key + 'fly';
  const d = m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\nif(uFl2.y>0.){' + RUN + 'transformed=flown(position);}'); }; d.customProgramCacheKey = () => 'flyD';
}

/** The rest of each strand: more copies of the loose pieces only, spread along the way the first one takes. */
function follow(m, on) {
  let t = m.userData.tail; if (!on) { if (t) t.visible = false; return; }
  if (!t) { t = m.userData.tail = new THREE.Mesh(new THREE.BufferGeometry(), m.material); t.frustumCulled = false; t.receiveShadow = true; t.raycast = () => { }; m.add(t); }
  if (t.userData.of !== m.geometry) { t.userData.of = m.geometry; t.geometry.dispose(); const G = m.geometry, F = G.attributes.aFly.array, I = G.userData.few || G.index.array, id = []; for (let i = 0; i < I.length; i += 3) if (F[I[i] * 4 + 3] >= 1) id.push(I[i], I[i + 1], I[i + 2]);
    { const most = 180000; if (id.length > most) { const q = most / id.length; let k = 0; for (let i = 0; i < id.length; i += 3) if (F[id[i] * 4 + 3] * 97.31 % 1 < q) { id[k++] = id[i]; id[k++] = id[i + 1]; id[k++] = id[i + 2]; } id.length = k; } } /* rather long strands behind some of the pieces than stubs behind all */
    const g = t.geometry = new THREE.InstancedBufferGeometry(); for (const k in G.attributes) g.setAttribute(k, G.attributes[k]); g.setIndex(new THREE.Uint32BufferAttribute(id, 1)); const n = Math.max(4, Math.min(id.length && F[id[0] * 4 + 3] < 4 && F[id[0] * 4 + 3] >= 3 ? 12 : 48, Math.round((G.userData.few ? 1.1e6 : 1.8e6) / Math.max(1, id.length)))); g.setAttribute('aEcho', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n - 1 }, (_, i) => (i + 1) / n), 1)); g.instanceCount = n - 1; t.userData.n = id.length ? n : 0; }
  t.visible = t.userData.n > 0;
}

const P0 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), A = new THREE.Matrix4(), B = new THREE.Matrix4(), G = new THREE.Matrix4(), I = new THREE.Matrix4(), S0 = new THREE.Vector3(), C = new THREE.Vector3(), piv = new THREE.Object3D();
/** Tell the pieces of one layer where its letters are now and where they were over the last moments. */
export function setFly(U, it, a, pose, centre, radius) {
  const on = pose != null; if (!on) for (const m of it.meshes) if (m?.userData.tail) m.userData.tail.visible = false; U.uFl2.value.set(it.patchH || 1, on ? a.fly : 0, a.flySwirl, Math.max(.05, a.flySp)); U.uAir.value.set(on ? 1 : 0, a.air, on && closed(a) ? 1 : 0, a.dur); U.uWet.value.set(on ? a.wet : 0, a.wetFar, a.wetLife, on ? a.wetOff : 0); if (!on) { U.uDn.value.set(0, -1, 0).applyQuaternion(Q0.copy(it.group.quaternion).invert()); return; }
  U.uFl3.value.set(a.fly > 0 ? a.flyTail * 1.5 : 0, Math.max(1, Math.round(.7 * a.dur * a.flySp)), 0, 0); { const z = a.windAz * D; U.uWnd.value.set(Math.sin(z), .06, Math.cos(z), a.wind * .9 * a.flySp); }
  for (const m of it.meshes) if (m?.userData.fly) follow(m, U.uFl3.value.x > 0 && U.uFl2.value.y > 0);
  const span = Math.min(a.dur, 8), run = a.type === 'run' ? a.laps * a.dir : 0, spiral = run && it.warp?.run.spiral; U.uFy.value.set(pose, a.dur, span / N, a.flyLag); it.group.updateMatrix(); G.copy(it.group.matrix);
  const at = (p, M) => { poseAt(a, p, centre, radius, P0, Q0); M.compose(P0, Q0, ONE).multiply(G); if (it.warp && !spiral) { runWarp(piv, it.warp, run * p); piv.updateMatrix(); M.multiply(piv.matrix); } return M; };
  at(pose, A); I.copy(A).invert(); const e = I.elements, s = Math.hypot(e[0], e[1], e[2]); U.uFlR.value.set(e[0] / s, e[4] / s, e[8] / s, e[1] / s, e[5] / s, e[9] / s, e[2] / s, e[6] / s, e[10] / s); U.uDn.value.set(0, -1, 0).applyMatrix3(U.uFlR.value);
  const c = U.uFlC.value.copy(centre).applyMatrix4(I); let px = 0, py = 0, pz = 0, pw = 1;
  for (let i = 0; i <= N; i++) { B.multiplyMatrices(I, at(pose - i * span / N / a.dur, B)); B.decompose(C, Q0, S0); let k = px * Q0.x + py * Q0.y + pz * Q0.z + pw * Q0.w < 0 ? -1 : 1; px = Q0.x * k; py = Q0.y * k; pz = Q0.z * k; pw = Q0.w * k; U.uFlQ.value[i].set(px, py, pz, pw); U.uFlT.value[i].copy(c).applyMatrix4(B).sub(c); }
  if (a.wet > 0 && (it.flow?.g.visible || it.rain?.g.visible || it.goo?.g.visible || it.slime?.g.visible)) swing(U, at, pose, a.dur, I, it);
}
/* How freely each liquid swings: 1 just comes to rest, less keeps swinging. */
const DAMP = { blood: .3, chrome: .2, gold: .34, slime: .62, gel: .7 };
const X0 = new Float64Array(12), X1 = new Float64Array(12), ROW = [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14], S = Array.from({ length: SWING.n }, () => new Float64Array(24)), dn0 = new THREE.Vector3();
/* A weight on a thread follows the point it hangs from: pulled back under it, held by the air, past it when it stops. That is linear in the point,
   so one matrix per length moves every thread of the layer. Started a few seconds back, so it depends on `pose` alone. */
function swing(U, at, pose, dur, I, it) {
  const n = Math.round(SWING.back * SWING.hz), h = 1 / SWING.hz, z = it.goo?.g.visible || it.slime?.g.visible ? .62 : DAMP[it.layer.vfx.flow.kind] || .3, get = (p, X) => { const e = at(p, B).elements; for (let j = 0; j < 12; j++) X[j] = e[ROW[j]]; };
  get(pose - (n + 1) * h / dur, X0);
  for (let i = n; i >= 0; i--) {
    get(pose - i * h / dur, X1);
    for (let l = 1; l < SWING.n; l++) { const s = S[l], d = SWING.deep * (l / (SWING.n - 1)) ** 2, w2 = SWING.g / (d * .45 + .29), c = z * Math.sqrt(w2);
      for (let j = 0; j < 12; j++) { const x = X1[j], vx = (x - X0[j]) / h; if (i === n) { s[j] = x; s[j + 12] = vx; continue; } const v = s[j + 12] += h * (w2 * (x - s[j]) - 1.5 * c * s[j + 12] - .7 * c * (s[j + 12] - vx)); s[j] += h * v; } }
    X0.set(X1);
  }
  for (let l = 1; l < SWING.n; l++) { const e = B.identity().elements, W = U.uSw.value, d = SWING.deep * (l / (SWING.n - 1)) ** 2, k = 1.15 * d / (d + .35); /* a thread swings nearly as one, more the further down */ for (let j = 0; j < 12; j++) e[ROW[j]] = S[l][j]; B.premultiply(I); for (let j = 0; j < 4; j++) W[l * 4 + j].set(e[j * 4] - (j === 0), e[j * 4 + 1] - (j === 1), e[j * 4 + 2] - (j === 2)).multiplyScalar(k); }
  dn0.set(0, -1, 0).applyQuaternion(Q0.setFromRotationMatrix(A.extractRotation(G)).invert()); const d = U.uDn.value, w = Math.min(1, U.uWet.value.x), t = Math.min(1, Math.max(0, (d.dot(dn0) + .4) / .95)), k = Math.max(.03, t * t * (3 - 2 * t)), y = w * Math.min(1, k * 8);
  U.uHg.value.set((d.x - dn0.x) * y, (d.y - dn0.y) * y, (d.z - dn0.z) * y, 1 + (k - 1) * w); /* upside down a thread draws back into the edge, and runs out again after */
}

/* ---------- the same sums on the CPU, for the path tracer ---------- */
const fr = x => x - Math.floor(x), ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const eddy = (x, y, z) => [Math.sin(z * 1.3 + .7) + Math.cos(y * 1.1), Math.sin(x * 1.2 + 1.9) + Math.cos(z * 1.25), Math.sin(y * 1.15 + 3.1) + Math.cos(x * 1.05)];
const curl = (x, y, z) => { const a = eddy(x, y, z), b = eddy(y * 2.3 + 4, z * 2.3 + 4, x * 2.3 + 4); return V(a[0] + .55 * b[0], a[1] + .55 * b[1], a[2] + .55 * b[2]); };
function fly(U, F, O, e = 0, lt = 0) {
  const { x: H, y: amt, z: sw, w: sp } = U.uFl2.value, { x: pose, y: dur, z: step, w: hold } = U.uFy.value, md = Math.floor(F[3]), s = F[3] - md, at = V(F[0], F[1], F[2]), o = { at, q: new THREE.Quaternion(), sc: 1, dir: null, pull: 0, k: 0 }; if (!md || amt <= 0) return o;
  const R = U.uFlR.value, W = R.clone().transpose(), c0 = U.uFlC.value, S = (p, k) => { const x = Math.min(N - .001, Math.max(0, p / step)), i = Math.floor(x), f = x - i, a = U.uFlQ.value[i], b = U.uFlQ.value[i + 1]; return k ? U.uFlT.value[i].clone().lerp(U.uFlT.value[i + 1], f) : new THREE.Quaternion(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f, a.w + (b.w - a.w) * f).normalize(); }, past = lt && U.tPst.value.image, PD = past?.data, PO = lt && ((lt - 1) * past.width) * 4, pq = l => { const x = Math.min(N - .001, Math.max(0, l / step)), i = Math.floor(x), f = x - i, a = PO + i * 8; return [x, i, f, a]; }, wasQ = l => { const [, , f, a] = pq(l); return new THREE.Quaternion(...[0, 1, 2, 3].map(j => PD[a + j] + (PD[a + 8 + j] - PD[a + j]) * f)).normalize(); },
    was = (l, v) => { const [, , f, a] = pq(l), t = [4, 5, 6, 7].map(j => PD[a + j] + (PD[a + 8 + j] - PD[a + j]) * f), z = PO + (2 * N + 2) * 4; return v.clone().sub(V(PD[z], PD[z + 1], PD[z + 2])).applyQuaternion(wasQ(l)).multiplyScalar(Math.max(0, 1 + t[3])).add(V(t[0], t[1], t[2])); }, SQ = l => lt ? S(l).multiply(wasQ(l)) : S(l), rel = (l, v) => (lt ? was(l, v) : v.clone()).sub(c0).applyQuaternion(S(l)).add(c0).add(S(l, 1));
  let r = [fr(s * 17.13), fr(s * 31.77), fr(s * 53.91)]; const big = O[3] / H, TAU = 6.28318, turn = (x, y, z, g) => new THREE.Quaternion().setFromAxisAngle(V(x, y, z).normalize(), g), len3 = U.uFl3.value.x;
  if (len3 > 0) {
    const Y = U.uFl3.value.y, wd = U.uWnd.value, slip = a => a - (1 - Math.exp(-2.2 * a)) / 2.2, held = a => (a - (1 - Math.exp(-2.5 * a)) / 2.5) * hold, sin = Math.sin, cos = Math.cos;
    const ride = (a, o, z, light) => { const w = rel(a, o).sub(c0).applyMatrix3(W).divideScalar(H), g = slip(a), p = TAU * Y * (pose - a / dur) + w.x * 1.1 + w.y * 1.7 + w.z * .9 + (z - .5) * .8, E = eddy(w.x * 1.7 + z * .7, w.y * 1.7 + z * .7, w.z * 1.7 + z * .7), b = wd.w * g * light, c = sw * g; return V(wd.x * b + c * (.06 * sin(p + 1.3) + .03 * cos(2 * p + w.y * 2) + .035 * E[0]), wd.y * b + c * (.15 * sin(p) + .06 * sin(2 * p + w.x * 2.3 + 2) + .035 * E[1]), wd.z * b + c * (.135 * cos(p + .6) + .06 * sin(2 * p + w.z * 2 + 4) + .035 * E[2])); };
    let h = [fr(r[0] * 7.3 + e * 5.618), fr(r[1] * 7.3 + e * 9.4142), fr(r[2] * 7.3 + e * 7.732)];
    if (md === 6) { const ez = e ? Math.min(1, Math.max(.01, e + (h[1] - .5) * .16)) : 0, a = .3 + ez * len3 * .8, ph = TAU * pose * Math.max(1, Math.floor(dur / 5 + .5)), q0 = SQ(held(a)), d = ride(a, at, r[0], .8); if (!e) d.addScaledVector(ride(.3, at, r[0], .8), -.5); d.multiplyScalar(amt).add(V(sin(ph + r[1] * 6.283) - sin(r[1] * 6.283), sin(ph + r[2] * 6.283) - sin(r[2] * 6.283), sin(ph + r[0] * 6.283) - sin(r[0] * 6.283)).multiplyScalar(amt * (.02 + .03 * r[2])));
      if (e) d.add(V(h[2] - .5, h[0] - .5, h[1] - .5).multiplyScalar((.05 + .16 * ez) * amt)); const z = e ? h : r; o.at = rel(held(a), at).addScaledVector(d.applyMatrix3(R), H); o.k = e; o.sc = e ? h[2] <= .62 ? .6 * (1 - ez) ** 1.2 * h[0] * h[0] : 0 : 1; o.q = turn(z[0] - .487, z[1] - .487, z[2] - .487, .5 * amt * (sin(ph + r[0] * 6) - sin(r[0] * 6)) + e * 3 * r[1] + (e ? h[1] * 6 : 0)).multiply(q0); return o; }
    const ro = md < 3 ? 1 : 0, CL = [6.5, 6.5, 3].map(q => q * (1 - .38 * ro)), ci = [0, 1, 2].map(j => Math.floor(O[j] / H * CL[j] + .5)), ch = [[12.9, 78.2, 37.7, 4375.5], [39.3, 11.1, 83.1, 1758.2], [73.1, 52.2, 9.1, 4375.5]].map(q => fr(Math.fround(Math.sin(ci[0] * q[0] + ci[1] * q[1] + ci[2] * q[2])) * q[3])), KP = V(...ci.map((q, j) => (q + (ch[j] - .5) * .7) / CL[j] * H)), ks = ch[0] * .82 + r[0] * .18;
    const L = len3 * (.6 + .75 * ks) * (md === 4 ? .7 : 1), n = Math.max(1, Math.floor(dur / L + .5)), u = fr(s * 7.77) + pose * n + e, c = Math.floor(u) % n, k = o.k = fr(u), a = k * dur / n, g = slip(a), lt = md === 5 ? 1.1 : md === 2 ? .95 : .85, q0 = SQ(held(a)), from = V(O[0], O[1], O[2]); h = [fr(h[0] + c * .618), fr(h[1] + c * .4142), fr(h[2] + c * .732)];
    const up = g => md === 5 ? .05 * g : md === 4 ? .1 * g - .3 * g * g : -.07 * g * g, dr = ss(0, .55, a), d = ride(a, KP, ks, lt); d.y += up(g); if (k >= .001) d.add(V(h[0] - .5, h[1] - .5, h[2] - .5).multiplyScalar(.02 + .022 * ro + .035 * k));
    if (md === 4) { const z = a + .05, v = rel(held(z), from).sub(rel(held(a), from)).applyMatrix3(W).divideScalar(H), x = ride(z, KP, ks, lt).sub(ride(a, KP, ks, lt)); x.y += up(slip(z)) - up(g); v.addScaledVector(x, amt).divideScalar(.05); o.pull = Math.min(1.6, v.length() * 1.6); o.dir = v.normalize().applyMatrix3(R); }
    o.at = rel(held(a), from).addScaledVector(at.clone().sub(from).applyQuaternion(q0), .6 * (1 - Math.exp(-5 * a)) * (1 - (.8 + .15 * ro) * dr)).addScaledVector(KP.clone().sub(from).applyQuaternion(q0), (.82 + .12 * ro) * dr).addScaledVector(d.applyMatrix3(R), amt * H); o.sc = ss(0, .05, k) * (1 - k) ** .75 * (e ? (.3 + .7 * h[1] * h[1]) * (md === 5 ? 1 : Math.max(1, (md === 4 ? .0045 : .0095) / big)) : 1);
    o.q = turn(h[2] - .487, h[0] - .487, h[1] - .487, a * sp * (md === 4 ? 0 : md === 2 ? 2.6 : 1.3) * (.35 + h[2]) + (e ? h[0] * 5 : 0)).multiply(q0); return o;
  }
  if (md === 6) { const a = TAU * pose, n = Math.max(1, Math.floor(dur * sp / 7 + .5)), m = r.map(q => n * (1 + Math.floor(q * 2))), h = [r[1] * TAU, r[2] * TAU, r[0] * TAU], h2 = [h[2], h[0], h[1]], e = V(...m.map((q, i) => Math.sin(a * q + h[i]) - Math.sin(h[i]) + sw * .45 * (Math.sin(a * (q + n) + h2[i]) - Math.sin(h2[i])))); at.addScaledVector(e.applyMatrix3(R), H * amt * (.022 + .05 * r[2])); o.q = turn(r[0] - .487, r[1] - .487, r[2] - .487, big < .07 ? a * n * (r[0] > .5 ? 1 : -1) : (.35 + .4 * r[1]) * amt * (Math.sin(a * n + h[0]) - Math.sin(h[0]))); return o; }
  const life = (md === 5 ? 4.2 : md === 4 ? 1.7 : md === 2 ? 3.4 : 3.8) * (.7 + .6 * r[0]), n = Math.max(1, Math.floor(dur * sp / life + .5)), u = fr(s * 7.77) + pose * n, c = Math.floor(u) % n, k = o.k = fr(u), age = k * dur / n, T = age * sp, lag = (age - (1 - Math.exp(-2.5 * age)) / 2.5) * hold;
  r = [fr(r[0] + c * .618), fr(r[1] + c * .4142), fr(r[2] + c * .732)]; const q0 = SQ(lag), from = V(O[0], O[1], O[2]), L = at.clone().sub(from).applyQuaternion(q0).applyMatrix3(W).divideScalar(H), w0 = rel(age, from).sub(c0).applyMatrix3(W).multiplyScalar(6 / H).add(V(r[0] - .5, r[1] - .5, r[2] - .5).multiplyScalar(3));
  const Ak = md === 5 ? .085 : md === 2 ? .095 : md === 4 ? .03 : .06 * (1 - Math.min(.7, big * 14)), Bk = md === 5 ? .075 : md === 2 ? -.13 : -.085, h = T / 8, d = V(), v = V();
  for (let i = 0; i < 8; i++) { const t = (i + .5) * h; v.copy(curl(w0.x + d.x * 6, w0.y + d.y * 6, w0.z + d.z * 6)).multiplyScalar(Ak * sw * Math.min(1, t * 1.5)); v.y += md === 4 ? .36 * (.5 + r[1]) - .62 * t : Bk * (1 - Math.exp(-1.4 * t)) + (md === 1 ? .07 * Math.exp(-2 * t) : 0); v.multiplyScalar(amt).addScaledVector(L, (md === 4 ? 2.4 : 1.6) * Math.exp(-1.6 * t)); d.addScaledVector(v, h); }
  if (md === 2) d.addScaledVector(V(r[0] - .483, r[1] - .483, r[2] - .483).normalize(), amt * sw * .05 * Math.sin(T * 3.6 + r[0] * 6) * Math.min(1, T));
  o.at = rel(lag, from).addScaledVector(d.applyMatrix3(R), H); o.sc = ss(0, md === 4 ? .05 : .1, k) * (1 - (md === 5 ? ss(.35, 1, k) ** 1.4 : ss(.72, 1, k)));
  o.q = turn(r[2] - .487, r[0] - .487, r[1] - .487, T * (md === 5 ? .75 : md === 2 ? 2.6 : md === 4 ? 0 : 1.35) * (.35 + r[2]) * (1 - Math.min(.6, big * 8))).multiply(q0); if (md === 4) { o.pull = Math.min(1.4, v.length() * 2.2); o.dir = v.normalize().applyMatrix3(R); } return o;
}
/** The geometry as it stands at this moment, or the same one when nothing is flying. */
export function bakeFly(G, U, e = 0) {
  if (!U || !(U.uFl2.value.y > 0) || !G.attributes.aFly) return G; const P = G.attributes.position, Nn = G.attributes.normal, F = G.attributes.aFly.array, O = G.attributes.aFrom.array, Lt = G.attributes.aLt?.array, o = G.clone(), p = o.attributes.position, m = o.attributes.normal, ch = o.attributes.aChip, v = V(); let key = -1, w = null;
  for (let i = 0; i < P.count; i++) { const j = i * 4; if (key < 0 || F[j + 3] !== F[key + 3] || F[j] !== F[key] || F[j + 1] !== F[key + 1]) { key = j; w = fly(U, F.subarray(j, j + 4), O.subarray(j, j + 4), e, Lt ? Lt[i * 3] : 0); if (Lt && F[j + 3] < 1) w = null; }
    if (!w) continue; if (Lt) o.attributes.aLt.setX(i, 0); // already where it belongs
    v.fromBufferAttribute(P, i); v.x -= F[j]; v.y -= F[j + 1]; v.z -= F[j + 2]; v.applyQuaternion(w.q).multiplyScalar(Math.max(1e-4, w.sc)); if (w.dir) v.addScaledVector(w.dir, v.dot(w.dir) * w.pull); v.add(w.at); p.setXYZ(i, v.x, v.y, v.z); v.fromBufferAttribute(Nn, i).applyQuaternion(w.q); m.setXYZ(i, v.x, v.y, v.z); if (ch && Math.floor(F[j + 3]) === 4) { const x = Math.max(.3, ch.getX(i) - .16); ch.setX(i, x + (1 - x) * w.k * w.k * .75); }; }
  return o;
}
/** Every further copy of the loose pieces, as they stand now. */
export function bakeTail(m, U) { const t = m.userData.tail; return t?.visible ? Array.from(t.geometry.attributes.aEcho.array, e => { const g = new THREE.BufferGeometry(); for (const k in t.geometry.attributes) if (k !== 'aEcho') g.setAttribute(k, t.geometry.attributes[k]); g.setIndex(t.geometry.index); return bakeFly(g, U, e); }) : []; }
/** Write what a run of vertices belongs to. */
export const tag = (n, list) => { const F = new Float32Array(n * 4), O = new Float32Array(n * 4); for (const [a, b, c, code, o, r] of list) for (let i = a; i < b; i++) { F.set([c[0], c[1], c[2], code], i * 4); O.set([o[0], o[1], o[2], r], i * 4); } return [F, O]; };
/** Kind and a seed of its own in one number. */
export const code = (kind, i) => kind + .01 + .98 * fr((i + 1) * .61803399);

/** Remember where the letters of a chain were, at the same moments as setFly does for the whole layer. `m` gives the state of the chain at a pose. */
export function setPast(U, C, M, a, pose, m) { const span = Math.min(a.dur, 8); U.tPst.value = pastChain(C, M, j => m(pose - j * span / N / a.dur), N); }
