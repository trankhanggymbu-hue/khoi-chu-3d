// Effects that live around a layer: fire, plasma, light streaks, mist, particles, and surface growth.
import { WIND, windU, blowHeads } from './motion.js';
import * as THREE from 'three';
import { NOISE } from './material.js';
import { scanU, plantU, PLANT_GLSL, usePlants } from './scan.js';
import { PETALS } from './petals.js';
import { makeFur, syncFur } from './fur.js';

const PM = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
const HEAD = `varying vec2 vW,vF;varying vec3 vV;uniform float bent;varying float vL;uniform sampler2D F;varying vec3 vE;uniform float t,seed0,size,power,speed,scale;uniform vec3 c1,c2,c3;uniform vec4 R;${NOISE}
#define seed (seed0+vE.y)
vec3 fld(vec2 w){return texture2D(F,(w-R.xy)/R.zw+.5).rgb;}float edgeFade(vec2 w){vec2 q=abs((w-R.xy)/R.zw)*2.;return smoothstep(1.,.86,q.x)*smoothstep(1.,.86,q.y);}`;
const FRAG = {
  fire: `void main(){vec2 w=vW;float L=vL*7.3+seed,T=t*speed;vec3 f0=fld(w);
    float rise=clamp(f0.g/size,0.,1.2);
    vec3 p=vec3(w.x*scale*2.1,w.y*scale*.85-T*1.35,L+T*.15);
    float n1=fbm(p),n2=fbm(vec3(p.xy*2.2+vec2(n1*2.6,-T*.9),L+3.)),n3=fbm(vec3(p.xy*4.4+vec2(n2*2.6,-T*1.4),L+7.));
    vec2 q=w+vec2((n1-.5)*.85*(rise+.06)+(n2-.5)*.34*(rise+.12),-(n2-.4)*.22*size*(rise+.25));
    vec3 f=fld(q);float up=f.g;
    float Hh=size*mix(.12,1.15,smoothstep(.38,.72,fbm(vec3(w.x*scale*2.6,L*3.,T*.35))*.7+n1*.3));
    float body=clamp(1.-up/Hh,0.,1.);float inside=smoothstep(-.015,.05,f.r);
    float wisp=pow(1.-abs(n3*2.-1.),3.)*.75+pow(1.-abs(n2*2.-1.),4.)*.6;
    float flame=smoothstep(.0,.5,body)*(1.-inside)*smoothstep(.28,.95,wisp+body*.42);
    float ed=exp(-pow((f.r+(n3-.5)*.05)*30.,2.));float vein=pow(1.-abs(n2*2.-1.),13.)*inside;
    float h=flame*(.35+.8*body*wisp)+ed*(.45+.9*n2)+vein*.4+inside*.07;
    h*=edgeFade(w)*(vL==0.?1.:.5);
    vec3 c=mix(c3*.6,c2,smoothstep(.1,.5,h));c=mix(c,c1,smoothstep(.55,1.05,h));
    float I=smoothstep(.015,.5,h);vec3 o=c*I*(.3+h*1.25)*power;gl_FragColor=vec4(o,min(1.,I*.6));}`,
  plasma: `float sn(vec3 p){return vn(p)*.8+vn(p*2.3+5.)*.2;}float ln(float n,vec2 w,float th,out float hal){float px=max(length(vec2(dFdx(w.x),dFdy(w.y))),1e-5);float g=length(vec2(dFdx(n),dFdy(n)))/px*1.41;float d=abs(n-.5)/max(g,.5);hal=exp(-d/(th*5.));return exp(-pow(d/th,2.));}
    void main(){vec2 w=vW;float L=vL*5.1+seed,T=t*speed;
    vec2 q=w+(vec2(vn(vec3(w*scale*2.4,L+T*.25)),vn(vec3(w*scale*2.4+9.,L-T*.25)))-.5)*.5;
    vec3 f=fld(w);float band=exp(-pow(max(0.,-f.r)/size,2.)*2.2)*mix(1.,.55,smoothstep(.0,.15,f.r));
    float gate=smoothstep(.46,.62,fbm(vec3(w*scale*1.1+3.,L*2.+T*.15)));float w1=.35+1.5*smoothstep(.35,.75,fbm(vec3(w*scale*4.,L+T*.4)));
    float h1,h2,a=ln(sn(vec3(q*scale*2.1,L+T*.3)),w,.012*w1,h1),b=ln(sn(vec3(q*scale*3.6+4.,L*1.7-T*.35)),w,.005*w1,h2);
    float m=band*gate*edgeFade(w),k=(a*1.7+b*.9)*m,g=(h1*.55+h2*.18)*m;
    vec3 o=(c2*k*1.7+c1*pow(k,3.)*.8+c3*g*.42)*power;gl_FragColor=vec4(o,min(.9,k*.85+g*.12));}`,
  streak: `void main(){vec2 w=vW;vec3 f=fld(w);float d=c3.r>2.?f.g:f.b;float n=fbm(vec3(w.x*scale*9.,seed+vL*3.,t*speed*.2)),m=vn(vec3(w.x*scale*34.,seed,t*speed*.15+vL));
    float out1=smoothstep(.02,-.04,f.r);float k=exp(-d/size*2.6)*smoothstep(.28,.85,n*.75+m*.35)*out1*edgeFade(w)*step(d,2.5);
    vec3 o=mix(c2,c1,k)*k*power*.55;gl_FragColor=vec4(o,k*.12);}`,
  cold: `void main(){vec2 w=vW;float L=vL*3.1+seed,T=t*speed;vec3 p=vec3(w*scale*vec2(1.2,.95),L);p.y+=T*.3;vec2 wv=vec2(fbm(p+vec3(0.,0.,T*.06)),fbm(p+vec3(5.2,1.3,-T*.05)));
    float g=0.,k=0.;for(int i=-3;i<=3;i++){float x=float(i),a=exp(-x*x*.22);g+=a*(exp(-fld(w+vec2(x*.12+(wv.x-.5)*1.1,(wv.y-.5)*.7)).b/(size*1.25))+exp(-fld(w+vec2(x*.12+(wv.x-.5)*1.1+.06,(wv.y-.5)*.7+.2)).b/(size*1.25)));k+=a*2.;}g/=k;
    vec2 q=p.xy+wv*1.7;float f=fbm(vec3(q,L)),s=fbm(vec3(q+vec2(-.09,.16),L));float D=smoothstep(.34,.78,f)*g*1.35*edgeFade(w)*smoothstep(1.,.55,abs((w.x-R.x)/R.z)*2.);if(vL<2.5&&vL>.5)D*=mix(1.,.22,smoothstep(-.06,.03,fld(w).r));
    float a=min(1.,D*power*.85);gl_FragColor=vec4(mix(c2,c1,clamp(.42+(f-s)*3.4,0.,1.))*a*.8,a*.85);}`,
  mist: `void main(){vec2 w=vW;vec3 f=fld(w);float T=t*speed;vec3 p=vec3(w*scale*.9+vec2(T*.12,-T*.05),seed+vL*4.+T*.08);float n=fbm(p+fbm(p*1.7)*1.4);
    float near=exp(-max(0.,-f.r)/size*2.2);float k=smoothstep(.38,.85,n)*near*edgeFade(w)*(vL==0.?.8:.6);
    gl_FragColor=vec4(mix(c2,c1,n)*k*power*.6,k*.5*min(1.,power));}`,
};
const PVS = `attribute vec3 aC,aE;uniform float bent;varying vec3 vE,vV;varying vec2 vW;varying float vL;varying vec2 vF;uniform vec4 R;uniform float dz;void main(){vF=aC.xy;vL=abs(aC.z);vW=R.xy+aC.xy*R.zw*.5;vE=aE;vec4 m=modelViewMatrix*vec4(bent>.5?position:vec3(vW,aC.z*dz),1.);vV=m.xyz;gl_Position=projectionMatrix*m;}`;
function planes(ls) { const g = new THREE.BufferGeometry(), a = [], id = []; ls.forEach((l, i) => { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.push(x, y, l); const k = i * 4; id.push(k, k + 1, k + 2, k, k + 2, k + 3); }); g.setAttribute('aC', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setIndex(id); return g; }

/** The same sheets, one per word, bent along with the letters. Neighbours overlap and cross-fade. aE: fade at the sides, a seed of its own. */
function bentPlanes(ls, S, R, dz) {
  const g = new THREE.BufferGeometry(), c = [], pos = [], e = [], id = [], o = [0, 0, 0], hw = S.gap / 2, f = Math.min(hw, .18), y0 = R.y - R.w / 2, NY = 14;
  S.put.forEach((p, n) => { if (p.back) return; const x0 = p.m - p.w / 2 - hw - f, x1 = p.m + p.w / 2 + hw + f, nx = Math.max(4, Math.min(40, Math.ceil((x1 - x0) / .16))), xs = [x0, x0 + 2 * f]; for (let i = 1; i < nx; i++) xs.push(x0 + 2 * f + (x1 - x0 - 4 * f) * i / nx); xs.push(x1 - 2 * f, x1);
    for (const l of ls) { const b = pos.length / 3; xs.forEach((x, i) => { for (let j = 0; j <= NY; j++) { const y = y0 + R.w * j / NY; S.map(p, x, y, l * dz, o); pos.push(...o); c.push((x - R.x) / R.z * 2, (y - R.y) / R.w * 2, l); e.push(i && i < xs.length - 1 ? 0 : 1, S.run.spiral ? p.k * 3.7 : n * 3.7, 0); } }); for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < NY; j++) { const a = b + i * (NY + 1) + j, d = a + NY + 1; id.push(a, d, d + 1, a, d + 1, a + 1); } } });
  g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(e, 3)); g.setIndex(id); return g;
}

function pointsMat() {
  return new THREE.ShaderMaterial({
    ...PM, uniforms: { t: { value: 0 }, speed: { value: 1 }, size: { value: 1 }, power: { value: 1 }, H: { value: 800 }, spread: { value: 1 }, mode: { value: 0 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() } },
    vertexShader: `attribute vec4 aR;attribute vec3 aN;uniform float t,speed,size,H,spread;uniform int mode;varying float vA,vS;varying float vC;${NOISE}
    void main(){vec3 p=position;float k=fract(aR.x+t*speed*(.12+.16*aR.y));vC=aR.z;float sz=1.;
     if(mode==0){p+=aN*.05+vec3((vn(vec3(aR.xy*40.,t*speed*.5+k*3.))-.5)*1.4*k,k*k*.6+k*1.5,(aR.w-.5)*k*1.2)*spread;vA=smoothstep(0.,.08,k)*pow(1.-k,1.5);sz=.35+aR.z*.9;}
     else if(mode==1){float w=fract(aR.x+t*speed*(.18+.2*aR.y));p+=aN*.03;vA=pow(sin(w*3.1416),8.);sz=(2.+5.*aR.z)*(.5+.5*vA);}
     else if(mode==2){p+=normalize(aN+aR.xyz-.5)*(.08+aR.w*spread*.9);p+=(vec3(vn(vec3(aR.xy*30.,t*speed*.2)),vn(vec3(aR.yz*30.,t*speed*.2)),vn(vec3(aR.zx*30.,t*speed*.2)))-.5)*.5;vA=.35+.65*sin(t*speed+aR.x*40.)*.5+.3;sz=.5+aR.z;}
     else {p.xz+=(aR.xy-.5)*3.2*spread;p.y=position.y*0.+mix(2.2,-2.2,k)*1.;p.x+=sin(t*speed+aR.z*20.)*.12;vA=smoothstep(0.,.1,k)*smoothstep(1.,.9,k);sz=.6+aR.z*1.4;}
     vS=float(mode);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(size*sz*length(modelViewMatrix[0].xyz)*H*projectionMatrix[1][1]*.011/-m.z,1.,H*.25);}`,
    fragmentShader: `varying float vA,vS,vC;uniform vec3 c1,c2;uniform float power;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q),k;
     if(vS==1.){float x=abs(q.x),y=abs(q.y);k=(smoothstep(.09,0.,y)*pow(1.-min(1.,x),3.)+smoothstep(.09,0.,x)*pow(1.-min(1.,y),3.))*.9+exp(-r*r*26.)*1.4;k*=smoothstep(1.,.7,r);}else k=vS==3.?smoothstep(1.,.5,r):exp(-r*r*4.5)*smoothstep(1.,.8,r);
     vec3 c=mix(c1,c2,vC)*k*vA*power*2.;gl_FragColor=vec4(c,min(1.,k*vA*(vS==3.?.9:.35)));}`
  });
}

/** Random points on a mesh, uniform by area. */
export function sampleSurface(G, n, seed, frontOnly, keep) {
  const P = G.attributes.position.array, N = G.attributes.normal.array, I = G.index.array, m = I.length / 3, cdf = new Float32Array(m); let s = 0, x = seed * 7919 + 13;
  const rnd = () => { x = (x * 16807) % 2147483647; return (x & 0xfffff) / 0xfffff; };
  for (let i = 0; i < m; i++) { const a = I[i * 3] * 3, b = I[i * 3 + 1] * 3, c = I[i * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; const nz = N[a + 2]; s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * (frontOnly && nz < -.1 ? 0 : 1); cdf[i] = s; }
  const p = new Float32Array(n * 3), o = new Float32Array(n * 3), r = new Float32Array(n * 4), K = G.userData.flat, f = K && new Float32Array(n * 2);
  for (let k = 0, tries = 0; k < n; k++) {
    const t = rnd() * s; let lo = 0, hi = m - 1; while (lo < hi) { const q = (lo + hi) >> 1; if (cdf[q] < t) lo = q + 1; else hi = q; }
    let u = Math.sqrt(rnd()), v = rnd(); const A = 1 - u, B = u * (1 - v), C = u * v, a = I[lo * 3] * 3, b = I[lo * 3 + 1] * 3, c = I[lo * 3 + 2] * 3;
    for (let j = 0; j < 3; j++) { p[k * 3 + j] = P[a + j] * A + P[b + j] * B + P[c + j] * C; o[k * 3 + j] = N[a + j] * A + N[b + j] * B + N[c + j] * C; }
    if (f) for (let j = 0; j < 2; j++) f[k * 2 + j] = K[a + j] * A + K[b + j] * B + K[c + j] * C;
    for (let j = 0; j < 4; j++) r[k * 4 + j] = rnd();
    if (keep && tries < 14 && !keep(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], o[k * 3 + 1], r[k * 4 + 3], f?.[k * 2], f?.[k * 2 + 1])) { tries++; k--; if (tries === 14) { k++; r[k * 4 + 2] = -.6; p[k * 3 + 2] = 1e4; tries = 0; } } else tries = 0;
  }
  return { p, o, r, f };
}

const BLADE = WIND + `
 attribute vec3 iP,iN;attribute vec4 iR;uniform float uT,uLen,uW,uUp,uMess,uCurl;varying float vH,vRn;
 void blade(inout vec3 pos,inout vec3 nor){float y=position.y;vH=y;vRn=iR.z;vec3 r=iR.xyw*2.-1.;vec3 d=normalize(iN+vec3(0.,uUp,0.)+r*uMess);vec3 s=normalize(cross(d,normalize(r+vec3(.01,.02,1.))));
  vec3 b=normalize(r+vec3(0.,-.6,0.));float L=uLen*(.45+.75*iR.z);vec3 W3=windAt(iP,iN,iR.z);
  pos=iP+lean(d*y*L+b*y*y*L*uCurl*.6,iN,W3,y,L)+s*position.x*uW*(1.-y*y*.92);d=normalize(d+W3*1.5*y);nor=normalize(mix(iN,cross(s,d)*(dot(cross(s,d),iN)<0.?-1.:1.),.35));}`;
function bladeGeo(n, S, q = 3) { const g = new THREE.InstancedBufferGeometry(), v = [], id = []; for (let i = 0; i <= q; i++) { const y = i / q; if (i < q) v.push(-.5, y, 0, .5, y, 0); else v.push(0, 1, 0); } for (let i = 0; i < q; i++) { const a = i * 2; if (i < q - 1) id.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else id.push(a, a + 1, a + 2); } g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 2 ? 1 : 0), 3)); g.setIndex(id); g.instanceCount = n; g.setAttribute('iP', new THREE.InstancedBufferAttribute(S.p, 3)); g.setAttribute('iN', new THREE.InstancedBufferAttribute(S.o, 3)); g.setAttribute('iR', new THREE.InstancedBufferAttribute(S.r, 4)); return g; }
function bladeMesh(n, S, u, q) {
  const hook = (s, col) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + BLADE).replace('#include <beginnormal_vertex>', col ? 'vec3 bP,bN;blade(bP,bN);vec3 objectNormal=bN;' : '#include <beginnormal_vertex>').replace('#include <begin_vertex>', col ? 'vec3 transformed=bP;' : 'vec3 bP,bN;blade(bP,bN);vec3 transformed=bP;'); if (col) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH,vRn;uniform vec3 uG1,uG2;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(uG1*.35,mix(uG1,uG2,smoothstep(.1,1.,vH)),smoothstep(0.,.55,vH))*(.65+.7*vRn);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .62 }); m.onBeforeCompile = s => hook(s, true); m.customProgramCacheKey = () => 'blade';
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = s => hook(s, false); d.customProgramCacheKey = () => 'bladeD';
  const o = new THREE.Mesh(bladeGeo(n, S, q), m); o.customDepthMaterial = d; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o;
}
function flowerGeo(petals, cup, wide) {
  const v = [], c = [], id = [], add = (x, y, z, k) => { v.push(x, y, z); c.push(k, k, k); return v.length / 3 - 1; };
  for (let p = 0; p < petals; p++) { const a = p / petals * 6.283, ca = Math.cos(a), sa = Math.sin(a), rows = [[0, .05, 0], [.38, wide * .8, cup * .25], [.78, wide, cup * .75], [1, wide * .45, cup * 1.05]]; const base = v.length / 3; for (const [r, w, z] of rows) for (const s of [-1, 0, 1]) { const x = r - Math.abs(s) * .06, y = s * w, zz = z + Math.abs(s) * .12 * r; add(x * ca - y * sa, x * sa + y * ca, zz, .55 + .5 * r); } for (let r = 0; r < 3; r++) for (let s = 0; s < 2; s++) { const i = base + r * 3 + s; id.push(i, i + 3, i + 1, i + 1, i + 3, i + 4); } }
  const k = v.length / 3; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; add(Math.cos(a) * .16, Math.sin(a) * .16, .1, .18); } const t = add(0, 0, .24, .3); for (let i = 0; i < 6; i++) id.push(k + i, k + (i + 1) % 6, t);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
const GEO = {}, TEX = '#include <common>\nuniform highp sampler2DArray uScan;uniform float uPl;\n#define TXA(u,l) texture(uScan,vec3(u,l))\n' + PLANT_GLSL;
/* Thin leaves and petals let some light through: bright when the lamp is behind them. */
const THRU = k => `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 {vec3 Ld=directionalLights[0].direction;float tb=saturate(dot(-normal,Ld))*.2+pow(saturate(dot(-geometryViewDir,Ld)),3.)*.8;reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*tb*${k};}
#endif`;
const cellOf = r => Math.floor((r * 7.31) % 1 * 8);
/** Grass whose colour, veins and dry tips come from photographed blades. */
function realBlades(n, S, u) {
  const o = bladeMesh(n, S, u, 5), m = o.material, base = m.onBeforeCompile; m.roughness = .5; o.userData.leaf = 4; Object.assign(u, { uScan: scanU, uPl: plantU });
  m.onBeforeCompile = s => { base(s);
    s.vertexShader = s.vertexShader.replace('varying float vH,vRn;', 'varying float vH,vRn;varying vec2 vLeaf;').replace('1.-y*y*.92)', '1.-y*y*y*.95)').replace(/\}$/, m => m).replace('vH=y;vRn=iR.z;', 'vH=y;vRn=iR.z;vLeaf=vec2((floor(fract(iR.w*7.31)*8.)+.5+position.x*.94)/16.,y*.97+.01);').replace(',.35));}', ',.35)+s*position.x*1.1);}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', TEX + '\nvarying vec2 vLeaf;').replace('*(.65+.7*vRn);', '*(.65+.7*vRn);if(uPl>.5)diffuseColor.rgb=min(bladeCol(vLeaf,diffuseColor.rgb),vec3(.8));').replace('#include <lights_fragment_end>', THRU('vec3(.95,1.1,.45)*smoothstep(.1,.9,vH)')); };
  m.customProgramCacheKey = () => 'bladeR'; return o;
}
/** One photographed daisy cut along its own outline: a domed eye and petals that bend and ripple. */
function daisyGeo(f, A, rings) {
  const R = PETALS[f], N = R.length, v = [], uv = [], c = [], id = [], cx = .5 + (f % 2 + .5) * .25, cy = (Math.floor(f / 2) + .5) * .25, put = (r, a, z) => { const x = Math.cos(a) * r, y = Math.sin(a) * r; v.push(x, y, z); uv.push(cx + x * .117, cy + y * .117); c.push(1, 1, 1); };
  put(0, 0, .17); const rows = [.2, .35, ...rings];
  for (let i = 0; i < A; i++) { const a = i / A * 6.283185, R0 = R[Math.round(i / A * N) % N], L = Math.max(.4, R0), wave = Math.sin(a * 5 + f * 2) * .07 + Math.sin(a * 11 + f) * .05; rows.forEach((q, k) => { if (k < 2) return put(q, a, k ? .03 : .14); const r = .36 + (L - .36) * q, h = (r - .36) / .64; put(r, a, .04 + h * .16 + h * h * (wave - .08) - (1 - Math.min(1, R0)) * .04); }); }
  const w = rows.length, at = (i, k) => 1 + (i % A) * w + k;
  for (let i = 0; i < A; i++) { id.push(0, at(i, 0), at(i + 1, 0)); for (let k = 0; k < w - 1; k++) id.push(at(i, k), at(i, k + 1), at(i + 1, k), at(i + 1, k), at(i, k + 1), at(i + 1, k + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}
function petalMat() {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: .55, vertexColors: true });
  m.onBeforeCompile = s => { s.uniforms.uScan = scanU; s.uniforms.uPl = plantU; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', TEX + '\nvarying vec2 vLeaf;').replace('#include <color_fragment>', 'diffuseColor.rgb=uPl>.5?petalCol(vLeaf,vColor.rgb):vColor.rgb;').replace('#include <lights_fragment_end>', THRU('.6')); };
  m.customProgramCacheKey = () => 'petalR'; return m;
}
function instanced(geo, mat, n, S, fn) {
  const o = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), N = new THREE.Vector3(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color();
  for (let i = 0; i < n; i++) { const r = S.r.subarray(i * 4, i * 4 + 4); P.fromArray(S.p, i * 3); N.fromArray(S.o, i * 3); const s = fn(P, N, r, C); q.setFromUnitVectors(Z, N.normalize()); q2.setFromAxisAngle(Z, r[3] * 6.283); q.multiply(q2); Sc.setScalar(s); o.setMatrixAt(i, M.compose(P, q, Sc)); o.setColorAt(i, C); }
  o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o;
}

/** Surface growth. p = layer.grow */
export function makeGrow(G, p, seed, keep, grown) {
  const g = new THREE.Group(); if (p.kind === 'none') return g; const U = g.userData.u = { uT: { value: 0 }, uLen: { value: 0 }, uW: { value: 0 }, uUp: { value: 0 }, uMess: { value: 0 }, uSway: { value: 1 }, ...windU, uCurl: { value: 0 }, uG1: { value: new THREE.Color() }, uG2: { value: new THREE.Color() } };
  if (p.kind === 'fur' && p.soft) { const n = Math.round(p.count * 2500); G.computeBoundingBox(); g.add(g.userData.fur = makeFur(n, sampleSurface(G, n, seed + 1, false, keep), U, G.boundingBox.clone(), seed, grown)); }
  else if (p.kind === 'grass' || p.kind === 'fur') { const n = Math.round(p.count * 1000 * (p.kind === 'fur' ? 1.6 : 1)); const real = p.real && p.kind === 'grass'; if (real) usePlants(); g.add((real ? realBlades : bladeMesh)(n, sampleSurface(G, n, seed + 1, false, keep), U)); }
  const std = o => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: .5, sheen: .6, vertexColors: true, ...o });
  if (p.kind === 'grass' && p.flowers > 0 && p.real) {
    const a = new THREE.Color(p.f1), b = new THREE.Color(p.f2), M = petalMat();
    for (let i = 0; i < 6; i++) { const big = i < 3, n = Math.max(1, Math.round(p.flowers * (big ? .37 : .5))), o = instanced(GEO['daisy' + i] ||= big ? daisyGeo(i, 90, [.35, .72, 1]) : daisyGeo(i, 60, [.55, 1]), M, n, sampleSurface(G, n, seed + 31 + i, true, keep), (P, N, r, C) => { const fl = r[0] < p.drift * .3; P.addScaledVector(N, p.len * (fl ? 1.5 + r[1] * 5 : .6 + r[1] * .45)); N.x += (r[1] - .5) * 1.2; N.y += (r[2] - .3) * 1.1; N.z += .4; C.copy(big ? a : b); C.offsetHSL((r[2] - .5) * .03, 0, 0).multiplyScalar(.86 + r[1] * .14); return p.fsize * (big ? 1 : .62) * (.7 + r[2] * .55); }); o.userData.leaf = 5; g.add(o); }
  } else if (p.kind === 'grass' && p.flowers > 0) {
    const a = new THREE.Color(p.f1), b = new THREE.Color(p.f2), n1 = Math.round(p.flowers * 1.1), n2 = Math.round(p.flowers * 2.2);
    g.add(instanced(GEO.poppy ||= flowerGeo(6, .75, .5), std(), n1, sampleSurface(G, n1, seed + 5, true, keep), (P, N, r, C) => { const fl = r[0] < p.drift * .45; P.addScaledVector(N, p.len * (fl ? 1.5 + r[1] * 5 : .55 + r[1] * .4)); N.x += (r[1] - .5) * 1.1; N.y += (r[2] - .3) * 1.1; N.z += .35; C.copy(a).offsetHSL((r[2] - .5) * .04, 0, (r[1] - .5) * .14); return p.fsize * (.55 + r[2] * .7); }));
    g.add(instanced(GEO.small ||= flowerGeo(4, .25, .34), std(), n2, sampleSurface(G, n2, seed + 9, true, keep), (P, N, r, C) => { P.addScaledVector(N, p.len * (.6 + r[1] * .5)); N.x += (r[1] - .5); N.y += (r[2] - .4); N.z += .4; C.copy(b).offsetHSL(0, 0, (r[1] - .5) * .1); return p.fsize * .42 * (.7 + r[2] * .6); }));
  }
  if (p.kind === 'grass') g.children.forEach(o => { if (!o.isInstancedMesh) return; if (!o.material.userData.blow) { o.material.userData.blow = 1; blowHeads(o.material, U, o.material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? 'headW' : 'petalW'); } o.customDepthMaterial = blowHeads(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), U, 'headD'); });
  if (p.kind === 'crystal') { const n = Math.round(p.count * 40), c = new THREE.Color(p.g1), d = new THREE.Color(p.g2); g.add(instanced(GEO.cry ||= (() => { const q = new THREE.CylinderGeometry(.02, .34, 1.6, 6).toNonIndexed(); q.rotateX(Math.PI / 2); q.translate(0, 0, .6); q.computeVertexNormals(); return q; })(), std({ vertexColors: false, roughness: .08, metalness: .15, clearcoat: 1, flatShading: true }), n, sampleSurface(G, n, seed + 3, false, keep), (P, N, r, C) => { N.x += (r[0] - .5) * p.mess; N.y += (r[1] - .5) * p.mess; C.copy(c).lerp(d, r[2]); return p.len * (.25 + r[2] * r[2] * .9); })); }
  if (p.kind === 'balls') { const n = Math.round(p.count * 60), c = new THREE.Color(p.g1), d = new THREE.Color(p.g2); g.add(instanced(GEO.ball ||= new THREE.IcosahedronGeometry(1, 3), std({ vertexColors: false, roughness: .22, clearcoat: 1 }), n, sampleSurface(G, n, seed + 4, false, keep), (P, N, r, C) => { const s = p.len * (.12 + r[2] * .28); P.addScaledVector(N, s * .5); C.copy(c).lerp(d, r[1] > .5 ? 1 : 0); return s; })); }
  syncGrow(g, p); return g;
}
export function syncGrow(g, p) { const u = g.userData.u; if (!u) return; if (g.userData.fur) return syncFur(g.userData.fur, u, p); const fur = p.kind === 'fur'; u.uLen.value = p.len; u.uW.value = p.width * (fur ? .5 : 1); u.uUp.value = fur ? -.15 : p.up; u.uMess.value = p.mess; u.uSway.value = p.sway; u.uCurl.value = p.curl; u.uG1.value.set(p.g1); u.uG2.value.set(p.g2); }

/* Silk smoke: thin sheets that start on the letters, drift and fold. Where a sheet turns edge-on its lines crowd together,
   so brightness is simply how tightly the sheet's own coordinates are packed on screen. */
function wispGeo() {
  const g = new THREE.InstancedBufferGeometry(), a = [], id = [], N = 220, M = 44;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) a.push(i / N, j / M, 0);
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const k = i * (M + 1) + j; id.push(k, k + M + 1, k + 1, k + 1, k + M + 1, k + M + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setIndex(id); return g;
}
const wispMat = () => new THREE.ShaderMaterial({ ...PM, uniforms: { t: { value: 0 }, size: { value: 1 }, power: { value: 1 }, speed: { value: 1 }, scale: { value: 1 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() } },
  vertexShader: `attribute vec3 aP;attribute vec4 aR;uniform float t,size,speed,scale;varying vec2 vS,vP2;varying float vA;
   void main(){float s=position.x,v=position.y-.5,T=t*speed*.35,h=aR.x*6.283;float len=size*(.7+.9*aR.y);
    float up=aR.z<.62?1.:-1.;vec2 d=normalize(vec2(sin(h)*.8,up)),n=vec2(-d.y,d.x);float g=smoothstep(0.,.55,s);
    vec2 p=d*s*len+n*v*len*(.03+.34*g*(.4+aR.w));vec2 q=p*scale*2.2/max(size,.2)+aR.xy*17.+aR.zw*9.;float W=size*.3*g;
    p+=W*vec2(sin(q.y*1.9+h+T),cos(q.x*1.6+h*2.-T*.8));q+=1.3*vec2(sin(q.y*1.3-T*.7+v*2.2),cos(q.x*1.5+T*.6+v*1.7));
    p+=W*.55*vec2(sin(q.y*2.7+T*.9+h*3.),cos(q.x*2.9-T+h));q+=.8*vec2(sin(q.y*2.1+T),cos(q.x*2.3-T*.5));
    p+=W*.24*vec2(sin(q.y*4.3-T*1.3),cos(q.x*4.7+T*1.1+h));
    float z=.25*size*g*sin(q.x*.9+h*5.);vS=vec2(s*len,v*len*.4);vP2=p;vA=smoothstep(0.,.1,s)*pow(1.-s,1.3)*smoothstep(.5,.3,abs(v));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(aP+vec3(p,z+.02),1.);}`,
  fragmentShader: `varying vec2 vS,vP2;varying float vA;uniform vec3 c1,c2;uniform float power;
   void main(){vec2 a=dFdx(vS),b=dFdy(vS),c=dFdx(vP2),d=dFdy(vP2);float k=abs(a.x*b.y-a.y*b.x)/max(abs(c.x*d.y-c.y*d.x),1e-9);
    float th=.88+.12*sin(vS.y*420.+vS.x*9.);k=min(k,14.)*th;float I=vA*(k*.05+.012)*power;gl_FragColor=vec4(mix(c2,c1,min(1.,k*.16))*I,min(.6,I*.35));}` });

export const FX_KEYS = ['fire', 'plasma', 'streak', 'mist', 'cold', 'wisp', 'part'];
const SHEETS = { fire: [0, -1, 1], plasma: [1, 0, -1], streak: [0], mist: [1, 0, -1], cold: [-3, -1.6, 0, 1, 2.1] }; let plans = 0;
export class LayerFx {
  constructor() { this.g = new THREE.Group(); this.m = {}; }
  sync(v, field, G, depth, seed, S) {
    for (const k of ['fire', 'plasma', 'streak', 'mist', 'cold']) {
      const p = v[k]; if (!p.on) { if (this.m[k]) this.m[k].visible = false; continue; }
      let o = this.m[k]; if (!o) { o = this.m[k] = new THREE.Mesh(planes(SHEETS[k]), new THREE.ShaderMaterial({ ...PM, vertexShader: PVS, fragmentShader: HEAD + FRAG[k].replace(/}\s*$/, 'gl_FragColor*=1.-smoothstep(0.,1.,vE.x);if(bent>.5)gl_FragColor*=smoothstep(.04,.38,abs(dot(normalize(cross(dFdx(vV),dFdy(vV))),normalize(vV))));}'), uniforms: { bent: { value: 0 }, F: { value: null }, t: { value: 0 }, seed0: { value: 0 }, size: { value: 1 }, power: { value: 1 }, speed: { value: 1 }, scale: { value: 1 }, dz: { value: 0 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() }, R: { value: new THREE.Vector4() } } })); o.frustumCulled = false; o.renderOrder = 5; this.g.add(o); }
      o.visible = true; const u = o.material.uniforms; u.F.value = field.tex; u.R.value.set(field.cx, field.cy, field.w, field.h); u.seed0.value = seed; u.size.value = p.size; u.power.value = p.power; u.speed.value = p.speed; u.scale.value = p.scale; u.dz.value = depth + (k === 'streak' ? 0 : .06); { const key = S ? [S.id ||= ++plans, u.dz.value, ...u.R.value].join() : ''; if ((o.userData.key || '') !== key) { o.userData.key = key; o.geometry.dispose(); o.geometry = S ? bentPlanes(S.put.length > 16 ? SHEETS[k].filter(l => l === 0 || l === 1) : SHEETS[k], S, u.R.value, u.dz.value) : planes(SHEETS[k]); u.bent.value = S ? 1 : 0; } } u.c1.value.set(p.c1); u.c2.value.set(p.c2); if (k === 'streak') u.c3.value.setRGB(p.dir === 'up' ? 3 : 0, 0, 0); else u.c3.value.set(p.c3 || p.c2);
    }
    const s = v.wisp; let q = this.m.wisp;
    if (!s.on) { if (q) q.visible = false; } else {
      const n = Math.round(s.count), key = G.uuid + n;
      if (!q) { q = this.m.wisp = new THREE.Mesh(wispGeo(), wispMat()); q.frustumCulled = false; q.renderOrder = 5; this.g.add(q); }
      if (this.wk !== key) { this.wk = key; const S = sampleSurface(G, n, seed + 57, true); const g = q.geometry; g.setAttribute('aP', new THREE.InstancedBufferAttribute(S.p, 3)); g.setAttribute('aR', new THREE.InstancedBufferAttribute(S.r, 4)); g.instanceCount = n; }
      q.visible = true; const u = q.material.uniforms; u.size.value = s.size; u.power.value = s.power; u.speed.value = s.speed; u.scale.value = s.scale; u.c1.value.set(s.c1); u.c2.value.set(s.c2);
    }
    const p = v.part; let o = this.m.part;
    if (!p.on) { if (o) o.visible = false; return; }
    const n = Math.round(p.count), key = G.uuid + n;
    if (!o || this.pk !== key) { this.pk = key; const S = sampleSurface(G, n, seed + 21, true), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(S.p, 3)); g.setAttribute('aN', new THREE.BufferAttribute(S.o, 3)); g.setAttribute('aR', new THREE.BufferAttribute(S.r, 4)); if (o) { o.geometry.dispose(); o.geometry = g; } else { o = this.m.part = new THREE.Points(g, pointsMat()); o.frustumCulled = false; o.renderOrder = 6; this.g.add(o); } }
    o.visible = true; const u = o.material.uniforms; u.size.value = p.size; u.power.value = p.power; u.speed.value = p.speed; u.spread.value = p.scale; u.mode.value = +p.mode; u.c1.value.set(p.c1); u.c2.value.set(p.c2);
  }
  tick(t, H) { for (const k in this.m) { const u = this.m[k].material.uniforms; u.t.value = t; if (u.H) u.H.value = H; } }
  dispose() { for (const k in this.m) { this.m[k].geometry.dispose(); this.m[k].material.dispose(); } }
}
