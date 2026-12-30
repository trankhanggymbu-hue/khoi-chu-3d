// Liquids that run down the letters: a poured coat, drops that creep and leave a film, strands that stretch, pinch off and fall.
// A small simulation moves the drops. The GPU melts them into one thickness map, and two sheets are pushed apart by it,
// so the liquid is a real solid from any angle. Normals come from the map for every pixel, so close-ups stay smooth.
import * as THREE from 'three';
import { signed, fbm2, rng } from './shape.js';
import { fsq, VS } from './env.js';
import { WET, BEADV, Fling, bakeBend, spread } from './wet.js';
import { pieces } from './warp.js';

// skin: how a coat lies: [thickness of the drained film, of the ridge at its front, how strongly it tints what is under it, width of a tongue]
// r: drop radius, v: speed, len: strand length (all in letter heights); life: how fast a film dries; rate: drops per second
export const LIQUIDS = {
  blood: { name: 'Máu', color: '#74040a', r: .046, v: .42, len: [.35, 1.5], life: .03, rate: 9, flat: .15, thick: .42, rough: .07, metal: 0, look: [1.7, 1, .2], skin: [.17, .6, 1.5, 1] },
  slime: { name: 'Slime', color: '#62b512', r: .072, v: .2, len: [.5, 1.7], life: .02, rate: 4.5, flat: .4, thick: .75, rough: .1, metal: 0, look: [4, .55, .55], skin: [.5, .95, .6, 1.15] },
  gold: { name: 'Vàng', color: '#ffc766', r: .064, v: .27, len: [.35, 1.4], life: .02, rate: 6, flat: .4, thick: .7, rough: .11, metal: 1, look: [40, 0, 0], skin: [.42, .95, 0, 1.1] },
  gel: { name: 'Gel', color: '#2fd48c', r: .062, v: .2, len: [.4, 1.5], life: .02, rate: 4, flat: .38, thick: .7, rough: .05, metal: 0, clear: 1, look: [1.1, .2, .3], skin: [.4, .85, 0, 1.1] },
  // pulls itself together and hardly wets anything: thick round-edged sheets, beads, and a mirror with slow waves in it
  chrome: { name: 'Chrome', color: '#eef0f3', r: .06, v: .36, len: [.35, 1.45], life: .012, rate: 6, flat: .5, thick: .8, rough: .025, metal: 1, look: [40, 0, 0], skin: [.95, 1.1, 0, 1.2], merc: 1 },
  // rain: falls from sky letter heights above, see rain.js
  rain: { name: 'Máu rơi', color: '#a80810', r: .041, v: .2, len: [.3, .8], life: 0, rate: 1, flat: .3, thick: .4, rough: .07, metal: 0, look: [3.4, 0, 0], film: 1, sky: 1, map: 2300, grid: 700 },
  dew: { r: .017, v: 0, len: [0, 0], life: 0, rate: 0, flat: .6, thick: .5, rough: .03, metal: 0, look: [.18, 0, 0] },
};
const MAXI = 9000, PM = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const half = a => { const o = new Uint16Array(a.length), f = THREE.DataUtils.toHalfFloat; for (let i = 0; i < a.length; i++) o[i] = f(a[i]); return o; };
const mapTex = (a, w, h, b) => { if (b) { const o = new Float32Array(a.length * 2); for (let i = 0; i < a.length; i++) { o[i * 2] = a[i]; o[i * 2 + 1] = b[i]; } a = o; } const t = new THREE.DataTexture(half(a), w, h, b ? THREE.RGFormat : THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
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

const HEAD = `uniform sampler2D tQ,tZ,tC;uniform vec4 R;uniform vec2 px;uniform float r0,uFrost,uClear;uniform vec3 uLook,uTint;uniform float uHeat,uFilm,uSoak,uMerc;varying vec2 vU;varying float vSd;varying vec3 vNo,vPo,vTy;
#ifdef WARPED
varying vec3 vNw,vTx;
#endif
`;
const VSHEET = (shell, depth) => s => s.replace('#include <common>', '#include <common>\n' + HEAD + (shell === 'bead' ? BEADV : shell ? '' : WET + 'uniform sampler2D tD;')).replace('#include <begin_vertex>', shell === 'bead' ? `vec3 transformed;vU=vec2(0.);link(position.xy,transformed,vNo,vSd);vSd/=r0;vPo=transformed;` : shell
  ? `vNo=normal;vec3 P0=position+uOff;vec2 xy=P0.xy-normal.xy*r0*.35;vU=(xy-R.xy)/R.zw;float back=max(0.,texture2D(tZ,vU).r-P0.z);{float zz=P0.z/r0,xx=P0.x/r0;vU.y+=uSoak<0.?(sin(P0.z*47.+P0.x*6.)*.6+sin(P0.z*23.+P0.x*11.+2.)*.8)*r0*min(1.,back/r0*.5)/R.w:(sin(zz*.83+xx*.31)*.9+sin(zz*1.9+xx*.17+2.)*.55+sin(zz*3.7+xx*.4)*.2)*(1.-.55*uMerc)*r0*min(1.,back/r0*.4)/R.w;}float q=max(0.,texture2D(tC,vU).r);vec3 transformed=P0+normal*(sqrt(q)*r0+.0012);vPo=P0;vSd=0.;\n#ifdef WARPED\nvU=(aFp.xy-R.xy)/R.zw;q=max(0.,texture2D(tC,vU).r);transformed=position+normal*(sqrt(q)*r0+.0012);vNo=aFn;vNw=normal;vTx=aTx;vTy=aTy;vPo=aFp;\n#endif\n`
  : `vU=position.xy;vSd=position.z;float q=max(0.,texture2D(tQ,vU).r);vec3 transformed=vec3(R.xy+vU*R.zw,texture2D(tZ,vU).r+position.z*(sqrt(q)*r0+.0015));vPo=transformed;vNo=vec3(0.,0.,0.);
   if(uWet.x>0.&&q+texture2D(tQ,vU).r>-.9){float hd=texture2D(tD,vU).r;if(hd>0.){vec2 e=1./vec2(textureSize(tD,0));vec3 C0=vec3(transformed.xy,transformed.z-position.z*(sqrt(q)*r0+.0015)),b0=bend(C0,hd),b1=bend(C0+vec3(e.x*R.z,0.,0.),texture2D(tD,vU+vec2(e.x,0.)).r)-b0,b2=bend(C0+vec3(0.,e.y*R.w,0.),texture2D(tD,vU+vec2(0.,e.y)).r)-b0;
    vNo=b1/(e.x*R.z);vTy=b2/(e.y*R.w);transformed=b0+normalize(cross(vNo,vTy))*position.z*(sqrt(q)*r0+.0015);}}
#ifdef WARPED
   {vec3 b0=aBs+uDn*aDh.x;vNo=aTx+uDn*aDh.y;vTy=aTy+uDn*aDh.z;if(uWet.x>0.&&aDh.x>0.&&q+texture2D(tQ,vU).r>-.9){float s=r0*.4;vec3 b=bend(b0,aDh.x);vNo=(bend(b0+vNo*s,aDh.x+aDh.y*s)-b)/s;vTy=(bend(b0+vTy*s,aDh.x+aDh.z*s)-b)/s;b0=b;}
    vec3 T3=cross(vNo,vTy);transformed=b0+T3/max(length(T3),1e-5)*position.z*(sqrt(q)*r0+.0015);}
#endif
`).replace('void main() {', (shell === 'bead' ? '' : shell ? 'uniform vec3 uOff;\n#ifdef WARPED\nattribute vec3 aFp,aFn,aTx,aTy;\n#endif\n' : '\n#ifdef WARPED\nattribute vec3 aBs,aTx,aTy,aDh;\n#endif\n') + 'void main() {');
const BSP = `float bs(sampler2D t,vec2 u){vec2 s=vec2(textureSize(t,0)),p=u*s-.5,i=floor(p),f=p-i;vec2 a=(1.-f)*(1.-f)*(1.-f)/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,c=1.-a-b-d,g0=a+b,g1=c+d,h0=(i-.5+b/g0)/s,h1=(i+1.5+d/g1)/s;
 return g0.y*(g0.x*texture2D(t,vec2(h0.x,h0.y)).r+g1.x*texture2D(t,vec2(h1.x,h0.y)).r)+g1.y*(g0.x*texture2D(t,vec2(h0.x,h1.y)).r+g1.x*texture2D(t,vec2(h1.x,h1.y)).r);}
 vec3 bg(sampler2D t,vec2 u,float k){vec2 e=k/vec2(textureSize(t,0));return vec3(bs(t,u),(bs(t,u+vec2(e.x,0.))-bs(t,u-vec2(e.x,0.)))/(2.*e.x*R.z),(bs(t,u+vec2(0.,e.y))-bs(t,u-vec2(0.,e.y)))/(2.*e.y*R.w));}
 float hh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float hn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}
 // slow waves over a mirror: the slope of a smooth field, no drawn pattern
 vec3 hs(vec3 x){vec3 i=floor(x),f=fract(x),u=f*f*(3.-2.*f),d=6.*f*(1.-f);float a=hh(i),b=hh(i+vec3(1,0,0)),c=hh(i+vec3(0,1,0)),e=hh(i+vec3(1,1,0)),g=hh(i+vec3(0,0,1)),h=hh(i+vec3(1,0,1)),k=hh(i+vec3(0,1,1)),l=hh(i+vec3(1,1,1));
  return d*vec3(mix(mix(b-a,e-c,u.y),mix(h-g,l-k,u.y),u.z),mix(mix(c-a,e-b,u.x),mix(k-g,l-h,u.x),u.z),mix(mix(g-a,h-b,u.x),mix(k-c,l-e,u.x),u.y));}
 vec3 swell(vec3 p){return hs(p)+.9*hs(p*2.1+5.);}
 // a drained film is never even: it hangs in fine streaks on something slick, and settles into the pits of something rough
 float lie(float h){if(uSoak<0.)return h;vec3 p=vPo/r0;if(vSd==0.){float up=smoothstep(.2,.8,vNo.y);h*=.55+.8*hn(p*vec3(.55,.2,.75)+7.)+.25*hn(p*vec3(1.7,.6,1.9));h=mix(h,max(h,.34+.42*hn(p*.45+2.)),up*smoothstep(.03,.2,h));}float th=1.-smoothstep(.2,.5,h);if(th<=0.)return h;float a=hn(p*vec3(2.3,.16,2.3)+3.)*.62+hn(p*vec3(6.1,.42,6.1))*.38,b=hn(p*3.1)*.5+hn(p*8.7)*.32+hn(p*23.)*.18;return h*mix(1.,mix(.3+1.35*a*a*1.5,.25+1.5*b,uSoak),th);}`;
function liquidMat(U, shell) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...PM, forceSinglePass: true });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = VSHEET(shell)(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#ifndef FLAT_SHADED\n#endif\nuniform mat3 normalMatrix;' + HEAD + BSP)
      .replace('#include <color_fragment>', shell === 'bead' ? `if(vSd<=0.)discard;vec3 Q=vec3(.5,0.,0.);float fz=0.;` : shell ? `if(uFrost<=0.&&vNo.z>(uSoak<0.?.6:.8))discard;vec3 Q=bg(tC,vU,1.);float fz=uFrost;if(fz<=0.&&Q.x<=0.)discard;` : `if(texture2D(tQ,vU).r<-.15)discard;vec3 Q=bg(tQ,vU,1.);if(Q.x<=0.)discard;float fz=0.;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nfloat lean=uSoak<0.?0.:1.-smoothstep(.1,.5,sqrt(max(Q.x,0.)));roughnessFactor=mix(roughnessFactor,.6,lean*max(0.,uSoak));`)
      .replace('#include <normal_fragment_begin>', `float faceDirection=1.;float hq=lie(sqrt(max(Q.x,1e-4)));vec3 nl;` + (shell === 'bead' ? `nl=vNo;hq=clamp(abs(normalize(normalMatrix*vNo).z)*vSd*1.5,.05,1.2);` : shell ? `vec3 N0=normalize(vNo);vec3 G3=vec3(Q.yz,0.);\n#ifdef WARPED\nN0=normalize(vNw);G3=Q.y*vTx+Q.z*vTy;\n#endif\nG3-=N0*dot(G3,N0);nl=fz>0.?N0:N0*hq-r0*.5*G3;` : `vec3 zg=bg(tZ,vU,1.5);zg.yz=clamp(zg.yz,-3.,3.);nl=vSd>0.?vec3(-(r0*.5*Q.yz+hq*zg.yz),hq):vec3(hq*zg.yz-r0*.5*Q.yz,-hq);if(dot(vNo,vNo)>0.){vec3 T3=normalize(cross(vNo,vTy));nl=cross(vTy,T3)*nl.x+cross(T3,vNo)*nl.y+cross(vNo,vTy)*nl.z;}`) + `
       nl=normalize(nl);if(uMerc>.5){vec3 g=swell(vPo/r0*vec3(.34,.2,.34));nl=normalize(nl-(g-nl*dot(g,nl))*.26*smoothstep(.25,.7,hq));}
       vec3 normal=normalize(normalMatrix*nl);vec3 nonPerturbedNormal=normal;float edgeA=smoothstep(0.,max(fwidth(Q.x)*1.3,.015),Q.x),bodyA=1.-exp(-hq*uLook.x*1.6);diffuseColor.rgb*=mix(1.,uSoak<0.||uLook.z>.4?mix(1.7,.62,clamp(hq,0.,1.)):mix(1.1,.3,clamp(hq*1.1,0.,1.))*(1.-.45*max(0.,uSoak)),uLook.y);if(uFilm>.5){vec3 ab=(1.-diffuseColor.rgb)*(1.-diffuseColor.rgb);diffuseColor.rgb*=mix(.62,.8,smoothstep(.5,1.,hq))*exp(-min(hq,.62)*(vec3(1.5,2.6,2.4)+ab*.6));} // the same film as the stains in material.js: bright where thin, nearly black where it pools

       if(fz>0.){float fr=hn(vPo*9.)*.5+hn(vPo*38.)*.3+hn(vPo*160.)*.2;edgeA=1.;bodyA=fz*smoothstep(.2,.75,fr)*.5;}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 for(int i=0;i<NUM_DIR_LIGHTS;i++){float wr=saturate(dot(normal,directionalLights[i].direction)*.5+.5);reflectedLight.directDiffuse+=directionalLights[i].color*diffuseColor.rgb*wr*wr*uLook.z*.16;}
#endif
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*uLook.z*.1;totalEmissiveRadiance+=vec3(1.,.2,.02)*uHeat*(.03+.8*smoothstep(.5,1.4,hq));if(uSoak>=0.)reflectedLight.indirectSpecular*=smoothstep(0.,.07,Q.x);if(uFilm>.5||uSoak>=0.&&metalnessFactor<.5){float gz=mix(.12,1.,smoothstep(.1,.8,saturate(dot(normal,geometryViewDir))));reflectedLight.directSpecular*=gz;reflectedLight.indirectSpecular*=gz;}`)
      .replace('#include <opaque_fragment>', `if(uClear>.5){vec3 K=diffuseColor.rgb;float nv=saturate(dot(normal,geometryViewDir)),rm=1.-nv,ln=smoothstep(.5,.85,rm)*(1.-smoothstep(.9,1.,rm)*.45),low=smoothstep(.15,-.8,normal.y),th=clamp(hq,0.,1.2);vec3 b=pow(max(K,vec3(.003)),vec3(.8+.55*th))*(.42+.9*low)+K*ln*1.5+mix(K,vec3(1.),.4)*low*low*.35;gl_FragColor=vec4((b*(.34+.5*ln+.2*low)+totalSpecular*1.25)*edgeA,clamp(.3+.24*th+.45*ln+.12*low+dot(totalSpecular,vec3(.2)),0.,.95)*edgeA);}else if(uFrost>=0.&&uLook.x<.5&&fz<=0.){float up=normal.y,rim=1.-saturate(dot(normal,geometryViewDir));float lens=smoothstep(-.1,-.75,up)*.34+rim*rim*.10;gl_FragColor=vec4((vec3(lens)*diffuseColor.rgb+totalSpecular*1.2)*edgeA,(.10+.42*smoothstep(-.2,.8,up)*rim+.18*rim)*edgeA);}else{float al=edgeA*bodyA;if(uSoak>0.)totalSpecular*=1.-lean*uSoak*.9;gl_FragColor=vec4(totalDiffuse*al+(totalSpecular*(fz>0.?.25*fz:1.)+totalEmissiveRadiance)*edgeA,clamp(max(al,edgeA*(fz>0.?0.:min(.9,dot(totalSpecular,vec3(.25))))),0.,1.));}`);
  };
  m.customProgramCacheKey = () => 'flow5' + shell; return m;
}
/** What a film lets through: whatever is already drawn behind it, stained by its thickness. Rough stuff drinks some, so it is dark a little past the rim too. */
function tintMat(U, shell) {
  const m = new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = VSHEET(shell)(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD + BSP).replace('#include <opaque_fragment>', `if(${shell ? 'vNo.z>.6' : 'vSd<0.'})discard;float q=bs(${shell ? 'tC' : 'tQ'},vU),so=uSoak>0.?texture2D(tC,vU).g*uSoak:0.;if(q<=0.&&so<=.004)discard;
      float h=lie(sqrt(max(q,0.)))*smoothstep(0.,max(fwidth(q)*1.3,.015),q);if(so>0.){vec3 p=vPo/r0;so*=.55+.9*(hn(p*1.7)*.6+hn(p*6.)*.4);}
      gl_FragColor=vec4(exp(-uTint*(h+so*.16)),1.);`).replace('#include <colorspace_fragment>', '');
  };
  m.customProgramCacheKey = () => 'flowT' + shell; return m;
}
/** Threads flung off a liquid, in the very same liquid. */
export const flinger = U => new Fling(U, liquidMat(U, 'bead'), shadowMat(U, 'bead'));
function shadowMat(U, bead) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = VSHEET(bead)(s.vertexShader); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <map_fragment>', bead ? '' : 'if(texture2D(tQ,vU).r<=.02)discard;'); }; m.customProgramCacheKey = () => 'flowD' + (bead || ''); return m; }
/** Two sheets of the same grid, back one first. */
function sheets(nx, ny) {
  const v = new Float32Array((nx + 1) * (ny + 1) * 6), id = new Uint32Array(nx * ny * 12); let k = 0, n = 0;
  for (const s of [-1, 1]) for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { v[k++] = x / nx; v[k++] = y / ny; v[k++] = s; }
  for (const s of [0, 1]) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = s * (nx + 1) * (ny + 1) + y * (nx + 1) + x, j = i + nx + 1; id.set(s ? [i, i + 1, j, i + 1, j + 1, j] : [i, j, i + 1, i + 1, j, j + 1], n); n += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(v.length), 3)); g.setIndex(new THREE.BufferAttribute(id, 1)); return g;
}

export class Flow {
  constructor(r, air) {
    this.r = r; this.g = new THREE.Group(); this.g.renderOrder = 2; this.last = null;
    const U = this.U = { tQ: { value: null }, tZ: { value: null }, tC: { value: null }, R: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2() }, r0: { value: 1 }, uLook: { value: new THREE.Vector3() }, uHeat: { value: 0 }, uFilm: { value: 0 }, uTint: { value: new THREE.Vector3() }, uSoak: { value: -1 }, uMerc: { value: 0 }, uFrost: { value: 0 }, uClear: { value: 0 }, uOff: { value: new THREE.Vector3() }, tD: { value: null }, ...air };
    this.fling = flinger(U); this.g.add(this.fling.m);
    this.sheet = new THREE.Mesh(new THREE.BufferGeometry(), liquidMat(U, false)); this.shell = new THREE.Mesh(new THREE.BufferGeometry(), liquidMat(U, true)); this.sheet.customDepthMaterial = shadowMat(U); this.sheet.castShadow = true; this.sheet.receiveShadow = this.shell.receiveShadow = true;
    this.shell.renderOrder = 2; this.sheet.renderOrder = 3; for (const m of [this.sheet, this.shell]) { m.frustumCulled = false; this.g.add(m); }
    this.stains = [new THREE.Mesh(this.shell.geometry, tintMat(U, true)), new THREE.Mesh(this.sheet.geometry, tintMat(U, false))]; this.stains.forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 1.8 + i * .1; this.g.add(m); });
    const q = this.quads = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); q.setAttribute('a', this.a); q.setAttribute('b', this.b);
    const M = new THREE.Mesh(q, DROPS()); M.frustumCulled = false; this.drops3 = new THREE.Scene(); this.drops3.add(M); this.dm = M.material; this.cam = new THREE.Camera();
  }
  /** meshes: the layer's solids; key: names the shape, whatever its resolution */
  sync(p, meshes, key, lines, seed, soak = 0) {
    const S = this.S = this.lay || null; if (this.bent !== !!S) { this.bent = !!S; for (const m of [this.sheet.material, this.shell.material, this.sheet.customDepthMaterial, ...this.stains.map(m => m.material)]) { m.defines = { ...m.defines }; if (S) m.defines.WARPED = 1; else delete m.defines.WARPED; m.needsUpdate = true; } }
    const K = this.K = S && LIQUIDS[p.kind].rate ? { ...LIQUIDS[p.kind], r: LIQUIDS[p.kind].r * 1.35 } : LIQUIDS[p.kind], /* the words are small on a shape */ on = [0, 1, 2].map(i => meshes[i]?.visible ? meshes[i] : null), geo = on.map(m => m ? m.geometry.uuid + m.position.z : '').join(), kind = [p.kind, p.size, p.len].join(); this.p = p;
    const moved = this.kGeo !== geo + kind; if (moved) { this.kGeo = geo + kind; this.map(on, lines, p.size, p.len); }
    if (this.K.skin) this.soak = Math.round(soak * 50) / 50; const kc = [p.coat, seed, this.K.skin && this.soak].join(); if (moved || this.kCoat !== kc) { this.kCoat = kc; this.pour(p.coat, seed); }
    const ks = key + kind + seed + p.amount + (p.kind === 'dew' ? '' : p.visc); if (this.kSim !== ks) { this.kSim = ks; this.reset(seed); }
    { const ke = this.kGeo + this.kCoat + p.amount; if (this.kEmit !== ke) { this.kEmit = ke; this.emit(seed); } }
    for (const m of [this.sheet.material, this.shell.material, this.fling.m.material]) { m.color.set(p.color); m.metalness = K.metal; m.roughness = K.rough; } this.U.uLook.value.fromArray(K.look); this.U.uHeat.value = p.kind === 'gold' ? p.heat : 0; this.U.uFrost.value = p.kind === 'dew' ? p.frost : 0; this.U.uClear.value = K.clear || 0; this.U.uFilm.value = K.film || 0; this.dirty = true;
    { const t = K.skin?.[2] || 0, c = new THREE.Color(p.color); this.U.uSoak.value = K.skin ? K.metal ? 0 : this.soak : -1; this.U.uMerc.value = K.merc || 0; [c.r, c.g, c.b].forEach((v, i) => this.U.uTint.value.setComponent(i, -Math.log(Math.max(v, .0025)) * t)); this.stains[0].geometry = this.shell.geometry; { const G = this.sheet.geometry, S = this.stains[1]; if (S.geometry.index !== G.index) { if (S.geometry !== G) S.geometry.dispose(); S.geometry = new THREE.BufferGeometry(); for (const k in G.attributes) S.geometry.setAttribute(k, G.attributes[k]); S.geometry.setIndex(G.index); if (!this.S) S.geometry.setDrawRange(G.index.count / 2, G.index.count / 2); /* only its front */ } } this.stains[0].visible = t > 0 && this.shell.visible; this.stains[1].visible = t > 0; }
  }
  /** Where the letters are and how far forward their surface sits, seen straight on. */
  map(on, lines, size, len) {
    const B = new THREE.Box3(); on.forEach((m, i) => m && i !== 1 && B.union(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).translate(m.position))); const H = B.max.y - B.min.y, u = this.u = Math.max(.05, H / lines * .88), r0 = this.r0 = Math.max(.004, this.K.r * u * size), dew = !this.K.rate, x0 = B.min.x - r0 * 3, x1 = B.max.x + r0 * 3, y1 = B.max.y + r0 * 3 + (this.K.sky || 0) * u, y0 = B.min.y - (dew ? r0 * 3 : Math.min(4, Math.max(1, H * .6, this.K.len[1] * u * len * 1.4 + r0 * 4))), W = x1 - x0, T = y1 - y0, c = this.c = Math.max(W, T) / 640, w = this.w = Math.ceil(W / c), h = this.h = Math.ceil(T / c);
    this.box = [x0, y0, w * c, h * c]; this.U.R.value.fromArray(this.box); this.dm.uniforms.R.value.fromArray(this.box); this.dm.uniforms.r0.value = this.U.r0.value = r0;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), cam = new THREE.OrthographicCamera(x0, x0 + w * c, y0 + h * c, y0, 0, 200), r = this.r, read = list => { const s = new THREE.Scene(), a = new Float32Array(w * h * 4); for (const m of list) { const o = new THREE.Mesh(m.geometry, DEPTH); o.position.copy(m.position); o.frustumCulled = false; s.add(o); } r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(s, cam); r.readRenderTargetPixels(rt, 0, 0, w, h, a); return a; }; cam.position.z = 100;
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), L = read([on[0], on[2]].filter(Boolean)), P = on[1] ? read([on[1]]) : null; r.setRenderTarget(null); r.setClearColor(cc, ca); rt.dispose();
    const n = w * h, m = this.mask = new Uint8Array(n), z = this.z = new Float32Array(n), a = new Float32Array(n); let mean = 0, k = 0; for (let i = 0; i < n; i++) if (L[i * 4 + 3] > .5) { m[i] = 1; a[i] = 1; z[i] = L[i * 4]; mean += z[i]; k++; } mean /= k || 1;
    for (let x = 0; x < w; x++) { let v = null; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (m[i]) v = z[i]; else z[i] = v ?? NaN; } v = null; for (let y = 0; y < h; y++) { const i = y * w + x; if (!Number.isNaN(z[i])) v = z[i]; else z[i] = v ?? mean; } }
    if (P) for (let i = 0; i < n; i++) if (!m[i] && P[i * 4 + 3] > .5) z[i] = Math.max(z[i], P[i * 4]);
    const keep = z.slice(); for (let k = 0; k < 6; k++) { blur(z, w, h, 2); for (let i = 0; i < n; i++) if (m[i]) z[i] = keep[i]; } blur(z, w, h, 1);
    this.sd = signed(a, w, h).map(v => v * c); this.U.tZ.value?.dispose(); this.U.tZ.value = mapTex(z, w, h);
    let top0 = 0; { // how far below the letter above it each place hangs; nothing on the letters, little close beside them, and hardly changing from left to right, or a strand would be torn sideways
      const d = this.D = new Float32Array(n); for (let i = 0; i < n; i++) if (m[i]) top0 = i / w | 0; if (!dew) { const top = top0; for (let x = 0; x < w; x++) { let k = -1; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; k = m[i] ? 0 : k < 0 ? -1 : k + 1; d[i] = y > top ? 0 : k < 0 ? 9 * u : k * c; } } const s = c * .35; for (let k = 0; k < 2; k++) { for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; d[i] = Math.min(d[i], d[i - w] + c * .6); } for (let y = 0; y < h; y++) { for (let x = 1; x < w; x++) { const i = y * w + x; d[i] = Math.min(d[i], d[i - 1] + s); } for (let x = w - 2; x >= 0; x--) { const i = y * w + x; d[i] = Math.min(d[i], d[i + 1] + s); } } } blur(d, w, h, Math.max(4, Math.min(24, Math.round((r0 / c) ** 2 * .5)))); for (let i = 0; i < n; i++) d[i] = m[i] ? 0 : Math.max(0, d[i] - r0 * .7); } this.U.tD.value?.dispose(); this.U.tD.value = mapTex(d, w, h); }
    const q = Math.min((dew ? 2600 : this.K.map || 1500) / Math.max(w, h), dew ? 9 * c / r0 : 12 * c / r0 + .6), tw = Math.round(w * q), th = Math.round(h * q); if (this.rt?.width !== tw || this.rt?.height !== th) { this.rt?.dispose(); this.rb?.dispose(); const o = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }; this.rt = new THREE.WebGLRenderTarget(tw, th, o); this.rb = new THREE.WebGLRenderTarget(tw, th, o); }
    if (this.S) { this.wrap(on[0].geometry, top0); return; }
    const f = Math.min(1, (dew ? 700 : this.K.grid || 520) / Math.max(w, h)), gk = [Math.round(w * f), Math.round(h * f)].join(); if (this.gk !== gk) { this.gk = gk; this.sheet.geometry.dispose(); this.sheet.geometry = sheets(...gk.split(',').map(Number)); }
    if (this.own) { this.shell.geometry.dispose(); this.own = false; } const G = on[0].geometry, s = this.shell.geometry = new THREE.BufferGeometry(); s.setAttribute('position', G.attributes.position); s.setAttribute('normal', G.attributes.normal); s.setIndex(G.index); this.U.uOff.value.copy(on[0].position); this.body = G;
  }
  /** One of the maps, smoothly, at a place in the flat row. */
  sm(A, x, y) { const { w, h, box, c } = this, X = Math.max(0, Math.min(w - 1.001, (x - box[0]) / c - .5)), Y = Math.max(0, Math.min(h - 1.001, (y - box[1]) / c - .5)), i = X | 0, j = Y | 0, f = X - i, g = Y - j, k = j * w + i; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + w] * (1 - f) + A[k + w + 1] * f) * g; }
  /** Rings, ribbons and balls: the liquid runs on the flat row, then every copy of a word takes its own along onto the shape. What hangs follows the room's own down, not the letter's. */
  drop(x, y) { return y > this.roof ? this.roof - y : this.sm(this.D, x, y); }
  onto(p, x, y, z, o) { const d = this.drop(x, y); this.S.map(p, x, y + d, z, o); return d; }
  word(x) { let k = 0; const C = this.S.cuts; while (k < C.length && x > C[k]) k++; return k; }
  reach(p) { const C = this.S.cuts, e = this.r0 * 2.5; return [Math.max(p.m - p.w / 2 - e, p.k ? C[p.k - 1] : -1e9, this.box[0]), Math.min(p.m + p.w / 2 + e, p.k < C.length ? C[p.k] : 1e9, this.box[0] + this.box[2])]; }
  wrap(G, top) {
    const { S, box, r0, c } = this, H = 1e-3; this.roof = box[1] + (top + 1) * c + r0 * 2; this.body = G; this.gk = '';
    const put = S.put.filter(p => p.w > 1e-4), wide = put.reduce((s, p) => { const [a, b] = this.reach(p); return s + Math.max(0, b - a); }, 0), e = Math.max(r0 * .4, Math.sqrt(wide * box[3] / 260000)), ny = Math.max(2, Math.ceil(box[3] / e)), cols = put.map(p => { const [a, b] = this.reach(p); return Math.max(1, Math.ceil((b - a) / e)); }), nv = cols.reduce((s, n) => s + n + 1, 0) * (ny + 1), at = new Float32Array(nv * 6), B = new Float32Array(nv * 6), X = new Float32Array(nv * 6), Y = new Float32Array(nv * 6), Dh = new Float32Array(nv * 6), id = new Uint32Array(cols.reduce((s, n) => s + n, 0) * ny * 12), o = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0]; let k = 0, n = 0;
    const back = nv; put.forEach((p, q) => { const [a, b] = this.reach(p), nx = cols[q], k0 = k; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = a + (b - a) * i / nx, y = box[1] + box[3] * j / ny, z = this.sm(this.z, x, y), d = this.onto(p, x, y, z, o), dx = this.onto(p, x + H, y, z, u), dy = this.onto(p, x, y + H, z, v); for (const [K, s] of [[k, -1], [k + back, 1]]) { const m = K * 3; at[m] = (x - box[0]) / box[2]; at[m + 1] = (y - box[1]) / box[3]; at[m + 2] = s; for (let r = 0; r < 3; r++) { B[m + r] = o[r]; X[m + r] = (u[r] - o[r]) / H; Y[m + r] = (v[r] - o[r]) / H; } Dh[m] = d; Dh[m + 1] = (dx - d) / H; Dh[m + 2] = (dy - d) / H; } k++; }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = k0 + j * (nx + 1) + i, b = a + nx + 1; id.set([a, b, a + 1, a + 1, b, b + 1, a + back, a + 1 + back, b + back, a + 1 + back, b + 1 + back, b + back], n); n += 6 * 2; } });
    const g = this.sheet.geometry; g.dispose(); const Q = this.sheet.geometry = new THREE.BufferGeometry(), set = (g, k, a) => g.setAttribute(k, new THREE.BufferAttribute(a, 3)); set(Q, 'position', at); set(Q, 'normal', new Float32Array(at.length)); set(Q, 'aBs', B); set(Q, 'aTx', X); set(Q, 'aTy', Y); set(Q, 'aDh', Dh); Q.setIndex(new THREE.BufferAttribute(id, 1));
    // the coat that wraps the sides
    const W = pieces(G, S.cuts), P = G.attributes.position.array, N = G.attributes.normal.array; let sv = 0, si = 0; for (const p of S.put) { sv += W[p.k].v.length; si += W[p.k].idx.length; } const A = Array.from({ length: 6 }, () => new Float32Array(sv * 3)), I = new Uint32Array(si), t = [0, 0, 0]; let b = 0, q = 0;
    for (const p of S.put) { const w = W[p.k]; for (const i0 of w.v) { const i = i0 * 3, m = b++ * 3, x = P[i], y = P[i + 1], z = P[i + 2]; S.map(p, x, y, z, o); S.map(p, x + H, y, z, u); S.map(p, x, y + H, z, v); S.map(p, x, y, z + H, t); for (let r = 0; r < 3; r++) { u[r] = (u[r] - o[r]) / H; v[r] = (v[r] - o[r]) / H; t[r] = (t[r] - o[r]) / H; A[0][m + r] = o[r]; A[1][m + r] = u[r] * N[i] + v[r] * N[i + 1] + t[r] * N[i + 2]; A[2][m + r] = P[i + r]; A[3][m + r] = N[i + r]; A[4][m + r] = u[r]; A[5][m + r] = v[r]; } const l = Math.hypot(A[1][m], A[1][m + 1], A[1][m + 2]) || 1; for (let r = 0; r < 3; r++) A[1][m + r] /= l; } const f = b - w.v.length; for (const i of w.idx) I[q++] = i + f; }
    if (this.own) this.shell.geometry.dispose(); this.own = true; const s = this.shell.geometry = new THREE.BufferGeometry(); ['position', 'normal', 'aFp', 'aFn', 'aTx', 'aTy'].forEach((k, i) => set(s, k, A[i])); s.setIndex(new THREE.BufferAttribute(I, 1)); this.U.uOff.value.set(0, 0, 0);
  }
  /** A finished flat mesh, copied onto the shape. */
  laid(P, I, thick = []) {
    const W = this.S.cuts.map(() => []); W.push([]); for (let i = 0; i < I.length; i += 3) W[this.word((P[I[i] * 3] + P[I[i + 1] * 3] + P[I[i + 2] * 3]) / 3)].push(I[i], I[i + 1], I[i + 2]);
    const O = [], J = [], hang = [], tk = [], o = [0, 0, 0], n = this.U.uDn.value; for (const p of this.S.put) { const map = new Map(); for (const i of W[p.k]) { let k = map.get(i); if (k === undefined) { const d = this.onto(p, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o); map.set(i, k = O.length / 3); O.push(o[0] + n.x * d, o[1] + n.y * d, o[2] + n.z * d); hang.push(d); tk.push(thick[i]); } J.push(k); } } for (let i = 0; i < tk.length; i++) thick[i] = tk[i]; thick.length = tk.length;
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(O, 3)); G.setIndex(new THREE.Uint32BufferAttribute(J, 1)); G.computeVertexNormals(); return bakeBend(G, this.U, (x, y, i) => hang[i], true);
  }
  /** The coat poured over the top edges, with an uneven lower rim that runs out into tongues. */
  pour(amt, seed) {
    const { w, h, c, u, r0, mask, sd, K } = this, n = w * h, s = new Float32Array(n), T = r0 * K.thick; this.tips = []; this.specks = [];
    if (K.skin && amt > 0) return this.lay3(amt, seed);
    if (amt > 0 && K.rate) for (let x = 0; x < w; x++) { let top = -1, L = 0; const X = x * c + seed * 3.1; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (!mask[i]) { top = -1; s[i] = sd[i] + r0 * .3; continue; } if (top < 0) { top = y; const n1 = fbm2(X / u * 1.3, y * c * 2 + 9), n2 = fbm2(X / r0 * .2 + 30, y * c * 3); L = amt * u * (.1 + Math.max(0, n1 - .28) * 1.9 * (.3 + 1.5 * st(.38, .68, n2))); this.tips.push([x, y - Math.round(L / c), L]); } s[i] = Math.min(L - (top - y) * c, sd[i] + r0 * .3); } }
    else s.fill(-9); blur(s, w, h, Math.max(3, Math.round((r0 / c) ** 2 * .35)));
    const q = new Float32Array(n), k = 1 / (r0 * r0); for (let i = 0; i < n; i++) { const v = s[i]; q[i] = Math.max(-1, v > T ? T * T * k : v > 0 ? (2 * T * v - v * v) * k : 2 * T * v * k); } this.coat = q; this.U.tC.value?.dispose(); this.U.tC.value = mapTex(q, w, h);
    this.tips = this.tips.filter(([x, y]) => y > 0 && mask[y * w + x]).sort((a, b) => b[2] - a[2]); this.shell.visible = amt > 0 || !K.rate;
  }
  /** How a coat really lies. It wets the top, drains to a thin film and gathers into a ridge at its front; the front does not stay straight but breaks into tongues.
      Slick stuff gives long narrow tongues, a film so thin the metal shows, and stray beads; rough stuff gives short broad ones and drinks a rim of stain. Corners shed it. */
  lay3(amt, seed) {
    const { w, h, c, u, r0, mask, sd, K } = this, soak = this.soak * (K.merc ? .35 : 1), n = w * h, [film, ridge, , fat] = K.skin, R = rng(seed * 131 + 17), lp = (a, b, t) => a + (b - a) * t, wet = new Uint8Array(n), deep = new Float32Array(n), tops = [], near = .6 * u / c;
    for (let x = 0; x < w; x++) { let top = -1, last = 1e9, L = 0; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (!mask[i]) { if (top >= 0) last = y + 1; top = -1; continue; } if (top < 0) { top = y; const under = last - y < near; L = amt * u * (.05 + .62 * Math.max(0, fbm2(x * c / u * 1.7 + seed * 3.1, y * c / u * .8 + 9) - .22)) * (under ? .4 : 1); tops.push([x, y, under]); } deep[i] = (top - y) * c; if (deep[i] < L) wet[i] = 1; } }
    // tongues, about as far apart as they are wide
    const disc = (X, Y, r) => { const q = Math.ceil(r / c); for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) { const a = X + i, b = Y + j; if (i * i + j * j <= (r / c) ** 2 && a >= 0 && b >= 0 && a < w && b < h && mask[b * w + a]) wet[b * w + a] = 1; } };
    let next = 0; const by = new Map(); for (const t of tops) (by.get(t[0]) || by.set(t[0], []).get(t[0])).push(t);
    for (let x = 0; x < w; x++) { if (x < next) continue; next = x + r0 * fat * lp(2.3, 3.6, soak) * (.65 + .9 * R()) / c; for (const [, y0, under] of by.get(x) || []) {
      if (R() < (under ? .7 : .12)) continue; const r = r0 * fat * lp(.62, 1, soak) * (.6 + .65 * R()), long = amt * u * (.16 + 2.1 * R() ** 2.1) * lp(1.15, .75, soak) * (under ? .5 : 1), f = R() * 99; let X = x, Y = y0, d = 0, end = false;
      while (d < long) { const i = Math.round(Y) * w + Math.round(X); if (Y < 2 || !mask[i]) { end = true; break; } const slope = (sd[i + 1] - sd[i - 1]) / (2 * c), e = 1, a = d / long; let dx = (Math.sin(d / u * 8 + f) + .7 * Math.sin(d / u * 21 + f * 3)) * lp(.1, .2, soak); if (sd[i] < r * 1.2) dx += Math.sign(slope) * Math.min(1, Math.abs(slope)) * .8;
        const flare = Math.exp(-d / (r0 * 1.6)) * .9, head = Math.exp(-(((long - d) / (r * 1.6)) ** 2)) * .34; disc(Math.round(X), Math.round(Y), r * (.62 + flare + head + .08 * Math.sin(d / r0 * 1.1 + f)) * (1 - .12 * a)); X += dx * e; Y -= e; d += c; }
      const px = Math.round(X), py = Math.round(Y); this.tips.push([px, Math.max(1, end ? py + 2 : py), d]);
    } }
    if (soak > .15) { const a = Uint8Array.from(wet); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (mask[i] && a[i] !== a[i - w] || a[i] !== a[i - 1]) { const g = fbm2(x * c / r0 * 1.9, y * c / r0 * 1.9 + seed); if (mask[i] && g > .62 - soak * .1) disc(x, y, r0 * .3 * soak); } } }
    // distance to the front, which is only where wet meets dry: the outline of the letter is no front, the coat goes on round the side
    const A = new Float32Array(n), B = new Float32Array(n); let dry = false; for (let i = 0; i < n; i++) { A[i] = wet[i]; B[i] = mask[i] && !wet[i] ? 0 : 1; dry ||= !B[i]; } const da = signed(A, w, h), db = dry ? signed(B, w, h) : null, s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = (wet[i] ? db ? Math.min(db[i], 400) : 400 : Math.max(-400, da[i])) * c; blur(s, w, h, Math.max(2, Math.round((r0 / c) ** 2 * .1)));
    const q = new Float32Array(n).fill(-1), side = new Float32Array(n).fill(-1), stain = new Float32Array(n), a0 = r0 * .34;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!mask[i]) continue; const v = s[i]; stain[i] = v > 0 ? 1 : Math.exp(v / (r0 * .75)); const slope = ridge * ridge / a0; if (v <= 0) { q[i] = side[i] = Math.max(-1, v * slope); continue; }
      const down = Math.max(0, Math.min(1, .5 + (s[i + w] - s[i - w]) / (4 * c) * 1.1)), X = x * c / u, Y = y * c / u, st1 = fbm2(X * 7 + seed, Y * .8 + 4), d = deep[i], thin = film * (.35 + .95 * Math.sqrt(d / (d + .22 * u))) * lp(.35 + 1.4 * st1, .75 + .5 * st1, soak), front = ridge * lp(.42, 1, down) * lp(1, .72, soak), t = st(r0 * .45, r0 * lp(2.6, 1.8, down), v), rise = 1 - Math.exp(-v / a0);
      const f = lp(front, thin, t), corner = st(r0 * .05, r0 * 1.15, sd[i]); q[i] = (f * lp(lp(.4, .8, 1 - t), 1, corner)) ** 2 * rise; side[i] = (lp(front, thin * 1.5 + ridge * .22, t)) ** 2 * rise; }
    // a little past the outline, so that it wraps the edge
    const reach = Math.ceil(r0 * .5 / c) + 1; for (const F of [q, side]) { let on = Uint8Array.from(mask); for (let k = 0; k < reach; k++) { const o2 = Uint8Array.from(on); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (on[i]) continue; let m = 0, e = 0; for (const j of [i - 1, i + 1, i - w, i + w]) if (on[j]) { m += F[j]; e++; } if (e) { F[i] = m / e; o2[i] = 1; } } on = o2; } for (let i = 0; i < n; i++) if (!mask[i] && on[i]) F[i] = Math.min(F[i], (sd[i] + r0 * .3) * .3 / r0); blur(F, w, h, F === side ? 3 : 2); }
    if (soak < .5) { const N = Math.round(26 * amt * (1 - soak) * w * c / u / 4); for (let k = 0; k < N * 12 && this.specks.length < Math.min(140, N); k++) { const t = tops[R() * tops.length | 0], x = t[0], y = t[1] - R() ** 1.5 * u * .9 / c | 0, i = y * w + x; if (y < 2 || !mask[i] || s[i] > -r0 * .4 || sd[i] < r0 * .3) continue; const r = r0 * (K.merc ? .16 + .42 * R() ** 2 : .07 + .2 * R() ** 3); this.specks.push([this.box[0] + (x + R()) * c, this.box[1] + (y + R()) * c, r, K.merc ? 0 : r * R() * 2]); } }
    this.coat = side; this.top = q; this.U.tC.value?.dispose(); this.U.tC.value = mapTex(side, w, h, stain); this.T1?.dispose(); this.T1 = mapTex(q, w, h);
    this.tips = this.tips.filter(([x, y]) => y > 0 && x >= 0 && x < w && mask[y * w + x]).sort((a, b) => b[2] - a[2]); this.shell.visible = true;
  }
  /** Where threads can be thrown off: along the outer rims, through the whole depth where the coat covers the sides. */
  emit(seed) {
    if (!this.K.rate || !(this.p.amount > 0)) return this.fling.set([]); const { w, h, c, u, r0, mask, sd, box, K } = this, C = [], R = rng(seed * 23 + 9), B = this.body.boundingBox || (this.body.computeBoundingBox(), this.body.boundingBox), deep = B.max.z - B.min.z, back = this.shell.visible ? .85 : .25; let rim = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!mask[i] || (mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w])) continue; rim++; const gx = -(sd[i + 1] - sd[i - 1]), gy = -(sd[i + w] - sd[i - w]), l = Math.hypot(gx, gy) || 1, X = box[0] + (x + .5) * c, Y = box[1] + (y + .5) * c; if (gy / l > .8 && R() < .7 || this.at(X + gx / l * u * .16, Y + gy / l * u * .16)) continue; const s = Math.min(r0 * .35, u * .02); C.push([X - gx / l * s, Y - gy / l * s, this.z[i] - deep * back * R()]); }
    const size = () => r0 * (K.sky ? .3 : .24) * (.55 + 1.1 * R() ** 2);
    if (this.S) { const by = this.S.cuts.map(() => []); by.push([]); for (const q of C) by[this.word(q[0])].push(q); const put = this.S.put.filter(p => by[p.k].length), o = [0, 0, 0], n = put.length ? Math.max(1, Math.min(46, 130 / put.length)) : 0, L = []; for (const p of put) for (const q of spread(by[p.k], Math.floor(n * this.p.amount * (K.sky ? .5 : 1) + R()), R)) { this.S.map(p, ...q, o); L.push([...o, size() * 1.25]); } return this.fling.set(L.slice(0, 160), seed); }
    const n = Math.min(110, Math.round(rim * c / u * 3.4 * this.p.amount * (K.sky ? .45 : 1))); this.fling.set(spread(C, n, R).map(q => [...q, r0 * (K.sky ? .36 : .3) * (.55 + 1.1 * R() ** 2)]), seed);
  }
  at(x, y) { const i = Math.round((x - this.box[0]) / this.c - .5), j = Math.round((y - this.box[1]) / this.c - .5); return i >= 0 && j >= 0 && i < this.w && j < this.h && !!this.mask[j * this.w + i]; }
  /** How far up from here there is still ink, r at most. */
  over(x, y, r) { let d = 0; while (d < r && this.at(x, y + d + this.c * 2)) d += this.c; return Math.min(d, r); }
  reset(seed) {
    this.R = rng(seed * 71 + 5); this.segs = []; this.run = []; this.hang = []; this.fall = []; this.gone = []; this.t = 0; this.due = 0; this.face = []; for (let i = 0; i < this.mask.length; i++) if (this.mask[i] && this.sd[i] > this.r0 * .8) this.face.push(i);
    if (!this.K.rate) { const R = this.R, n = Math.min(MAXI, (this.w * this.c * this.h * this.c) / (this.r0 * this.r0) * .1 * this.p.amount | 0); for (let i = 0; i < n; i++) { const k = this.face[R() * this.face.length | 0], x = this.box[0] + (k % this.w + R()) * this.c, y = this.box[1] + (Math.floor(k / this.w) + R()) * this.c, r = this.r0 * (.3 + .35 * R() + 1.5 * R() ** 9), l = r * R() * .5; this.segs.push({ x, y, r, x1: x + (R() - .5) * l, y1: y - l, r1: r, k: .62, t: 0 }); } return; }
    for (let i = 0; i < 420; i++) this.step(.04, 1);
  }
  step(dt, sp) {
    const { p, K, u, r0, R, c } = this, d = dt * sp, thick = 1.7 - 1.4 * p.visc, vel = K.v * u * thick, L = K.len.map(v => v * u * p.len); this.t += d;
    this.due += d * K.rate * p.amount; while (this.due > 1) { this.due--; if (this.run.length > 80 || !this.face.length) continue; let x, y; if (this.tips.length && R() < .7) { const q = this.tips[R() ** 1.7 * this.tips.length | 0]; x = q[0]; y = q[1]; } else { const k = this.face[R() * this.face.length | 0]; x = k % this.w; y = Math.floor(k / this.w); } x = this.box[0] + (x + .5) * c; y = this.box[1] + (y + .5) * c; this.run.push({ x, y, r: r0 * (.6 + R() * .6), s: R() * 99, k: .5 + R(), px: x, py: y }); }
    for (const o of this.run) {
      let go = vel * o.k * (.25 + 1.5 * Math.max(0, Math.sin(this.t * .9 * o.k + o.s)) ** 2) * d; const q = c * .8;
      while (go > 0 && !o.dead) {
        const e = Math.min(q, go); go -= e; o.y -= e; o.x += (Math.sin(o.y / u * 7.5 + o.s) + .7 * Math.sin(o.y / u * 19 + o.s * 3)) * .12 * e; o.r -= e * (.012 + .03 * (this.soak || 0)); const far = Math.hypot(o.x - o.px, o.y - o.py), out = !this.at(o.x, o.y - c);
        if (far > o.r * .55 || out) { const w = o.r * (.72 + .16 * Math.sin(o.y / r0 * .9 + o.s) + .1 * Math.sin(o.y / r0 * 2.3)); this.segs.push({ x: o.px, y: o.py, r: o.pw || w, x1: o.x, y1: o.y, r1: w, k: K.flat, t: this.t }); o.px = o.x; o.py = o.y; o.pw = w; }
        if (o.r < r0 * .34) { o.dead = 1; this.segs.push({ x: o.x, y: o.y, r: o.r, x1: o.x, y1: o.y, r1: o.r, k: .8, t: this.t }); }
        else if (out) { o.dead = 1; const near = this.hang.find(z => Math.abs(z.x - o.x) < r0 * 1.7 && Math.abs(z.y - o.y) < r0 * 2.5); if (near) { near.max = Math.min(near.max + r0 * 3, L[1] * 1.2); near.age = 0; near.r = Math.min(near.r + r0 * .06, r0 * 1.15); } else if (this.hang.length < 60) this.hang.push({ up: this.over(o.x, o.y, o.r * 1.3), x: o.x, y: o.y, l: 0, max: L[0] * .5 + R() ** 1.8 * (L[1] - L[0] * .5), r: o.r, age: 0, wait: 0, back: 0, s: R() * 9 }); }
      }
    }
    for (const o of this.hang) {
      o.age += d; const left = Math.max(0, 1 - o.l / o.max);
      if (o.age > 30) { o.r *= Math.exp(-d * .12); if (o.r < r0 * .38) { o.max = 0; o.l *= Math.exp(-d * 1.2); if (o.l < o.r) o.dead = 1; continue; } }
      if (!o.back) { o.l += d * vel * (.1 + left * 1.05) * (o.l < o.r * 1.6 ? .4 : 1); if (o.l >= o.max && (o.wait += d) > 1.6) { { let y = o.y - o.l - c; while (y > this.box[1] && !this.at(o.x, y)) y -= c; if (y <= this.box[1]) { this.gone.push({ x: o.x, y: o.y - o.l, r: o.r * .92, t: this.t }); if (this.gone.length > 90) this.gone.shift(); } if (y > this.box[1] || !this.pond) this.fall.push({ x: o.x, y: o.y - o.l, r: o.r * .92, v: .1 * u, st: o.r * 2.6 }); } o.back = o.l * .74; o.wait = 0; o.r *= .84; if (o.r < r0 * .45) o.age = 31; } }
      else { o.l += (o.back - o.l) * Math.min(1, d * 5); if (o.l - o.back < r0 * .12) { o.max = o.back * (1.05 + R() * .4); o.back = 0; } }
    }
    for (const f of this.fall) { f.v += 6 * d * Math.max(u, .3); f.y -= f.v * d; f.st *= Math.exp(-d * 6); if (f.y < this.box[1] - r0 * 4) f.dead = 1; else if (this.at(f.x, f.y)) { f.dead = 1; this.run.push({ x: f.x, y: f.y, px: f.x, py: f.y, r: f.r, s: R() * 99, k: 1 }); for (let i = 0; i < 7; i++) { const a = R() * 6.28, q = r0 * (1.2 + R() * 2.6), x = f.x + Math.cos(a) * q, y = f.y + Math.sin(a) * q * .6, r = r0 * (.12 + R() * .25); if (this.at(x, y)) this.segs.push({ x, y, r, x1: x, y1: y, r1: r, k: .7, t: this.t }); } } }
    for (const k of ['run', 'hang', 'fall']) if (this[k].some(o => o.dead)) this[k] = this[k].filter(o => !o.dead);
    if (this.segs.length > 6500) this.segs.splice(0, this.segs.length - 6500);
  }
  tick(t) {
    this.fling.tick(); const dt = t - (this.last ?? t); this.last = t; if (this.K.rate && dt > 0 && dt < 2 && this.p.speed > 0) { for (let a = dt; a > 1e-5; a -= .034) this.step(Math.min(a, .034), this.p.speed); this.dirty = true; } if (this.dirty) this.melt();
  }
  pieces(put) {
    const { r0 } = this, life = this.K.life, K1 = this.p.kind === 'blood'; if (this.K.skin) for (const [x, y, r, l] of this.specks) put(x, y, r, this.K.merc ? .9 : .45, x, y - l, r * .6);
    const old = []; for (const s of this.segs) { const e = Math.exp(-life * (this.t - s.t)); if (Math.max(s.r, s.r1) * e < r0 * .1) { old.push(s); continue; } put(s.x, s.y, s.r * e, K1 ? s.k * (.35 + .65 * Math.exp((s.t - this.t) / 2.5)) : s.k, s.x1, s.y1, s.r1 * e); } if (old.length > 200) { const q = new Set(old); this.segs = this.segs.filter(s => !q.has(s)); }
    for (const o of this.run) put(o.x, o.y, o.r, .85, o.x, o.y + (this.K.skin ? this.over(o.x, o.y, o.r * 1.7) : o.r * 1.7), o.r * .5);
    for (const o of this.hang) { const m = Math.max(4, Math.min(30, Math.ceil(o.l / o.r * 1.6))), at = i => { const a = o.l * i / m, e = o.l - a; return [o.y - a, o.r * (.34 + .42 * Math.exp(-a / (o.r * 1.8)) + (this.K.merc ? .13 * Math.sin(a / o.r * .8 + o.s) : .1 * Math.sin(a / o.r * .55 + o.s) * Math.exp(-a / (o.r * 9))) + .62 * Math.exp(-Math.max(0, e) / (o.r * 1.7)))]; }; let q = at(0); put(o.x, o.y + (o.up ?? o.r * 1.3), o.r * .4, .5, o.x, q[0], q[1]); for (let i = 1; i <= m; i++) { const z = at(i); put(o.x, q[0], q[1], 1, o.x, z[0], z[1]); q = z; } put(o.x, q[0], o.r, 1, o.x, q[0], o.r); }
    for (const f of this.fall) put(f.x, f.y, f.r, 1, f.x, f.y + f.st, f.r * .25);
  }
  /** Every drop that has left the letters for good: where it let go, how big, its speed, the pull on it, and how long ago. */
  leave(put) { const G = 6 * Math.max(this.u, .3); for (const o of this.gone) put(o.x, o.y, o.r, 0, -.1 * this.u, G, this.t - o.t); }
  /** Draw every piece into the thickness map. */
  melt() {
    this.dirty = false; const A = this.a.array, B = this.b.array, r0 = this.r0; let n = 0; const put = (x, y, r, k, x1, y1, r1) => { if (n >= MAXI) return; const i = n * 4, j = n * 3; A[i] = x; A[i + 1] = y; A[i + 2] = r; A[i + 3] = k; B[j] = x1; B[j + 1] = y1; B[j + 2] = r1; n++; };
    this.pieces(put);
    this.quads.instanceCount = n; this.a.clearUpdateRanges(); this.b.clearUpdateRanges(); this.a.addUpdateRange(0, n * 4); this.b.addUpdateRange(0, n * 3); this.a.needsUpdate = this.b.needsUpdate = true;
    const r = this.r, sg = (this.K.rate ? .2 : .1) * r0, auto = r.autoClear; r.autoClear = false; COPY.uniforms.a.value = this.K.skin && this.p.coat > 0 ? this.T1 : this.U.tC.value; fsq(r, COPY, this.rt); if (n) { r.setRenderTarget(this.rt); r.render(this.drops3, this.cam); }
    const S = SOFT.uniforms; S.a.value = this.rt.texture; S.k.value = 0; S.d.value.set(sg / this.box[2], 0); fsq(r, SOFT, this.rb); S.a.value = this.rb.texture; S.d.value.set(0, sg / this.box[3]); S.k.value = 2 * (sg / r0) ** 2 * .7; fsq(r, SOFT, this.rt); r.setRenderTarget(null); r.autoClear = auto; this.U.tQ.value = this.rt.texture;
  }
  /** The liquid as an ordinary closed mesh, for the path tracer and for export. cells: grid size along the longer side. */
  bake(cells = 900) { const k = [], g = this.bake0(cells, k), t = this.K.skin?.[2]; if (!t) return g;
    const n = g.attributes.position.count, o = new Float32Array(n * 4), c = new THREE.Color(this.p.color); for (let i = 0; i < n; i++) { const h = k[i] ?? .8, e = (1.5 - 1.05 * Math.min(1, h)) * .9; o[i * 4] = c.r * e; o[i * 4 + 1] = c.g * e; o[i * 4 + 2] = c.b * e; o[i * 4 + 3] = 1 - Math.exp(-h * 8); } g.setAttribute('color', new THREE.BufferAttribute(o, 4)); return g;
  }
  bake0(cells, thick) {
    if (this.dirty) this.melt(); const { rt, r0, box, w, h, z } = this, tw = rt.width, th = rt.height, raw = new Uint16Array(tw * th * 4), D = THREE.DataUtils.fromHalfFloat; this.r.readRenderTargetPixels(rt, 0, 0, tw, th, raw); this.r.setRenderTarget(null); const Q = new Float32Array(tw * th); for (let i = 0; i < Q.length; i++) Q[i] = D(raw[i * 4]);
    const lin = (A, W, H, x, y) => { x = Math.max(0, Math.min(W - 1.001, x * W - .5)); y = Math.max(0, Math.min(H - 1.001, y * H - .5)); const i = x | 0, j = y | 0, f = x - i, g = y - j, k = j * W + i; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + W] * (1 - f) + A[k + W + 1] * f) * g; }, q = (x, y) => lin(Q, tw, th, x, y), grad = (x, y) => { const a = 1.5 / tw, b = 1.5 / th; return [(q(x + a, y) - q(x - a, y)) / (2 * a * box[2]), (q(x, y + b) - q(x, y - b)) / (2 * b * box[3])]; }, zg = (x, y) => { const a = 1.5 / w, b = 1.5 / h, l = v => Math.max(-3, Math.min(3, v)); return [l((lin(z, w, h, x + a, y) - lin(z, w, h, x - a, y)) / (2 * a * box[2])), l((lin(z, w, h, x, y + b) - lin(z, w, h, x, y - b)) / (2 * b * box[3]))]; };
    const m = Math.max(box[2], box[3]), nx = Math.round(cells * box[2] / m), ny = Math.round(cells * box[3] / m), V = new Float32Array((nx + 1) * (ny + 1)), F = new Int32Array(V.length).fill(-1), P = [], N = [], I = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) V[y * (nx + 1) + x] = q(x / nx, y / ny);
    const vert = (x, y) => { const k = y * (nx + 1) + x; if (F[k] >= 0) return F[k]; let X = x / nx, Y = y / ny, v = V[k]; if (v < 0) for (let i = 0; i < 3 && v < -.002; i++) { const g = grad(X, Y), l = g[0] ** 2 + g[1] ** 2; if (l < 1e-6) break; const e = 1.4 * m / cells; X += Math.max(-e, Math.min(e, -g[0] * v / l)) / box[2]; Y += Math.max(-e, Math.min(e, -g[1] * v / l)) / box[3]; v = q(X, Y); }
      const H = Math.sqrt(Math.max(v, 0)), g = grad(X, Y), a = zg(X, Y), Z = lin(z, w, h, X, Y); for (const s of [1, -1]) { thick.push(H); P.push(box[0] + X * box[2], box[1] + Y * box[3], Z + s * (H * r0 + .0008)); const n = [s * H * -a[0] - r0 * .5 * g[0], s * H * -a[1] - r0 * .5 * g[1], s * Math.max(H, .02)], l = Math.hypot(...n) || 1; N.push(n[0] / l, n[1] / l, n[2] / l); } return F[k] = P.length / 3 - 2; };
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const k = y * (nx + 1) + x; if (V[k] <= 0 && V[k + 1] <= 0 && V[k + nx + 1] <= 0 && V[k + nx + 2] <= 0) continue; const a = vert(x, y), b = vert(x + 1, y), c = vert(x, y + 1), d = vert(x + 1, y + 1); I.push(a, b, c, b, d, c, a + 1, c + 1, b + 1, b + 1, c + 1, d + 1); }
    if (this.K.rate && this.shell.visible) { // the part of the coat that wraps the sides
      const G = this.body, p = G.attributes.position.array, n = G.attributes.normal.array, id = G.index.array, o = this.U.uOff.value, seen = new Map(), T = k => { const i = k * 3; return lin(this.coat, w, h, (p[i] + o.x - n[i] * r0 * .35 - box[0]) / box[2], (p[i + 1] + o.y - n[i + 1] * r0 * .35 - box[1]) / box[3]); }, get = k => { let j = seen.get(k); if (j != null) return j; const i = k * 3, t = Math.sqrt(Math.max(0, T(k))) * r0 - (T(k) <= 0 ? .002 : 0); thick.push(Math.max(0, t / r0)); for (let e = 0; e < 3; e++) { P.push(p[i + e] + o.getComponent(e) + n[i + e] * t); N.push(n[i + e]); } j = P.length / 3 - 1; seen.set(k, j); return j; };
      for (let i = 0; i < id.length; i += 3) { const a = id[i], b = id[i + 1], c = id[i + 2]; if (Math.min(n[a * 3 + 2], n[b * 3 + 2], n[c * 3 + 2]) > .6 || Math.max(T(a), T(b), T(c)) <= 0) continue; I.push(get(a), get(b), get(c)); }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setIndex(new THREE.Uint32BufferAttribute(I, 1)); if (this.S) { const g = this.laid(P, I, thick); return this.K.rate ? this.fling.join(g) : g; } return this.K.rate ? this.fling.join(bakeBend(G, this.U, (x, y) => lin(this.D, w, h, (x - box[0]) / box[2], (y - box[1]) / box[3]))) : G;
  }
  /** Plain material with the same look, for the path tracer and export. */
  plain() { const K = this.K, dew = !K.rate; if (K.clear) { const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(this.p.color).lerp(new THREE.Color('#fff'), .35), roughness: .06, transmission: 1, ior: 1.38, side: THREE.DoubleSide, attenuationColor: new THREE.Color(this.p.color), attenuationDistance: this.r0 * 12 }); m.name = 'Gel'; return m; } const m = new THREE.MeshPhysicalMaterial({ color: dew ? '#ffffff' : this.p.color, metalness: K.metal, roughness: Math.max(.05, K.rough), side: THREE.DoubleSide }); if (dew) { m.transmission = 1; m.ior = 1.33; m.attenuationDistance = 1; } else if (!K.metal) { m.color.multiplyScalar(this.p.kind === 'blood' ? .8 : .95); } if (K.film) m.color.multiply(new THREE.Color().setRGB(.36, .22, .22)); if (K.metal && this.p.kind === 'gold') { m.emissive.set('#ff3a08'); m.emissiveIntensity = this.p.heat * .4; } m.name = dew ? 'HatSuong' : 'ChatLong'; if (K.skin?.[2]) { m.color.set('#ffffff'); m.vertexColors = m.transparent = true; } return m; }
  dispose() { this.g.removeFromParent(); if (this.own) this.shell.geometry.dispose(); this.stains.forEach(m => m.material.dispose()); this.T1?.dispose(); this.sheet.geometry.dispose(); this.sheet.material.dispose(); this.sheet.customDepthMaterial.dispose(); this.shell.material.dispose(); this.quads.dispose(); this.dm.dispose(); this.rt?.dispose(); this.rb?.dispose(); this.U.tZ.value?.dispose(); this.U.tC.value?.dispose(); this.U.tD.value?.dispose(); this.fling.dispose(); }
}
