// Blood that falls on the letters, spreads, creeps down in slow runs, gathers under the lower rim and drips on.
// Nothing here remembers the last frame: every drop's whole life is worked out once, and any moment can be asked for.
// Each life starts at its own point of the clip and wraps round its end, so the clip loops without a seam however long the runs take.
import { Flow } from './flow.js';
import { rng } from './shape.js';

const cl = x => Math.max(0, Math.min(1, x)), ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, out = x => 1 - (1 - cl(x)) ** 3, lerp = (a, b, t) => a + (b - a) * t;
export class Rain extends Flow {
  /** soak 0..1: how rough the letters are. Slick metal lets a run race and break into beads; rough stone slows it, spreads it and keeps the stain. */
  sync(p, meshes, key, lines, seed, T, soak) {
    this.T = T; this.soak = soak; this.v = p;
    super.sync({ kind: 'rain', color: p.color, size: p.size, len: 1, coat: 0, speed: 1, heat: 0, amount: p.amount, visc: [p.speed, p.stay, p.burst, T, soak.toFixed(2)].join('/') }, meshes, key, lines, seed);
    this.sheet.material.roughness = lerp(.06, .2, soak); this.shell.visible = false;
  }
  reset(seed) {
    const R = this.R = rng(seed * 53 + 11), { w, h, c, u, r0, mask, box, v, T } = this, tops = [], under = []; this.segs = []; this.lives = []; this.seen = -1;
    for (let x = 0; x < w; x++) { let sky = true; for (let y = h - 1; y > 0; y--) { if (!mask[y * w + x]) continue; const t = y; while (y > 0 && mask[y * w + x]) y--; if ((t - y) * c > .1 * u) (sky ? tops : under).push([box[0] + (x + .5) * c, box[1] + (t + .5) * c, (t - y) * c]); sky = false; } }
    if (!tops.length) return; const n = Math.max(1, Math.min(70, Math.round(v.amount * .52 * (tops.length + under.length * .6) * c / u * T))), kept = [];
    for (let j = 0; j < n; j++) {
      const flung = under.length > 0 && R() < .34, L = flung ? under : tops; let best = null, far = -1;
      for (let k = 0; k < 14; k++) { const q = L[R() * L.length | 0], d = kept.reduce((m, o) => Math.min(m, Math.hypot(o[0] - q[0], (o[1] - q[1]) * .5)), 9); if (d > far) { far = d; best = q; } }
      kept.push(best); const r = r0 * lerp(.62, 1.25, R() ** 1.4) * (flung ? .8 : 1), parts = []; let y = best[1]; if (flung) y -= best[2] * (.1 + .35 * R());
      const drop = flung ? 0 : Math.min(box[1] + box[3] - y - r * 2, u * 1.1), tf = Math.sqrt(Math.max(0, drop) * 2 / (this.G = 7 * u)); if (!flung) parts.push({ k: 'fall', x: best[0], y: y + drop, r: r * 1.12, t0: 0, t1: tf });
      this.land(parts, best[0], y, r, tf, 0, flung); const end = Math.max(...parts.map(q => q.end || q.t1)); this.lives.push({ at: (j * .61803 + .11) % 1, end, parts });
    }
  }
  /** A drop meets the letters at (x, y): the splash, then the run. */
  land(P, x, y, r, t, deep, flung) {
    const { R, u, r0, soak, v } = this, b = v.burst * (deep ? .75 : 1), spread = lerp(1, 1.3, soak), fing = [], n = Math.round((flung ? 11 : 8) * b), hold = 2 + 13 * v.stay;
    const y0 = flung ? y : y - r * .75; for (let i = 0; i < n; i++) { const a = flung ? R() * 6.283 : Math.PI * (1.06 + .88 * R()), d = r * spread * (1.35 + 1.7 * R() ** 1.8), fx = x + Math.cos(a) * d, fy = y0 + Math.sin(a) * d * .8; if (this.at(fx, fy)) fing.push([fx, fy, r * lerp(.3, .07, R() ** .6), R() < .5]); }
    const run = this.run1(x, y0, r, t + lerp(.35, .9, R()) / Math.max(.2, v.speed)), end = run.done + hold; const side = m => { let d = 0; while (d < r * 3 && (this.at(x + m * (d + this.c), y0) || this.at(x + m * (d + this.c), y0 - r * .6))) d += this.c; return d + r * .22; }; // the pool ends where the letter does
    P.push({ k: 'splat', x, y: y0, r, xl: side(-1), xr: side(1), spread, fing, t0: t, t1: end + 4, go: run.t0, flung });
    for (let i = 0; i < Math.round(5 * b); i++) { // spray thrown up by the hit; what comes back down on a letter stays as a speck
      let q = 0, X = x, Y = y + r; const vx = (R() - .5) * 1.5 * u, vy = (flung ? .2 : .55 + .9 * R()) * u, e = r * lerp(.12, .26, R() * R()), G = this.G; let hit = false; while (q < 1.6) { q += .025; X = x + vx * q; const Z = y + r + vy * q - G * q * q / 2; if (q > .12 && Z < Y && this.at(X, Z)) { hit = true; Y = Z; break; } Y = Z; if (Y < this.box[1]) break; }
      P.push({ k: 'spray', free: !hit, x, y: y + r, vx, vy, r: e, t0: t, t1: t + q, end: hit ? end + 3 : t + q, hit, hx: X, hy: Y });
    }
    P.push({ k: 'run', ...run, t1: end + 5, end: end + 5, fade: end });
    if (run.exit && run.last > r0 * .4) this.drip(P, run.pts[run.pts.length - 1], run.last, run.done, end, deep);
  }
  /** The way down: slow, in fits and starts, drawn to the middle of the stroke, sliding along slanted undersides instead of leaving them. */
  run1(x, y, r, t0) {
    const { R, u, c, r0, soak, v, sd, w, h, box } = this, s = R() * 99, k = lerp(.75, 1.35, R()), V = .2 * u * v.speed * lerp(1.25, .6, soak), wig = lerp(.1, .26, soak), loss = lerp(.2, .42, soak) * r0 / u, pts = [{ x, y, t: t0, r, s: 0 }]; let t = t0, len = 0, exit = false, lx = x, ly = y; const dt = .04, r1 = r;
    const D = (X, Y) => { const i = Math.max(1, Math.min(w - 2, Math.round((X - box[0]) / c - .5))), j = Math.max(0, Math.min(h - 1, Math.round((Y - box[1]) / c - .5))); return j * w + i; };
    while (t - t0 < 45) {
      t += dt; const full = cl((r / r0 - .3) / .55), surge = .22 + 1.35 * Math.max(0, Math.sin((t * .75 + s) * k)) ** 2 + .25 * Math.sin(t * 2.3 + s) ** 2, go = V * k * full * surge * ss(0, 1.3, t - t0) * dt; if (full < .04) break;
      for (let left = go; left > 1e-7;) { const e = Math.min(left, c * .7); left -= e; const i = D(x, y), near = sd[i], g = (sd[i + 1] - sd[i - 1]) / (2 * c); let dx = (Math.sin(y / u * 8.3 + s) + .8 * Math.sin(y / u * 21 + s * 3) + .4 * Math.sin(y / u * 47 + s * 5)) * wig * e; if (near < r * 1.15) dx += Math.sign(g) * Math.min(1, Math.abs(g)) * e * (1 - near / (r * 1.15)) * .9;
        let X = x + dx, Y = y - e; if (!this.at(X, Y - r * .35)) { let ok = 0; for (let q = 1; q <= 7 && !ok; q++) for (const m of g >= 0 ? [1, -1] : [-1, 1]) if (this.at(x + m * q * e * .6, Y - r * .35)) { ok = m * q * e * .6; break; } if (ok) X = x + ok; else { exit = true; break; } }
        const step = Math.hypot(X - x, Y - y); len += step; x = X; y = Y; r -= step * loss; if (Math.hypot(x - lx, y - ly) > r * .5) { pts.push({ x, y, t, r, s: len }); lx = x; ly = y; } }
      if (exit) break;
    }
    pts.push({ x, y, t, r, s: len }); return { t0, pts, exit, last: r, done: t, phase: s, r1 };
  }
  /** Under the rim: it gathers, stretches, lets go. What falls may land on the line below and start over. */
  drip(P, p, r, t, end, deep) {
    const { R, u, r0, v } = this; let q = r; for (let i = 0; i < 2 && q > r0 * .42; i++) {
      const grow = lerp(1.6, 3.2, R()) / Math.max(.25, v.speed) ** .6, L = q * lerp(3, 7.5, R() * R()), t1 = t + grow, y = p.y - L; P.push({ k: 'hang', x: p.x, y: p.y, r: q, L, t0: t, t1: i || q * .8 <= r0 * .42 ? end + 4 : t1 + .9, grow, fade: end, s: R() * 9 });
      let Y = y, gap = false, hit = null; while (Y > this.box[1] - r0 * 4) { Y -= this.c; if (this.at(p.x, Y)) { if (gap) { hit = Y; break; } } else gap = true; } const tf = Math.sqrt((y - Y) * 2 / this.G); P.push({ k: 'fall', free: hit == null, x: p.x, y, r: q * .86, t0: t1, t1: t1 + tf, soft: 1 }); if (hit != null && deep < 3) this.land(P, p.x, hit, q * .95, t1 + tf, deep + 1, false); t = t1 + .9; q *= .8;
    }
  }
  tick(t, pose) { this.fling.tick(); const p = (((pose ?? t / this.T) % 1) + 1) % 1; if (p !== this.seen || this.dirty) { this.seen = p; this.melt(); } }
  leave(put, keep = 9) { const { T, G } = this; for (const l of this.lives) for (const o of l.parts) if (o.free) for (let a = ((this.seen - l.at) % 1 + 1) % 1 * T - o.t0; a < keep; a += T) if (a >= 0) put(o.x, o.y, o.r * .92, o.vx || 0, o.vy || 0, G, a); }
  pieces(put) {
    const { T, soak, r0, G } = this;
    for (const l of this.lives) for (let q = ((this.seen - l.at) % 1 + 1) % 1 * T; q < l.end + 5; q += T) for (const o of l.parts) {
      const a = q - o.t0; if (a < 0 || q > (o.end || o.t1) || o.free && this.pond) continue; const { x, r } = o;
      if (o.k === 'fall') { const y = o.y - G * a * a / 2, st = Math.min(r * 1.5, G * a * .02) + (o.soft ? r * 3 * Math.exp(-a * 9) : r * .7); put(x, y, r * .92, 1, x, y + st, r * .3); }
      else if (o.k === 'splat') {
        const e = out(a / .13), dry = 1 - ss(o.t1 - 4, o.t1, q), sag = ss(0, 2.4, q - o.go), W = r * lerp(.75, o.spread * lerp(1.75, 1.15, sag), e) * dry, k = lerp(lerp(.6, .2, e), .1, sag); if (W < r0 * .06) continue;
        const wl = Math.min(W * .62, o.xl * .5), wr = Math.min(W * .62, o.xr * .5), mid = (wr - wl) * .5, wm = Math.min(W, Math.max(wl + wr, r * .55)); o.flung ? put(x + mid, o.y, wm, k, x + mid, o.y - r * .5 * sag, wm * .8) : put(x - wl, o.y, wl, k, x + wr, o.y - r * .1, wr * .9); put(x + mid, o.y, wm * .8, k * 1.25, x, o.y - r * 1.1 * e, Math.min(W * .55, wm * .8));
        const f = out(a / .22); for (const [fx, fy, fr, tail] of o.fing) { const X = lerp(x, fx, f), Y = lerp(o.y, fy, f), z = fr * dry * (1 - .25 * sag); put(X, Y, z, .3, tail ? lerp(x, fx, f * .62) : X, tail ? lerp(o.y, fy, f * .62) : Y, tail ? z * .4 : z); }
      } else if (o.k === 'spray') { if (q < o.t1) put(x + o.vx * a, o.y + o.vy * a - G * a * a / 2, r, 1, x + o.vx * (a - .02), o.y + o.vy * (a - .02) - G * (a - .02) ** 2 / 2, r * .5); else if (o.hit) put(o.hx, o.hy, r * 1.25 * (1 - ss(o.end - 3, o.end, q)), .4, o.hx, o.hy - r * .6, r * .9 * (1 - ss(o.end - 3, o.end, q))); }
      else if (o.k === 'run') {
        const p = o.pts, n = p.length, dryAt = i => 1 - ss(0, 3.2, q - o.fade - 1.8 * i / n); let i = 0, hx = p[0].x, hy = p[0].y, hr = r, w0 = 0;
        const wide = j => { const s = p[j], g = q - s.t, bead = lerp(.2, .06, soak) * ss(1.5, 7, g); return s.r * (lerp(.44, .6, soak) + .42 * Math.exp(-g / 1.5)) * (1 + .1 * Math.sin(s.s / r0 * .8 + o.phase) + bead * Math.sin(s.s / r0 * 1.35 + o.phase * 2)) * dryAt(j); };
        for (; i < n - 1 && p[i + 1].t <= q; i++) { const A = p[i], B = p[i + 1], g = q - B.t, k = lerp(lerp(.16, .09, soak), .34, Math.exp(-g / .9)); w0 = wide(i); const w1 = wide(i + 1); if (Math.max(w0, w1) > r0 * .05) put(A.x, A.y, w0, k, B.x, B.y, w1); }
        const A = p[i], B = p[Math.min(n - 1, i + 1)], f = B === A ? 0 : cl((q - A.t) / Math.max(1e-6, B.t - A.t)); hx = lerp(A.x, B.x, f); hy = lerp(A.y, B.y, f); hr = lerp(A.r, B.r, f); const on = ss(0, .8, a) * dryAt(n) * (o.exit ? 1 - .75 * ss(0, 1.6, q - o.done) : 1), H = hr * (.72 + .28 * on) * Math.min(1, on * 2), k = lerp(.5, .34, soak);
        if (H > r0 * .05) { if (B !== A) put(A.x, A.y, wide(i), k * .8, hx, hy, H * .8); put(hx, hy - H * .1, H, k, lerp(hx, A.x, .5), hy + H * 1.9, H * .5); }
      } else { // hang
        const e = cl(a / o.grow), free = a - o.grow, dry = 1 - ss(o.fade, o.fade + 4, q), L = free < 0 ? o.L * (.12 * ss(0, .5, e) + .88 * e ** 3.2) : lerp(r * .75, o.L * .8, Math.exp(-free * 6)), z = r * dry * (free < 0 ? ss(-.15, .35, e) : lerp(.72, .5, cl(free))), m = Math.max(3, Math.min(22, Math.ceil(L / r * 2))); if (z < r0 * .06) continue;
        let P = null; for (let i = 0; i <= m; i++) { const d = L * i / m, w = z * (.3 + .5 * Math.exp(-d / (r * 1.1)) + (free < 0 ? .68 : .35) * Math.exp(-(L - d) / (r * 1.3))) * (free < 0 ? lerp(1, .8 + .2 * Math.cos(6.28 * i / m), ss(.75, 1, e)) : 1), y = o.y - d; if (P) put(x, P[0], P[1], .85, x, y, w); P = [y, w]; } put(x, o.y + r * .9, z * .45, .4, x, o.y, z * .75);
      }
    }
  }
}
