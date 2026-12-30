// "Render thật": the open scene handed to a GPU path tracer, with the same procedural materials running inside it.
import * as THREE from 'three';
import { gooU } from './goo.js';
import { bakeFur } from './fur.js';
import { bakeFly, bakeTail } from './fly.js';
import { bakeChain } from './chain.js';
import { lightCloud, beamRows, BEAM_GLSL } from './cloud.js';
import { SHADER } from './material.js';
import { SKIN, SKIN_USE, rainU } from './wetskin.js';
import { fsq, VS } from './env.js';
import { scanU, scansReady, PLANT_GLSL } from './scan.js';
import { bakeInst, bakeBlades } from './export.js';
import { fadeAt } from './motion.js';

const ROWS = ['uBox', 'uC2', 'uSideC', 'uEdgeC', 'uPatC', 'uEm1', 'uEm2', 'uGrad', 'uEdge', 'uPat', 'uPat2', 'uEmit', 'uEmitPos', 'uGlass', 'uExt', 'uTexP', 'uTexR'], WIDTH = 89;
/** Our uniforms become plain globals that are loaded from a table row for the material a ray has hit. */
/** Every uploaded picture in the scene as one stack, so letters and dressing can each wear their own. */
function stackTex(L) {
  const n = L.length ? Math.max(...L.map(t => Math.max(t.image.width, t.image.height))) : 1, px = new Uint8Array(n * n * 4 * Math.max(1, L.length)).fill(255);
  L.forEach((t, i) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); if (t.flipY) { x.translate(0, n); x.scale(1, -1); } x.drawImage(t.image, 0, 0, n, n); px.set(x.getImageData(0, 0, n, n).data, i * n * n * 4); });
  const a = new THREE.DataArrayTexture(px, n, n, Math.max(1, L.length)); a.wrapS = a.wrapT = THREE.RepeatWrapping; a.minFilter = a.magFilter = THREE.LinearFilter; a.colorSpace = L[0]?.colorSpace || THREE.NoColorSpace; a.needsUpdate = true; return a;
}
const globals = () => SHADER.COMMON.replace('uniform sampler2D uTex;', 'uniform sampler2DArray uTex;').replace(/texture2D\(uTex,([^)]+)\)/g, 'texture(uTex,vec3($1,uTexP.x-1.))').replace(/varying /g, '').replace(/uniform mat3 normalMatrix;/, 'mat3 normalMatrix;').replace(/uniform (?!sampler2D)/g, '') + SKIN.replace(/uniform /g, '');
const LOAD = PLANT_GLSL + BEAM_GLSL + `
 uniform highp sampler2D uMats; vec3 gHP, gHV, gGN; int gMI; int gCh; bool gMasked;
 vec3 gLi;vec4 row(int x){return texelFetch(uMats,ivec2(x,gMI),0);}
 bool loadMat(){vec4 q=row(1);uSeed=q.w;uC2=q.rgb;uBox=row(0);uSideC=row(2).rgb;if(row(2).w>.5){uExt=vec4(0.,row(2).w>1.5&&row(2).w<2.5&&(seed/3)%2==0?1.:0.,0.,0.);return false;}uEdgeC=row(3).rgb;uPatC=row(4).rgb;uEm1=row(5).rgb;uEm2=row(6).rgb;uGrad=row(7);uEdge=row(8);uPat=row(9);uPat2=row(10);uEmit=row(11);uEmitPos=row(12).xy;uGlassEdge=row(12).z;uGlass=row(13);uExt=row(14);uTexP=row(15);uTexR=row(16);for(int i=0;i<3;i++){uLa[i]=row(20+i);uLb[i]=row(23+i);uLc[i]=row(26+i).rgb;}uBl=row(29);uBl2=row(30);uBlC=row(31).rgb;uZn=row(35);uZn2=row(36);uSc4=row(37);uBare=row(38);uSg=row(39);uSgC=row(40).rgb;uHt=row(41);uLz=row(42);uLz2=row(43);uDu=row(44);uLzC=row(45).rgb;uDuC=row(46).rgb;uBd=row(47);uH1=row(48).rgb;uH2=row(49).rgb;uRg=row(50);uCh=row(51);uChC=row(52).rgb;uCkC=row(53).rgb;uChA=row(54).rgb;uChM=row(54).w;uChH=row(55).rgb;uChV=row(56);uChG=row(57).rgb;uSc=row(32);uSc2=row(33);uSc3=row(34);uFl=row(58);uMx=row(83);uBk=row(84);uBk2=row(85).xy;uWt=row(86);if(uMx.x>.5)for(int i=0;i<8;i++){uMa[i]=row(59+i);uMb[i]=row(67+i);uMc[i]=row(75+i);}
  vec4 a=row(17),b=row(18),c=row(19);vP=vec3(dot(a.xyz,gHP)+a.w,dot(b.xyz,gHP)+b.w,dot(c.xyz,gHP)+c.w);normalMatrix=mat3(a.xyz,b.xyz,c.xyz);uTime=0.;uRnA=row(87);uRnB=row(88);return true;}
`;
const SURFACE = () => `
 if(loadMat()){
  vN0=normalize(vec3(dot(row(17).xyz,normal),dot(row(18).xyz,normal),dot(row(19).xyz,normal)));vLt=floor(uv.y*.25);vI=vec2(uv.x,uv.y-4.*vLt);vBr=uBare.w>.5?1.-textureSampleBarycoord(attributesArray,ATTR_COLOR,surfaceHit.barycoord,surfaceHit.faceIndices.xyz).a:0.;gLi=vec3(0.);vCh=vec4(0.);vKd=0.;if(uCh.w>0.){vec4 kc=textureSampleBarycoord(attributesArray,ATTR_COLOR,surfaceHit.barycoord,surfaceHit.faceIndices.xyz);gLi=kc.rgb;vCh=vec4(kc.a,textureSampleBarycoord(attributesArray,ATTR_UV,surfaceHit.barycoord,surfaceHit.faceIndices.xyz).zw,0.);vKd=textureSampleBarycoord(attributesArray,ATTR_TANGENT,surfaceHit.barycoord,surfaceHit.faceIndices.xyz).w;}
  gGN=normalize(vec3(dot(row(17).xyz,surfaceHit.faceNormal),dot(row(18).xyz,surfaceHit.faceNormal),dot(row(19).xyz,surfaceHit.faceNormal)));
  mat3 toWorld=normalMatrix;float kS=1./max(length(toWorld[0]),1e-5);normalMatrix=mat3(toWorld[0]*kS,toWorld[1]*kS,toWorld[2]*kS);
  vec4 diffuseColor=vec4(material.color,1.);float faceDirection=1.;
  ${SHADER.COLOR}
  float roughnessFactor=mix(mix(clamp(roughness+gRough,0.,1.),gFr,gFl),mix(.62,.075,uBl2.y),gBl.z);
  ${SHADER.NORMAL}
  float metalnessFactor=metalness;${SKIN_USE.replace('length(fwidth(vP))', '.0015').replace(/diffuseColor\.rgb\*=/g, 'gTint*=')}
  if(uRg.w>0.&&uGlass.x<=0.)normal=normalize(normal+(normal-gHV*dot(normal,gHV))*uRg.w*.1*float(gCh-1));
  if(uRg.x>0.&&uGlass.x<=0.){vec3 fn=surfaceHit.faceNormal;fn*=dot(fn,gHV)<0.?-1.:1.;vec3 r=reflect(-gHV,normal);float q=dot(r,fn);if(q<.12){r=normalize(r+fn*(.12-q));normal=normalize(gHV+r);}} // a ripple may not send light into the letter itself
  roughness=max(.045,roughnessFactor);albedo.rgb=gTint;metalness=mix(metalness*gMet,gFm,gFl)*(1.-stain);material.specularIntensity*=1.-stain*mix(.8,.45,uBl2.y);
  vec3 totalEmissiveRadiance=vec3(0.),vViewPosition=gHV;
  ${SHADER.EMIT.replace(/fwidth\(vP\.y\)/g, '.002')}
  emission=totalEmissiveRadiance;
  if(uGlass.x>0.&&max(stain,gOp)>.02&&h31(gHP*713.+float(seed%1021))<max(stain,gOp)){transmission=0.;metalness=0.;}else if(uGlass.x>0.){float dn=mix(uGlass.z,uGlass.w,gGrad);material.attenuationColor=clamp(gTint,vec3(.02),vec3(.995));material.attenuationDistance=mix(1.6,.05,sqrt(clamp(dn,0.,1.)))/max(length(row(17).xyz),1e-6);if(surfaceHit.side>0.&&h31(gHP*913.+float(seed%1021))<dn*dn*.75){transmission=0.;roughness=max(roughness,.25);albedo.rgb=gTint;}else albedo.rgb=mix(vec3(1.),gTint,dn*.35);
   if(uExt.y>0.){material.ior=max(1.02,uGlass.y+float(gCh-1)*uExt.y*.075);}}
 }else if(row(2).w>7.5){vec4 k=textureSampleBarycoord(attributesArray,ATTR_COLOR,surfaceHit.barycoord,surfaceHit.faceIndices.xyz);emission=k.rgb*.85;if(row(3).w>.5){vec4 bm[10],a=row(17),b=row(18),c=row(19);for(int i=0;i<10;i++)bm[i]=row(20+i);float fr=floor(k.a);emission+=beamLight(bm,row(3),row(5),row(4).rgb,vec3(dot(a.xyz,gHP)+a.w,dot(b.xyz,gHP)+b.w,dot(c.xyz,gHP)+c.w),normalize(vec3(dot(a.xyz,normal),dot(b.xyz,normal),dot(c.xyz,normal))),(k.a-fr-.05)/.9,fr*.05,0.)*.85;}
 }else if(row(2).w>6.5){vec4 k=textureSampleBarycoord(attributesArray,ATTR_COLOR,surfaceHit.barycoord,surfaceHit.faceIndices.xyz);vec4 q=row(3),b=row(4);vec3 pc=pow(max(TXA(uv,q.x).rgb,vec3(0.)),vec3(2.2));float hi=max(pc.r,max(pc.g,pc.b)),l=dot(pc,vec3(.3,.59,.11)),gr=smoothstep(.12,.5,(pc.g-max(pc.r,pc.b))/max(hi,.004));pc=mix(pc,b.rgb*l*7.5,gr);float mt=(1.-gr)*smoothstep(.22,.6,l),hot=mt*(1.-smoothstep(.75,1.,l)*.4);pc=mix(pc,pc*vec3(1.12,.92,.62),mt*q.w);albedo.rgb=min(pc*q.y*mix(k.a,1.,.4),vec3(.92));roughness=mix(.62,.26,mt);metalness=mt*.55;emission=(pc*4.2+.012)*k.rgb*(.35+.65*k.a)+pc*hot*q.z*vec3(1.35,1.,.62)*k.a;}
 else if(row(2).w>5.5){normal=normalize(mix(surfaceHit.faceNormal*surfaceHit.side,normal,.6));albedo.rgb=min(pow(albedo.rgb,vec3(.8))*1.12,vec3(.93));}else{float kd=row(2).w;if(kd<2.5||kd>3.5)normal=surfaceHit.faceNormal*surfaceHit.side;if(kd>4.5)albedo.rgb=min(petalCol(uv,albedo.rgb),vec3(.92));else if(kd>3.5)albedo.rgb=min(bladeCol(uv,albedo.rgb*2.4),vec3(.85));else if(kd<1.5)albedo.rgb=min(albedo.rgb*2.4,vec3(.92));else if(kd<2.5)material.ior=2.42+(uExt.y>0.?float(gCh-1)*.07*row(3).x:0.);}
`;
const env = { t: null };
/** Same studio as the live view, plus the key and rim lights painted in as round softboxes, so shadows get soft edges. */
function environment(eng) {
  const L = eng.st.light, W = 1024, H = 512, D = Math.PI / 180; eng.env.key = ''; eng.scene.environment = eng.env.update(L, eng.tex(L.envImg, false));
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false }); fsq(eng.r, eng.env.mat, rt); const src = new Float32Array(W * H * 4); eng.r.readRenderTargetPixels(rt, 0, 0, W, H, src); eng.r.setRenderTarget(null); rt.dispose();
  const o = new Float32Array(W * H * 4), sh = Math.round(eng.scene.environmentRotation.y / 6.2831853 * W), lamps = [[L.keyAz, L.keyEl, eng.key.intensity, L.keyColor, 8], [L.rimAz, L.rimEl, eng.rim.intensity, L.rimColor, 7]].filter(l => l[2] > 0).map(([az, el, I, c, r]) => { const C = new THREE.Color(c), cr = Math.cos(r * D), k = I / (2 * Math.PI * (1 - cr)); return { d: [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)], cr, c0: Math.cos(r * 1.12 * D), v: [C.r * k, C.g * k, C.b * k] }; }), F = new THREE.Color(L.fillColor), f = [F.r, F.g, F.b].map(v => v * L.fillInt / Math.PI);
  for (let y = 0; y < H; y++) { const el = ((y + .5) / H - .5) * Math.PI, ce = Math.cos(el), se = Math.sin(el); for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, j = (y * W + (x + sh + W * 2) % W) * 4, az = ((x + .5) / W - .5) * 6.283185, X = ce * Math.cos(az), Z = ce * Math.sin(az); for (let k = 0; k < 3; k++) o[i + k] = src[j + k] * L.envInt + f[k]; for (const l of lamps) { const c = X * l.d[0] + se * l.d[1] + Z * l.d[2]; if (c > l.c0) { const m = Math.min(1, (c - l.c0) / (l.cr - l.c0)); for (let k = 0; k < 3; k++) o[i + k] += l.v[k] * m; } } o[i + 3] = 1; } }
  // Glass has nothing of its own to show: ring it with light just outside the view, the way bottles are photographed.
  if ([...eng.items.values()].some(it => it.layer.visible && it.meshes.some(m => m.visible && m.userData.p?.glass > 0 && !m.userData.kg && !shell(it, m)))) {
    eng.setCam(null); const q = new THREE.Vector3(), up = new THREE.Vector3(); eng.cam.getWorldDirection(q); up.set(0, 1, 0).applyQuaternion(eng.cam.quaternion); const T = new THREE.Color(L.envTint), k = 1.5 * L.envInt ** .5, rt = new THREE.Vector3().crossVectors(q, up);
    for (let y = 0; y < H; y++) { const el = ((y + .5) / H - .5) * Math.PI, ce = Math.cos(el), se = Math.sin(el); for (let x = 0; x < W; x++) { const az = ((x + .5) / W - .5) * 6.283185, X = ce * Math.cos(az), Z = ce * Math.sin(az), a = Math.acos(Math.min(1, X * q.x + se * q.y + Z * q.z)) / D, u = X * up.x + se * up.y + Z * up.z, g = Math.max(0, Math.min(1, (a - 24) / 9)) * Math.max(0, Math.min(1, (74 - a) / 30)); const i = (y * W + x) * 4; if (a < 34) { const h = Math.max(0, (a - 22) / 12); for (let z = 0; z < 3; z++) o[i + z] *= h; } if (g <= 0) continue; const n = Math.max(.05, Math.sin(a * D)), c = Math.abs(X * rt.x + se * rt.y + Z * rt.z) / n, b = k * g * (.3 + (u / n < -.8 ? .7 : 0) + 1.1 * Math.max(0, (c - .8) / .2) ** .5 * (c > .8 ? 1 : 0) + .75 * (u / n > .86 ? 1 : 0)); o[i] += b * T.r; o[i + 1] += b * T.g; o[i + 2] += b * T.b; } }
  }
  const t = new THREE.DataTexture(o, W, H, THREE.RGBAFormat, THREE.FloatType, THREE.EquirectangularReflectionMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter); t.needsUpdate = true; env.t?.dispose(); return env.t = t;
}
function buildScene(eng) {
  const sc = new THREE.Scene(), v = new THREE.Vector4(); sc.background = null; sc.environment = environment(eng);
  const put = (G, uv, mat, world, row) => { const g = new THREE.BufferGeometry(), n = G.attributes.position.count; g.setAttribute('position', G.attributes.position); g.setAttribute('normal', G.attributes.normal); g.setIndex(G.index); { const o = new Float32Array(n * 4), K = G.attributes.aChip; for (let i = 0; i < n; i++) { if (uv) { o[i * 4] = uv.getX(i); o[i * 4 + 1] = uv.getY(i); } if (K) { o[i * 4 + 2] = K.getY(i); o[i * 4 + 3] = K.getZ(i); } } g.setAttribute('uv', new THREE.BufferAttribute(o, 4)); } g.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); { const T = new Float32Array(n * 4), K = G.attributes.aKd; if (K) for (let i = 0; i < n; i++) T[i * 4 + 3] = K.getX(i); g.setAttribute('tangent', new THREE.BufferAttribute(T, 4)); } if (G.attributes.color) { const c = new Float32Array(n * 4).fill(1), K = G.attributes.color; for (let i = 0; i < n; i++) { c[i * 4] = K.getX(i); c[i * 4 + 1] = K.getY(i); c[i * 4 + 2] = K.getZ(i); if (K.itemSize > 3) c[i * 4 + 3] = K.getW(i); } g.setAttribute('color', new THREE.BufferAttribute(c, 4)); }
    if (G.attributes.aChip && mat.userData.cl) { const c = new Float32Array(n * 4), K = G.attributes.aChip, L = G.attributes.aCl, C = mat.userData.cl; for (let i = 0; i < n; i++) { const w = [L.getX(i), L.getY(i), L.getZ(i), L.getW(i), K.getW(i)]; for (let j = 0; j < 5; j++) { c[i * 4] += C[j].r * w[j]; c[i * 4 + 1] += C[j].g * w[j]; c[i * 4 + 2] += C[j].b * w[j]; } c[i * 4 + 3] = K.getX(i); } g.setAttribute('color', new THREE.BufferAttribute(c, 4)); }
    if (G.attributes.aBare) { const c = new Float32Array(n * 4).fill(1), K = G.attributes.aBare; for (let i = 0; i < n; i++) c[i * 4 + 3] = 1 - K.getX(i); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); }
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.matrix.copy(world); mat.userData.row = row; sc.add(m); };
  const tex = [], ch = (it, G) => it.warp?.chain ? bakeChain(G, it.warp.chain, it.warp.M) : G; let tris = 0;
  for (const it of eng.items.values()) {
    if (!it.layer.visible) continue; it.group.updateMatrixWorld(true);
    for (const m of it.meshes) {
      if (!m?.visible || !m.geometry.index || m.geometry.index.count < 4 || shell(it, m)) continue; if (m.userData.hollow) continue; const s = m.material, u = s.userData.u, p = m.userData.p, gl = p.glass > 0, M = new THREE.MeshPhysicalMaterial({ metalness: gl ? 0 : s.metalness, roughness: s.roughness, clearcoat: gl ? 0 : s.clearcoat, clearcoatRoughness: Math.max(.07, s.clearcoatRoughness), iridescence: s.iridescence, iridescenceIOR: s.iridescenceIOR, sheen: s.sheen, sheenRoughness: s.sheenRoughness, side: THREE.DoubleSide, transmission: gl ? p.glass : 0, ior: gl ? p.ior : p.mirror > 0 && s.metalness < .5 ? (f => (1 + f) / (1 - f))(Math.sqrt(.04 + .51 * p.mirror)) : 1.5, attenuationDistance: 1, specularIntensity: Math.min(1, p.env) });
      if (!gl && p.mirror > 0 && s.metalness < .5) M.roughness = s.clearcoatRoughness; /* a mirror glaze */ M.color.copy(s.color); M.sheenColor.copy(s.sheenColor); M.iridescenceThicknessRange = [...s.iridescenceThicknessRange]; const tx = u.uTexP.value.x > .5 ? u.uTex.value : null; if (tx && !tex.includes(tx)) tex.push(tx);
      const d = new Float32Array(WIDTH * 4), inv = m.matrixWorld.clone().invert().elements; d.set([...rainU.uRnA.value.toArray(), ...rainU.uRnB.value.toArray()], 87 * 4); ROWS.forEach((k, i) => { const q = u[k].value; if (q.isColor) d.set([q.r, q.g, q.b], i * 4); else if (q.isVector2) d.set([q.x, q.y], i * 4); else d.set([q.x, q.y, q.z, q.w], i * 4); });
      d[7] = u.uSeed.value; d[12 * 4 + 2] = u.uGlassEdge.value; for (let r = 0; r < 3; r++) d.set([inv[r], inv[4 + r], inv[8 + r], inv[12 + r]], (17 + r) * 4); d[15 * 4] = tx ? tex.indexOf(tx) + 1 : 0; for (let r = 0; r < 3; r++) { const a = u.uLa.value[r], b = u.uLb.value[r], c = u.uLc.value[r]; d.set([a.x, a.y, a.z, a.w], (20 + r) * 4); d.set([b.x, b.y, b.z, b.w], (23 + r) * 4); d.set([c.r, c.g, c.b, 0], (26 + r) * 4); }
      d.set(u.uFl.value.toArray(), 58 * 4); d.set(u.uMx.value.toArray(), 83 * 4); d.set(u.uBk.value.toArray(), 84 * 4); d.set([u.uBk2.value.x, u.uBk2.value.y], 85 * 4); d.set(u.uWt.value.toArray(), 86 * 4); ['uMa', 'uMb', 'uMc'].forEach((k, j) => u[k].value.forEach((q, i) => d.set(q.toArray(), (59 + j * 8 + i) * 4)));
      { const a = u.uBl.value, b = u.uBl2.value, c = u.uBlC.value; d.set([a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, c.r, c.g, c.b, 0], 29 * 4); ['uSc', 'uSc2', 'uSc3', 'uZn', 'uZn2', 'uSc4', 'uBare'].forEach((k, i) => { const q = u[k].value; d.set([q.x, q.y, q.z, q.w], (32 + i) * 4); }); const g = u.uSg.value, s = u.uSgC.value; d.set([g.x, g.y, g.z, g.w, s.r, s.g, s.b, 0], 39 * 4); const ht = u.uHt.value; d.set([ht.x, ht.y, ht.z, ht.w], 41 * 4); ['uLz', 'uLz2', 'uDu'].forEach((k, i) => { const q = u[k].value; d.set([q.x, q.y, q.z, q.w], (42 + i) * 4); }); ['uLzC', 'uDuC'].forEach((k, i) => { const q = u[k].value; d.set([q.r, q.g, q.b, 0], (45 + i) * 4); }); { const b = u.uBd.value, a = u.uH1.value, c = u.uH2.value; d.set([b.x, b.y, b.z, b.w, a.r, a.g, a.b, 0, c.r, c.g, c.b, 0], 47 * 4); const g = u.uRg.value; d.set([g.x, g.y, g.z, g.w], 50 * 4); const h = u.uCh.value, f = u.uChC.value, k = u.uCkC.value; d.set([h.x, h.y, h.z, h.w, f.r, f.g, f.b, 0, k.r, k.g, k.b, 0, ...u.uChA.value.toArray(), u.uChM.value, ...u.uChH.value.toArray(), 0, ...u.uChV.value.toArray(), ...u.uChG.value.toArray(), 0], 51 * 4); if (h.w > 0) M.userData.cl = u.uCl.value; } }
      tris += m.geometry.index.count / 3; { const G = ch(it, bakeFly(m.geometry, m.userData.fly && it.air)); put(G, G.attributes.aInfo, M, m.matrixWorld, d); if (m.userData.fly) for (const g of bakeTail(m, it.air)) { tris += g.index.count / 3; put(ch(it, g), g.attributes.aInfo, M, m.matrixWorld, d.slice()); } }
    }
    it.grow?.children.forEach(m => { const d = new Float32Array(WIDTH * 4); const kd = m.userData.kind; d[11] = m.userData.leaf || (kd === 'gem' ? 2 : kd === 'metal' || kd === 'ferro' ? 3 : kd === 'cloud' ? 8 : 1); d[12] = it.layer.grow.gemFire; const G = kd === 'cloud' ? lightCloud(m, bakeInst(m)) : m.isInstancedMesh ? bakeInst(m) : m.userData.fur ? bakeFur(m, 260000, 3, it.grow.worldToLocal(eng.cam.getWorldPosition(new THREE.Vector3())).toArray(), .35) : bakeBlades(m); if (kd === 'cloud') beamRows(m, d, it.grow.matrixWorld.clone().invert()); if (m.userData.fur) d[11] = 6; tris += G.index.count / 3; put(ch(it, G), m.userData.leaf ? G.attributes.uv : null, kd === 'gem' ? new THREE.MeshPhysicalMaterial({ color: m.material.color, vertexColors: true, roughness: .02, transmission: 1, ior: 2.42, side: THREE.DoubleSide, attenuationDistance: 1 }) : kd === 'cloud' ? new THREE.MeshPhysicalMaterial({ color: m.material.color, metalness: m.material.metalness, roughness: m.material.roughness, clearcoat: m.material.clearcoat, side: THREE.DoubleSide }) : kd ? new THREE.MeshPhysicalMaterial({ color: m.material.color, metalness: 1, roughness: .1, side: THREE.DoubleSide }) : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide }), it.grow.matrixWorld, d); });
  }
  for (const it of eng.items.values()) if (it.layer.visible) for (const f of [it.flow, it.rain, it.dew, it.fill, it.goo]) if (f?.g.visible && (f.K.rate || f.p.amount > 0)) { const d = new Float32Array(WIDTH * 4), G = f.bake(1100); d[11] = 3; f.g.updateWorldMatrix(true, false); if (!G.index.count) continue; tris += G.index.count / 3; put(G, null, f.plain(), f.g.matrixWorld, d); if (f.hollow) { const [H, m] = f.hollow(), e = d.slice(); if (H.index.count) { tris += H.index.count / 3; put(H, null, m, f.g.matrixWorld, e); } } }
  for (const it of eng.items.values()) if (it.layer.visible && it.chip?.g.visible) { const c = it.chip; c.g.updateWorldMatrix(true, true); for (const { kind, G } of c.parts(G => ch(it, G))) { const d = new Float32Array(WIDTH * 4), q = c.U.uQ.value, b = c.U.uBoard.value; d[11] = kind < 2 ? 7 : 3; d.set([q.x + kind, q.y, q.z, q.w, b.r, b.g, b.b, 0], 12); const m = new THREE.MeshPhysicalMaterial({ roughness: .4, metalness: 0, side: THREE.DoubleSide, vertexColors: kind === 2 || kind > 4 }); if (kind > 4) { m.metalness = kind < 7 ? 1 : 0; m.roughness = [.12, .34, .46, .3][kind - 5]; } if (kind === 4) { const e = m.clone(); e.color.set('#120a04'); e.emissiveIntensity = c.U.uTq.value.x * 1.3; for (const C of [c.U.uTr.value, c.U.uTr2.value]) { const K = G.attributes.color, id = []; for (let i = 0; i < G.index.count; i += 3) { const v = G.index.getX(i); if (Math.abs(K.getX(v) - C.r) + Math.abs(K.getY(v) - C.g) + Math.abs(K.getZ(v) - C.b) < 1e-4) id.push(v, G.index.getX(i + 1), G.index.getX(i + 2)); } if (!id.length) continue; const g = G.clone(), q = e.clone(); g.setIndex(id); g.deleteAttribute('color'); q.emissive.copy(C).lerp(new THREE.Color('#ffffff'), .14); tris += id.length / 3; put(g, null, q, c.g.matrixWorld, d.slice()); if (c.U.uTr.value.equals(c.U.uTr2.value)) break; } continue; } if (kind === 3) { for (let k = 0; k < 4; k++) { const C = c.U.uC.value[k], K = G.attributes.color, id = []; for (let i = 0; i < G.index.count; i += 3) { const v = G.index.getX(i); if (Math.abs(K.getX(v) - C.r) + Math.abs(K.getY(v) - C.g) + Math.abs(K.getZ(v) - C.b) < 1e-4) id.push(v, G.index.getX(i + 1), G.index.getX(i + 2)); } if (!id.length) continue; const g = G.clone(); g.setIndex(id); g.deleteAttribute('color'); const e = m.clone(); e.color.copy(C); e.emissive.copy(C).lerp(new THREE.Color('#ffffff'), .45); e.emissiveIntensity = 2.5; tris += id.length / 3; put(g, null, e, c.g.matrixWorld, d.slice()); } continue; } tris += G.index.count / 3; put(G, G.attributes.uv, m, c.g.matrixWorld, d); } }
  if (eng.orb.visible) { const o = eng.orb.clone(); o.matrixAutoUpdate = false; o.matrix.makeTranslation(o.position); o.decay = 2; sc.add(o); }
  sc.updateMatrixWorld = () => sc.children.forEach(c => c.matrixWorld.copy(c.matrix)); return { sc, tex, tris };
}
/** The clear case around electronics: laid over the traced picture by the live shader, so the thick wall and its soft lights stay as seen. */
const shell = (it, m) => it.chip?.g.visible && m?.visible && m.userData.p?.glass > .3;
const lib = () => import('three-gpu-pathtracer');
const JOIN = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { a: { value: null }, b: { value: null } }, fragmentShader: 'varying vec2 vUv;uniform sampler2D a,b;void main(){vec4 p=texture2D(a,vUv),f=texture2D(b,vUv);gl_FragColor=f+p*(1.-clamp(f.a,0.,1.));}' });
const SHOW = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { a: { value: null } }, fragmentShader: 'varying vec2 vUv;uniform sampler2D a;void main(){gl_FragColor=texture2D(a,vUv);}' });

export class Real {
  constructor(eng) { this.eng = eng; }
  async setup(w, h) {
    this.eng.settle(); for (const it of this.eng.items.values()) this.eng.pull(it, this.eng.pose); // the moment on screen, also after a rebuild
    await Promise.all([scansReady(), this.eng.env.ready(), this.eng.world.field.ready()]); const { WebGLPathTracer } = await lib(), eng = this.eng, r = eng.r; this.w = w; this.h = h;
    if (!this.pt) {
      const pt = this.pt = new WebGLPathTracer(r); pt.renderToCanvas = false; pt.synchronizeRenderSize = false; pt.renderDelay = 0; pt.rasterizeScene = false; pt.textureSize.set(4, 4);
      const m = pt._pathTracer.material; m.uniforms.uMats = { value: null }; m.uniforms.uTex = { value: null }; m.uniforms.uScan = scanU;
      const rep = (s, a, b) => { if (!s.includes(a)) throw Error('Bộ render không khớp phiên bản'); return s.replace(a, () => b); };
      let f = m.fragmentShader; f = rep(f, 'struct Ray {', '\n#ifndef saturate\n#define saturate(a) clamp(a,0.,1.)\n#endif\n#define TXA(u,l) textureLod(uScan,vec3(u,l),0.)\n#define CHLIT gLi\n#define TXL(u,l) TXA(u,l)\n#define FW(x) 0.\n#define VDIR gHV\n#define GEON gGN\n' + globals() + LOAD + '\nstruct Ray {');
      f = rep(f, 'uniform sampler2DArray iesProfiles;', '\n#define iesProfiles attributesArray\n'); // unused, and WebGL allows only 16 textures
      f = rep(f, 'uniform sampler2DArray textures;', '\n#define textures attributesArray\n'); // our materials carry no maps of the library's own kind
      // the library squares a negative number with pow() here, which is NaN on many GPUs and blacked out every coated surface
      f = rep(f, 'float f0 = iorRatioToF0( ior );', 'float f0 = .04;');
      f = rep(f, 'float F = schlickFresnel( dot( wi, wh ), f0 );', 'float F = schlickFresnel( clamp( dot( wi, wh ), 0., 1. ), f0 );');
      f = rep(f, 'normal *= surfaceHit.side;', SURFACE() + '\nnormal *= surfaceHit.side;');
      f = rep(f, 'SurfaceRecord surf;\n						if (', 'SurfaceRecord surf; gHP=ray.origin+ray.direction*surfaceHit.dist; gHV=-ray.direction; gMI=int(materialIndex);\n						if (');
      f = rep(f, 'scatterRec = bsdfSample( - ray.direction, surf );', `if((surf.transmission>0.&&uExt.y>0.||uRg.w>0.&&surf.transmission<=0.&&row(2).w<.5)&&!gMasked){gMasked=true;state.throughputColor*=gCh==0?vec3(3.,0.,0.):gCh==1?vec3(0.,3.,0.):vec3(0.,0.,3.);}
bool gls=surf.transmission>.5;
      if(gls){vec3 V=-ray.direction,N=surf.normal;if(dot(N,V)<=0.)N=surf.faceNormal;vec3 H=normalize(N+sampleSphere(rand2(13))*surf.roughness);float e=surf.eta,c=clamp(dot(V,H),0.,1.),s2=e*e*(1.-c*c),F=1.;
       if(s2<1.){float ct=sqrt(1.-s2),n=1./e,rs=(c-n*ct)/(c+n*ct),rp=(n*c-ct)/(n*c+ct);F=.5*(rs*rs+rp*rp);}
       bool rf=rand(15)<F;scatterRec.direction=rf?reflect(-V,H):normalize(refract(-V,H,e));scatterRec.pdf=1e5;scatterRec.specularPdf=1e5;scatterRec.color=(rf?vec3(1.):sqrt(max(surf.color,vec3(0.))))*1e5;}
      else scatterRec = bsdfSample( - ray.direction, surf );`);
      // exact dielectric: the library's own transmission lobe loses most of the light inside closed shapes
      f = rep(f, 'gl_FragColor.rgb += directLightContribution(', 'if(!gls)gl_FragColor.rgb += directLightContribution(');
      f = rep(f, 'if ( scatterRec.pdf <= 0.0 ||', 'if ( ! gls && ( scatterRec.pdf <= 0.0 ||');
      f = rep(f, 'surf.normal, surf.faceNormal ) ) {', 'surf.normal, surf.faceNormal ) ) ) {');
      f = rep(f, 'if ( ( isTransmissiveRay || isBelowSurface )', 'if ( ( isTransmissiveRay || isBelowSurface || gls )');
      f = rep(f, 'gl_FragColor = vec4( 0, 0, 0, 1 );', 'gl_FragColor = vec4( 0, 0, 0, 1 ); gMasked=false; gCh=(int(h31(vec3(gl_FragCoord.xy,3.))*3.)+seed)%3;');
      // a ray that misses everything leaves a hole; light that crossed glass stays, and the backdrop shows through by what is left
      f = rep(f, 'gl_FragColor.rgb += sampleBackground( ray.direction, rand2( 2 ) ) * state.throughputColor;\n								gl_FragColor.a = backgroundAlpha;', 'if(state.firstRay){gl_FragColor=vec4(0.);}else{gl_FragColor.rgb+=sampleBackground(ray.direction,rand2(2))*state.throughputColor;gl_FragColor.a=1.-clamp(dot(state.throughputColor,vec3(.333)),0.,1.)*.85;}');
      f = rep(f, 'gl_FragColor.a *= opacity;', 'float pk=max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b));if(!(pk<1e9))gl_FragColor=vec4(0.,0.,0.,1.);else if(pk>14.)gl_FragColor.rgb*=14./pk;\n gl_FragColor.a *= opacity;');
      m.fragmentShader = f;
      pt._pathTracer._blendQuad.material.fragmentShader = 'uniform float opacity;uniform sampler2D target1,target2;varying vec2 vUv;void main(){gl_FragColor=mix(texture2D(target1,vUv),texture2D(target2,vUv),opacity);}';
      pt.bounces = 7; pt.transmissiveBounces = 24; pt.filterGlossyFactor = .35;
    }
    const pt = this.pt, { sc, tex, tris } = buildScene(eng); this.tris = tris; eng.setCam(null); this.cam = eng.cam.clone();
    pt.setScene(sc, this.cam); const n = pt._materials.length, d = new Float32Array(WIDTH * 4 * n); pt._materials.forEach((m, i) => d.set(m.userData.row, i * WIDTH * 4)); this.table?.dispose(); const t = this.table = new THREE.DataTexture(d, WIDTH, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
    const u = pt._pathTracer.material.uniforms; u.uMats.value = t; this.pics?.dispose(); u.uTex.value = this.pics = stackTex(tex);
    sc.children.forEach(c => { c.geometry?.dispose(); }); pt._pathTracer.setSize(w, h); pt._pathTracer.alpha = true; pt.tiles.set(4, 4); this.overlay();
  }
  /** Fire, smoke, sparkles and catch-shadows still come from the live renderer, hidden behind the solid shapes. */
  overlay(alpha) {
    const e = this.eng, r = e.r; e.world.before(this.w, this.h, { full: true, alpha }); this.fx?.dispose(); this.fx = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples: 4 }); this.sum?.dispose(); this.sum = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: false }); const M = [];
    for (const it of e.items.values()) { it.meshes.forEach(m => M.push(m.material)); it.grow?.children.forEach(m => M.push(m.material)); for (const f of [it.flow, it.rain, it.dew, it.fill]) if (f?.g.visible) { M.push(f.sheet.material); if (f.fling) M.push(f.fling.m.material); if (f.K.rate) M.push(f.shell.material); } if (it.goo?.g.visible) M.push(it.goo.m.material, it.goo.fling.m.material); if (it.slime?.g.visible) M.push(it.slime.m.material); // the threads of a slime film are laid over live, like the film itself
      if (it.chip?.g.visible) { M.push(it.chip.body.material); it.chip.shade.material.visible = false; } it.fx.tick(e.t, this.h, e.pose, e.st.anim); }
    const see = e.world.on ? [...new Set(M)].filter(m => m.transparent && m.depthWrite) : []; see.forEach(m => { m.transparent = false; }); // blood hanging beside a letter has to hold its place before the sky is drawn
    M.forEach(m => { m.colorWrite = false; }); r.setRenderTarget(this.fx); r.setClearColor(0, 0); r.clear(); r.render(e.scene, e.cam); r.shadowMap.autoUpdate = true; r.setRenderTarget(null); M.forEach(m => { m.colorWrite = true; }); see.forEach(m => { m.transparent = true; }); for (const it of e.items.values()) if (it.chip) it.chip.shade.material.visible = true;
  }
  get samples() { return this.pt.samples; }
  /** Trace one tile and wait for the GPU, so the page stays responsive. Returns milliseconds spent. */
  async tile() {
    const gl = this.eng.r.getContext(), t = performance.now(); this.pt.renderSample(); const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const ch = this.ch ||= new MessageChannel(), next = () => new Promise(r => { ch.port1.onmessage = r; ch.port2.postMessage(0); });
    for (;;) { const q = gl.clientWaitSync(s, 0, 0); if (q === gl.ALREADY_SIGNALED || q === gl.CONDITION_SATISFIED || q === gl.WAIT_FAILED) break; await next(); } gl.deleteSync(s); return performance.now() - t;
  }
  /** Clear cases first; slime films are too thin to trace cleanly, so the live shader lays them over the traced picture and bends that picture through them. */
  wet() {
    const e = this.eng, r = e.r, its = [...e.items.values()].filter(i => i.layer.visible), S = its.filter(i => i.slime?.g.visible).map(i => i.slime.m).concat(its.flatMap(i => i.meshes.filter(m => shell(i, m)))); if (!S.length) return this.sum.texture;
    const mk = o => new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, ...o }), fit = (k, o) => { if (this[k]?.width !== this.w || this[k].height !== this.h) { this[k]?.dispose(); this[k] = mk(o); } return this[k]; };
    const back = fit('wetB', { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), out = fit('wetO', { samples: 4 }), hide = [], M = []; SHOW.uniforms.a.value = this.sum.texture; fsq(r, SHOW, back); gooU.tB.value = back.texture; gooU.uRes.value.set(this.w, this.h);
    e.scene.traverse(m => { if ((m.isMesh || m.isPoints) && !S.includes(m) && m.visible) { if (m.material.transparent || m === e.catch) { hide.push(m); m.visible = false; } else M.push(m.material); } }); M.forEach(m => { m.colorWrite = false; });
    r.setRenderTarget(out); r.setClearColor(0, 0); r.clear(); fsq(r, SHOW, out); r.setRenderTarget(out); const ac = r.autoClear; r.autoClear = false; r.render(e.scene, e.cam); r.autoClear = ac; r.setRenderTarget(null);
    M.forEach(m => { m.colorWrite = true; }); hide.forEach(m => { m.visible = true; }); return out.texture;
  }
  compose(target, o = {}) {
    const e = this.eng, r = e.r; JOIN.uniforms.a.value = this.pt.target.texture; JOIN.uniforms.b.value = this.fx.texture; fsq(r, JOIN, this.sum);
    const im = e.st.bg.kind === 'image' ? e.tex(e.st.bg.img, false) : null; e.post.size(this.w, this.h); e.setCam(null); const src = this.wet();
    e.post.render(target, e.scene, e.cam, e.st, { src, world: e.world, fade: fadeAt(e.st.anim, e.pose), frame: [0, 0, 1, 1], aspect: e.aspect(), focus: e.dist - e.st.fx.dofFocus - (e.size.z / 2) * .6, bgImg: im, bgAsp: im?.asp, seed: 3, alpha: o.alpha, straight: o.straight, flip: o.flip });
  }
  /** Show the current state inside the frame on screen. */
  show() {
    const e = this.eng, r = e.r, c = r.domElement, f = e.frameRect(c.width, c.height); if (!this.view || this.view.width !== this.w || this.view.height !== this.h) { this.view?.dispose(); this.view = new THREE.WebGLRenderTarget(this.w, this.h, { depthBuffer: false }); }
    this.compose(this.view); r.setRenderTarget(null); r.setClearColor(0, 1); r.clear(); SHOW.uniforms.a.value = this.view.texture; r.setViewport(f[0], f[1], f[2], f[3]); fsq(r, SHOW, null); r.setViewport(0, 0, c.width, c.height);
  }
  pixels(alpha) {
    const w = this.w, h = this.h, rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }), px = new Uint8Array(w * h * 4), wet = alpha && this.eng.world.on; if (wet) this.overlay(true); this.compose(rt, { alpha, straight: true, flip: true }); this.eng.r.readRenderTargetPixels(rt, 0, 0, w, h, px); this.eng.r.setRenderTarget(null); rt.dispose(); if (wet) this.overlay(); return px;
  }
}
