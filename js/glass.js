// Solid glass: every pixel follows its light into the letter, off the inner walls and out again, so the far edges show through bent and split into colours.
import * as THREE from 'three';
import { MeshBVH, MeshBVHUniformStruct, SAH } from 'three-mesh-bvh';

export const glassU = { uKs: { value: 1 } };
const float = (a, w) => { const h = Math.ceil(a.length / 4 / w), d = new Float32Array(w * h * 4); d.set(a); const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
/** A normal folded into one number: 12 bits each way. */
const fold = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s; if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; v = b; } return Math.round((u * .5 + .5) * 4095) * 4096 + Math.round((v * .5 + .5) * 4095); };
/** The same solid with far fewer triangles: the small squares that tile a flat face are joined into big ones. */
function lean(G) {
  const p = G.attributes.position.array, q = G.attributes.normal.array, I = G.index.array, keep = [], cells = [], flat = i => Math.abs(q[i * 3 + 2]) > .99999; let c = 1e9;
  for (let i = 0; i < I.length; i += 3) {
    if (i + 5 < I.length) { const v = [0, 1, 2, 3, 4, 5].map(k => I[i + k]), z = p[v[0] * 3 + 2], s = Math.sign(q[v[0] * 3 + 2]);
      if (v.every(k => flat(k) && Math.abs(p[k * 3 + 2] - z) < 1e-6 && q[k * 3 + 2] * s > 0)) {
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, a = 0; for (const k of v) { x0 = Math.min(x0, p[k * 3]); x1 = Math.max(x1, p[k * 3]); y0 = Math.min(y0, p[k * 3 + 1]); y1 = Math.max(y1, p[k * 3 + 1]); }
        for (const o of [0, 3]) { const [A, B, C] = [v[o], v[o + 1], v[o + 2]]; a += Math.abs((p[B * 3] - p[A * 3]) * (p[C * 3 + 1] - p[A * 3 + 1]) - (p[B * 3 + 1] - p[A * 3 + 1]) * (p[C * 3] - p[A * 3])) / 2; }
        const W = x1 - x0, H = y1 - y0; if (Math.abs(W - H) < 1e-4 * W + 1e-7 && Math.abs(a - W * H) < 1e-3 * W * H) { c = Math.min(c, W); cells.push([x0, y0, W, z, s]); i += 3; continue; } } }
    keep.push(I[i], I[i + 1], I[i + 2]);
  }
  const pos = [], nor = [], idx = []; for (const k of keep) { idx.push(pos.length / 3); pos.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); nor.push(q[k * 3], q[k * 3 + 1], q[k * 3 + 2]); }
  const by = new Map(); for (const e of cells) { const k = e[3].toFixed(5) + e[4]; (by.get(k) || by.set(k, []).get(k)).push(e); }
  for (const L of by.values()) { let ox = 1e9, oy = 1e9; for (const e of L) { ox = Math.min(ox, e[0]); oy = Math.min(oy, e[1]); }
    const M = new Map(), key = (i, j) => j * 65536 + i; for (const e of L) { const i = Math.round((e[0] - ox) / c), j = Math.round((e[1] - oy) / c), n = Math.round(e[2] / c); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) M.set(key(i + x, j + y), 1); }
    for (const k of [...M.keys()].sort((a, b) => a - b)) { if (!M.has(k)) continue; const i = k % 65536, j = (k - i) / 65536; let w = 1, h = 1; while (M.has(key(i + w, j))) w++; for (;;) { let ok = true; for (let x = 0; x < w && ok; x++) ok = M.has(key(i + x, j + h)); if (!ok) break; h++; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) M.delete(key(i + x, j + y));
      const x0 = ox + i * c, y0 = oy + j * c, x1 = x0 + w * c, y1 = y0 + h * c, z = L[0][3], b = pos.length / 3; pos.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z); for (let t = 0; t < 4; t++) nor.push(0, 0, L[0][4]); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
  const R = new THREE.BufferGeometry(); R.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); R.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); R.setIndex(new THREE.Uint32BufferAttribute(idx, 1)); return R;
}
const VEIL = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
function tables(G0) {
  const G = lean(G0), P = G.attributes.position, N = G.attributes.normal, g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(new THREE.BufferAttribute(new Uint32Array(G.index.array), 1));
  const T = new MeshBVH(g, { maxLeafTris: 3, strategy: globalThis.KSTR ?? SAH, maxDepth: 60 }), s = new MeshBVHUniformStruct(); s.updateFrom(T);
  // each entry holds the boxes of both its children, so a ray picks the nearer one straight away
  const B = s.bvhBounds.image.data, C = s.bvhContents.image.data, n = C.length / 2, A = new Float32Array(n * 16), ref = i => C[i * 2] & 0xffff0000 ? -(C[i * 2 + 1] * 8 + (C[i * 2] & 0xffff)) : i;
  const box = (o, i) => { for (let k = 0; k < 3; k++) { A[o + k] = B[i * 8 + k]; A[o + 4 + k] = B[i * 8 + 4 + k]; } A[o + 3] = ref(i); };
  if (ref(0) < 0) { box(0, 0); A[8] = A[9] = A[10] = 1e9; A[12] = A[13] = A[14] = 1e9; } else for (let i = 0; i < n; i++) if (ref(i) >= 0) { box(i * 16, i + 1); box(i * 16 + 8, C[i * 2 + 1]); }
  const I = g.index.array, V = new Float32Array(I.length * 4); for (let i = 0; i < I.length; i++) { const k = I[i]; V[i * 4] = P.getX(k); V[i * 4 + 1] = P.getY(k); V[i * 4 + 2] = P.getZ(k); V[i * 4 + 3] = fold(N.getX(k), N.getY(k), N.getZ(k)); }
  s.dispose(); return { count: I.length / 3, nodes: float(A, 1024), tris: float(V, 1536) };
}
const inv = new THREE.Matrix4();
/** Switch a letter's mesh to traced glass, or back. */
export function traceGlass(m, on) {
  const M = m.material, u = M.userData.u, k = m.userData.kg, G = m.geometry; on = on && !!G.index && G.index.count > 3 && !!G.attributes.normal;
  if (k && (!on || k.G !== G)) { k.nodes.dispose(); k.tris.dispose(); m.userData.kg = null; }
  if (on && !m.userData.kg) { const t = m.userData.kg = { G, ...tables(G) }; u.uKn.value = t.nodes; u.uKt.value = t.tris; }
  if (on !== !!M.defines.KINH) { if (on) M.defines.KINH = 1; else { delete M.defines.KINH; if (u.uGlass.value.x > 0) { M.transparent = true; M.side = THREE.DoubleSide; } } M.needsUpdate = true; }
  let veil = m.userData.veil; if (on) { if (!veil) { veil = m.userData.veil = new THREE.Mesh(G, VEIL); veil.renderOrder = -1; veil.raycast = () => {}; m.add(veil); } veil.geometry = G; } if (veil) veil.visible = on; /* only the glass in front is worth following */
  if (on) { M.transparent = false; M.side = THREE.FrontSide; if (!m.userData.kgSet) { m.userData.kgSet = true; const was = m.onBeforeRender; m.onBeforeRender = function (r, s, c, ...z) { was.call(this, r, s, c, ...z); if (!this.userData.kg) return; inv.copy(this.matrixWorld).invert(); u.uKc.value.setFromMatrixPosition(c.matrixWorld).applyMatrix4(inv); u.uKw.value.setFromMatrix4(this.matrixWorld); }; } }
}
export const kinhU = () => ({ uKn: { value: null }, uKt: { value: null }, uKc: { value: new THREE.Vector3() }, uKw: { value: new THREE.Matrix3() }, uKs: glassU.uKs });
export const TRACE = /* glsl */`
#ifdef KINH
uniform highp sampler2D uKn,uKt;uniform vec3 uKc;uniform mat3 uKw;uniform float uKs;
vec4 kf(highp sampler2D t,int i,int w){return texelFetch(t,ivec2(i%w,i/w),0);}
vec3 kn(float f){float a=floor(f/4096.);vec2 e=vec2(a,f-a*4096.)/4095.*2.-1.;vec3 v=vec3(e,1.-abs(e.x)-abs(e.y));if(v.z<0.)v.xy=(1.-abs(v.yx))*vec2(v.x<0.?-1.:1.,v.y<0.?-1.:1.);return normalize(v);}
bool kHit(vec3 o,vec3 d,out float t,out vec3 n,out vec3 g){
 int st[24];int p=0,cur=0;t=1e9;int best=-1;vec2 uv=vec2(0.);vec3 q=1./(d+vec3(1e-9));
 for(int it=0;it<300;it++){
  if(cur<0){int f=-cur,c=f&7;f/=8;for(int j=0;j<c;j++){int k=(f+j)*3;vec3 A=kf(uKt,k,1536).xyz,e1=kf(uKt,k+1,1536).xyz-A,e2=kf(uKt,k+2,1536).xyz-A,h2=cross(d,e2);float dt=dot(e1,h2);if(abs(dt)<1e-14)continue;float iv=1./dt;vec3 s=o-A;float u=dot(s,h2)*iv;if(u<-2e-5||u>1.00002)continue;vec3 qq=cross(s,e1);float v=dot(d,qq)*iv;if(v<-2e-5||u+v>1.00002)continue;float w=dot(e2,qq)*iv;if(w>1e-5&&w<t){t=w;best=k;uv=vec2(u,v);}}}
  else{int i=cur*4;vec4 a=kf(uKn,i,1024),b=kf(uKn,i+1,1024),a2=kf(uKn,i+2,1024),b2=kf(uKn,i+3,1024);
   vec3 l=(a.xyz-o)*q,h=(b.xyz-o)*q,mn=min(l,h),mx=max(l,h);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,t),min(mx.y,mx.z));l=(a2.xyz-o)*q;h=(b2.xyz-o)*q;mn=min(l,h);mx=max(l,h);float s0=max(max(mn.x,mn.y),max(mn.z,0.)),s1=min(min(mx.x,t),min(mx.y,mx.z));
   bool L=t0<=t1,R=s0<=s1;int x=int(a.w),y=int(a2.w);if(L&&R){bool f=t0<=s0;if(p<24)st[p++]=f?y:x;cur=f?x:y;continue;}if(L){cur=x;continue;}if(R){cur=y;continue;}}
  if(p==0)break;cur=st[--p];}
 if(best<0)return false;vec4 A=kf(uKt,best,1536),B=kf(uKt,best+1,1536),C=kf(uKt,best+2,1536);g=normalize(cross(B.xyz-A.xyz,C.xyz-A.xyz));n=normalize(kn(A.w)*(1.-uv.x-uv.y)+kn(B.w)*uv.x+kn(C.w)*uv.y);return true;}
float kF(float c,float e){float r=(1.-e)/(1.+e);r*=r;return r+(1.-r)*pow(1.-clamp(c,0.,1.),5.);}
#endif
`;
/** Needs the environment lookup, so it is put in after it. */
export const TRACE_ENV = /* glsl */`
#if defined(KINH) && defined(USE_ENVMAP)
vec3 kEnv(vec3 d,float r){return min(textureCubeUV(envMap,envMapRotation*normalize(uKw*d),r).rgb*envMapIntensity,vec3(9.));}
vec3 kWalk(vec3 o,vec3 d,float e,float r,vec3 dim,float s){
 vec3 T=vec3(1.),c=vec3(0.),d1=d,d2=d;bool in_=true;int most=uKs<1.?4:8;
 for(int i=0;i<8;i++){if(i>=most)break;float t;vec3 n,g;if(!kHit(o,d,t,n,g))return c+T*(s>0.&&!in_?vec3(kEnv(d1,r).r,kEnv(d,r).g,kEnv(d2,r).b):kEnv(d,r));
  if(dot(g,d)>0.)g=-g;if(dot(n,g)<0.)n=-n;if(dot(n,d)>-.001)n=g;o+=d*t;float k=-dot(n,d);
  if(in_){T*=exp(-dim*t);vec3 x=refract(d,n,e);if(dot(x,x)<.5){d=reflect(d,n);o+=g*2e-4;}else{T*=1.-kF(-dot(x,n),e);if(s>0.){d1=refract(d,n,e-s);d2=refract(d,n,e+s);if(dot(d1,d1)<.5)d1=x;if(dot(d2,d2)<.5)d2=x;}d=x;o-=g*2e-4;in_=false;}}
  else{float f=kF(k,e);c+=T*f*kEnv(reflect(d,n),r);T*=1.-f;d=refract(d,n,1./e);o-=g*2e-4;in_=true;}}
 return c+T*kEnv(d,max(r,.25))*.6;}
vec3 kGlass(vec3 p,vec3 n,float e,float disp,float r,vec3 dim){
 vec3 d=normalize(p-uKc),c=vec3(0.);if(dot(n,d)>-.001)n=normalize(n-d*(dot(n,d)+.001));float f=kF(-dot(n,d),e);vec3 o=p-n*2e-4;
 if(disp<.01||uKs<1.)c=kWalk(o,refract(d,n,1./e),e,r,dim,disp*.03);
 else{float s=disp*.05;c.r=kWalk(o,refract(d,n,1./(e-s)),e-s,r,dim,0.).r;c.g=kWalk(o,refract(d,n,1./e),e,r,dim,0.).g;c.b=kWalk(o,refract(d,n,1./(e+s)),e+s,r,dim,0.).b;}
 return c*(1.-f)+f*kEnv(reflect(d,n),r);}
#endif
`;
export const TRACE_USE = /* glsl */`
#if defined(KINH) && defined(USE_ENVMAP)
{vec3 n0=normalize(vN0),px=dFdx(vP),py=dFdy(vP),dim=-log(clamp(gTint,vec3(.004),vec3(1.)))*mix(uGlass.z,uGlass.w,gGrad)*1.6/max(uBox.w,1e-3);dim+=mix(uGlass.z,uGlass.w,gGrad)*.12/max(uBox.w,1e-3);float rg=clamp(roughness,.0,1.);vec3 G=vec3(0.);int ns=max(1,int(uKs));
 for(int i=0;i<ns;i++){vec2 j=ns<2?vec2(0.):vec2(fract(float(i)*.5+.25),fract(float(i)*.7549+.13))-.5;G+=kGlass(vP+px*j.x+py*j.y,n0,uGlass.y,uExt.y,rg,dim);}
 float gk=uGlass.x*(1.-max(stain,gOp));outgoingLight=mix(outgoingLight,G/float(ns)+reflectedLight.directSpecular,gk);diffuseColor.a=1.;}
#else
`;
