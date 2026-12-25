// Where the object (or the camera) is at any moment of the clip, and the wind that blows over grass, petals and fur.
// `pose` runs 0..1 over the clip. Every wind phase makes a whole number of turns in that time, so a loop never jumps.
import * as THREE from 'three';

const D = Math.PI / 180, TAU = Math.PI * 2, wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
/** How far along the move we are: there and back, or one pass with an optional soft start and stop. */
const along = (a, p) => a.loop === 'back' ? .5 - .5 * Math.cos(p * TAU) : p + (p * p * (3 - 2 * p) - p) * a.ease;
/** Does the clip end exactly where it began? */
export const closed = a => a.type === 'spin' ? a.loop === 'back' || a.turn % 360 === 0 : a.type === 'keys' ? a.loop !== 'once' || a.keys.length < 2 : true;

const E = new THREE.Euler();
function rot(a, p, q) {
  let x = 0, y = 0, z = 0, up = 0; const s = Math.sin(p * TAU), c = Math.cos(p * TAU), k = a.amp * D;
  if (a.type === 'spin') { const r = (a.start + a.turn * along(a, p) * a.dir) * D; if (a.axis === 'x') x = r; else if (a.axis === 'z') z = -r; else y = r; }
  else if (a.type === 'swing') { y = s * k * a.dir; x = c * k * .22; } else if (a.type === 'float') { up = s * a.amp * .004; y = c * k * .25; }
  q.setFromEuler(E.set(x, y, z)); return up;
}
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
/** Turn `root` about `centre` for this moment and tell the wind how fast everything is moving. */
export function setPose(root, a, pose, centre, radius) {
  root.position.set(0, 0, 0); root.quaternion.identity(); if (pose == null) { windU.uWd.value.w = 0; windU.uWo.value.set(0, 0, 0, 0); return; }
  const up = rot(a, pose, q0) * radius; root.quaternion.copy(q0); root.position.copy(centre).sub(centre.clone().applyQuaternion(q0)); root.position.y += up;
  const h = .002, l = Math.max(0, pose - h), r = Math.min(1, pose + h), dt = (r - l) * a.dur, u1 = rot(a, l, q1), u2 = rot(a, r, q2); q2.multiply(q1.invert()); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
  windU.uWo.value.set(q2.x * 2 / dt, q2.y * 2 / dt, q2.z * 2 / dt, (u2 - u1) * radius / dt); windU.uWc.value.copy(centre);
  const az = a.windAz * D; windU.uWd.value.set(Math.sin(az), .06, Math.cos(az), 0).normalize(); windU.uWd.value.w = a.wind; windU.uGust.value = a.gust;
  windU.uWp.value.fromArray([.24, .43, 1.05, 1.8].map(f => TAU * (pose * Math.max(1, Math.round(f * a.windSp * a.dur)) % 1)));
}
/** Drift past one side, plunge at it through a wide lens, pull back, then the other side. Slow, fast, slow, and back where it began. */
function dive(a, p, cam) {
  const s = Math.sin(p * TAU) * a.dir, k = Math.abs(s), g = Math.sign(s), hit = k ** (4 + 56 * a.punch), w = hit * .6 + k * .4, near = 1 - a.near * .52 * hit;
  return { ...cam, fov: cam.fov + (Math.max(cam.fov, a.lens) - cam.fov) * (.35 + .65 * hit), az: cam.az + g * w * (16 + 34 * a.near), el: cam.el + 5 * Math.cos(p * TAU * 2) * (1 - hit), roll: cam.roll + 16 * a.lean * (s < 0 ? w : -w * .3), dist: cam.dist * near * (1 - .07 * k), x: cam.x - g * hit * a.near * .2, y: cam.y - .16 * hit * a.near };
}
/** Camera along the angles the user saved, or null when this clip does not move the camera. */
export function camAt(a, pose, cam) {
  if (pose != null && a.type === 'dive') return dive(a, pose, cam);
  const K = a.keys, n = K.length; if (pose == null || a.type !== 'keys' || !n) return null; if (n === 1) return { ...cam, ...K[0] };
  const ring = a.loop === 'ring', at = [K[0]]; for (let i = 1; i < n + (ring ? 1 : 0); i++) { const k = K[i % n], b = at[i - 1]; at.push({ ...k, az: b.az + wrap(k.az - b.az), roll: b.roll + wrap(k.roll - b.roll) }); }
  const m = at.length - 1, x = Math.min(m - 1e-6, Math.max(0, along(a, pose) * m)), i = Math.floor(x), t = x - i, o = { ...cam }, turn = ring ? at[m].az - at[0].az : 0, tr = ring ? at[m].roll - at[0].roll : 0;
  for (const k of ['az', 'el', 'roll', 'dist', 'x', 'y']) { const off = k === 'az' ? turn : k === 'roll' ? tr : 0, v = j => j < 0 ? ring ? at[m - 1][k] - off : at[0][k] : j > m ? ring ? at[1][k] + off : at[m][k] : at[j][k], p1 = v(i), p2 = v(i + 1), m1 = (p2 - v(i - 1)) / 2, m2 = (v(i + 2) - p1) / 2, t2 = t * t, t3 = t2 * t; o[k] = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2; }
  o.el = Math.max(-88, Math.min(88, o.el)); o.dist = Math.max(.2, o.dist); return o;
}

/** A lamp carried round the letters, or past them. Returns where it is (in half-sizes of the text plus a gap) and how bright. Whole turns only, so it loops. */
export function lampAt(a, pose, size, R, out, rim) {
  const p = pose || 0, n = Math.max(1, Math.round(a.litTurns)), far = 1 - a.litNear, slow = Math.max(1, Math.round(n / 2)), gap = R * (.05 + .55 * far), front = size.z / 2 + R * (.1 + .4 * far);
  if (a.lit === 'sweep') { const q = (p * n + .5) % 1, e = q + a.litJit * .12 * Math.sin(q * TAU), x = (e * 2 - 1) * a.litDir; out.set(x * (size.x / 2 + gap + R * .5), size.y * .22 * Math.sin(p * TAU * slow), front); return Math.min(1, Math.sin(Math.PI * q) * 2.4); }
  // clockwise from the top left; every other lap runs quicker and swings wider, the way a lamp held in a hand does
  const w = Math.sin(p * TAU * slow), th = Math.PI * .75 - a.litDir * (p * TAU * n + a.litJit * 1.1 * w), r = 1 + a.litJit * .16 * Math.sin(p * TAU * slow + 2), c = Math.cos(th), s = Math.sin(th), back = Math.max(0, c * .5 + s * .87);
  const u = ((th / TAU) % 1 + 1) % 1 * rim.length, i = u | 0, d = (rim[i] + (rim[(i + 1) % rim.length] - rim[i]) * (u - i)) * r + gap;
  out.set(c * d, s * d, front + R * .15 * back); return 1 - .4 * back;
}

/** How far the letters reach in each direction from `o`, smoothed: the path the lamp follows. */
export function outline(meshes, o, n = 72) {
  const r = new Float32Array(n), v = new THREE.Vector3();
  for (const m of meshes) { const P = m.geometry.attributes.position, st = Math.max(1, Math.floor(P.count / 6000)); m.updateWorldMatrix(true, false); for (let i = 0; i < P.count; i += st) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); const x = v.x - o.x, y = v.y - o.y, k = Math.floor(((Math.atan2(y, x) / TAU) % 1 + 1) % 1 * n) % n; r[k] = Math.max(r[k], Math.hypot(x, y)); } }
  const top = Math.max(...r) || 1; let a = r.map((q, i) => { let b = q; for (let k = 1; k < 4; k++) b = Math.max(b, r[(i + k) % n] * (1 - k * .06), r[(i - k + n) % n] * (1 - k * .06)); return b || top * .5; });
  for (let j = 0; j < 6; j++) a = a.map((q, i) => (a[(i + n - 1) % n] + 2 * q + a[(i + 1) % n]) / 4); return a;
}

/* ---------- wind ---------- */
export const windU = { uWd: { value: new THREE.Vector4(1, 0, 0, 0) }, uWp: { value: new THREE.Vector4() }, uWo: { value: new THREE.Vector4() }, uWc: { value: new THREE.Vector3() }, uGust: { value: .6 } };
/* Air over a root: gusts travel through the room, not with the letters; a turning letter meets its own headwind; the sheltered side feels less. */
export const WIND = `uniform vec4 uWd,uWp,uWo;uniform vec3 uWc;uniform float uGust,uSway;
 vec3 windAt(vec3 P,vec3 N,float rn){
  if(uWd.w<1e-4&&dot(uWo,uWo)<1e-6)return vec3(0.);
  mat3 M=mat3(modelMatrix);float s=length(M[0]);vec3 w=(modelMatrix*vec4(P,1.)).xyz,n=normalize(M*N),D=uWd.xyz,S=normalize(cross(D,vec3(0.,1.,.15)));
  float a=dot(w,D),b=dot(w,S)+w.y*.7;
  float q=sin(a*1.7+.9*sin(b*1.5+1.3)-uWp.x)*.6+sin(a*3.1+b*1.9-uWp.y+1.9+.6*sin(b*2.7))*.4;
  float G=mix(1.,.22+1.5*smoothstep(-.75,1.,q),uGust);
  vec3 air=D*uWd.w*G*(.62-.38*dot(n,D))-(cross(uWo.xyz,w-uWc)+vec3(0.,uWo.w,0.))*.13;
  float sp=length(air);air/=1.+sp*.55;sp=length(air);
  float f=sin(a*6.3+b*4.1-uWp.z+rn*1.6),h=sin((w.x-w.y+w.z)*9.-uWp.w+rn*6.283);
  air+=(S*(f*.2+h*.045)+vec3(0.,1.,0.)*(h*.05-f*.08)+D*f*.1)*sp;
  return transpose(M)*air/s*uSway*(.8+.4*rn);}
 /* Lean a strand without stretching it or pushing it through the skin. */
 vec3 lean(vec3 o,vec3 N,vec3 W,float y,float L){float l=length(o);if(l<1e-6)return o;float h=dot(o,N);vec3 v=o+W*L*pow(y,1.7);v*=l/max(length(v),1e-6);float k=dot(v,N),m=h*.4;if(k<m){v+=N*(m-k);v*=l/max(length(v),1e-6);}return v;}`;
/** Flower heads ride the tip of a stem and nod with it. `m` is an instanced material. */
export function blowHeads(m, u, key) {
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base?.call(m, s, r); Object.assign(s.uniforms, u);
    const lit = s.vertexShader.includes('#include <beginnormal_vertex>') && !m.isMeshDepthMaterial, pre = 'mat3 fI=mat3(instanceMatrix);float fS=length(fI[0]);vec3 fP=instanceMatrix[3].xyz,fN=fI[2]/fS,fW=windAt(fP,fN,fract(fP.x*43.7+fP.y*71.3));';
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLen;\n' + WIND);
    if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + pre + '{vec3 q=fI*objectNormal/fS;q+=(fW*dot(q,fN)-fN*dot(q,fW))*.7;objectNormal=normalize(transpose(fI)*q);}');
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (lit ? '' : pre) + '{vec3 q=fI*transformed,d=fW*uLen*.62-fN*dot(fW,fW)*uLen*.25+(fW*dot(q,fN)-fN*dot(q,fW))*.7;transformed+=transpose(fI)*d/(fS*fS);}'); };
  m.customProgramCacheKey = () => key; return m;
}
