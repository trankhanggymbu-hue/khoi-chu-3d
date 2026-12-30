// Letters that can be set one by one: moved, turned, sized, given another font or a calligraphic flourish.
// layer.glyphs = { index of the letter: { x, y, r, s, o, f, fw, sw, ss, st, sx, sy, a } }
//   x y: shift in em · r: degrees · s: size · o: order (higher lies on top) · f fw: own font · sw ss st: flourish, its size and thickness · a: set by the automatic arrangement
export const SWASH = { vl: 'Vòng vô cực trái', vr: 'Vòng vô cực phải', tl: 'Mũ lượn trái', tr: 'Mũ lượn phải', dl: 'Đuôi lượn trái', dr: 'Đuôi lượn phải', ol: 'Vòng ôm trái', or: 'Vòng ôm phải' };
/* Centre lines in em, y down, from an anchor on the letter's ink box: [x of the box 0..1, y: 'b' baseline or 't' top]. The r versions are the mirror image. */
const LINES = {
  v: [[0, 'b'], [[.1, -.2], [-.22, .02], [-.72, .17], [-1.14, .04], [-1.36, -.28], [-1.2, -.6], [-.86, -.68], [-.5, -.42], [-.14, -.02], [.2, .23], [.52, .28], [.78, .12], [.84, -.04]]],
  t: [[.5, 't'], [[-.74, .52], [-.8, .36], [-.63, .1], [-.38, -.03], [-.1, -.02], [.22, .07], [.55, .16], [.8, .12], [.87, -.01], [.72, -.1], [.46, -.1], [.2, -.03]]],
  d: [[1, 'b'], [[-.3, -.02], [-.05, -.13], [.22, -.05], [.48, .15], [.78, .3], [1.1, .28], [1.32, .1], [1.36, -.05]]],
  o: [[.5, 'b'], [[.5, .2], [.18, .32], [-.24, .25], [-.62, -.02], [-.78, -.42], [-.64, -.82], [-.26, -1.06], [.16, -1.04], [.46, -.84]]],
};
const FLIP = { vl: 0, vr: 1, tl: 0, tr: 1, dr: 0, dl: 1, ol: 0, or: 1 }, cache = new Map();
/** Smooth line through the points, evenly walked. */
function curve(P) {
  const o = [], n = P.length, at = i => P[i] || (i < 0 ? [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]] : [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]]), kn = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) ** .5 || 1e-3;
  for (let i = 0; i < n - 1; i++) { const p = [at(i - 1), at(i), at(i + 1), at(i + 2)], t0 = 0, t1 = kn(p[0], p[1]), t2 = t1 + kn(p[1], p[2]), t3 = t2 + kn(p[2], p[3]), N = 26; for (let j = i ? 1 : 0; j <= N; j++) { const t = t1 + (t2 - t1) * j / N, v = [0, 1].map(k => { const L = (a, b, ta, tb) => (a * (tb - t) + b * (t - ta)) / (tb - ta), A = L(p[0][k], p[1][k], t0, t1), B = L(p[1][k], p[2][k], t1, t2), C = L(p[2][k], p[3][k], t2, t3); return L(L(A, B, t0, t2), L(B, C, t1, t3), t1, t2); }); o.push(v); } }
  return o;
}
/** The flourish as a broad pen would write it: thick going down across the nib, a hair along it, drawn out to a point at both ends. In em, from its anchor. */
function stroke(kind, size, thick) {
  const key = kind + size + '/' + thick; if (cache.has(key)) return cache.get(key); if (cache.size > 60) cache.clear();
  const fl = FLIP[kind], C = curve(LINES[kind[0]][1].map(([x, y]) => [x * size, y * size])), n = C.length, hair = .013 + .004 * thick, full = .085 * thick, len = [0]; for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
  const T = len[n - 1], tip = Math.min(.3 * size, T * .16), dir = C.map((_, i) => { const a = C[Math.max(0, i - 1)], b = C[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  let W = C.map((_, i) => hair + (full - hair) * Math.abs((dir[i][0] + dir[i][1]) * Math.SQRT1_2) ** 2.2); for (let k = 0; k < 6; k++) W = W.map((v, i) => (W[Math.max(0, i - 1)] + 2 * v + W[Math.min(n - 1, i + 1)]) / 4);
  W = W.map((v, i) => { const e = Math.min(1, Math.min(len[i], T - len[i]) / tip); return Math.max(.004, v * (1 - (1 - e) ** 2)); });
  const f = fl ? -1 : 1, side = s => C.map((p, i) => [f * (p[0] - dir[i][1] * W[i] / 2 * s), p[1] + dir[i][0] * W[i] / 2 * s]), poly = side(1).concat(side(-1).reverse()), cross = [];
  // where the line runs over itself, the thicker part lies on top
  for (let i = 0; i < n - 1; i++) for (let j = i + 8; j < n - 1; j++) { const [a, b, c, d] = [C[i], C[i + 1], C[j], C[j + 1]], rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], q = rx * sy - ry * sx; if (Math.abs(q) < 1e-12) continue; const u = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / q, v = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / q; if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    const [up, lo] = W[i] > W[j] ? [i, j] : [j, i], reach = W[lo] * .9 + .03, l = [], r = []; for (let k = 0; k < n; k++) if (Math.abs(len[k] - len[up]) <= reach + .02) { for (const [s, o] of [[1, l], [-1, r]]) o.push([f * (C[k][0] - dir[k][1] * s * W[k] / 2), C[k][1] + dir[k][0] * s * W[k] / 2, -dir[k][1] * s * f, dir[k][0] * s]); } cross.push(l, r); }
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]), o = { poly, cross, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; cache.set(key, o); return o;
}
export const has = l => l.type === 'text' && !l.warp?.kind && !!(l.weave || Object.keys(l.glyphs || {}).length);
export const gapOf = l => l.lap ?? .012;
/** Every letter of the layer with its place, in units of the font size F. xs: where each line starts. */
export function slots(cx, l, lines, xs, F, lh, font, sp) {
  const G = l.glyphs || {}, all = Math.max(1, (l.text.normalize('NFC').match(/\S/gu) || []).length), out = []; let n = 0;
  const own = g => `${g.fw || 400} ${F}px "${g.f}", "Be Vietnam Pro", sans-serif`;
  lines.forEach((s0, i) => { let q = '', shift = 0; const row = []; for (const c of s0.normalize('NFC')) { q += c; if (!c.trim()) continue; const key = n % all, g = G[key], w0 = cx.measureText(c).width, x = xs[i] + cx.measureText(q).width - w0 + shift; let f = font, m; if (g?.f) { f = own(g); cx.font = f; } m = cx.measureText(c); cx.font = font; const wd = m.width - sp; shift += m.width - w0; row.push({ key, n: n++, c, g, f, x, y: i * lh, wd, ink: [-m.actualBoundingBoxLeft, -m.actualBoundingBoxAscent, m.actualBoundingBoxRight, m.actualBoundingBoxDescent] }); }
    const a = l.align === 'left' ? 0 : l.align === 'right' ? -shift : -shift / 2; for (const r of row) { r.x += a; out.push(r); } });
  for (const r of out) { r.px = r.x + r.wd / 2; r.py = r.y - F * .36; r.F = F; }
  return out;
}
/** Where a letter's flourish hangs, from the letter's own turning point. */
const hook = (r, k) => { const [[u, v]] = LINES[k[0]], [a, b, c] = r.ink, x = FLIP[k] ? 1 - u : u, g = r.g; return [a + (c - a) * x - r.wd / 2 + (g.sx || 0) * r.F, (v === 't' ? b : 0) + r.F * .36 + (g.sy || 0) * r.F]; };
const pen = g => stroke(g.sw, g.ss || 1, g.st || 1);
/** Corners of a letter as it stands: its own box, or with `wide` the box with the flourish, or with 'sw' that of the flourish alone. */
export function quad(r, g = r.g, wide) {
  const [a, b, c, d] = r.ink, y = r.F * .36; let B = [a - r.wd / 2, b + y, c - r.wd / 2, d + y]; if (wide && g?.sw) { const [hx, hy] = hook({ ...r, g }, g.sw), q = pen(g).box; if (wide === 'sw') B = [1e9, 1e9, -1e9, -1e9]; B = [Math.min(B[0], hx + q[0] * r.F), Math.min(B[1], hy + q[1] * r.F), Math.max(B[2], hx + q[2] * r.F), Math.max(B[3], hy + q[3] * r.F)]; }
  const t = (g?.r || 0) * Math.PI / 180, s = g?.s ?? 1, C = Math.cos(t) * s, S = Math.sin(t) * s, X = r.px + (g?.x || 0) * r.F, Y = r.py + (g?.y || 0) * r.F; return [[B[0], B[1]], [B[2], B[1]], [B[2], B[3]], [B[0], B[3]]].map(([x, y]) => [X + x * C - y * S, Y + x * S + y * C]);
}
/** Lowest first. */
export const stacked = S => S.map((r, i) => [r.g?.o || 0, i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(q => q[2]);
/** Draw one letter; with a gap it first clears its own outline out of what lies below. body: draws the glyph at the turning point. */
export function drawSlot(cx, r, gap, body) {
  const g = r.g, F = r.F; cx.save(); cx.translate(r.px + (g?.x || 0) * F, r.py + (g?.y || 0) * F); if (g?.r) cx.rotate(g.r * Math.PI / 180); if (g?.s && g.s !== 1) cx.scale(g.s, g.s); cx.lineJoin = 'round'; const k = 1 / (g?.s || 1);
  if (g?.sw) {
    const q = pen(g), [hx, hy] = hook(r, g.sw); cx.save(); cx.translate(hx, hy); cx.beginPath(); q.poly.forEach(([x, y], i) => i ? cx.lineTo(x * F, y * F) : cx.moveTo(x * F, y * F)); cx.closePath();
    if (gap) { cx.globalCompositeOperation = 'destination-out'; cx.lineWidth = gap * 2 * F * k; cx.stroke(); cx.globalCompositeOperation = 'source-over'; } cx.fill();
    if (gap) { cx.globalCompositeOperation = 'destination-out'; cx.lineCap = 'butt'; cx.lineWidth = gap * F * k; for (const L of q.cross) { cx.beginPath(); L.forEach(([x, y, u, v], i) => { const X = (x + u * gap * k / 2) * F, Y = (y + v * gap * k / 2) * F; i ? cx.lineTo(X, Y) : cx.moveTo(X, Y); }); cx.stroke(); } cx.globalCompositeOperation = 'source-over'; }
    cx.restore();
  }
  body(r, gap * k); cx.restore();
}

/* ---------- keeping letters and their settings together ---------- */
/** The text changed: settings stay with the letters that are still there. */
export function follow(l, before) {
  const G = l.glyphs; if (!G || !Object.keys(G).length) return; const A = before.normalize('NFC').match(/\S/gu) || [], B = l.text.normalize('NFC').match(/\S/gu) || [], n = Math.min(A.length, B.length); let p = 0, q = 0; while (p < n && A[p] === B[p]) p++; while (q < n - p && A[A.length - 1 - q] === B[B.length - 1 - q]) q++;
  const o = {}; for (const i in G) { const k = +i; if (k < p) o[k] = G[i]; else if (k >= A.length - q) o[k + B.length - A.length] = G[i]; else if (A.length === B.length) o[k] = G[i]; } l.glyphs = o;
}
export const tidy = g => { for (const k in g) if (k === 's' || k === 'ss' || k === 'st' ? g[k] === 1 : !g[k]) delete g[k]; return g; };
export const FLOW = [['Pinyon Script', 400], ['Imperial Script', 400], ['Mea Culpa', 400], ['Monsieur La Doulaise', 400], ['Ballet', 400], ['Great Vibes', 400]];
/** Roman capitals with a few swash ones among them, a loop at either end and a tail: a new mix for every seed. */
export function arrange(l, seed = 1) {
  const R = i => { const v = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); }, G = {}, rows = l.text.normalize('NFC').split('\n').map(s => (s.match(/\S/gu) || [])).filter(r => r.length), f = FLOW[Math.floor(seed - 1) % 3], two = /[^\u0000-\u024f]/.test(l.text) ? FLOW[1] : f; let n = 0;
  rows.forEach((r, i) => { const first = n, last = n + r.length - 1, side = i === rows.length - 1 && i ? 1 - seed % 2 : i ? +(R(i + 50) > .5) : seed % 2, put = (k, o) => G[k] = { ...G[k], ...o, a: 1 };
    r.forEach((c, j) => { if (/\p{Lu}/u.test(c) && r.length > 1 && (j === (side ? 0 : r.length - 1) || (r.length > 4 && R(first + j) > .72))) put(first + j, { f: two[0], fw: two[1], s: 1.24 }); });
    if (i === 0) put(side ? first : last, { sw: side ? 'vl' : 'vr', ss: +(.78 + R(first) * .2).toFixed(2) }); else if (i === rows.length - 1) put(side ? first : last, { sw: side ? 'dl' : 'dr', ss: +(.85 + R(last) * .25).toFixed(2) }); else put(side ? first : last, { sw: side ? 'tl' : 'tr', ss: .8 }); if (rows.length === 1 && r.length > 2) put(side ? last : first, { sw: side ? 'dr' : 'dl', ss: .8 });
    n += r.length; });
  return G;
}
