// Letters threaded on a closed line: every letter is a stiff block that slides along the line and rolls about it, like beads on a wire.
// Other formations share the same machinery: a double helix, a tower of rings, a board, a layout that flies apart, orbits, a snake.
// The rest pose is baked into the geometry; a small table on the graphics card says how far each letter has moved since, so any material can ride along.
import * as THREE from 'three';

const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Shapes in which every letter moves on its own. */
export const LETTERED = { eight: 1, helix: 1, tower: 1, board: 1, burst: 1, orbit: 1, snake: 1, box: 1 };
export const PATHS = { eight: 'Số 8', ring: 'Vòng tròn', knot: 'Nút ba vòng' };
/* Unit lines in a plane, z lifting one strand over the other where they cross. */
const LINE = {
  eight: (a, k) => V(Math.sin(a), .52 * Math.sin(2 * a), k * Math.cos(a)),
  ring: (a, k) => V(Math.sin(a), -Math.cos(a), k * .35 * Math.sin(2 * a)),
  snake: a => V(2.3 * Math.sin(a) + .25 * Math.sin(3 * a) + .12 * Math.cos(4 * a) * Math.cos(a), Math.sin(2 * a + .5) + .3 * Math.sin(4 * a), 1.8 * Math.cos(a) + .3 * Math.cos(3 * a)), // bends no tighter than a letter and never touches itself
  knot: (a, k) => V((Math.sin(a) + 2 * Math.sin(2 * a)) / 3, (Math.cos(a) - 2 * Math.cos(2 * a)) / 3, -k * Math.sin(3 * a)),
};
const N = 720;
/** The line at an even pace: L long, strands `lift` apart at a crossing. */
function track(kind, L, lift) {
  const f = LINE[kind] || LINE.eight; let S = L / 6, P, at; // the lift is a real length, so the size is found in a few steps
  for (let j = 0; j < 6; j++) { P = []; at = [0]; for (let i = 0; i <= N * 4; i++) { const p = f(i / N / 4 * TAU, lift / 2 / S).multiplyScalar(S); if (i) at.push(at[i - 1] + p.distanceTo(P[i - 1])); P.push(p); } S *= L / at.at(-1); }
  const T = []; let q = 0; const tot = at.at(-1); for (let i = 0; i < N; i++) { const s = i / N * tot; while (at[q + 1] < s) q++; T.push(P[q].clone().lerp(P[q + 1], (s - at[q]) / (at[q + 1] - at[q]))); }
  return { P: T, R: S, at(s, o) { const x = ((s / L % 1) + 1) % 1 * N, i = Math.floor(x) % N, t = x - Math.floor(x), a = T[(i + N - 1) % N], b = T[i], c = T[(i + 1) % N], d = T[(i + 2) % N]; o.p.copy(b).lerp(c, t); o.t.copy(c).sub(a).lerp(o.u.copy(d).sub(b), t).normalize(); return o; } };
}
const F = { p: V(), t: V(), u: V(), n: V(), x: V(), y: V() };
/** Where a letter stands, as a matrix. phi turns it about the line; at 0 its face looks out of the plane of the line. */
function stand(C, s, phi, M) {
  C.line.at(s, F); F.n.set(0, 0, 1).addScaledVector(F.t, -F.t.z).normalize(); F.u.crossVectors(F.n, F.t); const c = Math.cos(phi), q = Math.sin(phi);
  F.y.copy(F.u).multiplyScalar(c).addScaledVector(F.n, q); F.x.copy(F.n).multiplyScalar(c).addScaledVector(F.u, -q); return M.makeBasis(F.t, F.y, F.x).setPosition(F.p);
}
/** Lay the phrase out along the line. W: letters as pieces, word: which word each belongs to, h: letter height, dz: thickness. */
export function thread(W, word, w, h, dz, line) {
  const K = W.map((p, k) => k).filter(k => W[k].w > 1e-4); if (!K.length) return null; if (FORM[w.kind]) return form(W, K, word, w, h, dz, line);
  const row = []; let x = 0, last = null; for (const k of K) { const a = word[k] ?? 0; if (last !== null) x += a !== last ? w.gap * h : w.let * h; row.push([k, x + W[k].w / 2]); x += W[k].w; last = a; } const U = x + w.gap * h;
  const n = w.rep > 0 ? w.rep : Math.max(1, Math.round((w.path === 'ring' ? 17 : w.path === 'knot' ? 34 : 25) * h / U)), L = n * U, C = { L, U, n, h, wring: Math.round(w.wring || 0), roll: (w.roll || 0) * Math.PI / 180, at0: (w.turn || 0) / 360 * L, line: track(w.path, L, w.lift * h), list: [] };
  for (let i = 0; i < n; i++) for (const [k, c] of row) { const o = { k, s: c + i * U, half: V(W[k].w / 2, h / 2, dz / 2), M: new THREE.Matrix4() }; stand(C, o.s + C.at0, C.roll + C.wring * TAU * (o.s + C.at0) / L, o.M); C.list.push(o); }
  C.list.forEach((o, i) => { o.next = (i + 1) % C.list.length; }); C.pts = C.line.P; C.R = C.line.R; C.swap = true; C.move = (o, m, A) => { const s = o.s + C.at0 + m.slide * U; stand(C, s, C.roll + m.turns * TAU + C.wring * TAU * s / L, A); return 1; };
  C.rad = Math.hypot(h, dz) / 2 + Math.max(...K.map(k => W[k].w)) * .15; return C;
}
/** The room the chain needs whatever its letters are doing. */
export const roomOf = C => { const b = new THREE.Box3(); C.pts.forEach(p => b.expandByPoint(p)); return b.expandByScalar(C.rad * .8); };

/* ---------- the other formations ---------- */
const ez = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (6 * x - 15) + 10); }, frac = x => x - Math.floor(x), UP = V(0, 1, 0), J = { x: V(), y: V(), z: V(), p: V(), a: V(), b: V() }, SC = V(), EU = new THREE.Euler(), M1 = new THREE.Matrix4();
/** A letter with its own axes, turned by phi about its reading direction, `z` times its drawn size. */
function sit(M, o, phi, x = J.x, y = J.y, z = J.z) {
  const c = Math.cos(phi), s = Math.sin(phi); J.a.copy(y).multiplyScalar(c).addScaledVector(z, s); J.b.copy(z).multiplyScalar(c).addScaledVector(y, -s); return M.makeBasis(x, J.a, J.b).scale(SC.setScalar(o.z || 1)).setPosition(J.p);
}
/** One row: middles of the letters and its whole length with the gap behind it. The gaps keep the kerning of the font: a pair that sits closer in the drawing sits closer here. */
function typeset(W, K, word, w, h) {
  const g = []; for (let i = 1; i < K.length; i++) if (word[K[i]] === word[K[i - 1]]) g.push(W[K[i]].a - W[K[i - 1]].b); const mid = [...g].sort((a, b) => a - b)[g.length >> 1] || 0, out = []; let x = 0;
  K.forEach((k, i) => { if (i) x += word[k] !== word[K[i - 1]] ? w.gap * h : Math.max(.012 * h, Math.max(-.2 * h, Math.min(.2 * h, W[k].a - W[K[i - 1]].b - mid)) + w.let * h + .02 * h); out.push([k, x + W[k].w / 2]); x += W[k].w; }); return { row: out, w: x, U: x + w.gap * h };
}
/* How a turn is shared out: g 0..1 is the letter's place in the queue. Each has done its whole move by the end, so a clip closes on itself. */
const turnOf = (p, g, lag, a = 0, b = 1) => { const d = (b - a) * .62 * lag; return ez((p - a - d * g) / (b - a - d)); };
const FORM = {
  /** Strands coiled round one another, sinking as they turn; the ends shrink to nothing, so letters come and go unseen. */
  helix(C, T, w, h) {
    const m = Math.max(1, w.many), R = 1.95 * h * w.wide, P = m * 2 * w.rows * h, per = Math.hypot(TAU * R, P), n = w.rep > 0 ? w.rep : Math.max(1, Math.round(w.coil * per / T.U)), L = n * T.U, turns = L / per, H = turns * P, a0 = (w.turn || 0) / 360 * TAU, r0 = (w.roll || 0) * Math.PI / 180;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) for (const [k, c] of T.row) C.add(k, { s: c + i * T.U + j * .37 * T.U, j });
    C.apart = C.fades = C.swap = true; C.R = R; for (const y of [-H / 2, H / 2]) for (let i = 0; i < 16; i++) C.pts.push(V(Math.sin(i / 16 * TAU) * R, y * .94, Math.cos(i / 16 * TAU) * R));
    return (o, q, A) => { const u = frac((o.s + q.slide * T.U) / L), a = u * turns * TAU + o.j / m * TAU + a0, c = Math.cos(a), s = Math.sin(a); J.p.set(s * R, (.5 - u) * H, c * R); J.z.set(s, 0, c); J.x.set(c * TAU * R, -P, -s * TAU * R).normalize(); J.y.crossVectors(J.z, J.x); sit(A, o, r0 + TAU * q.turns * turnOf(q.p, u, q.lag)); return ez(Math.min(u, 1 - u) * 9); };
  },
  /** Rings of text on top of each other, neighbours turning opposite ways, one tier after the other. */
  tower(C, T, w, h) {
    const m = Math.max(1, w.many), n = w.rep > 0 ? w.rep : Math.max(1, Math.round(TAU * 3.6 * h * w.wide / T.U)), R = Math.max(n * T.U / TAU, h * .8), g = 1.03 * w.rows * h, a0 = (w.turn || 0) / 360 * TAU;
    for (let j = 0; j < m; j++) { const b = C.list.length; for (let i = 0; i < n; i++) for (const [k, c] of T.row) C.add(k, { a: (c - T.w / 2 + i * T.U) / (n * T.U) * TAU + a0, j }); C.join(b, true); }
    C.R = R; for (const y of [-1, 1]) for (let i = 0; i < 16; i++) C.pts.push(V(Math.sin(i / 16 * TAU) * R, y * (m - 1) / 2 * g, Math.cos(i / 16 * TAU) * R));
    return (o, q, A) => { const t = turnOf(q.p, m > 1 ? o.j / (m - 1) : 0, q.lag, .05, .95), a = o.a + (o.j % 2 ? -1 : 1) * t * TAU * q.slide, c = Math.cos(a), s = Math.sin(a); J.p.set(s * R, ((m - 1) / 2 - o.j) * g, c * R); J.x.set(c, 0, -s); J.y.copy(UP); J.z.set(s, 0, c); sit(A, o, t * TAU * q.turns); return 1; };
  },
  /** Tiers of a square tower. Each turns a quarter at a time, the lowest first and the others after it, then all stand in line for a moment.
      The faces are as wide as their own words, so a tier that has turned already stands out from those still waiting. */
  box(C, T, w, h, L) {
    const m = Math.max(1, w.many), n = L.length, on = f => L[n === 3 ? [0, 1, 2, 1][f] : f % n], pad = .07 * h + (w.wide - 1) * 2 * h, W0 = Math.max(on(0).w, on(2).w) + pad, W1 = Math.max(on(1).w, on(3).w) + pad, g = 1.03 * w.rows * h, a0 = ((w.turn || 0) - 45) / 360 * TAU, R = Math.hypot(W0 / 2, W1 / 2) + C.dz * .7;
    C.per = n === 1 ? 1 : n === 2 ? 2 : 4; // quarter turns until the same words face the viewer again
    for (let j = 0; j < m; j++) { const b = C.list.length; for (let f = 0; f < 4; f++) for (const [k, c] of on(f).row) C.add(k, { x: c - on(f).w / 2, r: Math.max(.2 * h, (f % 2 ? W0 : W1) / 2) + C.dz / 2, a: a0 + f * TAU / 4, j }); C.join(b, true); }
    C.swap = true; C.R = R; for (const y of [-1, 1]) for (let i = 0; i < 16; i++) C.pts.push(V(Math.sin(i / 16 * TAU) * R, y * (m - 1) / 2 * g, Math.cos(i / 16 * TAU) * R));
    return (o, q, A) => { const x = Math.abs(q.slide), i = Math.floor(x + 1e-6), go = 1 - q.stop, d = go * .62 * q.lag, u = Math.max(0, Math.min(1, (x - i - d * (m > 1 ? 1 - o.j / (m - 1) : 0)) / (go - d))), a = o.a - q.dir * (i + ez(1 - (1 - u) ** 1.45)) * TAU / 4, c = Math.cos(a), s = Math.sin(a);
      J.p.set(s * o.r + c * o.x, ((m - 1) / 2 - o.j) * g, c * o.r - s * o.x); J.x.set(c, 0, -s); J.y.copy(UP); J.z.set(s, 0, c); sit(A, o, TAU * q.turns * turnOf(q.p, m > 1 ? 1 - o.j / (m - 1) : 0, q.lag)); return 1; };
  },
  /** Rows that stand still while a wave runs across and tips every letter over once. */
  board(C, T, w, h) {
    const m = Math.max(1, w.many), n = w.rep > 0 ? w.rep : Math.max(1, Math.round(9 * h * w.wide / T.U)), X = n * T.U - w.gap * h, g = 1.07 * w.rows * h;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) for (const [k, c] of T.row) { const x = c + i * T.U - X / 2, y = ((m - 1) / 2 - j) * g; C.add(k, { x, y, g: ((x / X + .5) + (m > 1 ? j / (m - 1) : 0) * .7) / 1.7 }); }
    C.apart = true; C.pts.push(V(-X / 2, -(m - 1) / 2 * g, 0), V(X / 2, (m - 1) / 2 * g, 0));
    return (o, q, A) => { const t = turnOf(q.p, o.g, q.lag, 0, .96), d = q.dir; J.p.set(o.x, o.y, Math.sin(t * Math.PI) * 1.25 * h * q.push); M1.makeRotationFromEuler(EU.set(-t * TAU * q.turns * d, 0, Math.sin(t * TAU) * .16 * q.push * d, 'XYZ')).extractBasis(J.x, J.y, J.z); sit(A, o, 0); return 1; };
  },
  /** The layout as typed. Letters leave on bent paths, tumble whole turns and come back to their places. */
  burst(C, T, w, h, L) {
    const g = 1.03 * w.rows * h, X = Math.max(...L.map(l => l.w)), rx = X / 2, ry = Math.max(L.length * g / 2, rx * .5); let c = 0;
    L.forEach((l, j) => { for (const [k, x] of l.row) { const a = Math.abs(Math.sin(++c * 91.7)), b = Math.abs(Math.cos(c * 47.3)); C.add(k, { x: x - l.w / 2, y: ((L.length - 1) / 2 - j) * g, a, b }); } });
    C.apart = true; C.pts.push(V(-rx * 1.12, -L.length * g / 2, 0), V(rx * 1.12, L.length * g / 2, 0));
    return (o, q, A) => { const d = o.a * .15 * q.lag, u = ez((q.p - .1 - d) / .34) - ez((q.p - .5 - d) / .36), t = ez((q.p - .1 - d) / .76), k = q.push, a = u * (1.1 + o.a * 1.3) * (o.b > .5 ? 1 : -1) * q.dir * Math.min(1.4, k), f = 1 + u * (.25 + o.b * .4) * k, x = o.x / rx * f, y = o.y / ry * f, ca = Math.cos(a), sa = Math.sin(a);
      J.p.set((x * ca - y * sa) * rx, (x * sa + y * ca) * ry, u * (o.b * 3.1 - 1.9) * h * k); M1.makeRotationFromEuler(EU.set(t * TAU * q.turns * (o.a > .5 ? 1 : -1), t * TAU * q.turns * (o.b > .4 ? 1 : -1), u * (o.a - .5) * 2, 'XYZ')).extractBasis(J.x, J.y, J.z); sit(A, o, 0); return 1; };
  },
  /** A word in the middle and rings of smaller text round it, each tilted its own way, turning against the next. */
  orbit(C, T, w, h, L, mid) {
    const m = Math.max(1, w.many), z = .46, TILT = [[.3, .22], [.42, -.46], [-.3, .5], [.8, .1]], a0 = (w.turn || 0) / 360 * TAU, rings = []; let R = Math.max(Math.hypot(mid.w, h) / 2 + .55 * h, 2.1 * h) * w.wide, c = 0;
    for (const [k, x] of mid.row) C.add(k, { x: x - mid.w / 2, i: c++, z: 1 }); C.join(0, false); for (const s of [-1, 1]) C.pts.push(V(s * mid.w / 2, 0, 0));
    for (let j = 0; j < m; j++) { const n = w.rep > 0 ? w.rep : Math.max(1, Math.ceil(TAU * R / (T.U * z) - .25)), r = Math.max(R, n * T.U * z / TAU), q = new THREE.Quaternion().setFromEuler(EU.set(TILT[j % 4][0], 0, TILT[j % 4][1], 'XYZ')), b = C.list.length; rings.push([r, q, n]); for (let i = 0; i < n; i++) for (const [k, x] of T.row) C.add(k, { j, a: (x - T.w / 2 + i * T.U) / (n * T.U) * TAU + a0, z }); C.join(b, true); for (let i = 0; i < 24; i++) C.pts.push(V(Math.sin(i / 24 * TAU) * r, 0, Math.cos(i / 24 * TAU) * r).applyQuaternion(q)); R = r + .85 * h; }
    C.R = rings[0][0]; C.swap = true;
    return (o, q, A) => { if (o.j === undefined) { const a = Math.sin(TAU * q.p + o.i * .35) * .4 * q.push * q.live, c = Math.cos(a), s = Math.sin(a); J.p.set(o.x, Math.sin(TAU * q.p + o.i * .7) * .07 * h * q.push * q.live, 0); J.x.set(c, 0, -s); J.y.copy(UP); J.z.set(s, 0, c); sit(A, o, 0); return 1; }
      const [r, Q1, n] = rings[o.j], a = o.a + (o.j % 2 ? -1 : 1) * q.slide * TAU / n, c = Math.cos(a), s = Math.sin(a); J.p.set(s * r, 0, c * r).applyQuaternion(Q1); J.x.set(c, 0, -s).applyQuaternion(Q1); J.y.copy(UP).applyQuaternion(Q1); J.z.set(s, 0, c).applyQuaternion(Q1); sit(A, o, TAU * q.turns * q.p); return 1; };
  },
  /** The phrase crawls along a closed line in space, the body going where the head went, rocking as it goes. */
  snake(C, T, w, h) {
    const n = w.rep > 0 ? w.rep : Math.max(1, Math.round(17 * h / T.U)), L = Math.max(30 * h, n * T.U * 1.12) * w.wide, line = track('snake', L, 0), a0 = (w.turn || 0) / 360 * L, r0 = (w.roll || 0) * Math.PI / 180; C.line = line; C.swap = true; C.R = line.R; C.pts = line.P;
    for (let i = 0; i < n; i++) { const b = C.list.length; for (const [k, c] of T.row) C.add(k, { s: c - T.w / 2 + i * L / n, c: c / T.w }); C.join(b, false); }
    return (o, q, A) => { const s = o.s + a0 + q.slide * L / n; line.at(s, F); J.p.copy(F.p); J.x.copy(F.t); J.y.copy(UP).addScaledVector(F.t, -F.t.y).normalize(); J.z.crossVectors(J.x, J.y); sit(A, o, r0 + TAU * q.turns * turnOf(q.p, 1 - o.c, q.lag) + (Math.sin(TAU * 2 * q.p + o.c * T.w / h * .42) * .5) * q.push * q.live); return 1; };
  },
};
const REST = { p: 0, slide: 0, turns: 0, lag: 0, push: 1, dir: 1, live: 1, stop: .3 };
/** Words shared out over two sides, as evenly as they go. */
const halves = (of, word, K) => { const ids = [...new Set(K.map(k => word[k]))]; if (ids.length < 2) return [of(() => true)]; let best = null, d = 1e9; for (let i = 1; i < ids.length; i++) { const A = ids.slice(0, i), p = [of(k => A.includes(word[k])), of(k => !A.includes(word[k]))], e = Math.abs(p[0].w - p[1].w); if (e < d) { d = e; best = p; } } return best; };
function form(W, K, word, w, h, dz, line = []) {
  const T = typeset(W, K, word, w, h), C = { h, dz, list: [], pts: [], U: T.U, join(b, ring) { const n = this.list.length; for (let i = b; i < n; i++) this.list[i].next = i + 1 < n ? i + 1 : ring && n - b > 2 ? b : -1; }, add(k, o) { this.list.push(Object.assign(o, { k, next: -1, half: V(W[k].w / 2, h / 2, dz / 2), M: new THREE.Matrix4() })); } };
  const of = f => typeset(W, K.filter(f), word, w, h), ids = [...new Set(K.map(k => line[word[k]] ?? 0))], L = ids.map(j => of(k => (line[word[k]] ?? 0) === j)); let mid = L[0], round = T; if (w.kind === 'orbit') { if (ids.length > 1) round = of(k => (line[word[k]] ?? 0) !== ids[0]); else { const last = Math.max(...K.map(k => word[k])); mid = of(k => word[k] === last); } }
  C.move = FORM[w.kind](C, round, w, h, w.kind !== 'box' ? L : ids.length > 1 && ids.length < 5 ? L : halves(of, word, K), mid); for (const o of C.list) C.move(o, REST, o.M); C.rad = Math.hypot(h, dz) / 2 * (w.kind === 'orbit' ? .7 : 1) + Math.max(...K.map(k => W[k].w)) * .15; return C;
}

/* ---------- moving ---------- */
const A = new THREE.Matrix4(), B = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = V(), S1 = V();
const invert = (C, M) => { C.at = C.list.map(o => new THREE.Vector3().setFromMatrixPosition(o.M).applyMatrix4(M)); return C.list.map(o => new THREE.Matrix4().multiplyMatrices(M, o.M).invert()); };
/** Copies of one letter take over from each other when the clip starts again, so all of them carry the pattern of the first. Columns 3 and 4 say how to get there. */
function home(C, M) {
  const by = new Map(), d = C.tab.image.data; C.list.forEach((o, i) => { const k = o.j + '|' + o.k; if (!by.has(k)) by.set(k, i); const f = by.get(k); if (f === i || !C.swap) { P.set(0, 0, 0); Q.identity(); } else B.multiplyMatrices(M, C.list[f].M).multiply(C.inv[i]).decompose(P, Q, S1); d.set([Q.x, Q.y, Q.z, Q.w, P.x, P.y, P.z, 0], i * 16 + 8); });
}
/** Fill the table for the moment `m`: slide in whole phrases, turns about the line, p the place in the clip. `M` stands the whole shape in its layer. */
export function pullChain(C, M, m) {
  const n = C.list.length; if (!C.tab) { C.tab = new THREE.DataTexture(new Float32Array(n * 16), 4, n, THREE.RGBAFormat, THREE.FloatType); C.inv = invert(C, M); home(C, M); }
  const d = C.tab.image.data, on = !!C.fades || m.on; if (!on && C.on === false) return; C.on = on;
  C.list.forEach((o, i) => { let k = 1; if (on) { k = C.move(o, m, A); B.multiplyMatrices(M, A).multiply(C.inv[i]).decompose(P, Q, S1); if (k < 1) { S1.copy(C.at[i]); P.add(S1.applyQuaternion(Q).multiplyScalar(1 - k)); } } else { P.set(0, 0, 0); Q.identity(); } d.set([Q.x, Q.y, Q.z, Q.w, P.x, P.y, P.z, k - 1], i * 16); });
  C.tab.needsUpdate = true;
}
/** Where every letter was over the last moments, for sparks and smoke that it has let go. Column pairs: turn; middle, size. The last one: the middle at rest. */
export function pastChain(C, M, at, N) {
  const n = C.list.length, w = 2 * N + 4; C.inv ||= invert(C, M); C.at || invert(C, M); C.past ||= new THREE.DataTexture(new Float32Array(n * w * 4), w, n, THREE.RGBAFormat, THREE.FloatType); const d = C.past.image.data;
  for (let j = 0; j <= N; j++) { const m = at(j); C.list.forEach((o, i) => { const k = C.move(o, m, A), q = (i * w + j * 2) * 4; B.multiplyMatrices(M, A); S1.setFromMatrixPosition(B); B.multiply(C.inv[i]); Q.setFromRotationMatrix(B); const f = j && d[q - 8] * Q.x + d[q - 7] * Q.y + d[q - 6] * Q.z + d[q - 5] * Q.w < 0 ? -1 : 1; d[q] = Q.x * f; d[q + 1] = Q.y * f; d[q + 2] = Q.z * f; d[q + 3] = Q.w * f; d[q + 4] = S1.x; d[q + 5] = S1.y; d[q + 6] = S1.z; d[q + 7] = k - 1; }); }
  C.list.forEach((o, i) => C.at[i].toArray(d, (i * w + w - 2) * 4)); C.past.needsUpdate = true; return C.past;
}

/* ---------- which letter a point belongs to ---------- */
/** Next to each other in one line of text, so that what lies between may bend along. In formations that fly apart nobody is. */
const nigh = (C, a, b) => !C.apart && (C.list[a].next === b || C.list[b].next === a);
/** Number of the letter for loose things, and the share of its neighbour where something lies between the two. */
export function tagNear(C, M, pos, soft) {
  C.inv ||= invert(C, M); const n = pos.length / 3, out = new Float32Array(n * 3), m = C.list.length, E = C.inv.map(q => q.elements), w = C.h * .16; let l1 = 0;
  const far = (i, x, y, z) => { const e = E[i], h = C.list[i].half, a = Math.max(0, Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) - h.x), b = Math.max(0, Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) - h.y), c = Math.max(0, Math.abs(e[2] * x + e[6] * y + e[10] * z + e[14]) - h.z); return a * a + b * b + c * c + (Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) / h.x) * 1e-6; };
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let a = -1, b = -1, da = 1e9, db = 1e9; for (let j = 0; j < m; j++) { const d = far(j, x, y, z); if (d < da) { b = a; db = da; a = j; da = d; } else if (d < db) { b = j; db = d; } }
    const near = m > 1 && nigh(C, a, b), g = Math.sqrt(db) - Math.sqrt(da); out[i * 3] = a + 1; out[i * 3 + 1] = b + 1; out[i * 3 + 2] = soft && near ? Math.max(0, .5 - .5 * g / w) : 0; l1 = a; }
  return out;
}
/** Give a finished mesh, or a crowd of blades, stones or beads, its letters. */
export function tagMesh(C, M, m, soft) {
  if (m.isInstancedMesh) { const n = m.count, e = m.instanceMatrix.array, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([e[i * 16 + 12], e[i * 16 + 13], e[i * 16 + 14]], i * 3); const g = m.geometry.clone(); g.userData = m.geometry.userData; const full = new Float32Array(m.instanceMatrix.count * 3); full.set(tagNear(C, M, p)); g.setAttribute('aLt', new THREE.InstancedBufferAttribute(full, 3)); m.geometry = g; }
  else if (m.geometry.attributes.iP) m.geometry.setAttribute('aLt', new THREE.InstancedBufferAttribute(tagNear(C, M, m.geometry.attributes.iP.array), 3));
  else { const g = m.geometry, L = tagNear(C, M, g.attributes.position.array, soft); if (g.index) part(C, g, L); g.setAttribute('aLt', new THREE.BufferAttribute(L, 3)); }
}
/** Metal that has run together where two strands cross cannot follow both: small beads go whole with one letter, the rest is cut there. */
function part(C, g, L) {
  const I = g.index.array, n = L.length / 3, up = new Uint32Array(n).map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, off = (a, b) => a !== b && !nigh(C, a - 1, b - 1); let hit = false;
  for (let t = 0; t < I.length; t += 3) { const a = root(I[t]), b = root(I[t + 1]), c = root(I[t + 2]); up[b] = a; up[root(c)] = a; hit ||= off(L[I[t] * 3], L[I[t + 1] * 3]) || off(L[I[t + 1] * 3], L[I[t + 2] * 3]); } if (!hit) return;
  const size = new Map(), vote = new Map(); for (let i = 0; i < n; i++) { const r = root(i); size.set(r, (size.get(r) || 0) + 1); }
  for (let i = 0; i < n; i++) { const r = root(i); if (size.get(r) > 1500) continue; let v = vote.get(r); if (!v) vote.set(r, v = new Map()); v.set(L[i * 3], (v.get(L[i * 3]) || 0) + 1); }
  for (const [r, v] of vote) { const k = [...v.keys()]; vote.set(r, k.some(a => k.some(b => off(a, b))) ? k.reduce((a, b) => v.get(b) > v.get(a) ? b : a) : 0); }
  for (let i = 0; i < n; i++) { const k = vote.get(root(i)); if (k) { L[i * 3] = L[i * 3 + 1] = k; L[i * 3 + 2] = 0; } }
  for (let t = 0; t < I.length; t += 3) { const a = L[I[t] * 3], b = L[I[t + 1] * 3], c = L[I[t + 2] * 3]; if (off(a, b) || off(b, c) || off(a, c)) I[t + 1] = I[t + 2] = I[t]; } g.index.needsUpdate = true;
}

/* ---------- on the graphics card ---------- */
export const none = new THREE.DataTexture(new Float32Array(8), 2, 1, THREE.RGBAFormat, THREE.FloatType); none.needsUpdate = true;
export const chainU = () => ({ tChn: { value: none } });
export const HEAD = `#define CHN
 attribute vec3 aLt;uniform highp sampler2D tChn;
 vec3 chQ(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
 vec4 hQ=vec4(0.,0.,0.,1.);vec3 hT=vec3(0.);bool gFree=false; /* loose pieces find their own way */
 vec3 chA(int i,vec3 p){vec4 t=texelFetch(tChn,ivec2(1,i),0);return chQ(texelFetch(tChn,ivec2(0,i),0),p)*(1.+t.w)+t.xyz;}
 vec3 chN(vec3 n){if(aLt.x<.5||gFree)return n;vec3 a=chQ(texelFetch(tChn,ivec2(0,int(aLt.x)-1),0),n);return aLt.z>0.?mix(a,chQ(texelFetch(tChn,ivec2(0,int(aLt.y)-1),0),n),aLt.z):a;}
 vec3 chP(vec3 p){if(aLt.x<.5||gFree)return p;vec3 a=chA(int(aLt.x)-1,p);return aLt.z>0.?mix(a,chA(int(aLt.y)-1,p),aLt.z):a;}`;
const CH = THREE.ShaderChunk, put = (s, a, b) => { if (!s.includes(a)) throw Error('Shader không khớp phiên bản'); return s.replace(a, b); };
const NOR = put(CH.defaultnormal_vertex, 'transformedNormal = normalMatrix * transformedNormal;', 'transformedNormal = normalMatrix * chN(transformedNormal);'), PRO = put(CH.project_vertex, 'mvPosition = modelViewMatrix * mvPosition;', 'mvPosition.xyz=chP(mvPosition.xyz);mvPosition = modelViewMatrix * mvPosition;'), WOR = put(CH.worldpos_vertex, 'worldPosition = modelMatrix * worldPosition;', 'worldPosition.xyz=chP(worldPosition.xyz);worldPosition = modelMatrix * worldPosition;');
function hook(m, U) {
  if (m.userData.chain) return m; m.userData.chain = 1; const base = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) { base?.call(m, s, r); Object.assign(s.uniforms, U); s.fragmentShader = '#define CHN\n' + s.fragmentShader; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <defaultnormal_vertex>', NOR).replace('#include <project_vertex>', PRO).replace('#include <worldpos_vertex>', WOR).replace('vP=aTurn', 'if(aLt.x>.5){hQ=texelFetch(tChn,ivec2(2,int(aLt.x)-1),0);hT=texelFetch(tChn,ivec2(3,int(aLt.x)-1),0).xyz;vec4 b=vec4(-hQ.xyz,hQ.w);vS0=chQ(b,vS0);vS1=chQ(b,vS1);vS2=chQ(b,vS2);}vS0=chN(vS0);vS1=chN(vS1);vS2=chN(vS2);vP=aTurn').replace('vN0=spin(normal,-sA);', 'vN0=spin(normal,-sA);if(aLt.x>.5){vP=chQ(hQ,vP)+hT;vN0=chQ(hQ,vN0);}').replace('vCbN=normalMatrix*aN', 'vCbN=normalMatrix*chN(aN)').replace('vTm=normalMatrix*iq;', 'vTm=normalMatrix*mat3(chN(iq[0]),chN(iq[1]),chN(iq[2]));'); };
  const own = key === THREE.Material.prototype.customProgramCacheKey ? String(base) : null; m.customProgramCacheKey = () => (own ?? key.call(m)) + 'chain'; m.needsUpdate = true; return m;
}
/** Let one mesh and its shadow follow the table in U. */
export function rideChain(m, U) {
  hook(m.material, U); m.frustumCulled = false; if (!m.customDepthMaterial) m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); hook(m.customDepthMaterial, U);
}

/** The same move on the CPU, for the path tracer. */
export function bakeChain(G, C, M) {
  if (!C?.on) return G; const X = G.attributes.position, L = G.attributes.aLt?.count === X.count && !G.attributes.aLt.isInstancedBufferAttribute ? G.attributes.aLt.array : tagNear(C, M, X.array, true), d = C.tab.image.data, o = G.clone(), p = o.attributes.position.array, n = o.attributes.normal.array, q = new THREE.Quaternion(), v = V(), u = V();
  const go = (a, i, k, t) => { q.fromArray(d, k * 16); u.fromArray(a, i * 3).applyQuaternion(q); if (t) { u.multiplyScalar(1 + d[k * 16 + 7]); u.x += d[k * 16 + 4]; u.y += d[k * 16 + 5]; u.z += d[k * 16 + 6]; } return u; };
  for (let i = 0; i < X.count; i++) { const a = L[i * 3] - 1, b = L[i * 3 + 1] - 1, w = L[i * 3 + 2]; if (a < 0) continue; for (const [z, t] of [[p, 1], [n, 0]]) { v.copy(go(z, i, a, t)); if (w > 0) v.lerp(go(z, i, b, t), w); v.toArray(z, i * 3); } } return o;
}
