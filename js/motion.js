// Where the object (or the camera) is at any moment of the clip, and the wind that blows over grass, petals and fur.
// `pose` runs 0..1 over the clip. Every wind phase makes a whole number of turns in that time, so a loop never jumps.
import * as THREE from 'three';

const D = Math.PI / 180, TAU = Math.PI * 2, wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
/** How far along the move we are: there and back, or one pass with an optional soft start and stop. */
const along = (a, p) => a.loop === 'back' ? .5 - .5 * Math.cos(p * TAU) : p + (p * p * (3 - 2 * p) - p) * a.ease;
/** Does the clip end exactly where it began? */
export const closed = a => hasInto(a) ? !!a.leave : a.type === 'spin' ? a.loop === 'back' || a.turn % 360 === 0 : a.type === 'keys' ? a.loop !== 'once' || a.keys.length < 2 : a.type === 'chain' ? !['fly', 'hold'].includes(a.fly3) && a.roll % 1 === 0 : true;
/** Moves of the whole word that can open with a way in. */
export const INTO = ['tumble', 'spin', 'swing', 'float', 'lift', 'still'], hasInto = a => !!a.into && INTO.includes(a.type);

const soft = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); }, hump = x => x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2;
/** Dip, float up, turn while hanging there, drift back down. A small wind-up before the turn and a small swing past the end keep it from looking like a motor. */
function lifted(a, p) {
  const w = Math.max(.2, Math.min(.8, a.spinFor)), s0 = .56 - w * .55, s1 = s0 + w, u = (p - s0) / w, r = a.turns * 360 * soft(u) - 9 * hump((p - s0 + .1) / (.1 + w * .3)) + 8 * hump((p - s1 + w * .28) / (w * .28 + Math.min(.13, 1 - s1)));
  const n = Math.max(1, Math.round((hasInto(a) ? a.rollDur : a.dur) / 2.6)), k = a.bob, up = a.lift * (soft((p - .05) / .34) - soft((p - .62) / .36) - .1 * hump(p / .17)) + k * .035 * Math.sin(p * TAU * n);
  return { r: r * D * a.dir, up, tx: k * .07 * Math.sin(p * TAU * n + 1.1), tz: k * .045 * Math.sin(p * TAU * Math.max(1, n - 1) + .4) - k * .05 * a.dir * hump(u) };
}
/** One whole roll that gathers speed, whips round and settles; a rest; then the same roll the other way. */
function tumbled(a, p) {
  const x = (p - Math.floor(p)) * 2, i = x < 1 ? 0 : 1, h = Math.min(.8, a.stop), u = Math.max(0, Math.min(1, (x - i - h / 2) / (1 - h))), f = u ** 4 * (35 + u * (-84 + u * (70 - 20 * u))); return Math.max(1, Math.round(a.turns)) * TAU * (i ? a.tumBack ? 1 - f : 1 + f : f) * a.dir;
}
/** Where the picture is taken from, set by the engine for every frame: the way in runs along it. */
export const stage = { eye: new THREE.Vector3(0, 0, 8), up: new THREE.Vector3(0, 1, 0), unit: 4, tight: 1 };
const outDur = a => a.leave ? Math.min(a.inDur, 2.2) : 0;
/** Total length: the way in, the move itself, and the way out if there is one. */
export const fullDur = a => hasInto(a) ? a.inDur + a.rollDur + outDur(a) : a.rollDur;
/** Where the move itself is. It waits while the word comes in, then starts and ends softly. */
const main = (a, p) => { if (!hasInto(a)) return p; const x = Math.max(0, Math.min(.999999, (p * a.dur - a.inDur) / a.rollDur)); return a.type === 'tumble' || (a.type === 'spin' && a.loop === 'back') ? x : Math.min(.999999, glide(x, .22, .22)); };
/* The way in settles while the move is still gathering speed, and the way out starts before it has quite stopped, so nothing ever stands dead. */
function legs(a, p) { const t = p * a.dur, rest = a.type === 'tumble' ? Math.min(.8, a.stop) / 4 * a.rollDur : Math.min(.6, .1 * a.rollDur), c = x => Math.max(0, Math.min(1, x)); return [c(t / (a.inDur + rest)), a.leave ? c((t - a.inDur - a.rollDur + rest) / (outDur(a) + rest)) : 0]; }
/** How visible everything is: it comes out of the dark on the way in and goes back into it on the way out. */
export function fadeAt(a, p) {
  if (p == null || !hasInto(a)) return 1;
  const [i, o] = legs(a, p), s = x => { x = Math.max(0, Math.min(1, x)); return (x * x * (3 - 2 * x)) ** 2.2; }; return (a.inFade > 0 ? s(i / Math.max(.03, a.inFade)) : 1) * (o > 0 ? s((1 - o) / .6) : 1);
}
/** Way in from below, and the way out, as a shift of the letters in the room. */
function shift(a, p, c, out) {
  out.set(0, 0, 0); if (!hasInto(a)) return out;
  const [i, o] = legs(a, p), e = o > 0 ? glide(o, .78, .22) : 0;
  if (a.into === 'up') return out.copy(stage.up).multiplyScalar(stage.unit * (.62 * e - 1.02 * a.inFar * (1 - glide(i, .22, .78))));
  return out.copy(stage.eye).sub(c).multiplyScalar(1 - Math.exp(Math.log(2.6) * e)); // the distance grows by an even share each moment, so the letters shrink at a steady pace
}
/* Ways in that show the material first. Each opens close to the letters at a slant, then swings round to the view the user set.
   Turns are true angles to the letters, [when, turn, height, slant, distance, across, up]. The last two stops are the user's own view. */
const OPEN = {
  along: [[0, -72, 12, -20, .27, -.3, .02], [.3, -60, 20, -14, .3, -.05, 0], [.55, -42, 24, -6, .42, .15, 0]],
  over: [[0, 136, 62, -24, .3, .12, 0], [.25, 104, 66, -14, .32, 0, 0], [.52, 50, 47, -4, .46, 0, 0]],
  face: [[0, 48, 6, 24, .2, .5, .05], [.35, 30, 10, 14, .27, .2, .02], [.6, 8, 14, 8, .45, 0, 0]],
};
function opened(a, p, cam) {
  const K0 = OPEN[a.into] || OPEN.along, [i] = legs(a, p); if (i >= 1) return cam;
  const at = K0[2][0], hold = a.inHold, when = t => t <= at ? t / at * hold : hold + (t - at) / (1 - at) * (1 - hold), f = 2 ** ((.6 - a.inFar) * 1.6), side = a.inSide, fin = [cam.az, cam.el, cam.roll, Math.log(cam.dist), cam.x, cam.y];
  const K = K0.map(k => [when(k[0]), k[1] * side, k[2], k[3] * side * a.inTilt, Math.log(Math.min(k[4] * stage.tight, cam.dist * .75)), k[5] * side + cam.x, k[6] + cam.y]); { const n = K[0][1]; fin[0] = K[2][1] + wrap(fin[0] - K[2][1]); if (Math.abs(fin[0] - n) > 300) fin[0] -= 360 * Math.sign(fin[0] - n); }
  const L = K[2]; K.push([when(.8), ...fin.map((v, j) => v + (L[j + 1] - v) * [.12, .1, .1, .06, .1, .1][j])], [1, ...fin]); K.stop = 1;
  const q = j => through(K, i, j), near = Math.max(0, Math.min(1, (fin[3] - q(4)) / Math.max(.05, fin[3] - K[0][4]))), z = Math.exp(-Math.log(f) * near);
  return { ...cam, az: q(1), el: Math.max(-86, Math.min(86, q(2))), roll: q(3), dist: Math.exp(q(4)) * Math.max(1, 1 / z), zoom: Math.max(1, z), x: q(5), y: q(6), clear: near };
}
const sh = new THREE.Vector3(), sh2 = new THREE.Vector3();
const E = new THREE.Euler();
function rot(a, p, q) {
  p = main(a, p);
  let x = 0, y = 0, z = 0, up = 0; const s = Math.sin(p * TAU), c = Math.cos(p * TAU), k = a.amp * D;
  if (a.type === 'spin') { const r = (a.start + a.turn * along(a, p) * a.dir) * D; if (a.axis === 'x') x = r; else if (a.axis === 'z') z = -r; else y = r; }
  else if (a.type === 'swing') { y = s * k * a.dir; x = c * k * .22; } else if (a.type === 'float') { up = s * a.amp * .004; y = c * k * .25; }
  else if (a.type === 'tumble') { const r = tumbled(a, p); if (a.tumAx === 'y') y = r; else if (a.tumAx === 'z') z = -r; else x = r; }
  else if (a.type === 'lift') { const o = lifted(a, p); up = o.up; x = o.tx; z = o.tz; if (a.axis === 'x') x += o.r; else if (a.axis === 'z') z -= o.r; else y = o.r; }
  q.setFromEuler(E.set(x, y, z)); return up;
}
/** Where the letters stand at any moment, also a little before the clip began. */
export function poseAt(a, p, centre, radius, pos, q) {
  if (p < 0 && hasInto(a)) p = 0; if (p < 0 && closed(a)) p += Math.ceil(-p); const early = p < 0 && a.type === 'spin', up = rot(early ? { ...a, ease: 0, turn: a.turn * (1 - a.ease) } : a, p, q) * radius;
  pos.copy(centre).applyQuaternion(q).negate().add(centre); pos.y += up; pos.add(shift(a, p, centre, sh));
}
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
/** Turn `root` about `centre` for this moment and tell the wind how fast everything is moving. */
export function setPose(root, a, pose, centre, radius) {
  root.position.set(0, 0, 0); root.quaternion.identity(); if (pose == null) { windU.uWd.value.w = 0; windU.uWo.value.set(0, 0, 0, 0); return; }
  const up = rot(a, pose, q0) * radius; root.quaternion.copy(q0); root.position.copy(centre).sub(centre.clone().applyQuaternion(q0)); root.position.y += up; root.position.add(shift(a, pose, centre, sh));
  const h = .002, l = Math.max(0, pose - h), r = Math.min(1, pose + h), dt = (r - l) * a.dur, u1 = rot(a, l, q1), u2 = rot(a, r, q2) + (shift(a, r, centre, sh).y - shift(a, l, centre, sh2).y) / radius; q2.multiply(q1.invert()); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
  windU.uWo.value.set(q2.x * 2 / dt, q2.y * 2 / dt, q2.z * 2 / dt, (u2 - u1) * radius / dt); windU.uWc.value.copy(centre);
  const az = a.windAz * D; windU.uWd.value.set(Math.sin(az), .06, Math.cos(az), 0).normalize(); windU.uWd.value.w = a.wind; windU.uGust.value = a.gust;
  windU.uWp.value.fromArray([.24, .43, 1.05, 1.8].map(f => TAU * (pose * Math.max(1, Math.round(f * a.windSp * a.dur)) % 1)));
}
/** Drift past one side, plunge at it through a wide lens, pull back, then the other side. Slow, fast, slow, and back where it began. */
function dive(a, p, cam) {
  const s = Math.sin(p * TAU) * a.dir, k = Math.abs(s), g = Math.sign(s), hit = k ** (4 + 56 * a.punch), w = hit * .6 + k * .4, near = 1 - a.near * .52 * hit;
  return { ...cam, fov: cam.fov + (Math.max(cam.fov, a.lens) - cam.fov) * (.35 + .65 * hit), az: cam.az + g * w * (16 + 34 * a.near), el: cam.el + 5 * Math.cos(p * TAU * 2) * (1 - hit), roll: cam.roll + 16 * a.lean * (s < 0 ? w : -w * .3), dist: cam.dist * near * (1 - .07 * k), x: cam.x - g * hit * a.near * .2, y: cam.y - .16 * hit * a.near };
}
/** Close among the letters, over the crossing, straight above, then back to the angle the user set. Angles are counted from that last one. */
const PASS = [[0, 158, 66, -16, .36, .03, 0], [.16, 128, 58, -6, .37, 0, 0], [.3, 84, 16, 4, .4, 0, 0], [.42, 62, 52, 2, .62, 0, 0], [.52, 42, 72, 0, .84, 0, 0], [.66, 12, 10, 0, 1, 0, 0], [.8, 0, 0, 0, 1, 0, 0], [1, -3, 0, 0, .985, 0, 0]];
/** Even curve through uneven stops, without overshoot. */
function through(K, x, j) {
  let i = 0; while (i < K.length - 2 && x > K[i + 1][0]) i++; const d = k => (K[k + 1][j] - K[k][j]) / (K[k + 1][0] - K[k][0]), m = k => { if (k === 0) return K.ring ? 0 : d(0); if (k === K.length - 1) return K.ring || K.stop ? 0 : d(k - 1); const a = d(k - 1), b = d(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = K[i + 1][0] - K[i][0], t = Math.max(0, Math.min(1, (x - K[i][0]) / h)), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * K[i][j] + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * K[i + 1][j] + (t3 - t2) * h * m(i + 1);
}
const LOOP = Object.assign([...PASS.slice(0, 6).map(k => [k[0] * .82, ...k.slice(1)]), [.66, 0, 0, 0, 1, 0, 0], [1, -202, 66, -16, .36, .03, 0]], { ring: 1 });
/* The other letter shapes open close up and draw back without a stop to the angle the user set. Turns are counted from that angle; the last two say which part is looked at, in widths of the final picture. */
const BACK = {
  helix: [[0, -70, 12, -10, .25, 0, -.24], [.28, -46, 9, -6, .32, 0, -.12], [.6, -16, 3, -2, .66, 0, 0], [.88, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
  tower: [[0, 42, -6, 9, .4, 0, -.2], [.28, 28, -3, 6, .45, 0, -.1], [.6, 9, 0, 2, .72, 0, 0], [.88, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
  box: [[0, 34, 8, 7, .42, 0, -.12], [.28, 24, 6, 5, .48, 0, -.06], [.6, 7, 2, 2, .74, 0, 0], [.88, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
  board: [[0, -30, 10, -8, .3, .19, -.19], [.28, -22, 8, -5, .37, .12, -.09], [.6, -7, 3, -1, .7, 0, 0], [.88, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
  burst: [[0, -34, 8, -8, .36, .09, -.07], [.2, -24, 6, -5, .43, .05, -.04], [.55, -6, 2, 0, .78, 0, 0], [.86, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
  orbit: [[0, -52, 8, -10, .4, 0, 0], [.28, -34, 6, -6, .47, 0, 0], [.6, -10, 2, -2, .75, 0, 0], [.88, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
  snake: [[0, -14, 6, -9, .47, -.07, .1], [.2, -12, 5, -6, .54, -.13, .02], [.45, -7, 3, -3, .78, -.03, 0], [.88, 0, 0, 0, .97, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
};
const lnear = K => K.map(k => [...k.slice(0, 4), Math.log(k[4]), ...k.slice(5)]), RING = {}; // distance is eased by its logarithm: letters shrink at an even pace
for (const k in BACK) { BACK[k] = lnear(BACK[k]); const K = BACK[k]; RING[k] = Object.assign([...K.slice(0, 4).map(q => [q[0] * .62, ...q.slice(1)]), [.66, 0, 0, 0, 0, 0, 0], [1, ...K[0].slice(1)]], { ring: 1 }); }
/* How much of "closer" is walked; the rest is a longer lens, so the camera does not end up inside a letter. */
const WALK = { helix: .3, tower: .35, box: .35, board: .4, burst: .4, orbit: .3, snake: .3, '': .3 };
/** One move that gathers speed over the share `a` of its time, runs evenly, and slows down over the share `b`. Speed itself has no corner anywhere. */
function glide(x, a, b) {
  x = Math.max(0, Math.min(1, x)); a = Math.max(.02, a); b = Math.max(.02, b); const s = a + b; if (s > 1) { a /= s; b /= s; } const F = y => y * y * y - y * y * y * y / 2, all = 1 - (a + b) / 2;
  return (x < a ? a * F(x / a) : x <= 1 - b ? x - a / 2 : all - b * F((1 - x) / b)) / all;
}
const parts = a => { const t = Math.max(.1, a.tIn + a.tPull + a.tOut); return [a.tIn / t, a.tPull / t]; };
/** Close, one pull back, then still. How much of the pull back is done at `p`. */
const pulled = (a, p) => { const [i, m] = parts(a); return m > 0 ? glide((p - i) / m, a.tUp, a.tDown) : +(p >= i); };
/** The letters' own clock: they may come to rest together with the camera. */
export const beat = (a, p) => { if (a.type !== 'chain' || a.fly3 !== 'hold' || !a.rest) return p; const [i, m] = parts(a), x = p / Math.max(1e-3, i + m); return x < 0 ? x / (1 - a.tDown / 2) : glide(x, 0, a.tDown); };
/** The user's own near end and far end, on top of the path. `u` is 1 where the path is closest and 0 where it is farthest. */
function reach(a, u, c, cam) {
  u = Math.max(0, Math.min(1, u)); const i = Math.log(a.shotIn || 1) * u, w = i > 0 ? WALK[a.shot] ?? .3 : 1, d = Math.exp((1 - u) * Math.log(a.shotOut || 1) - i * w), z = Math.exp(i * (1 - w)), ox = c.x - cam.x, oy = c.y - cam.y;
  return { ...c, dist: c.dist * d, zoom: z, x: cam.x / z + ox / d, y: cam.y / z + oy / d };
}
function drawBack(a, p, cam) {
  const K = (a.fly3 === 'loop' ? RING : BACK)[a.shot], s = a.fly3 === 'hold' ? 1 - pulled(a, p) : 0, q = a.fly3 === 'hold' ? j => K[0][j] * s : j => through(K, p, j), k = a.fly3Amt, near = Math.exp(q(4) * k);
  return reach(a, q(4) / K[0][4], { ...cam, az: cam.az + q(1) * k * a.dir, el: Math.max(-86, Math.min(86, cam.el + q(2) * k)), roll: cam.roll + q(3) * k * a.dir, dist: cam.dist * near, x: cam.x + q(5) * k * a.dir / near, y: cam.y + q(6) * k / near }, cam);
}
function pass(a, p, cam) {
  if (BACK[a.shot]) return drawBack(a, p, cam);
  const K = a.fly3 === 'loop' ? LOOP : PASS, s = a.fly3 === 'hold' ? 1 - pulled(a, p) : 0, q = a.fly3 === 'hold' ? j => j === 4 ? Math.exp(Math.log(K[0][4]) * s) : K[0][j] * s : j => through(K, p, j), k = a.fly3Amt, el = q(2), near = q(4), top = Math.min(1, el / 72); // heights are asked for outright: above is above, wherever the last view is
  return reach(a, (1 - near) / .64, { ...cam, az: cam.az + q(1) * (a.fly3 === 'loop' ? 1 : k) * a.rollDir, el: Math.max(-86, Math.min(86, cam.el + (Math.max(0, 86 - cam.el)) * top * Math.min(1, k) * .95)), roll: cam.roll + q(3) * k, dist: cam.dist * (1 - (1 - near) * Math.min(1.35, k)), x: cam.x * near ** 2, y: cam.y * near ** 2 }, { x: cam.x * near ** 2, y: cam.y * near ** 2 });
}
/** Camera along the angles the user saved, or null when this clip does not move the camera. */
export function camAt(a, pose, cam) {
  if (pose != null && hasInto(a)) { const c = a.type === 'lift' ? { ...cam, dist: cam.dist * (1 + .75 * Math.max(0, lifted(a, main(a, pose)).up)) } : cam; return a.into === 'up' ? c : opened(a, pose, c); }
  if (pose != null && a.type === 'dive') return dive(a, pose, cam);
  if (pose != null && a.type === 'chain' && a.fly3) return pass(a, pose, cam);
  // ease back as the letters rise, so tall text is not cut off at the top
  if (pose != null && a.type === 'lift') return { ...cam, dist: cam.dist * (1 + .75 * Math.max(0, lifted(a, pose).up)) };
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
