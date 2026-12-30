// Setting letters one by one on the canvas: pick, drag, turn and size a single letter of a layer, or drag its flourish.
import * as THREE from 'three';
import { quad, tidy } from './glyph.js';
import { lettersAt } from './shape.js';

const NS = 'http://www.w3.org/2000/svg', r4 = v => +v.toFixed(4);
export class Letters {
  /** o: { eng, cv, svg, layer(), on(), keep(), live(), done() } — keep notes where the layer stands, live redraws while dragging, done stores an undo step. */
  constructor(o) { Object.assign(this, o); this.key = -1; this.d = null; }
  /** The letters as they are laid out right now. */
  get hand() { const l = this.layer(), it = this.eng.items.get(l.id); if (l.type !== 'text' || l.warp.kind || !it?.meshes[0] || !it.mask) return null; const id = it.kMask + l.id; if (this.id !== id) { this.id = id; this.H = lettersAt(l, this.eng.res); } return this.H; }
  list() { const seen = new Set(); return (this.hand?.S || []).filter(r => !seen.has(r.key) && seen.add(r.key)); }
  slot() { return this.hand?.S.find(r => r.key === this.key); }
  /** Settings of the chosen letter; anything written here also keeps the rest of the line where it is. */
  of(l = this.layer(), key = this.key) {
    const G = l.glyphs ||= {}, base = { x: 0, y: 0, r: 0, s: 1, o: 0, f: '', sw: '', ss: 1, st: 1, sx: 0, sy: 0 };
    return new Proxy(base, { get: (_, k) => G[key]?.[k] ?? base[k], set: (_, k, v) => { this.keep(); const g = G[key] = { ...G[key], [k]: v }; delete g.a; if (k === 'f' && !v) delete g.fw; tidy(g); if (!Object.keys(g).length) delete G[key]; return true; } });
  }
  frame() { const it = this.eng.items.get(this.layer().id), m = it.meshes[0]; m.updateWorldMatrix(true, false); m.geometry.boundingBox || m.geometry.computeBoundingBox(); return { M: m.matrixWorld.clone(), inv: m.matrixWorld.clone().invert(), z: m.geometry.boundingBox.max.z, at: this.hand.at }; }
  /** From layout units to the canvas, in pixels. */
  px(F, [X, Y]) { const [x, y] = F.at(X, Y), v = new THREE.Vector3(x, -y, F.z).applyMatrix4(F.M).project(this.eng.cam); return [(v.x + 1) / 2 * this.cv.clientWidth, (1 - v.y) / 2 * this.cv.clientHeight]; }
  /** From the canvas to layout units, starting the search at a known place. */
  em(F, x, y, [X, Y]) {
    const ray = this.eng.ray(x / this.cv.clientWidth * 2 - 1, 1 - y / this.cv.clientHeight * 2, F.inv), t = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -F.z), new THREE.Vector3()); if (!t) return null; const e = 1;
    for (let i = 0; i < 6; i++) { const p = F.at(X, Y), a = F.at(X + e, Y), b = F.at(X, Y + e), ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1], q = ax * by - ay * bx; if (Math.abs(q) < 1e-12) break; const u = t.x - p[0], v = -t.y - p[1]; X += (u * by - v * bx) / q; Y += (ax * v - ay * u) / q; } return [X, Y];
  }
  grips(F, r) {
    const Q = quad(r).map(p => this.px(F, p)), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], up = mid(Q[0], Q[1]), dn = mid(Q[2], Q[3]), l = Math.hypot(up[0] - dn[0], up[1] - dn[1]) || 1, turn = [up[0] + (up[0] - dn[0]) / l * 26, up[1] + (up[1] - dn[1]) / l * 26], o = { Q, up, turn, size: Q[2] };
    if (r.g?.sw) { const W = quad(r, { ...r.g }, 'sw').map(p => this.px(F, p)); o.W = W; o.sw = mid(W[0], W[2]); } return o;
  }
  /** What lies under the cursor: a handle of the chosen letter, else the nearest letter. */
  hit(x, y, touch) {
    const H = this.hand; if (!H) return null; const F = this.frame(), R = touch ? 24 : 12, r = this.slot(), near = p => p && Math.hypot(p[0] - x, p[1] - y) < R;
    if (r) { const g = this.grips(F, r); if (near(g.turn)) return { key: r.key, act: 'r' }; if (near(g.size)) return { key: r.key, act: 's' }; if (near(g.sw)) return { key: r.key, act: 'w' }; }
    const l = this.layer(), it = this.eng.items.get(l.id), q = this.eng.brushAt(l.id, x / this.cv.clientWidth * 2 - 1, 1 - y / this.cv.clientHeight * 2); if (q && q.in > -.012 && it.mask.letter) { const id = it.mask.letter()(q.x, q.y); if (id >= 0) return { key: id, act: 'm' }; }
    const inside = P => { let c = false; for (let i = 0, j = 3; i < 4; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    let best = null; for (const s of H.S) { const P = quad(s).map(p => this.px(F, p)); if (!inside(P)) continue; const d = Math.hypot((P[0][0] + P[2][0]) / 2 - x, (P[0][1] + P[2][1]) / 2 - y) - (s.key === this.key ? 12 : 0); if (!best || d < best.d) best = { key: s.key, act: 'm', d }; } return best;
  }
  down(x, y, touch) { const h = this.hit(x, y, touch); if (!h) return false; this.key = h.key; const r = this.slot(), F = this.frame(), g = { ...r.g }, at = [r.px + (g.x || 0) * r.F, r.py + (g.y || 0) * r.F]; this.d = { act: h.act, F, r, g, x, y, c: this.px(F, at), from: this.em(F, x, y, at), live: false }; return true; }
  move(x, y, shift) {
    const d = this.d; if (!d?.from) return; const o = this.of(), { r, g, F } = d; d.live = true;
    if (d.act === 'r') { const a = Math.atan2(y - d.c[1], x - d.c[0]) - Math.atan2(d.y - d.c[1], d.x - d.c[0]); let v = (g.r || 0) + a * 180 / Math.PI; v = ((v + 180) % 360 + 360) % 360 - 180; if (shift) v = Math.round(v / 15) * 15; o.r = r4(Math.round(v * 2) / 2); }
    else if (d.act === 's') o.s = r4(Math.max(.1, Math.min(5, (g.s ?? 1) * Math.hypot(x - d.c[0], y - d.c[1]) / Math.max(8, Math.hypot(d.x - d.c[0], d.y - d.c[1])))));
    else {
      const p = this.em(F, x, y, d.from); if (!p) return; let u = (p[0] - d.from[0]) / r.F, v = (p[1] - d.from[1]) / r.F; if (shift) Math.abs(u) > Math.abs(v) ? v = 0 : u = 0;
      if (d.act === 'w') { const t = -(g.r || 0) * Math.PI / 180, s = g.s ?? 1, a = (u * Math.cos(t) - v * Math.sin(t)) / s, b = (u * Math.sin(t) + v * Math.cos(t)) / s; o.sx = r4((g.sx || 0) + a); o.sy = r4((g.sy || 0) + b); } else { o.x = r4((g.x || 0) + u); o.y = r4((g.y || 0) + v); }
    }
    this.live(); this.draw();
  }
  up() { const d = this.d; this.d = null; if (d?.live) this.done(); return !!d?.live; }
  nudge(dx, dy) { const o = this.of(); o.x = r4(o.x + dx); o.y = r4(o.y - dy); this.live(); }
  /** While a letter is held the frame follows the hand at once, even if the body takes a moment longer. */
  draw() {
    const H = this.on() && this.hand; this.svg.toggleAttribute('hidden', !H); if (!H) return; const kids = [], el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); kids.push(e); }, F = this.d?.F || this.frame(), pts = P => P.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(',');
    for (const s of H.S) if (s.key !== this.key) el('polygon', { points: pts(quad(s, this.layer().glyphs?.[s.key]).map(p => this.px(F, p))), class: 'let' });
    const r = this.d?.r || this.slot(); if (r) { const g = this.grips(F, { ...r, g: this.layer().glyphs?.[r.key] }); if (g.W) el('polygon', { points: pts(g.W), class: 'let on' }); el('polygon', { points: pts(g.Q), class: 'let sel' }); el('path', { d: `M${g.up}L${g.turn}`, class: 'stem' }); el('circle', { cx: g.turn[0], cy: g.turn[1], r: 6 }); el('rect', { x: g.size[0] - 5, y: g.size[1] - 5, width: 10, height: 10 }); if (g.sw) el('rect', { x: g.sw[0] - 5, y: g.sw[1] - 5, width: 10, height: 10, transform: `rotate(45 ${g.sw})`, class: 'hole' }); }
    this.svg.replaceChildren(...kids);
  }
}
