// Bending the barbed wire on the canvas: handles, dragging, resting on the body and threading through gaps.
import * as THREE from 'three';
import { sideOf } from './wire.js';

const NS = 'http://www.w3.org/2000/svg', r3 = v => +v.toFixed(3), clone = o => JSON.parse(JSON.stringify(o));
export class Bend {
  /** o: { eng, cv, svg, layer(), on(), touch(), done() } — touch redraws while dragging, done stores an undo step. */
  constructor(o) { Object.assign(this, o); this.w = 0; this.i = -1; this.d = null; this.v = new THREE.Vector3(); }
  get wire() { return this.eng.wire(this.layer().id); }
  /** The layer's own editable path; the automatic wrap becomes one on the first edit. */
  own() { const g = this.layer().geo; if (!g.wirePath) g.wirePath = clone(this.wire.paths); return g.wirePath; }
  point() { const W = this.on() && this.wire; if (!W) return null; this.w = Math.min(this.w, W.paths.length - 1); const p = W.paths[this.w].p; if (this.i >= p.length) this.i = -1; return p[this.i] || null; }
  px(v, M) { const q = this.v.copy(v).applyMatrix4(M).project(this.eng.cam); return [(q.x + 1) / 2 * this.cv.clientWidth, (1 - q.y) / 2 * this.cv.clientHeight]; }
  behind(W, v) { return v.z < -.02 === W.eye.z > 0 && Math.abs(v.z) > .02; }

  /** What lies under the cursor: a handle of the active wire, or a spot on any wire. */
  hit(x, y, touch) {
    const W = this.wire; if (!W) return null; this.w = Math.min(this.w, W.paths.length - 1); const R = touch ? 24 : 13; let best = null, bs = R;
    W.curves[this.w].ctrl.forEach((v, i) => { const [a, b] = this.px(v, W.M), d = Math.hypot(a - x, b - y); if (d < R && d + (this.behind(W, v) ? R * .45 : 0) < bs) { bs = d + (this.behind(W, v) ? R * .45 : 0); best = { w: this.w, i }; } }); if (best) return best;
    bs = R; W.curves.forEach((c, w) => { for (let k = 0; k < c.P.length; k += 2) { const v = c.P[k], [a, b] = this.px(v, W.M), d = Math.hypot(a - x, b - y) + (this.behind(W, v) ? R * .45 : 0) + (w === this.w ? 0 : 2); if (d < bs) { bs = d; best = { w, k }; } } });
    if (!best) return null; const c = W.curves[best.w], n = W.paths[best.w].p.length, at = c.at[best.k], j = Math.round(at) % n, [a, b] = this.px(c.ctrl[j], W.M); return Math.hypot(a - x, b - y) < R ? { w: best.w, i: j } : { w: best.w, seg: Math.min(n - 1, Math.floor(at)), v: c.P[best.k].clone() };
  }
  down(x, y, touch) { const h = this.hit(x, y, touch); if (!h) return false; this.w = h.w; this.i = h.i ?? -1; this.d = { ...h, x, y, live: false }; return true; }
  start() {
    const d = this.d, path = this.own()[d.w], W0 = this.wire, S = W0.S;
    if (d.i == null) { const n = path.p.length, a = path.p[d.seg], b = path.p[(d.seg + 1) % n], sa = sideOf(S, a), sb = sideOf(S, b), s = Math.sign(d.v.z) || 1; path.p.splice(d.seg + 1, 0, [r3(d.v.x), r3(d.v.y), r3(d.v.z), 0]); d.i = d.seg + 1; if ((Math.abs(a[3]) === 1 && a[3] === b[3]) || (sa !== sb && a[3] * b[3])) Object.assign(path.p[d.i], { 2: 0, 3: s }); }
    this.i = d.i; const q = path.p[d.i];
    // a point of the automatic wrap starts hugging as soon as it is touched; the ones at an edge stay in the open
    if (q[3] === 0) { const s = sideOf(S, q); q[3] = s || 2; if (s) q[2] = 0; }
    d.v0 = d.v || W0.curves[d.w].ctrl[d.i].clone(); const [a, b] = this.px(d.v0, W0.M); d.off = [a - d.x, b - d.y]; d.live = true;
  }
  move(x, y, shift) {
    const d = this.d; if (!d) return; if (!d.live) this.start(); const g = this.layer().geo, q = g.wirePath[d.w].p[d.i], W = this.wire, S = W.S, m = q[3];
    let X = x + d.off[0], Y = y + d.off[1]; if (shift) Math.abs(x - d.x) > Math.abs(y - d.y) ? Y = d.y + d.off[1] : X = d.x + d.off[0];
    const ray = this.eng.ray(X / this.cv.clientWidth * 2 - 1, 1 - Y / this.cv.clientHeight * 2, W.inv), n = new THREE.Vector3(0, 0, 1), hug = Math.abs(m) === 1, P = new THREE.Plane(), t = new THREE.Vector3(), z0 = z => ray.intersectPlane(P.setFromNormalAndCoplanarPoint(n, t.clone().set(0, 0, z)), t);
    if (Math.abs(ray.direction.z) > .4) {
      if (hug) { let z = d.z ?? d.v0.z; for (let k = 0; k < 4; k++) { if (!z0(z)) return; z = S.rest(t.x, t.y, m) + m * q[2]; } d.z = z; } else if (!z0(q[2])) return;
    } else { // seen from the side: up/down as usual, sideways becomes depth
      const c = d.cur || d.v0; P.setFromNormalAndCoplanarPoint(ray.direction.clone(), c); if (!ray.intersectPlane(P, t)) return; if (hug) { q[2] = r3(Math.max(-.3, Math.min(1, m * (t.z - S.rest(t.x, t.y, m))))); } else q[2] = r3(t.z); d.cur = t.clone();
    }
    let a = t.x, b = t.y; if (m === 2) { const o = S.gap(a, b, .16); if (o) [a, b] = o; } q[0] = r3(a); q[1] = r3(b); this.touch();
  }
  up() { const d = this.d; this.d = null; if (d?.live) this.done(); else this.draw(); }

  /** Resolved position of a control point, so changing its kind never makes it jump sideways. */
  at(w, i) { return this.wire.curves[w].ctrl[i]; }
  rest(s) { const path = this.own()[this.w], q = path.p[this.i]; q[3] = s; q[2] = 0; this.done(); }
  loose() { const v = this.at(this.w, this.i).clone(), q = this.own()[this.w].p[this.i]; q[2] = r3(v.z); q[3] = 3; this.done(); }
  lift(v) { this.own()[this.w].p[this.i][2] = r3(v); this.touch(); }
  /** Thread the wire through the gap at this point: what follows moves to the other side, up to the next crossing. */
  thread() {
    const S = this.wire.S, path = this.own()[this.w], p = path.p, n = p.length, i = this.i, q = p[i], undo = q[3] === 2, next = k => path.closed ? (k + n) % n : k, sd = k => p[k] ? sideOf(S, p[k]) : 0;
    const from = undo ? sd(next(i - 1)) || 1 : sd(i) || sd(next(i - 1)) || 1, run = undo ? -from : from; let hole = true;
    if (undo) { q[3] = from; q[2] = 0; } else { const o = S.gap(q[0], q[1], .4); hole = !!o; if (o) { q[0] = r3(o[0]); q[1] = r3(o[1]); } q[2] = 0; q[3] = 2; }
    for (let k = 1; k < n; k++) { const j = next(i + k), e = p[j]; if (!e || sd(j) !== run) break; if (Math.abs(e[3]) === 1) e[3] = -e[3]; else e[2] = -e[2]; }
    this.done(); return hole;
  }
/** Pull the whole active wire onto the body: points past the outline gather at the edge, the rest lie on their side. */
  hugAll() {
    const W = this.wire, S = W.S, path = this.own()[this.w], cy = (W.box.min.y + W.box.max.y) / 2, out = [];
    path.p.forEach((q, i) => {
      if (q[3] % 3) return out.push(q); const v = W.curves[this.w].ctrl[i], s = sideOf(S, q); let [x, y] = [v.x, v.y], e = 0; const X = S.extent(y);
      if (X && x < X[0]) { x = X[0]; e = -1; } else if (X && x > X[1]) { x = X[1]; e = 1; } else if (!s) { const k = Math.sign(y - cy) || 1; let u = y; while (k * (u - cy) > 0 && S.z(x, u, 1) == null) u -= k * S.c; if (k * (u - cy) > 0) y = u + k * S.c; e = 2 * k; }
      const n = [r3(x), r3(y), 0, e ? 2 : s], l = out.at(-1); if (e) { n.e = e; if (l?.e === e) { l[1] = r3((l[1] + n[1]) / 2); return; } } out.push(n);
    });
    if (path.closed && out.length > 5 && out[0].e && out[0].e === out.at(-1).e) out.pop();
    path.p = out.map(q => [...q]); this.i = -1; this.done();
  }
  remove() { const p = this.own()[this.w].p; if (p.length <= 4) return false; p.splice(this.i, 1); this.i = -1; this.done(); return true; }
  addLoop() { const W = this.wire, a = this.own(), c = clone(a[this.w]), y = c.p.reduce((s, q) => s + q[1], 0) / c.p.length, b = W.box, k = (b.max.y - y > y - b.min.y ? 1 : -1) * (b.max.y - b.min.y) * .16; c.p.forEach(q => q[1] = r3(q[1] + k)); a.push(c); this.w = a.length - 1; this.i = -1; this.done(); }
  removeLoop() { const a = this.own(); if (a.length < 2) return false; a.splice(this.w, 1); this.w = 0; this.i = -1; this.done(); return true; }
  nudge(dx, dy) { const q = this.own()[this.w].p[this.i]; if (q[3] === 0) { const s = sideOf(this.wire.S, q); q[3] = s || 2; if (s) q[2] = 0; } q[0] = r3(q[0] + dx); q[1] = r3(q[1] + dy); this.touch(); }

  draw() {
    const W = this.on() && this.wire; this.svg.toggleAttribute('hidden', !W); if (!W) return; this.point(); const kids = [], el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); kids.push(e); }, c = W.curves[this.w], p = W.paths[this.w].p;
    // the hidden part of the active wire is dashed so it can still be followed behind the body
    let run = ''; const flush = () => { if (run) el('path', { d: run, class: 'back' }); run = ''; }; for (let k = 0; k < c.P.length; k += 3) { const v = c.P[k]; if (this.behind(W, v)) { const [x, y] = this.px(v, W.M); run += (run ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); } else flush(); } flush();
    c.ctrl.map((v, i) => [this.behind(W, v), i, v]).sort((a, b) => b[0] - a[0]).forEach(([back, i, v]) => { const [x, y] = this.px(v, W.M), sel = i === this.i, cls = (back ? 'far ' : '') + (sel ? 'sel ' : '') + (p[i][3] === 2 ? 'hole' : ''); p[i][3] === 2 ? el('rect', { x: x - 5, y: y - 5, width: 10, height: 10, transform: `rotate(45 ${x} ${y})`, class: cls }) : el('circle', { cx: x, cy: y, r: sel ? 7 : back ? 4 : 5, class: cls }); });
    this.svg.replaceChildren(...kids);
  }
}
