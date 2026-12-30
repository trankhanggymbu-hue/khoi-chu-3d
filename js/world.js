// Surroundings the letters stand in. Water: a plane to the horizon with a real mirror picture of the scene, moving waves, rings where the letters touch it, and drops.
import * as THREE from 'three';
import { fsq, VS } from './env.js';
import { windU, setPose } from './motion.js';
import { runWarp } from './warp.js';
import { Land } from './land.js';
import { Storm, RINGS, ringU } from './storm.js';
import { rainU } from './wetskin.js';
import { N, LOW, waterU, WAVES } from './waves.js';
import { Wall, WALL_IN, wallU } from './wall.js';
export { waterU, WAVES };

const DROPS = 8, HITS = 260, MOST = 420, LAST = 8, CLEAR = new THREE.Color('#cdd2da'), TAU = Math.PI * 2, rnd = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const col = v => ({ value: new THREE.Color(v) });
/** Used inside the letter materials: ripples of light seen in, and thrown onto, whatever faces the water. */
export const WATER_ON = `uniform vec4 uWat;uniform vec3 uWatC;` + WAVES + `
void waterLight(vec3 P,vec3 nn,vec3 V,float rough,inout vec3 rad,inout vec3 irr){
 vec3 wp=cameraPosition+(vec4(P,0.)*viewMatrix).xyz,wn=(vec4(nn,0.)*viewMatrix).xyz,wr=(vec4(reflect(-V,nn),0.)*viewMatrix).xyz;float up=max(wp.y-uWat.y,0.),v;
 float low=smoothstep(.12,-.35,wr.y);if(low>0.){float t=min(up/max(-wr.y,.06),7.);vec4 w=waterAt(wp.xz+wr.xz*t,vec2(1.,0.),vec2(.02+rough*t*.6),v);float c=smoothstep(.25,.0,abs(w.w-.15)*(1.+.6*w.w))*exp(-t*.28);rad*=1.+uWat.x*low*.55*clamp((w.x+w.y)*uWat.z,-1.,1.);rad+=uWatC*uWat.x*low*c*.75*(1.-.7*rough);}
 vec4 q=waterAt(wp.xz*1.6+vec2(up*.5,-up*.35),vec2(1.,0.),vec2(.02),v);irr+=uWatC*uWat.x*2.2*pow(clamp(1.-abs(q.w-.1),0.,1.),5.)*exp(-up*.9)*clamp(.55-wn.y,0.,1.);}
`;
const SKY = `uniform vec3 uTop,uMid,uHor,uSea;uniform float uSkyH,uHalf;
vec3 skyAt(vec3 d){float e=d.y/max(length(d.xz),1e-3)/(2.*uHalf)/uSkyH;e=max(e,0.);return mix(mix(uHor,uMid,smoothstep(0.,.52,e)),uTop,smoothstep(.36,1.05,e));}
float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
`;
const q4 = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;' + f, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const rt = (n, o = {}) => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
const S = 256;

export class World {
  constructor(eng) {
    this.eng = eng; this.on = this.wet = this.land = false; this.fsq = (m, t) => fsq(eng.r, m, t); this.y = 0; this.t = 0;
    this.pal = { uTop: col('#000'), uMid: col('#000'), uHor: col('#000'), uSea: col('#000'), uSkyH: { value: 1 }, uHalf: { value: .25 } };
    const g = this.g = new THREE.Group(); g.visible = false; g.name = 'world'; g.renderOrder = 1e3; // after every other group too
    this.skyM = new THREE.ShaderMaterial({ depthWrite: false, uniforms: { ...this.pal, uInv: { value: new THREE.Matrix4() }, uRot: { value: new THREE.Matrix4() }, uStar: { value: 0 }, uT: { value: 0 }, uShow: { value: 1 }, uSunD: { value: new THREE.Vector3(0, 0, -1) }, uSunC: col('#000') },
      vertexShader: 'varying vec2 vC;void main(){vC=position.xy;gl_Position=vec4(position.xy,1.,1.);}',
      fragmentShader: `varying vec2 vC;uniform mat4 uInv,uRot;uniform float uStar,uT,uShow;uniform vec3 uSunD,uSunC;${SKY}void main(){if(uShow<.5)discard;vec4 v=uInv*vec4(vC,1.,1.);vec3 d=normalize((uRot*vec4(v.xyz/v.w,0.)).xyz),c=skyAt(d);{float s=max(dot(d,uSunD),0.);c+=uSunC*(.3*pow(s,26.)+.35*pow(s,110.));}
       if(uStar>0.&&d.y>0.){vec2 q=vec2(atan(d.x,-d.z),d.y/max(length(d.xz),1e-3))*(26./uHalf*.25),id=floor(q),f=fract(q);float px=max(length(fwidth(q)),1e-4),r=hh(id+3.),s=step(1.-.22*uStar,r);vec2 o=.2+.6*vec2(hh(id+9.),hh(id+17.));float b=hh(id+31.);c+=s*vec3(.95,.93,1.)*smoothstep(1.35,.3,length((f-o))/px/(.6+.9*b))*(.12+1.1*b*b*b)*(.75+.25*sin(uT*(1.+2.*b)+r*400.))*smoothstep(.02,.3,d.y/(2.*uHalf));}
       c+=(hh(gl_FragCoord.xy)-.5)*.0035*sqrt(max(max(c.r,c.g),c.b)+.0002)*2.;gl_FragColor=vec4(max(c,vec3(0.)),2.);}` });
    const sky = this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skyM); sky.frustumCulled = false; sky.renderOrder = 1e4; // after the letters, so a traced picture finds holes where they stand
    this.seaM = new THREE.ShaderMaterial({ uniforms: { ...this.pal, ...ringU, uWv: waterU.uWv, uMir: { value: null }, uMVP: { value: new THREE.Matrix4() }, uMs: { value: new THREE.Vector2(1, 1) }, uCon: { value: null }, uBox: { value: new THREE.Vector4(0, 0, 1, 0) }, uC: { value: new THREE.Vector3() }, uPx: { value: .001 }, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uRg: { value: new THREE.Vector4() }, uLine: col('#fff'), uPond: { value: null }, uInk: { value: null }, uHit: { value: 0 }, uTaps: { value: 10 }, uGlass: { value: 0 }, uSat: { value: 1 }, ...wallU },
      vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 vW;uniform sampler2D uMir,uCon,uPond,uInk;uniform float uHit;uniform mat4 uMVP;uniform vec2 uMs;uniform vec4 uBox,uA,uB,uRg;uniform vec3 uC,uLine;uniform float uPx,uTaps,uGlass,uSat;${SKY}${WAVES}${WALL_IN}${RINGS}
      // uA: mirror strength, sky in the mirror, fine roughness, lines; uB: mist, rim at the letters, letters fade, -; uRg: rings, ring wavenumber, ring phase, -
      void main(){vec3 E=cameraPosition-vW;float D=length(E);vec3 V=E/D;float gz=max(V.y,.012);vec2 vd=normalize(E.xz+1e-5);float px=D*uPx,vr;vec4 w=waterAt(vW.xz,vd,vec2(px/gz,px),vr);vec2 g=w.xy;
       vec2 cu=(vW.xz-uBox.xy)/(2.*uBox.z)+.5;float cd=9.,crest=0.;vec4 ink=vec4(0.);if(all(greaterThan(cu,vec2(.01)))&&all(lessThan(cu,vec2(.99)))){vec4 c=texture2D(uCon,cu);vec2 e=min(cu,1.-cu);cd=c.r+(1.-smoothstep(.01,.12,min(e.x,e.y)))*2.*uU;
        float a=uRg.x*exp(-cd/(.55*uU))*smoothstep(0.,.05*uU,cd),z=uRg.y*max(abs(dot(c.gb,vd))*px/gz,px);z=exp(-.3*z*z);float ph=cd*uRg.y-uRg.z+1.4*w.w;a*=.55+.45*sin(vW.x*3.1/uU+w.w*2.)*sin(vW.z*2.3/uU);g+=c.gb*a*(cos(ph)+.55*cos(ph*.61+1.3*w.w+2.))*z;
        if(uHit>0.){vec4 pd=vec4(0.);for(int i=0;i<6;i++){vec2 e=cu+vd*(float(i)-2.5)/6.*px/gz/(2.*uBox.z);pd+=textureLod(uPond,e,0.);ink+=textureLod(uInk,e,0.);}pd/=6.;ink/=6.;crest=pd.b;vec2 r=pd.rg;float q=46./uU*max(abs(dot(r/max(length(r),1e-5),vd))*px/gz,px);g+=r*exp(-.3*q*q);}}
       if(uRn.x>0.){vec3 z=rainRings(vW.xz,px/sqrt(gz),uU);g+=z.xy;crest+=z.z*.5;vr+=min(uRn.x,1.6)*.0016*smoothstep(3.,16.,D/uU);}
       float sg=sqrt(uA.z*uA.z+vr*.8),j=hh(gl_FragCoord.xy+.5)*6.2832;vec3 nf=normalize(vec3(cameraPosition.x-uC.x,0.,cameraPosition.z-uC.z)+1e-5);vec4 L=vec4(0.),ws=vec4(0.);vec3 K=vec3(0.),wm=vec3(0.);float wt=0.;
       for(int i=0;i<24;i++){if(float(i)>=uTaps)break;float f=(float(i)+.5)/uTaps,q=sqrt(-2.*log(1.-f*.97)),a=float(i)*2.39996+j;vec2 s=g+sg*q*vec2(cos(a),sin(a))*.7;vec3 n=normalize(vec3(-s.x,1.,-s.y)),r=reflect(-V,n);r.y=abs(r.y)+.002;
        float T=dot(uC-vW,nf)/min(dot(r,nf),-1e-3);T=T>.05*uU?min(T,14.*uU):.12*uU;vec4 p=uMVP*vec4(vW+r*T,1.);vec2 u=p.xy/p.w*.5+.5;float ld=log2(1.+sg*T*2.2/sqrt(uTaps)/(p.w*uPx)*.9);vec2 b=smoothstep(vec2(0.),vec2(.02),u)*smoothstep(vec2(0.),vec2(.02),1.-u);
        L+=min(textureLod(uMir,u,ld),vec4(6.))*b.x*b.y;if(uRoom>.5){vec2 q2;float b2,t2;ws+=wallTap(vW,normalize(r),(sg*1.6/sqrt(uTaps)+uPx/sqrt(gz)),q2,b2,t2);wm+=vec3(q2,b2);wt+=t2;}else K+=skyAt(normalize(r));}
       L/=uTaps;K/=uTaps;if(uRoom>.5){wm/=uTaps;K=coat(ws/uTaps,wm.xy,wm.z,D+wt/uTaps-uOd,.25);} // the tiles, broken up by the waves
       float c=clamp(1.-dot(V,normalize(vec3(-g.x,1.,-g.y))),0.,1.),F=clamp(uA.x*mix(.32,1.,c*c*c),0.,1.),k=V.y/max(length(V.xz),1e-3)/(2.*uHalf);
       if(uGlass<.5)L.rgb=max(mix(vec3(dot(L.rgb,vec3(.2126,.7152,.0722))),L.rgb,uSat),vec3(0.)); // the letters mirrored in the tones they are shown in
       if(uGlass>.5){float q=(1.-exp(-ink.a))*(1.-clamp(L.a,0.,1.)*F);gl_FragColor=vec4(L.rgb*F+ink.rgb/max(ink.a,1e-4)*.55*q,clamp(L.a,0.,1.)*F+q);return;}
       float la=clamp(L.a,0.,1.);vec3 body=mix(uHor,uSea,smoothstep(0.,.42,k));body*=1.+clamp(dot(g,vd)*2.6,-.5,.7)*(1.-exp(-k*14.));
       float dye=1.-exp(-ink.a);vec3 dc=ink.rgb/max(ink.a,1e-4)*(.42+.8*dot(uTop*.25+uMid*.35+uHor*.4,vec3(.3,.5,.2)))*mix(1.25,.55,dye);body=mix(body,dc,dye); // blood and slime clouding the water
       vec3 o=mix(body,K,F*uA.y);o=o*(1.-la*F)+L.rgb*F;o*=1.-.38*exp(-cd/(.09*uU));
       if(uA.w>0.){float m=smoothstep(-.35,.5,sin(vW.x*.9/uU+w.w*1.7)+.6*sin(vW.z*.7/uU-w.w)),l=watLine(w.w,.12)*(.35+.65*m)+watLine(w.w,-.62)*m*.8+watLine(w.w,.95)*.5*(1.-m*.5);o+=uLine*l*uA.w*(1.-exp(-k*k*160.))*(1.-.8*smoothstep(.12,.5,V.y))*.85;}
       o+=(uLine*.25+skyAt(vec3(0.,uHalf,-1.))*.9+L.rgb*.5)*uB.y*exp(-pow((cd-.012*uU)/(max(.007*uU,px*1.1)),2.))*.8;
       o+=(uLine*.22+skyAt(vec3(0.,uHalf*1.2,-1.))*.9+L.rgb*.4)*crest*(.9+.8*(1.-smoothstep(.05,.3,gz))); // light caught on the rings
       if(uRoom>.5)o=mix(o,uHor,1.-exp(-uWk.z*max(D-uOd,0.)));else o=mix(o,uHor,uB.x*exp(-k*20.));o+=(hh(gl_FragCoord.xy+7.)-.5)*.007*sqrt(max(max(o.r,o.g),o.b)+.0002);gl_FragColor=vec4(max(o,vec3(0.)),2.);}` }); // more than solid marks sky and water, which have a colour grade of their own
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.seaM); this.sea.frustumCulled = false; this.sea.renderOrder = 9e3;
    this.field = new Land(this); g.add(this.field.g); this.storm = new Storm(this); g.add(this.storm.g); this.wall = new Wall(this); g.add(this.wall.m); this.hits = []; this.sets = {}; g.add(sky, this.sea); { // what flies: beads, the crown thrown up by a hit, the jet that follows. Clear water and metal mirror the room; blood is a glossy liquid
      const jet = new THREE.LatheGeometry([[1.9, 0], [1.15, .04], [.72, .13], [.5, .3], [.38, .52], [.31, .7], [.36, .79], [.5, .87], [.5, .93], [.33, .98], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 18), crown = new THREE.CylinderGeometry(1, .8, 1, 88, 8, true).translate(0, .5, 0), P = crown.attributes.position;
      for (let i = 0; i < P.count; i++) { const y = P.getY(i), a = Math.atan2(P.getX(i), P.getZ(i)), l = (.5 + .5 * Math.cos(a * 11 + Math.sin(a * 2 + .7) * 1.3)) * (.6 + .4 * Math.sin(a * 3 + 1)), k = 1 + .22 * y ** 3 + .05 * y * l; P.setXYZ(i, P.getX(i) * k, y * (1 - .2 * (1 - l) * y), P.getZ(i) * k); } crown.computeVertexNormals();
      const mats = { M: new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: .05, side: THREE.DoubleSide }), L: new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: .07, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide }), W: new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: .06, transparent: true, opacity: .3, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: .03, side: THREE.DoubleSide, depthWrite: false }) };
      for (const [n, G] of Object.entries({ ball: new THREE.SphereGeometry(1, 20, 14), jet, crown })) for (const k in mats) { const m = new THREE.InstancedMesh(G, mats[k], MOST); m.frustumCulled = false; m.count = 0; m.setColorAt(0, CLEAR); g.add(m); this.sets[n + k] = { m, n: 0 }; } } eng.scene.add(g);
    this.mc = new THREE.PerspectiveCamera(); this.mc.matrixAutoUpdate = this.mc.matrixWorldAutoUpdate = false; this.under = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.waves = [...Array(N)].map((_, i) => { const f = i / (N - 1); return { len: 5.2 * Math.pow(.052, f) * (.85 + .3 * rnd(i + 40)), az: (rnd(i + 3) - .5) * (i < LOW ? 2.6 : 5.6) + (i % 2 ? Math.PI : 0), ph: rnd(i + 70) * TAU, s: i < LOW ? .5 : 1 - .3 * f }; });
  }
  /** Colours now: the chosen ones, or part way to a second set. */
  palette(p) {
    const w = this.eng.st.world, o = this.second, k = o && p != null ? .5 - .5 * Math.cos(p * TAU) : 0, q = Math.round(Math.min(1, Math.max(0, (k - .12) / .76)) * 40) / 40, m = q * q * (3 - 2 * q), mix = n => o && m > 0 ? '#' + new THREE.Color(w[n]).lerp(new THREE.Color(o[n]), m).getHexString() : w[n]; const at = (a, b, t, m) => '#' + new THREE.Color(w[a]).lerp(new THREE.Color(w[b]), t).multiplyScalar(m).getHexString(); return w.wall ? { top: at('wallC', 'wallC2', .2, .22), mid: at('wallC', 'wallC2', .5 * w.wallMix, .75), hor: w.hor, sea: w.sea, tint: w.tint } : { top: mix('top'), mid: mix('mid'), hor: mix('hor'), sea: mix('sea'), tint: w.tint };
  }
  sync(st, second) {
    const w = st.world, e = this.eng; this.on = !!w?.kind; this.land = w?.kind === 'land'; this.wet = this.on && !this.land; this.g.visible = this.on; this.sea.visible = this.wet; this.field.g.visible = false; this.second = second; this.stamp = (this.stamp || 0) + 1; waterU.uWat.value.set(0, 0, 0, 0); e.env.pal = this.on ? this.palette(e.pose) : null; e.env.land = null; if (!this.on) { this.wall.sync(w); this.storm.off(); this.free(); return; }
    const u = this.unit = Math.max(.5, e.radius) / 2, bot = this.sole(); this.y = bot + w.level * e.size.y; this.sea.position.set(e.center.x, this.y, e.center.z); this.sea.scale.setScalar(700); this.mid = e.bounds.getCenter(new THREE.Vector3()); this.half = Math.max(e.size.x, e.size.z, e.bounds.max.x - e.bounds.min.x) / 2 + 1.6 * u;
    this.starts = w.drops > 0 && this.wet ? this.springs() : []; this.skyM.uniforms.uSunC.value.set(0, 0, 0);
    if (this.land) { this.free(); const pal = this.palette(e.pose), V = this.pal; V.uTop.value.set(pal.top); V.uMid.value.set(pal.mid); V.uHor.value.set(pal.hor); V.uSea.value.set(pal.sea); this.dim(w); V.uSkyH.value = w.skyH; this.field.sync(w); const U = this.skyM.uniforms; U.uSunD.value.copy(this.field.U.uSunD.value); U.uSunC.value.set(w.sunC).multiplyScalar(w.sun * w.halo * .5); e.env.land = { cube: this.field.cube, turn: this.field.turn || 0, sun: U.uSunD.value, c: U.uSunC.value, k: w.mirror }; }
    this.wall.sync(w); if (this.wall.on) e.env.land = { cube: this.wall.ct, turn: this.wall.turn, sun: this.skyM.uniforms.uSunD.value, c: this.skyM.uniforms.uSunC.value, k: w.mirror };
    this.storm.sync(w);
  }
  /** How far a layer has been moved up or down since it was set on the water. The water stays where it was. */
  rise(l) { const H = this.eng.st.world.home ||= {}; H[l.id] ??= l.tf.p[1]; return l.tf.p[1] - H[l.id]; }
  /** The foot of the letters proper: stray drops and loose beads hanging lower do not lift them off the water. */
  sole() {
    const e = this.eng, on = [...e.items.values()].filter(i => i.layer.visible && i.meshes.length), up = on.map(i => this.rise(i.layer)), B = new THREE.Box3(), R = 120, X = 64, seen = Array.from({ length: R }, () => new Set()), v = new THREE.Vector3(), M = new THREE.Matrix4(), at = i => M.compose(v.copy(on[i].group.position).setY(on[i].group.position.y - up[i]), on[i].group.quaternion, on[i].group.scale);
    on.forEach((it, i) => it.meshes.forEach(m => { if (m.visible) B.union((m.geometry.userData.fitBox || m.geometry.boundingBox).clone().applyMatrix4(at(i).multiply(m.matrix))); })); if (B.isEmpty()) return e.bounds.min.y; const hy = Math.max(1e-3, B.max.y - B.min.y), wx = Math.max(1e-3, B.max.x - B.min.x); if (e.st.layers.some(l => l.warp.kind)) return B.min.y;
    for (let n = 0; n < on.length; n++) for (const i of [0, 1, 2]) { const m = on[n].meshes[i]; if (!m?.visible || !m.geometry.index?.count) continue; const P = m.geometry.attributes.position, I = m.geometry.index.array, q = 3 * Math.max(1, Math.floor(I.length / 240000)); at(n).multiply(m.matrix); const c = [0, 0, 0], r = [0, 0, 0]; for (let k = 0; k + 2 < I.length; k += q) { for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, I[k + j]).applyMatrix4(M); r[j] = Math.floor((v.y - B.min.y) / hy * R); c[j] = Math.floor((v.x - B.min.x) / wx * X); } if (Math.min(...r) > R / 4) continue; for (let j = 0; j < 3; j++) { const e = (j + 1) % 3; if (r[j] < 0 || r[j] >= R) continue; if (Math.abs(r[j] - r[e]) > 1) seen[r[j]].add(c[j]); else for (let x = Math.min(c[j], c[e]); x <= Math.max(c[j], c[e]); x++) seen[r[j]].add(x); } } }
    let i = 0; while (i < R / 4 && seen[i].size < 7) i++; return B.min.y + (i < R / 4 ? i / R * hy : 0);
  }
  /** Places along the lower edges of the letters where a drop can gather. */
  springs() {
    const out = [], v = new THREE.Vector3(), n = new THREE.Vector3(), e = this.eng; for (const it of e.items.values()) { if (!it.layer.visible || !it.meshes[0]?.geometry.index) continue; const m = it.meshes[0], P = m.geometry.attributes.position, A = m.geometry.attributes.normal, q = Math.max(1, Math.floor(P.count / 6000)); it.group.updateMatrixWorld(true); const M = new THREE.Matrix4().compose(it.group.position, it.group.quaternion, it.group.scale).multiply(m.matrix); for (let i = 0; i < P.count; i += q) { n.fromBufferAttribute(A, i); if (n.y > -.6) continue; v.fromBufferAttribute(P, i).applyMatrix4(M); if (v.y > this.y + .12 * e.size.y) out.push([v.x, v.y, e.bounds.max.z + .03 * this.unit]); } } return out;
  }
  move(t, pose) {
    if (!this.on) return; if (this.land) { const e = this.eng, w = e.st.world, pal = this.palette(pose), V = this.pal; V.uTop.value.set(pal.top); V.uMid.value.set(pal.mid); V.uHor.value.set(pal.hor); V.uSea.value.set(pal.sea); this.dim(w); V.uSkyH.value = w.skyH; this.skyM.uniforms.uStar.value = w.stars; this.skyM.uniforms.uT.value = pose != null ? 0 : t; e.env.pal = pal; e.scene.environment = e.env.update(e.st.light, e.tex(e.st.light.envImg, false)); this.field.tick(t, pose); this.storm.tick(t, pose); return; }
    const e = this.eng, w = e.st.world, D = e.st.anim.dur, loop = pose != null, T = loop ? pose * D : t, u = this.unit, sz = w.size, whole = (om, d = D) => loop ? Math.max(1, Math.round(om * d / TAU)) * TAU / d : om;
    this.waves.forEach((q, i) => { const k = TAU / (q.len * u * sz), a = q.az + w.dir * Math.PI / 180, om = w.speed ? whole(Math.sqrt(2.4 * k * u) / u * .8 * w.speed) : 0; waterU.uWv.value[i].set(Math.sin(a) * k, Math.cos(a) * k, q.ph - om * T, w.wave * .055 * q.s / k); });
    const pal = this.palette(pose), U = this.seaM.uniforms, V = this.pal; V.uTop.value.set(pal.top); V.uMid.value.set(pal.mid); V.uHor.value.set(pal.hor); V.uSea.value.set(pal.sea); V.uSkyH.value = w.skyH;
    e.env.pal = pal; e.scene.environment = e.env.update(e.st.light, e.tex(e.st.light.envImg, false));
    waterU.uWat.value.set(w.dance, this.y, 9 / Math.max(.15, w.wave), 0); waterU.uWatC.value.copy(V.uHor.value).lerp(V.uTop.value, .5).lerp(new THREE.Color(w.line), .35);
    const stir = loop ? Math.min(2.2, windU.uWo.value.length() * .35) : 0, rk = TAU / (.17 * u * sz); U.uRg.value.set(w.ring * .11 * (1 + stir), rk, whole(5.2 * Math.max(.2, w.speed)) * T % TAU, 0);
    U.uA.value.set(w.refl, w.skyRefl, w.rough * .075, w.lines); U.uB.value.set(Math.min(1, w.mist + .22 * w.rainHaze * Math.min(2, w.rain)), w.ring > 0 ? .55 : .25, 0, 0); U.uLine.value.set(w.line); wallU.uU.value = u; U.uC.value.copy(this.mid); U.uSat.value = e.st.fx.sat; this.skyM.uniforms.uStar.value = w.stars; this.skyM.uniforms.uT.value = loop ? 0 : t;
    this.rain(T, loop, D, w, u); this.storm.tick(t, pose);
  }
  /** The clear drops: when each one lets go, and from where. */
  rain(T, loop, D, w, u) {
    const e = this.eng, an = e.st.anim, ride = loop && !['chain', 'run'].includes(an.type), n = this.starts.length && !(loop && !ride) ? Math.min(DROPS, w.drops) : 0, from = new THREE.Vector3(), g = 5.2 * u, r0 = .028 * u * w.dropSize; this.hits = []; for (const k in this.sets) this.sets[k].n = 0;
    for (let i = 0; i < n; i++) {
      let P = 3.4 + 2.6 * rnd(i + 5); if (loop) P = D / Math.max(1, Math.round(D / P)); const a = T / P + rnd(i + 90), m = Math.max(1, Math.round(D / P)), hang = P * .28;
      for (let b = 0; b < 2; b++) { // the one now, and the rings of the one before
        const s = (a - Math.floor(a) + b) * P, turn = loop ? ((Math.floor(a) - b) % m + m) % m : Math.floor(a) - b, S1 = this.starts[Math.floor(rnd(i * 31 + turn * 7 + 1) * this.starts.length)]; from.set(...S1); if (ride) { from.applyMatrix4(this.rootAt(e.pose - Math.max(0, s - hang) / D)); if (from.y < this.y + .1 * u) continue; } from.z -= .03 * u;
        if (s < hang) { const k = s / hang, z = r0 * Math.sqrt(k); this.put('ball', null, from.x, from.y - z * (.4 + .9 * k * k), from.z, z, z * (1 + .5 * k * k)); } else this.falls(from.x, from.y - r0 * 1.3, from.z, r0, 0, 0, 0, g, s - hang, null, 0, i * 9 + turn);
      }
    }
  }
  /** Where the letters stood at another moment of the clip. */
  rootAt(pose) { const e = this.eng, G = this.ghost ||= new THREE.Group(); if (e.pose == null) { G.position.set(0, 0, 0); G.quaternion.identity(); } else { this.swim ||= new THREE.Vector4().copy(windU.uWo.value); setPose(G, e.st.anim, (pose % 1 + 1) % 1, e.center, e.radius); } G.updateMatrix(); return G.matrix; }
  /** Blood, slime and metal that run off the letters: each drop falls on from where it let go, into the water. */
  shed() {
    if (!this.on) return; if (this.land) { this.flush(); return; } const e = this.eng, w = e.st.world, u = this.unit, D = e.st.anim.dur, loop = e.pose != null, M = new THREE.Matrix4(), N = new THREE.Matrix4(), p = new THREE.Vector3(), v = new THREE.Vector3(), piv = this.piv ||= new THREE.Group(), o = [0, 0, 0];
    for (const it of e.items.values()) if (it.layer.visible) for (const f of [it.flow, it.rain]) {
      if (!f?.g.visible || !f.pond) continue; const col = new THREE.Color(f.p.color), K = f.K, melts = K.metal ? 0 : K.clear || f.p.kind === 'slime' ? .45 : 1; if (!K.metal) col.multiplyScalar(melts === 1 ? .32 : .8); N.compose(it.group.position, it.group.quaternion, it.group.scale); const s = it.group.scale.y;
      f.leave((x, y, r, vx, vy, G, a) => {
        const back = loop ? e.pose - a / D : null, an = e.st.anim; if (it.warp) { runWarp(piv, it.warp, loop && an.type === 'run' ? ((back % 1 + 1) % 1) * an.laps * an.dir : 0); piv.updateMatrix(); } M.copy(this.rootAt(back)).multiply(N); if (it.warp) M.multiply(piv.matrix); const z = f.sm(f.z, x, y), id = rnd(x * 37.1 + r * 911 + y), go = () => { v.set(vx, 0, 0).applyMatrix4(M).sub(p.set(0, 0, 0).applyMatrix4(M)); p.fromArray(o).applyMatrix4(M); this.falls(p.x, p.y, p.z, r * s, v.x, vy * s, v.z, G * s, a, col, melts, id * 97, K.metal); };
        if (f.S) { const k = f.word(x), dn = f.U.uDn.value; for (const q of f.S.put) if (q.k === k && q.w > 1e-4) { const d = f.onto(q, x, y, z, o); o[0] += dn.x * d; o[1] += dn.y * d; o[2] += dn.z * d; go(); } } else { o[0] = x; o[1] = y; o[2] = z; go(); }
      });
    }
    if (this.swim) { setPose(this.ghost, e.st.anim, e.pose, e.center, e.radius); windU.uWo.value.copy(this.swim); this.swim = null; }
    this.flush(); this.wetDirty = true;
  }
  flush() { if (this.land && !this.storm.on) for (const k in this.sets) this.sets[k].n = 0; for (const k in this.sets) { const q = this.sets[k]; q.m.count = q.n; q.m.visible = q.n > 0; q.m.instanceMatrix.needsUpdate = true; if (q.m.instanceColor) q.m.instanceColor.needsUpdate = true; } }
  put(kind, col, x, y, z, sx, sy, metal, turn = 0) { const q = this.sets[kind + (metal ? 'M' : col ? 'L' : this.wall.on ? 'W' : 'M')]; if (q.n >= MOST) return; const M = this.pm ||= new THREE.Matrix4(); M.makeRotationY(turn); const e = M.elements; e[0] *= sx; e[2] *= sx; e[8] *= sx; e[10] *= sx; e[5] = sy; M.setPosition(x, y, z); q.m.setMatrixAt(q.n, M); q.m.setColorAt(q.n, col || CLEAR); q.n++; }
  /** One drop, from the moment it lets go (a seconds ago) until its rings have died away: the fall, the crown and its beads, the hollow that springs back as a jet, the last bead. */
  falls(x, y, z, r, vx, vy, vz, G, a, col, melts, id, metal) {
    const u = this.unit, w = this.eng.st.world, h = y - this.y, tf = h > 0 ? (vy + Math.sqrt(vy * vy + 2 * G * h)) / G : 0, t = a - tf; if (h < 0) { if (a < LAST) this.hits.push([x, z, a, r / (.028 * u), .4, melts, col, id]); return; } // let go under the water: a strand that reaches it only feeds it
    if (t < 0) { const q = Math.exp(-a * 8), Y = y + vy * a - G * a * a / 2; this.put('ball', col, x + vx * a, Y, z + vz * a, r * (1 - .08 * q), r * (1.06 + .3 * q), metal); if (q > .06 && !vy) this.put('ball', col, x, Y + r * 1.25, z, r * .5 * Math.sqrt(q), r * (.6 + 1.6 * q), metal); return; }
    const X = x + vx * tf, Z = z + vz * tf, size = r / (.028 * u), force = Math.min(1.25, .45 + .55 * Math.sqrt(Math.max(0, h) / u)); if (t > LAST) return; this.hits.push([X, Z, t, size, force, melts, col, id]);
    const k = w.splash * force; if (k <= 0 || size < .55 || t > .95) return; const g = 5.2 * u, R = r * Math.min(1, .6 + .4 * k), turn = id * 2.4;
    if (t < .24) { const q = t / .24, rise = Math.sin(Math.PI * Math.pow(q, .62)); this.put('crown', col, X, this.y - r * .15, Z, R * (1.15 + 2.5 * Math.sqrt(q)), R * 1.75 * k * rise + 1e-4, metal, turn); }
    const n = 5 + Math.floor(rnd(id + 3) * 4); for (let b = 0; b < n; b++) { const A = turn + (b + rnd(id + b * 3) * .6) / n * TAU, up = (.55 + .5 * rnd(id + b)) * u * Math.sqrt(k), q = t - .03, out = r * 1.4 + (.26 + .22 * rnd(id + b * 5)) * u * Math.sqrt(k) * q, Y = r * .8 + up * q - g * q * q / 2, c = r * (.13 + .15 * rnd(id + b * 7)); if (q > 0 && Y > 0) this.put('ball', col, X + Math.sin(A) * out, this.y + Y, Z + Math.cos(A) * out, c, c * 1.2, metal); }
    const j = t - .13; if (j > 0) { const T = .5, q = j / T, H = r * 6.8 * k; if (q < 1) this.put('jet', col, X, this.y - r * .1, Z, R * (1.05 - .35 * q), H * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(q, .7))), .9) + 1e-4, metal); if (j > .17) { const f = j - .17, v = .62 * u * Math.sqrt(k), Y = H * .93 + v * f - g * f * f / 2; if (Y > r * .3) this.put('ball', col, X, this.y + Y, Z, r * .5, r * (.52 + .1 * Math.cos(f * 40) * Math.exp(-f * 6)), metal); } }
  }
  /** Rings and spreading colour, drawn once from above and read by the surface. */
  pondMap() {
    const r = this.eng.r, P = this.pond ||= (() => { const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.setAttribute('position', q.attributes.position); g.setIndex(q.index); const A = new THREE.InstancedBufferAttribute(new Float32Array(HITS * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(HITS * 4), 4), C = new THREE.InstancedBufferAttribute(new Float32Array(HITS), 1); g.setAttribute('a', A); g.setAttribute('b', B); g.setAttribute('s', C);
      const mat = (vs, fs) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, uniforms: { bx: { value: new THREE.Vector4() }, u: { value: 1 } }, vertexShader: `attribute vec4 a,b;attribute float s;uniform vec4 bx;uniform float u;varying vec2 p;varying vec4 A,B;varying float S;void main(){A=a;B=b;S=s;float e=${vs};p=position.xy*e;gl_Position=vec4((a.xy+p-bx.xy)/bx.z,0.,1.);}`, fragmentShader: `varying vec2 p;varying vec4 A,B;varying float S;uniform float u;${fs}` });
      // a: place, age, size; b: colour, how much of it; s: seed + force
      const ring = mat('(.62*a.z+.34)*u', `void main(){float R=length(p)+1e-5,c=A.z*.62*u,x=R-c,k=46./u/sqrt(clamp(A.w,.5,2.2)),n=fract(S)*2.;float w=sin(x*k*(1.+.35*clamp(x/(.2*u),-.6,.8)))*exp(-x*x/(.012*u*u*(1.+3.*A.z)))*exp(-A.z*1.5),b=sin(R*k*.7-A.z*9.)*exp(-R*R/(.02*u*u))*exp(-A.z*3.);gl_FragColor=vec4(p/R*(w+.8*b)*.17*min(1.5,A.w*n),(exp(-x*x/(.0005*u*u))+.55*exp(-(x+.15*u)*(x+.15*u)/(.0005*u*u))*step(.18*u,c))*exp(-A.z*1.25)*smoothstep(0.,.08,A.z)*min(1.,A.w*n*A.w*n),1.);}`);
      const ink = mat('(.05+.04*a.w+(.16+.19*a.w)*sqrt(a.z))*u*1.7', `float h(vec2 q){vec3 v=fract(vec3(q.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}float fb(vec2 q){return n(q)*.55+n(q*2.1+7.)*.28+n(q*4.3+3.)*.17;}
       void main(){if(B.w<=0.)discard;float E=(.05+.04*A.w+(.16+.19*A.w)*sqrt(A.z))*u,g=min(1.,A.z*.7);vec2 q=p/E,o=vec2(floor(S)*7.3,floor(S)*3.1);q+=g*.85*(vec2(fb(q*1.6+o+A.z*.09),fb(q*1.6+o+19.-A.z*.07))-.5);float R=length(q),f=fb(q*2.3+o+vec2(A.z*.11,0.)),d=exp(-R*R*2.2)*mix(1.,.25+1.7*smoothstep(.3,.72,f),g)+.55*exp(-pow((R-.72)/.16,2.))*smoothstep(.32,.7,f)*g;
       d*=1.-smoothstep(1.2,1.65,length(p/E));d*=B.w*min(1.6,A.w)*2.1/(1.+.75*A.z)*smoothstep(0.,.12,A.z)*(1.-smoothstep(${(LAST * .45).toFixed(1)},${LAST.toFixed(1)},A.z));gl_FragColor=vec4(B.rgb*d,d);}`);
      const m = new THREE.Mesh(g, ring), sc = new THREE.Scene(); m.frustumCulled = false; sc.add(m); return { g, A, B, C, m, sc, ring, ink, a: rt(1024, o), b: rt(512, o), cam: new THREE.Camera() }; })();
    const H = this.hits, n = Math.min(HITS, H.length), w = this.eng.st.world; H.sort((a, b) => a[2] - b[2]); for (let i = 0; i < n; i++) { const [x, z, t, s, f, k, c, id] = H[i]; P.A.array.set([x, z, t, s], i * 4); P.B.array.set(c ? [c.r, c.g, c.b, k * w.stain] : [0, 0, 0, 0], i * 4); P.C.array[i] = Math.floor(Math.abs(id) % 60) + Math.min(.98, f * .5); } P.A.needsUpdate = P.B.needsUpdate = P.C.needsUpdate = true; P.g.instanceCount = n;
    for (const [m, t] of [[P.ring, P.a], [P.ink, P.b]]) { P.m.material = m; m.uniforms.bx.value.set(this.mid.x, this.mid.z, this.half, 0); m.uniforms.u.value = this.unit; r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); P.m.visible = n > 0; r.render(P.sc, P.cam); } r.setRenderTarget(null); const U = this.seaM.uniforms; U.uPond.value = P.a.texture; U.uInk.value = P.b.texture; U.uHit.value = n; this.wetDirty = false;
  }
  /** How far each spot of the surface is from what stands in the water, and which way. */
  touch() {
    const e = this.eng, r = e.r, key = this.stamp + ':' + e.pose; if (this.con && key === this.conKey) return; this.conKey = key;
    const c = this.under, h = this.half, C = this.mid; this.con ||= [rt(S, { depthBuffer: true }), rt(S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt(S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt(S), rt(S)];
    c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 0; c.far = 3 * this.unit; c.position.set(C.x, this.y + .012 * this.unit, C.z); c.up.set(0, 0, 1); c.lookAt(C.x, this.y - 1, C.z); c.updateProjectionMatrix(); c.updateMatrixWorld();
    /* +x runs to the left in this view: turned back while the seeds are written */ r.setRenderTarget(this.con[0]); r.setClearColor(0, 0); r.clear(); r.render(e.scene, c); const [m, a, b, d1, d2] = this.con, J = this.jfa ||= { seed: q4('uniform sampler2D t;void main(){gl_FragColor=texture2D(t,vec2(1.-vUv.x,vUv.y)).a>.3?vec4(vUv,0.,1.):vec4(-9.,-9.,0.,1.);}', { t: { value: null } }),
      step: q4('uniform sampler2D t;uniform float s;void main(){vec2 b=vec2(-9.);float m=1e9;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 q=texture2D(t,vUv+vec2(i,j)*s).rg;if(q.x<-1.)continue;float d=distance(q,vUv);if(d<m){m=d;b=q;}}gl_FragColor=vec4(b,0.,1.);}', { t: { value: null }, s: { value: 0 } }),
      dist: q4('uniform sampler2D t;uniform float k;void main(){vec2 q=texture2D(t,vUv).rg;gl_FragColor=vec4(q.x<-1.?9e2:distance(q,vUv)*k,0.,0.,1.);}', { t: { value: null }, k: { value: 1 } }),
      soft: q4(`uniform sampler2D t;uniform float k;void main(){float o=1./${S}.,s=0.,w=0.;for(int i=-3;i<=3;i++)for(int j=-3;j<=3;j++){float g=exp(-float(i*i+j*j)*.16);s+=g*texture2D(t,vUv+vec2(i,j)*o).r;w+=g;}vec2 d=vec2(texture2D(t,vUv+vec2(2.*o,0.)).r-texture2D(t,vUv-vec2(2.*o,0.)).r,texture2D(t,vUv+vec2(0.,2.*o)).r-texture2D(t,vUv-vec2(0.,2.*o)).r);gl_FragColor=vec4(s/w,d/max(length(d),1e-4)*min(1.,length(d)*k),1.);}`, { t: { value: null }, k: { value: 1 } }) };
    const run = (q, t, o) => { q.uniforms.t.value = t.texture; fsq(r, q, o); }; run(J.seed, m, a); let s = a, o = b; for (let n = S / 2; n >= 1; n >>= 1) { J.step.uniforms.s.value = n / S; run(J.step, s, o);[s, o] = [o, s]; }
    J.dist.uniforms.k.value = 2 * h; J.soft.uniforms.k.value = S / (8 * h); run(J.dist, s, d1); run(J.soft, d1, d2); r.setRenderTarget(null); this.seaM.uniforms.uCon.value = d2.texture; this.seaM.uniforms.uBox.value.set(C.x, C.z, h, 0);
  }
  /** Before every picture: the mirror view from under the surface. */
  /** A darker wood has a darker sky behind it. */
  dim(w) { if (w.dark === 1) return; const V = this.pal, k = Math.pow(.5, w.dark - 1); V.uTop.value.multiplyScalar(k); V.uMid.value.multiplyScalar(k); V.uHor.value.multiplyScalar(k); }
  before(w, h, o = {}) {
    if (!this.on) return; this.storm.look({ h, alpha: o.alpha }); if (this.land) { const e = this.eng, c = e.cam, half = 1 / c.projectionMatrix.elements[5] * (o.frame || 1); this.g.visible = false; this.field.before(h, 1 / c.projectionMatrix.elements[5], { ...o, w }); this.g.visible = true; this.pal.uHalf.value = half; const U = this.skyM.uniforms; U.uShow.value = o.alpha ? 0 : 1; U.uInv.value.copy(c.projectionMatrixInverse); U.uRot.value.copy(c.matrixWorld); return; }
    this.wall.before(h, 1 / this.eng.cam.projectionMatrix.elements[5], o.alpha); const e = this.eng, r = e.r, c = e.cam, U = this.seaM.uniforms, k = o.full ? .8 : e.playing ? .45 : .6, W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k)); this.g.visible = false;
    this.touch(); if (this.wetDirty) this.pondMap(); if (this.mir?.width !== W || this.mir.height !== H) { this.mir?.dispose(); this.mir = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
    const m = this.mc, a = c.matrixWorld.elements, b = m.matrixWorld.elements; for (let i = 0; i < 16; i++) b[i] = a[i]; b[1] = -a[1]; b[4] = -a[4]; b[5] = a[5]; b[6] = -a[6]; b[9] = -a[9]; b[13] = 2 * this.y - a[13]; m.matrixWorldInverse.copy(m.matrixWorld).invert(); m.near = c.near; m.far = c.far;
    const P = m.projectionMatrix.copy(c.projectionMatrix).elements;[1, 4, 6, 9, 13].forEach(i => { P[i] = -P[i]; }); U.uMVP.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse); m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    { const L = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.y - .001).applyMatrix4(m.matrixWorldInverse), n = L.normal, q = new THREE.Vector4((Math.sign(n.x) + P[8]) / P[0], (Math.sign(n.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]), s = 2 / (n.x * q.x + n.y * q.y + n.z * q.z + L.constant * q.w); P[2] = n.x * s; P[6] = n.y * s; P[10] = n.z * s + 1; P[14] = L.constant * s; } // nothing below the surface is seen in it
    this.g.visible = true; const sv = this.storm.g.visible, ra = rainU.uRnA.value, rz = ra.z, rw = ra.w; this.storm.g.visible = false; ra.z = ra.w = 0; const wv = this.wall.m.visible; this.wall.m.visible = this.sky.visible = this.sea.visible = false; r.setRenderTarget(this.mir); r.setClearColor(0, 0); r.clear(); r.render(e.scene, m); this.sky.visible = this.sea.visible = true; this.wall.m.visible = wv; this.storm.g.visible = sv; ra.z = rz; ra.w = rw; r.shadowMap.autoUpdate = false; r.setRenderTarget(null);
    const half = 1 / c.projectionMatrix.elements[5], f = o.frame || 1; this.pal.uHalf.value = half * f; U.uPx.value = 2 * half / h; U.uMir.value = this.mir.texture; U.uTaps.value = o.full ? 24 : e.playing ? 9 : 16; U.uGlass.value = o.alpha ? 1 : 0; this.skyM.uniforms.uShow.value = o.alpha ? 0 : 1; this.skyM.uniforms.uInv.value.copy(c.projectionMatrixInverse); this.skyM.uniforms.uRot.value.copy(c.matrixWorld);
  }
  free() { this.mir?.dispose(); this.mir = null; this.con?.forEach(t => t.dispose()); this.con = null; if (this.pond) { const P = this.pond; P.a.dispose(); P.b.dispose(); P.g.dispose(); P.ring.dispose(); P.ink.dispose(); this.pond = null; } }
}
