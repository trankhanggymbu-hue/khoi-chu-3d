// Liquids that run down the letters: a poured coat, drops that creep and leave a film, strands that stretch, pinch off and fall.
// A small simulation moves the drops. The GPU melts them into one thickness map, and two sheets are pushed apart by it,
// so the liquid is a real solid from any angle. Normals come from the map for every pixel, so close-ups stay smooth.
import * as THREE from 'three';
import { signed, fbm2, rng } from './shape.js';
import { fsq, VS } from './env.js';

// r: drop radius, v: speed, len: strand length (all in letter heights); life: how fast a film dries; rate: drops per second
export const LIQUIDS = {
  blood: { name: 'Máu', color: '#74040a', r: .046, v: .42, len: [.35, 1.5], life: .03, rate: 9, flat: .22, thick: .42, rough: .07, metal: 0, look: [6, 1, .2] },
  slime: { name: 'Slime', color: '#62b512', r: .072, v: .2, len: [.5, 1.7], life: .02, rate: 4.5, flat: .4, thick: .75, rough: .1, metal: 0, look: [5, .55, .55] },
  gold: { name: 'Vàng nóng chảy', color: '#ffc766', r: .064, v: .27, len: [.35, 1.4], life: .02, rate: 6, flat: .4, thick: .7, rough: .11, metal: 1, look: [40, 0, 0] },
  dew: { r: .017, v: 0, len: [0, 0], life: 0, rate: 0, flat: .6, thick: .5, rough: .03, metal: 0, look: [.18, 0, 0] },
};
const MAXI = 9000, PM = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const half = a => { const o = new Uint16Array(a.length), f = THREE.DataUtils.toHalfFloat; for (let i = 0; i < a.length; i++) o[i] = f(a[i]); return o; };
const mapTex = (a, w, h) => { const t = new THREE.DataTexture(half(a), w, h, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
const st = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
function blur(s, w, h, n) { const t = new Float32Array(s.length); for (; n > 0; n--) { for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; t[i] = (s[i] * 2 + s[i - 1] + s[i + 1] + s[i - w] + s[i + w]) / 6; } for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) s[y * w + x] = t[y * w + x]; } return s; }

const DEPTH = new THREE.ShaderMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, vertexShader: 'varying float z;void main(){vec4 p=modelMatrix*vec4(position,1.);z=p.z;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'varying float z;void main(){gl_FragColor=vec4(z,0.,0.,1.);}' });
/* Each piece is a cone with round ends; the thickest one wins, then a soft blur melts the joins together. */
const DROPS = () => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { R: { value: new THREE.Vector4() }, r0: { value: 1 } },
  vertexShader: `attribute vec4 a;attribute vec3 b;uniform vec4 R;uniform float r0;varying vec2 p;varying vec4 A;varying vec3 B;
   void main(){A=a;B=b;vec2 d=b.xy-a.xy;float l=length(d);d=l>1e-6?d/l:vec2(1.,0.);float m=max(a.z,b.z),e=sqrt(m*m+r0*r0);p=(a.xy+b.xy)*.5+d*position.x*(l*.5+e)+vec2(-d.y,d.x)*position.y*e;gl_Position=vec4((p-R.xy)/R.zw*2.-1.,0.,1.);}`,
  fragmentShader: `varying vec2 p;varying vec4 A;varying vec3 B;uniform float r0;void main(){vec2 d=B.xy-A.xy,q=p-A.xy;float t=clamp(dot(q,d)/max(dot(d,d),1e-9),0.,1.);float r=mix(A.z,B.z,t);q-=d*t;float v=(r*r-dot(q,q))/(r0*r0);if(v>0.)v*=A.w;gl_FragColor=vec4(max(v,-1.));}` });
const COPY = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { a: { value: null } }, fragmentShader: 'varying vec2 vUv;uniform sampler2D a;void main(){gl_FragColor=vec4(texture2D(a,vUv).r);}' });
const SOFT = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { a: { value: null }, d: { value: new THREE.Vector2() }, k: { value: 0 } }, fragmentShader: 'varying vec2 vUv;uniform sampler2D a;uniform vec2 d;uniform float k;void main(){float s=0.,w=0.;for(int i=-5;i<=5;i++){float x=float(i)*.5,g=exp(-x*x*.5);s+=g*texture2D(a,vUv+d*x).r;w+=g;}gl_FragColor=vec4(s/w+k);}' });

const HEAD = `uniform sampler2D tQ,tZ,tC;uniform vec4 R;uniform vec2 px;uniform float r0,uFrost;uniform vec3 uLook;uniform float uHeat;varying vec2 vU;varying float vSd;varying vec3 vNo,vPo;`;
const VSHEET = (shell, depth) => s => s.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', shell
  ? `vNo=normal;vec3 P0=position+uOff;vec2 xy=P0.xy-normal.xy*r0*.35;vU=(xy-R.xy)/R.zw;float back=max(0.,texture2D(tZ,vU).r-P0.z);vU.y+=(sin(P0.z*47.+P0.x*6.)*.6+sin(P0.z*23.+P0.x*11.+2.)*.8)*r0*min(1.,back/r0*.5)/R.w;float q=max(0.,texture2D(tC,vU).r);vec3 transformed=P0+normal*(sqrt(q)*r0+.0012);vPo=P0;vSd=0.;`
  : `vU=position.xy;vSd=position.z;float q=max(0.,texture2D(tQ,vU).r);vec3 transformed=vec3(R.xy+vU*R.zw,texture2D(tZ,vU).r+position.z*(sqrt(q)*r0+.0015));vPo=transformed;vNo=vec3(0.,0.,1.);`).replace('void main() {', (shell ? 'uniform vec3 uOff;\n' : '') + 'void main() {');
const BSP = `float bs(sampler2D t,vec2 u){vec2 s=vec2(textureSize(t,0)),p=u*s-.5,i=floor(p),f=p-i;vec2 a=(1.-f)*(1.-f)*(1.-f)/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,c=1.-a-b-d,g0=a+b,g1=c+d,h0=(i-.5+b/g0)/s,h1=(i+1.5+d/g1)/s;
 return g0.y*(g0.x*texture2D(t,vec2(h0.x,h0.y)).r+g1.x*texture2D(t,vec2(h1.x,h0.y)).r)+g1.y*(g0.x*texture2D(t,vec2(h0.x,h1.y)).r+g1.x*texture2D(t,vec2(h1.x,h1.y)).r);}
 vec3 bg(sampler2D t,vec2 u,float k){vec2 e=k/vec2(textureSize(t,0));return vec3(bs(t,u),(bs(t,u+vec2(e.x,0.))-bs(t,u-vec2(e.x,0.)))/(2.*e.x*R.z),(bs(t,u+vec2(0.,e.y))-bs(t,u-vec2(0.,e.y)))/(2.*e.y*R.w));}
 float hh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float hn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
function liquidMat(U, shell) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...PM, forceSinglePass: true });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = VSHEET(shell)(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#ifndef FLAT_SHADED\n#endif\nuniform mat3 normalMatrix;' + HEAD + BSP)
      .replace('#include <color_fragment>', shell ? `if(uFrost<=0.&&vNo.z>.6)discard;vec3 Q=bg(tC,vU,1.);float fz=uFrost;if(fz<=0.&&Q.x<=0.)discard;` : `if(texture2D(tQ,vU).r<-.15)discard;vec3 Q=bg(tQ,vU,1.);if(Q.x<=0.)discard;float fz=0.;`)
      .replace('#include <normal_fragment_begin>', `float faceDirection=1.;float hq=sqrt(max(Q.x,1e-4));vec3 nl;` + (shell ? `vec3 N0=normalize(vNo);vec3 G3=vec3(Q.yz,0.);G3-=N0*dot(G3,N0);nl=fz>0.?N0:N0*hq-r0*.5*G3;` : `vec3 zg=bg(tZ,vU,1.5);zg.yz=clamp(zg.yz,-3.,3.);nl=vSd>0.?vec3(-(r0*.5*Q.yz+hq*zg.yz),hq):vec3(hq*zg.yz-r0*.5*Q.yz,-hq);`) + `
       vec3 normal=normalize(normalMatrix*normalize(nl));vec3 nonPerturbedNormal=normal;float edgeA=smoothstep(0.,max(fwidth(Q.x)*1.3,.015),Q.x),bodyA=1.-exp(-hq*uLook.x*1.6);diffuseColor.rgb*=mix(1.,mix(1.7,.62,clamp(hq,0.,1.)),uLook.y);
       if(fz>0.){float fr=hn(vPo*9.)*.5+hn(vPo*38.)*.3+hn(vPo*160.)*.2;edgeA=1.;bodyA=fz*smoothstep(.2,.75,fr)*.5;}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 for(int i=0;i<NUM_DIR_LIGHTS;i++){float wr=saturate(dot(normal,directionalLights[i].direction)*.5+.5);reflectedLight.directDiffuse+=directionalLights[i].color*diffuseColor.rgb*wr*wr*uLook.z*.16;}
#endif
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*uLook.z*.1;totalEmissiveRadiance+=vec3(1.,.2,.02)*uHeat*(.03+.8*smoothstep(.5,1.4,hq));`)
      .replace('#include <opaque_fragment>', `if(uFrost>=0.&&uLook.x<.5&&fz<=0.){float up=normal.y,rim=1.-saturate(dot(normal,geometryViewDir));float lens=smoothstep(-.1,-.75,up)*.34+rim*rim*.10;gl_FragColor=vec4((vec3(lens)*diffuseColor.rgb+totalSpecular*1.2)*edgeA,(.10+.42*smoothstep(-.2,.8,up)*rim+.18*rim)*edgeA);}else{float al=edgeA*bodyA;gl_FragColor=vec4(totalDiffuse*al+(totalSpecular*(fz>0.?.25*fz:1.)+totalEmissiveRadiance)*edgeA,clamp(max(al,edgeA*(fz>0.?0.:min(.9,dot(totalSpecular,vec3(.25))))),0.,1.));}`);
  };
  m.customProgramCacheKey = () => 'flow' + shell; return m;
}
function shadowMat(U) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = VSHEET(false)(s.vertexShader); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <map_fragment>', 'if(texture2D(tQ,vU).r<=.02)discard;'); }; m.customProgramCacheKey = () => 'flowD'; return m; }
/** Two sheets of the same grid, back one first. */
function sheets(nx, ny) {
  const v = new Float32Array((nx + 1) * (ny + 1) * 6), id = new Uint32Array(nx * ny * 12); let k = 0, n = 0;
  for (const s of [-1, 1]) for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { v[k++] = x / nx; v[k++] = y / ny; v[k++] = s; }
  for (const s of [0, 1]) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = s * (nx + 1) * (ny + 1) + y * (nx + 1) + x, j = i + nx + 1; id.set(s ? [i, i + 1, j, i + 1, j + 1, j] : [i, j, i + 1, i + 1, j, j + 1], n); n += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(v.length), 3)); g.setIndex(new THREE.BufferAttribute(id, 1)); return g;
}

export class Flow {
  constructor(r) {
    this.r = r; this.g = new THREE.Group(); this.g.renderOrder = 2; this.last = null;
    const U = this.U = { tQ: { value: null }, tZ: { value: null }, tC: { value: null }, R: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2() }, r0: { value: 1 }, uLook: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uFrost: { value: 0 }, uOff: { value: new THREE.Vector3() } };
    this.sheet = new THREE.Mesh(new THREE.BufferGeometry(), liquidMat(U, false)); this.shell = new THREE.Mesh(new THREE.BufferGeometry(), liquidMat(U, true)); this.sheet.customDepthMaterial = shadowMat(U); this.sheet.castShadow = true; this.sheet.receiveShadow = this.shell.receiveShadow = true;
    this.shell.renderOrder = 2; this.sheet.renderOrder = 3; for (const m of [this.sheet, this.shell]) { m.frustumCulled = false; this.g.add(m); }
    const q = this.quads = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); q.setAttribute('a', this.a); q.setAttribute('b', this.b);
    const M = new THREE.Mesh(q, DROPS()); M.frustumCulled = false; this.drops3 = new THREE.Scene(); this.drops3.add(M); this.dm = M.material; this.cam = new THREE.Camera();
  }
  /** meshes: the layer's solids; key: names the shape, whatever its resolution */
  sync(p, meshes, key, lines, seed) {
    const K = this.K = LIQUIDS[p.kind], on = [0, 1, 2].map(i => meshes[i]?.visible ? meshes[i] : null), geo = on.map(m => m ? m.geometry.uuid + m.position.z : '').join(), kind = [p.kind, p.size, p.len].join(); this.p = p;
    const moved = this.kGeo !== geo + kind; if (moved) { this.kGeo = geo + kind; this.map(on, lines, p.size, p.len); }
    const kc = [p.coat, seed].join(); if (moved || this.kCoat !== kc) { this.kCoat = kc; this.pour(p.coat, seed); }
    const ks = key + kind + seed + p.amount + (p.kind === 'dew' ? '' : p.visc); if (this.kSim !== ks) { this.kSim = ks; this.reset(seed); }
    for (const m of [this.sheet.material, this.shell.material]) { m.color.set(p.color); m.metalness = K.metal; m.roughness = K.rough; } this.U.uLook.value.fromArray(K.look); this.U.uHeat.value = p.kind === 'gold' ? p.heat : 0; this.U.uFrost.value = p.kind === 'dew' ? p.frost : 0; this.dirty = true;
  }
  /** Where the letters are and how far forward their surface sits, seen straight on. */
  map(on, lines, size, len) {
    const B = new THREE.Box3(); on.forEach((m, i) => m && i !== 1 && B.union(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).translate(m.position))); const H = B.max.y - B.min.y, u = this.u = Math.max(.05, H / lines * .88), r0 = this.r0 = Math.max(.004, this.K.r * u * size), dew = !this.K.rate, x0 = B.min.x - r0 * 3, x1 = B.max.x + r0 * 3, y1 = B.max.y + r0 * 3, y0 = B.min.y - (dew ? r0 * 3 : Math.min(4, Math.max(1, H * .6, this.K.len[1] * u * len * 1.4 + r0 * 4))), W = x1 - x0, T = y1 - y0, c = this.c = Math.max(W, T) / 640, w = this.w = Math.ceil(W / c), h = this.h = Math.ceil(T / c);
    this.box = [x0, y0, w * c, h * c]; this.U.R.value.fromArray(this.box); this.dm.uniforms.R.value.fromArray(this.box); this.dm.uniforms.r0.value = this.U.r0.value = r0;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), cam = new THREE.OrthographicCamera(x0, x0 + w * c, y0 + h * c, y0, 0, 200), r = this.r, read = list => { const s = new THREE.Scene(), a = new Float32Array(w * h * 4); for (const m of list) { const o = new THREE.Mesh(m.geometry, DEPTH); o.position.copy(m.position); o.frustumCulled = false; s.add(o); } r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(s, cam); r.readRenderTargetPixels(rt, 0, 0, w, h, a); return a; }; cam.position.z = 100;
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), L = read([on[0], on[2]].filter(Boolean)), P = on[1] ? read([on[1]]) : null; r.setRenderTarget(null); r.setClearColor(cc, ca); rt.dispose();
    const n = w * h, m = this.mask = new Uint8Array(n), z = this.z = new Float32Array(n), a = new Float32Array(n); let mean = 0, k = 0; for (let i = 0; i < n; i++) if (L[i * 4 + 3] > .5) { m[i] = 1; a[i] = 1; z[i] = L[i * 4]; mean += z[i]; k++; } mean /= k || 1;
    for (let x = 0; x < w; x++) { let v = null; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (m[i]) v = z[i]; else z[i] = v ?? NaN; } v = null; for (let y = 0; y < h; y++) { const i = y * w + x; if (!Number.isNaN(z[i])) v = z[i]; else z[i] = v ?? mean; } }
    if (P) for (let i = 0; i < n; i++) if (!m[i] && P[i * 4 + 3] > .5) z[i] = Math.max(z[i], P[i * 4]);
    const keep = z.slice(); for (let k = 0; k < 6; k++) { blur(z, w, h, 2); for (let i = 0; i < n; i++) if (m[i]) z[i] = keep[i]; } blur(z, w, h, 1);
    this.sd = signed(a, w, h).map(v => v * c); this.U.tZ.value?.dispose(); this.U.tZ.value = mapTex(z, w, h);
    const q = Math.min((dew ? 2600 : 1500) / Math.max(w, h), dew ? 9 * c / r0 : 12 * c / r0 + .6), tw = Math.round(w * q), th = Math.round(h * q); if (this.rt?.width !== tw || this.rt?.height !== th) { this.rt?.dispose(); this.rb?.dispose(); const o = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }; this.rt = new THREE.WebGLRenderTarget(tw, th, o); this.rb = new THREE.WebGLRenderTarget(tw, th, o); }
    const f = Math.min(1, (dew ? 700 : 520) / Math.max(w, h)), gk = [Math.round(w * f), Math.round(h * f)].join(); if (this.gk !== gk) { this.gk = gk; this.sheet.geometry.dispose(); this.sheet.geometry = sheets(...gk.split(',').map(Number)); }
    const G = on[0].geometry, s = this.shell.geometry = new THREE.BufferGeometry(); s.setAttribute('position', G.attributes.position); s.setAttribute('normal', G.attributes.normal); s.setIndex(G.index); this.U.uOff.value.copy(on[0].position); this.body = G;
  }
  /** The coat poured over the top edges, with an uneven lower rim that runs out into tongues. */
  pour(amt, seed) {
    const { w, h, c, u, r0, mask, sd, K } = this, n = w * h, s = new Float32Array(n), T = r0 * K.thick; this.tips = [];
    if (amt > 0 && K.rate) for (let x = 0; x < w; x++) { let top = -1, L = 0; const X = x * c + seed * 3.1; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (!mask[i]) { top = -1; s[i] = sd[i] + r0 * .3; continue; } if (top < 0) { top = y; const n1 = fbm2(X / u * 1.3, y * c * 2 + 9), n2 = fbm2(X / r0 * .2 + 30, y * c * 3); L = amt * u * (.1 + Math.max(0, n1 - .28) * 1.9 * (.3 + 1.5 * st(.38, .68, n2))); this.tips.push([x, y - Math.round(L / c), L]); } s[i] = Math.min(L - (top - y) * c, sd[i] + r0 * .3); } }
    else s.fill(-9); blur(s, w, h, Math.max(3, Math.round((r0 / c) ** 2 * .35)));
    const q = new Float32Array(n), k = 1 / (r0 * r0); for (let i = 0; i < n; i++) { const v = s[i]; q[i] = Math.max(-1, v > T ? T * T * k : v > 0 ? (2 * T * v - v * v) * k : 2 * T * v * k); } this.coat = q; this.U.tC.value?.dispose(); this.U.tC.value = mapTex(q, w, h);
    this.tips = this.tips.filter(([x, y]) => y > 0 && mask[y * w + x]).sort((a, b) => b[2] - a[2]); this.shell.visible = amt > 0 || !K.rate;
  }
  at(x, y) { const i = Math.round((x - this.box[0]) / this.c - .5), j = Math.round((y - this.box[1]) / this.c - .5); return i >= 0 && j >= 0 && i < this.w && j < this.h && !!this.mask[j * this.w + i]; }
  reset(seed) {
    this.R = rng(seed * 71 + 5); this.segs = []; this.run = []; this.hang = []; this.fall = []; this.t = 0; this.due = 0; this.face = []; for (let i = 0; i < this.mask.length; i++) if (this.mask[i] && this.sd[i] > this.r0 * .8) this.face.push(i);
    if (!this.K.rate) { const R = this.R, n = Math.min(MAXI, (this.w * this.c * this.h * this.c) / (this.r0 * this.r0) * .1 * this.p.amount | 0); for (let i = 0; i < n; i++) { const k = this.face[R() * this.face.length | 0], x = this.box[0] + (k % this.w + R()) * this.c, y = this.box[1] + (Math.floor(k / this.w) + R()) * this.c, r = this.r0 * (.3 + .35 * R() + 1.5 * R() ** 9), l = r * R() * .5; this.segs.push({ x, y, r, x1: x + (R() - .5) * l, y1: y - l, r1: r, k: .62, t: 0 }); } return; }
    for (let i = 0; i < 420; i++) this.step(.04, 1);
  }
  step(dt, sp) {
    const { p, K, u, r0, R, c } = this, d = dt * sp, thick = 1.7 - 1.4 * p.visc, vel = K.v * u * thick, L = K.len.map(v => v * u * p.len); this.t += d;
    this.due += d * K.rate * p.amount; while (this.due > 1) { this.due--; if (this.run.length > 80 || !this.face.length) continue; let x, y; if (this.tips.length && R() < .7) { const q = this.tips[R() ** 1.7 * this.tips.length | 0]; x = q[0]; y = q[1]; } else { const k = this.face[R() * this.face.length | 0]; x = k % this.w; y = Math.floor(k / this.w); } x = this.box[0] + (x + .5) * c; y = this.box[1] + (y + .5) * c; this.run.push({ x, y, r: r0 * (.6 + R() * .6), s: R() * 99, k: .5 + R(), px: x, py: y }); }
    for (const o of this.run) {
      let go = vel * o.k * (.25 + 1.5 * Math.max(0, Math.sin(this.t * .9 * o.k + o.s)) ** 2) * d; const q = c * .8;
      while (go > 0 && !o.dead) {
        const e = Math.min(q, go); go -= e; o.y -= e; o.x += (Math.sin(o.y / u * 7.5 + o.s) + .7 * Math.sin(o.y / u * 19 + o.s * 3)) * .12 * e; o.r -= e * .012; const far = Math.hypot(o.x - o.px, o.y - o.py), out = !this.at(o.x, o.y - c);
        if (far > o.r * .55 || out) { const w = o.r * (.72 + .16 * Math.sin(o.y / r0 * .9 + o.s) + .1 * Math.sin(o.y / r0 * 2.3)); this.segs.push({ x: o.px, y: o.py, r: o.pw || w, x1: o.x, y1: o.y, r1: w, k: K.flat, t: this.t }); o.px = o.x; o.py = o.y; o.pw = w; }
        if (o.r < r0 * .34) { o.dead = 1; this.segs.push({ x: o.x, y: o.y, r: o.r, x1: o.x, y1: o.y, r1: o.r, k: .8, t: this.t }); }
        else if (out) { o.dead = 1; const near = this.hang.find(z => Math.abs(z.x - o.x) < r0 * 1.7 && Math.abs(z.y - o.y) < r0 * 2.5); if (near) { near.max = Math.min(near.max + r0 * 3, L[1] * 1.2); near.age = 0; near.r = Math.min(near.r + r0 * .06, r0 * 1.15); } else if (this.hang.length < 60) this.hang.push({ x: o.x, y: o.y, l: 0, max: L[0] * .5 + R() ** 1.8 * (L[1] - L[0] * .5), r: o.r, age: 0, wait: 0, back: 0, s: R() * 9 }); }
      }
    }
    for (const o of this.hang) {
      o.age += d; const left = Math.max(0, 1 - o.l / o.max);
      if (o.age > 30) { o.r *= Math.exp(-d * .12); if (o.r < r0 * .38) { o.max = 0; o.l *= Math.exp(-d * 1.2); if (o.l < o.r) o.dead = 1; continue; } }
      if (!o.back) { o.l += d * vel * (.1 + left * 1.05) * (o.l < o.r * 1.6 ? .4 : 1); if (o.l >= o.max && (o.wait += d) > 1.6) { this.fall.push({ x: o.x, y: o.y - o.l, r: o.r * .92, v: .1 * u, st: o.r * 2.6 }); o.back = o.l * .74; o.wait = 0; o.r *= .84; if (o.r < r0 * .45) o.age = 31; } }
      else { o.l += (o.back - o.l) * Math.min(1, d * 5); if (o.l - o.back < r0 * .12) { o.max = o.back * (1.05 + R() * .4); o.back = 0; } }
    }
    for (const f of this.fall) { f.v += 6 * d * Math.max(u, .3); f.y -= f.v * d; f.st *= Math.exp(-d * 6); if (f.y < this.box[1] - r0 * 4) f.dead = 1; else if (this.at(f.x, f.y)) { f.dead = 1; this.run.push({ x: f.x, y: f.y, px: f.x, py: f.y, r: f.r, s: R() * 99, k: 1 }); for (let i = 0; i < 7; i++) { const a = R() * 6.28, q = r0 * (1.2 + R() * 2.6), x = f.x + Math.cos(a) * q, y = f.y + Math.sin(a) * q * .6, r = r0 * (.12 + R() * .25); if (this.at(x, y)) this.segs.push({ x, y, r, x1: x, y1: y, r1: r, k: .7, t: this.t }); } } }
    for (const k of ['run', 'hang', 'fall']) if (this[k].some(o => o.dead)) this[k] = this[k].filter(o => !o.dead);
    if (this.segs.length > 6500) this.segs.splice(0, this.segs.length - 6500);
  }
  tick(t) {
    const dt = t - (this.last ?? t); this.last = t; if (this.K.rate && dt > 0 && dt < 2 && this.p.speed > 0) { for (let a = dt; a > 1e-5; a -= .034) this.step(Math.min(a, .034), this.p.speed); this.dirty = true; } if (this.dirty) this.melt();
  }
  /** Draw every piece into the thickness map. */
  melt() {
    this.dirty = false; const A = this.a.array, B = this.b.array, r0 = this.r0, life = this.K.life; let n = 0; const put = (x, y, r, k, x1, y1, r1) => { if (n >= MAXI) return; const i = n * 4, j = n * 3; A[i] = x; A[i + 1] = y; A[i + 2] = r; A[i + 3] = k; B[j] = x1; B[j + 1] = y1; B[j + 2] = r1; n++; };
    const old = []; for (const s of this.segs) { const e = Math.exp(-life * (this.t - s.t)); if (Math.max(s.r, s.r1) * e < r0 * .1) { old.push(s); continue; } put(s.x, s.y, s.r * e, s.k, s.x1, s.y1, s.r1 * e); } if (old.length > 200) { const q = new Set(old); this.segs = this.segs.filter(s => !q.has(s)); }
    for (const o of this.run) put(o.x, o.y, o.r, .85, o.x, o.y + o.r * 1.7, o.r * .5);
    for (const o of this.hang) { const m = Math.max(4, Math.min(30, Math.ceil(o.l / o.r * 1.6))), at = i => { const a = o.l * i / m, e = o.l - a; return [o.y - a, o.r * (.34 + .42 * Math.exp(-a / (o.r * 1.8)) + .1 * Math.sin(a / o.r * .55 + o.s) * Math.exp(-a / (o.r * 9)) + .62 * Math.exp(-Math.max(0, e) / (o.r * 1.7)))]; }; let q = at(0); put(o.x, o.y + o.r * 1.3, o.r * .4, .5, o.x, q[0], q[1]); for (let i = 1; i <= m; i++) { const z = at(i); put(o.x, q[0], q[1], 1, o.x, z[0], z[1]); q = z; } put(o.x, q[0], o.r, 1, o.x, q[0], o.r); }
    for (const f of this.fall) put(f.x, f.y, f.r, 1, f.x, f.y + f.st, f.r * .25);
    this.quads.instanceCount = n; this.a.clearUpdateRanges(); this.b.clearUpdateRanges(); this.a.addUpdateRange(0, n * 4); this.b.addUpdateRange(0, n * 3); this.a.needsUpdate = this.b.needsUpdate = true;
    const r = this.r, sg = (this.K.rate ? .2 : .1) * r0, auto = r.autoClear; r.autoClear = false; COPY.uniforms.a.value = this.U.tC.value; fsq(r, COPY, this.rt); if (n) { r.setRenderTarget(this.rt); r.render(this.drops3, this.cam); }
    const S = SOFT.uniforms; S.a.value = this.rt.texture; S.k.value = 0; S.d.value.set(sg / this.box[2], 0); fsq(r, SOFT, this.rb); S.a.value = this.rb.texture; S.d.value.set(0, sg / this.box[3]); S.k.value = 2 * (sg / r0) ** 2 * .7; fsq(r, SOFT, this.rt); r.setRenderTarget(null); r.autoClear = auto; this.U.tQ.value = this.rt.texture;
  }
  /** The liquid as an ordinary closed mesh, for the path tracer and for export. cells: grid size along the longer side. */
  bake(cells = 900) {
    if (this.dirty) this.melt(); const { rt, r0, box, w, h, z } = this, tw = rt.width, th = rt.height, raw = new Uint16Array(tw * th * 4), D = THREE.DataUtils.fromHalfFloat; this.r.readRenderTargetPixels(rt, 0, 0, tw, th, raw); this.r.setRenderTarget(null); const Q = new Float32Array(tw * th); for (let i = 0; i < Q.length; i++) Q[i] = D(raw[i * 4]);
    const lin = (A, W, H, x, y) => { x = Math.max(0, Math.min(W - 1.001, x * W - .5)); y = Math.max(0, Math.min(H - 1.001, y * H - .5)); const i = x | 0, j = y | 0, f = x - i, g = y - j, k = j * W + i; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + W] * (1 - f) + A[k + W + 1] * f) * g; }, q = (x, y) => lin(Q, tw, th, x, y), grad = (x, y) => { const a = 1.5 / tw, b = 1.5 / th; return [(q(x + a, y) - q(x - a, y)) / (2 * a * box[2]), (q(x, y + b) - q(x, y - b)) / (2 * b * box[3])]; }, zg = (x, y) => { const a = 1.5 / w, b = 1.5 / h, l = v => Math.max(-3, Math.min(3, v)); return [l((lin(z, w, h, x + a, y) - lin(z, w, h, x - a, y)) / (2 * a * box[2])), l((lin(z, w, h, x, y + b) - lin(z, w, h, x, y - b)) / (2 * b * box[3]))]; };
    const m = Math.max(box[2], box[3]), nx = Math.round(cells * box[2] / m), ny = Math.round(cells * box[3] / m), V = new Float32Array((nx + 1) * (ny + 1)), F = new Int32Array(V.length).fill(-1), P = [], N = [], I = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) V[y * (nx + 1) + x] = q(x / nx, y / ny);
    const vert = (x, y) => { const k = y * (nx + 1) + x; if (F[k] >= 0) return F[k]; let X = x / nx, Y = y / ny, v = V[k]; if (v < 0) for (let i = 0; i < 3 && v < -.002; i++) { const g = grad(X, Y), l = g[0] ** 2 + g[1] ** 2; if (l < 1e-6) break; const e = 1.4 * m / cells; X += Math.max(-e, Math.min(e, -g[0] * v / l)) / box[2]; Y += Math.max(-e, Math.min(e, -g[1] * v / l)) / box[3]; v = q(X, Y); }
      const H = Math.sqrt(Math.max(v, 0)), g = grad(X, Y), a = zg(X, Y), Z = lin(z, w, h, X, Y); for (const s of [1, -1]) { P.push(box[0] + X * box[2], box[1] + Y * box[3], Z + s * (H * r0 + .0008)); const n = [s * H * -a[0] - r0 * .5 * g[0], s * H * -a[1] - r0 * .5 * g[1], s * Math.max(H, .02)], l = Math.hypot(...n) || 1; N.push(n[0] / l, n[1] / l, n[2] / l); } return F[k] = P.length / 3 - 2; };
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const k = y * (nx + 1) + x; if (V[k] <= 0 && V[k + 1] <= 0 && V[k + nx + 1] <= 0 && V[k + nx + 2] <= 0) continue; const a = vert(x, y), b = vert(x + 1, y), c = vert(x, y + 1), d = vert(x + 1, y + 1); I.push(a, b, c, b, d, c, a + 1, c + 1, b + 1, b + 1, c + 1, d + 1); }
    if (this.K.rate && this.shell.visible) { // the part of the coat that wraps the sides
      const G = this.body, p = G.attributes.position.array, n = G.attributes.normal.array, id = G.index.array, o = this.U.uOff.value, seen = new Map(), T = k => { const i = k * 3; return lin(this.coat, w, h, (p[i] + o.x - n[i] * r0 * .35 - box[0]) / box[2], (p[i + 1] + o.y - n[i + 1] * r0 * .35 - box[1]) / box[3]); }, get = k => { let j = seen.get(k); if (j != null) return j; const i = k * 3, t = Math.sqrt(Math.max(0, T(k))) * r0 - (T(k) <= 0 ? .002 : 0); for (let e = 0; e < 3; e++) { P.push(p[i + e] + o.getComponent(e) + n[i + e] * t); N.push(n[i + e]); } j = P.length / 3 - 1; seen.set(k, j); return j; };
      for (let i = 0; i < id.length; i += 3) { const a = id[i], b = id[i + 1], c = id[i + 2]; if (Math.min(n[a * 3 + 2], n[b * 3 + 2], n[c * 3 + 2]) > .6 || Math.max(T(a), T(b), T(c)) <= 0) continue; I.push(get(a), get(b), get(c)); }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setIndex(new THREE.Uint32BufferAttribute(I, 1)); return G;
  }
  /** Plain material with the same look, for the path tracer and export. */
  plain() { const K = this.K, dew = !K.rate, m = new THREE.MeshPhysicalMaterial({ color: dew ? '#ffffff' : this.p.color, metalness: K.metal, roughness: Math.max(.05, K.rough), side: THREE.DoubleSide }); if (dew) { m.transmission = 1; m.ior = 1.33; m.attenuationDistance = 1; } else if (!K.metal) { m.color.multiplyScalar(this.p.kind === 'blood' ? .8 : .95); } if (K.metal) { m.emissive.set('#ff3a08'); m.emissiveIntensity = this.p.heat * .4; } m.name = dew ? 'HatSuong' : 'ChatLong'; return m; }
  dispose() { this.g.removeFromParent(); this.sheet.geometry.dispose(); this.sheet.material.dispose(); this.sheet.customDepthMaterial.dispose(); this.shell.material.dispose(); this.quads.dispose(); this.dm.dispose(); this.rt?.dispose(); this.rb?.dispose(); this.U.tZ.value?.dispose(); this.U.tC.value?.dispose(); }
}
