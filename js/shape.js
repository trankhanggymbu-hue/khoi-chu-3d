// Turns text / SVG / image layers into a signed-distance field, then into a watertight 3D mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SHAPES = {
  star: 'M50 3 62 37 98 38 69 60 79 95 50 74 21 95 31 60 2 38 38 37Z',
  sparkle: 'M50 0C53 34 66 47 100 50 66 53 53 66 50 100 47 66 34 53 0 50 34 47 47 34 50 0Z',
  heart: 'M50 92C18 66 4 48 4 30 4 14 16 5 28 5 38 5 46 11 50 20 54 11 62 5 72 5 84 5 96 14 96 30 96 48 82 66 50 92Z',
  circle: 'M50 2A48 48 0 1 1 49.9 2Z',
  ring: 'M50 2A48 48 0 1 1 49.9 2Z M50 24A26 26 0 1 0 50.1 24Z',
  square: 'M22 4H78A18 18 0 0 1 96 22V78A18 18 0 0 1 78 96H22A18 18 0 0 1 4 78V22A18 18 0 0 1 22 4Z',
  bolt: 'M60 2 14 56H44L34 98 86 40H54Z',
  moon: 'M66 6A46 46 0 1 0 94 68 38 38 0 1 1 66 6Z',
  flower: 'M50 34C38 4 62 4 50 34 72 12 88 28 66 50 96 38 96 62 66 50 88 72 72 88 50 66 62 96 38 96 50 66 28 88 12 72 34 50 4 62 4 38 34 50 12 28 28 12 50 34ZM50 30A20 20 0 1 1 49.9 30Z',
  crown: 'M6 24 28 48 50 10 72 48 94 24 86 86H14Z',
  arrow: 'M4 36H54V10L97 50 54 90V64H4Z',
  thorn: 'M50 0C54 30 60 40 100 28 70 46 66 54 88 90 60 70 52 72 50 100 48 72 40 70 12 90 34 54 30 46 0 28 40 40 46 30 50 0Z',
};

const spacingOK = () => 'letterSpacing' in CanvasRenderingContext2D.prototype;

/** Draw a layer into an alpha mask. Returns mask pixels and the world mapping. */
export function rasterize(layer, images, res) {
  const g = layer.geo, pad = 0.06 + Math.max(0, g.weight) + strokeOut(layer.stroke) + (g.plate && g.plateShape === 'outline' ? g.plateOffset + (g.plateWob || 0) : 0) + (g.spike || 0) * 2.7 + (g.melt || 0) * 1.2 + (g.plate && g.plateShape === 'emboss' ? .16 : 0);
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let w, h, draw, drawLit, color = null, cuts = [];
  if (layer.type === 'text') {
    const F = 200, font = `${layer.weight || 400} ${F}px "${layer.font}", "Be Vietnam Pro", sans-serif`;
    const lines = Array(Math.max(1, layer.repeat || 1)).fill((layer.text || ' ').split('\n')).flat(), sp = (layer.tracking || 0) * F, lh = (layer.leading || 1) * F;
    cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px';
    let L = 1e9, R = -1e9, T = 1e9, B = -1e9;
    const xs = lines.map((s, i) => {
      const m = cx.measureText(s), adv = m.width - sp;
      const x = layer.align === 'left' ? 0 : layer.align === 'right' ? -adv : -adv / 2;
      if (s.trim()) {
        L = Math.min(L, x - m.actualBoundingBoxLeft); R = Math.max(R, x + m.actualBoundingBoxRight);
        T = Math.min(T, i * lh - m.actualBoundingBoxAscent); B = Math.max(B, i * lh + m.actualBoundingBoxDescent);
      }
      return x;
    });
    if (L > R) { L = 0; R = 10; T = 0; B = 10; }
    const sy = layer.stretch || 1; w = (R - L) / F; h = (B - T) / F * sy;
    if (layer.words) for (let i = 1; i < layer.words.length; i++) { const a = layer.words.slice(0, i).join(' '); cuts.push(((cx.measureText(a).width + cx.measureText(a + ' ').width) / 2 + xs[0] - L) / F - w / 2); } // middle of every space
    draw = k => {
      cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px';
      cx.scale(k / F, k / F * sy); cx.translate(-L, -T); cx.fillStyle = '#000';
      lines.forEach((s, i) => cx.fillText(s, xs[i], i * lh));
    };
    // the same drawing, letter by letter: only the chosen ones, or only the others
    drawLit = (k, on, LT) => { let n = 0; const all = (layer.text.normalize('NFC').match(/\S/gu) || []).length - (layer.seps?.length || 0), pick = new Set(LT); cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px'; cx.scale(k / F, k / F * sy); cx.translate(-L, -T); cx.fillStyle = '#000';
      lines.forEach((s0, i) => { const s = s0.normalize('NFC'); let q = '', wd = 0; for (const c of s) { q += c; if (!c.trim()) { wd++; continue; } const sep = layer.seps?.includes(wd), hit = !sep && pick.has(n % Math.max(1, all)); if (!sep) n++; if (hit === on) cx.fillText(c, xs[i] + cx.measureText(q).width - cx.measureText(c).width, i * lh); } }); };
  } else if (layer.type === 'shape') {
    const p = new Path2D(SHAPES[layer.shape] || SHAPES.star); w = h = 1.4;
    draw = k => { cx.scale(k * 1.4 / 100, k * 1.4 / 100); cx.fill(p, layer.shape === 'ring' ? 'evenodd' : 'nonzero'); };
  } else {
    const im = images[layer.src]; if (!im) return null;
    const iw = im.naturalWidth || im.width || 300, ih = im.naturalHeight || im.height || 300, s = 1.8 / Math.max(iw, ih);
    w = iw * s; h = ih * s; draw = k => cx.drawImage(im, 0, 0, w * k, h * k);
  }
  const W0 = w + pad * 2, H0 = h + pad * 2;
  const k = Math.min(res * 2 / Math.max(W0, H0), layer.kmax || 1400);
  let W = Math.max(16, Math.ceil(W0 * k / 2) * 2), H = Math.max(16, Math.ceil(H0 * k / 2) * 2);
  cv.width = W; cv.height = H; cx.save(); cx.translate(pad * k, pad * k); draw(k); cx.restore();
  let px = cx.getImageData(0, 0, W, H).data, a = new Float32Array(W * H);
  if (layer.type === 'image') {
    let mode = layer.mask || 'auto';
    if (mode === 'auto') {
      const x0 = Math.round(pad * k) + 2, y0 = Math.round(pad * k) + 2, at = (x, y) => (y * W + x) * 4;
      const c = [at(x0, y0), at(W - x0, y0), at(x0, H - y0), at(W - x0, H - y0)];
      const solid = c.filter(i => px[i + 3] > 240), lum = i => px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11;
      mode = solid.length < 3 ? 'alpha' : solid.reduce((s, i) => s + lum(i), 0) / solid.length > 127 ? 'dark' : 'light';
    }
    for (let i = 0; i < a.length; i++) {
      const al = px[i * 4 + 3] / 255;
      if (mode === 'alpha') { a[i] = al; continue; }
      const l = (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) / 255, th = layer.threshold ?? .5;
      a[i] = al * Math.min(1, Math.max(0, ((mode === 'dark' ? th - l : l - (1 - th))) * 6 + .5));
    }
  } else for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3] / 255;
  const mark = LT => { if (!drawLit || !LT?.length) return null; const get = on => { cx.clearRect(0, 0, W, H); cx.save(); cx.translate(pad * k, pad * k); drawLit(k, on, LT); cx.restore(); const q = cx.getImageData(0, 0, W, H).data; let o = new Float32Array(W * H), w2 = W, h2 = H; for (let i = 0; i < o.length; i++) o[i] = q[i * 4 + 3] / 255; if (g.arc) ({ a: o, W: w2, H: h2 } = bendArc(o, W, H, g.arc)); return [boxBlur(boxBlur(o, w2, h2, Math.max(1, Math.round(k * .012))), w2, h2, Math.max(2, Math.round(k * .05))), w2, h2]; }, [A, w2, h2] = get(true), [B] = get(false);
    return (x, y) => { const u = Math.round(x * k + w2 / 2), v = Math.round(h2 / 2 - y * k); if (u < 0 || v < 0 || u >= w2 || v >= h2) return 0; const i = v * w2 + u; return A[i] > B[i] + 1e-5 ? 1 : 0; }; }, lit = mark(layer.lit), tint = mark(layer.tint);
  if (g.spike > 0) growSpikes(a, W, H, k, g.spike, g.spikeCurve);
  if (g.arc) ({ a, W, H } = bendArc(a, W, H, g.arc));
  if (g.round > 0) a = roundMask(a, W, H, g.round * k);
  return { a, W, H, k, cuts, lit, tint };
}

/** Pull tapered thorns out of every convex corner, for metal-band lettering. */
function growSpikes(a, W, H, k, len, curve) {
  const r = Math.max(3, Math.round(k * .026)); let b = a; for (let i = 0; i < 3; i++) b = boxBlur(b, W, H, r);
  const c = []; for (let y = r; y < H - r; y++) for (let x = r; x < W - r; x++) { const i = y * W + x; if (a[i] > .5 && b[i] < .37 && (a[i - 1] <= .5 || a[i + 1] <= .5 || a[i - W] <= .5 || a[i + W] <= .5)) c.push(i); }
  c.sort((p, q) => b[p] - b[q]); const pts = [], R = r * 5.2;
  for (const i of c) { const x = i % W, y = (i / W) | 0; if (pts.every(p => Math.hypot(p.x - x, p.y - y) > R)) pts.push({ x, y, s: Math.min(1.2, (.5 - b[i]) / .24) }); if (pts.length > 220) break; }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
  for (const p of pts) {
    const i = Math.round(p.y) * W + Math.round(p.x); let dx = -(b[i + r] - b[i - r]), dy = -(b[i + r * W] - b[i - r * W]); const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const ox = (p.x - W / 2) / W, oy = (p.y - H / 2) / H, out = Math.max(0, dx * ox * 2.2 + dy * oy * 2.2), rnd = Math.abs(Math.sin(p.x * 12.9898 / k * 90 + p.y * 78.233 / k * 90) * 43758.5453) % 1;
    const L = len * k * p.s * (.28 + .5 * rnd + out * 1.1), nx = -dy, ny = dx, bend = curve * L * .42 * (nx * ox + ny * oy > 0 ? 1 : -1), w = r * 2.3, bx = p.x - dx * r * 1.7, by = p.y - dy * r * 1.7;
    const P = (t, s) => [bx + dx * L * t + nx * s, by + dy * L * t + ny * s], tip = P(1.15, bend);
    g.beginPath(); g.moveTo(...P(-.02, w)); g.quadraticCurveTo(...P(.34, w * .42 - bend * .12), ...tip); g.quadraticCurveTo(...P(.34, -w * .42 - bend * .12), ...P(-.02, -w)); g.fill();
  }
  const d = g.getImageData(0, 0, W, H).data; for (let i = 0; i < a.length; i++) a[i] = Math.max(a[i], d[i * 4 + 3] / 255);
}
const hsh = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hsh(i, j) * (1 - u) + hsh(i + 1, j) * u) * (1 - v) + (hsh(i, j + 1) * (1 - u) + hsh(i + 1, j + 1) * u) * v; };
export const fbm2 = (x, y) => vn2(x, y) * .53 + vn2(x * 2.1 + 9, y * 2.1) * .27 + vn2(x * 4.3, y * 4.3 + 7) * .13 + vn2(x * 8.7 + 3, y * 8.7) * .07;
/** A copy of the field with a wandering outline. */
export function wobble(F, amt, f = 5) { const d = F.d.slice(); for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) d[y * F.w + x] += amt * 2 * (fbm2(x * F.c * f, y * F.c * f + 40) - .5); return { ...F, d, e: soft3(soft3(soft3(d, F.w, F.h), F.w, F.h), F.w, F.h), r: null }; }
/** Rounded rectangle field, for block bases. */
export function rectField(hw, hh, rad, rough, res) {
  const c = 2 * Math.max(hw, hh) * 1.06 / res, w = Math.ceil((hw + c * 4 + rough) * 2 / c), h = Math.ceil((hh + c * 4 + rough) * 2 / c), d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const px = (x - (w - 1) / 2) * c, py = ((h - 1) / 2 - y) * c, qx = Math.abs(px) - hw + rad, qy = Math.abs(py) - hh + rad; d[y * w + x] = rad - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0) - (rough ? rough * 1.6 * Math.max(0, fbm2(px * 5 + 50, py * 5 + 50) - .38) : 0); }
  let e = d; for (let i = 0; i < 4; i++) e = soft3(e, w, h); return { d, e, w, h, c, r: null };
}

const star5 = (x, y, r) => { const kx = .809017, ky = -.587785; x = Math.abs(x); let t = 2 * Math.max(kx * x + ky * y, 0); x -= t * kx; y -= t * ky; t = 2 * Math.max(-kx * x + ky * y, 0); x += t * kx; y -= t * ky; x = Math.abs(x); y -= r; const bx = -ky * .45, by = kx * .45 - 1, h = Math.min(r, Math.max(0, (x * bx + y * by) / (bx * bx + by * by))); return -Math.hypot(x - bx * h, y - by * h) * Math.sign(y * bx - x * by); };
/** One stamped sheet: letters, rim, trench, stars and frame all rise from the same surface. */
export function buildEmboss(F, g, res) {
  const bw = F.w * F.c / 2 - .1, bh = F.h * F.c / 2 - .1, hw = bw + g.plateOffset, hh = bh + g.plateOffset, k = Math.max(.012, g.bevel) / .05, H = g.depth;
  const at = (x, y) => { const u = x / F.c + (F.w - 1) / 2, v = (F.h - 1) / 2 - y / F.c; if (u < 0 || v < 0 || u >= F.w - 1 || v >= F.h - 1) return -.4; const i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * F.w + i, e = F.e; return (e[q] * (1 - a) + e[q + 1] * a) * (1 - b) + (e[q + F.w] * (1 - a) + e[q + F.w + 1] * a) * b; };
  const stars = []; for (let n = 0; n < 2600 && stars.length < (g.plateStars || 0); n++) { const r = .085 + .04 * hsh(n, 5), x = (hsh(n, 1) * 2 - 1) * (hw - .24), y = (hsh(n, 2) * 2 - 1) * (hh - .24); if (at(x, y) < -(r + .012) && at(x + r, y) < -.02 && at(x - r, y) < -.02 && stars.every(s => Math.hypot(s.x - x, s.y - y) > .3)) stars.push({ x, y, r, a: hsh(n, 3) * .7 - .35 }); }
  const dist = (x, y) => { let d = at(x, y); for (const s of stars) { const X = x - s.x, Y = y - s.y; if (X * X + Y * Y > .06) continue; const c = Math.cos(s.a), q = Math.sin(s.a); d = Math.max(d, star5(X * c - Y * q, X * q + Y * c, s.r)); } return d; };
  const G2 = (d, m, w) => Math.exp(-(((d - m) / w) ** 2)), fr = g.plateFrame > 0 ? .13 : -9, fh = g.plateFrame;
  const height = (x, y, dd) => { const d = dist(x, y) / k; return H * (.42 * ss(-.014, .03, d) + .72 * G2(d, .012, .02) - .75 * G2(d, -.05, .026)) + fh * (G2(dd, fr, .034) - .35 * G2(dd, fr + .075, .03) - .25 * ss(fr, fr + .06, dd)); };
  return buildMesh(rectField(hw, hh, .07, g.rough, res), { depth: g.plateDepth, bevel: .02, bevelH: .014, profile: 'round', rough: g.rough * .8, emboss: (x, y, dd, dx, dy) => { const e = .004, z = height(x, y, dd), d = dist(x, y); return [z, (height(x + e, y, dd + dx * e) - z) / e, (height(x, y + e, dd + dy * e) - z) / e, Math.abs(d - .012 * k), Math.min(.45, .45 * (G2(d / k, -.045, .034) + (fh ? .7 * G2(dd, fr + .07, .035) : 0)))]; } });
}

function bendArc(a, W, H, arc) {
  // Wrap the horizontal axis around a circle. arc = total angle / PI.
  const ang = arc * Math.PI * .95, R = W / Math.abs(ang), s = Math.sign(ang);
  const half = Math.min(Math.abs(ang) / 2, Math.PI * .98), ro = R + H / 2, ri = Math.max(0, R - H / 2);
  const w2 = Math.ceil((half > Math.PI / 2 ? 2 * ro : 2 * ro * Math.sin(half)) / 2) * 2 + 8;
  const top = ro, bot = Math.min(ri * Math.cos(half), ro * Math.cos(half)), h2 = Math.ceil((top - bot) / 2) * 2 + 8;
  const o = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const X = x - w2 / 2, Y = s > 0 ? top + 4 - y : top + 4 - (h2 - 1 - y);
    const r = Math.hypot(X, Y), t = Math.atan2(X, Y); if (Math.abs(t) > half) continue;
    const sx = W / 2 + t * R, sy = s > 0 ? H / 2 - (r - R) : H / 2 + (r - R);
    const ix = Math.floor(sx), iy = Math.floor(sy); if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) continue;
    const fx = sx - ix, fy = sy - iy, i = iy * W + ix;
    o[y * w2 + x] = (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + W] * (1 - fx) + a[i + W + 1] * fx) * fy;
  }
  return { a: o, W: w2, H: h2 };
}

function boxBlur(src, W, H, r) {
  const t = new Float32Array(src.length), o = new Float32Array(src.length), n = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) { let s = 0; const q = y * W; for (let x = -r; x < W; x++) { if (x + r < W) s += src[q + x + r]; if (x - r - 1 >= 0) s -= src[q + x - r - 1]; if (x >= 0) t[q + x] = s * n; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y < H; y++) { if (y + r < H) s += t[(y + r) * W + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * W + x]; if (y >= 0) o[y * W + x] = s * n; } }
  return o;
}
function roundMask(a, W, H, px) {
  const r = Math.max(1, Math.round(px)); let b = a; for (let i = 0; i < 3; i++) b = boxBlur(b, W, H, r);
  const k = r * 1.6; for (let i = 0; i < b.length; i++) b[i] = Math.min(1, Math.max(0, (b[i] - .46) * k + .5)); return b;
}

const INF = 1e20;
function edt(g, W, H) {
  const n = Math.max(W, H), f = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n);
  const pass = (o, st, len) => {
    for (let q = 0; q < len; q++) f[q] = g[o + q * st];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    for (let q = 0, j = 0; q < len; q++) { while (z[j + 1] < q) j++; const r = v[j]; g[o + q * st] = f[r] + (q - r) * (q - r); }
  };
  for (let x = 0; x < W; x++) pass(x, W, H);
  for (let y = 0; y < H; y++) pass(y * W, 1, W);
}
export function signed(a, W, H) {
  const o = new Float64Array(W * H), n = new Float64Array(W * H), d = new Float32Array(W * H);
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (v >= 1) { o[i] = 0; n[i] = INF; } else if (v <= 0) { o[i] = INF; n[i] = 0; }
    else { const e = .5 - v; o[i] = e > 0 ? e * e : 0; n[i] = e < 0 ? e * e : 0; }
  }
  edt(o, W, H); edt(n, W, H);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(1e4, Math.sqrt(n[i])) - Math.min(1e4, Math.sqrt(o[i]));
  return d;
}
function soft3(s, W, H) {
  const t = new Float32Array(s.length), o = new Float32Array(s.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; t[i] = (s[i - (x > 0)] + 2 * s[i] + s[i + (x < W - 1)]) / 4; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; o[i] = (t[i - (y > 0 ? W : 0)] + 2 * t[i] + t[i + (y < H - 1 ? W : 0)]) / 4; }
  return o;
}

/** Signed distance to the traced outline itself (not to pixels), so straight bevels stay flat. */
function exactDistance(a, W, H, w, h) {
  const seg = [], cell = new Int32Array(W * H).fill(-1), next = [];
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const i = y * W + x, A = a[i] - .5, B = a[i + 1] - .5, C = a[i + W + 1] - .5, D = a[i + W] - .5, p = [];
    if ((A > 0) === (B > 0) && (B > 0) === (C > 0) && (C > 0) === (D > 0)) continue;
    if ((A > 0) !== (B > 0)) p.push(x + A / (A - B), y); if ((B > 0) !== (C > 0)) p.push(x + 1, y + B / (B - C)); if ((C > 0) !== (D > 0)) p.push(x + D / (D - C), y + 1); if ((D > 0) !== (A > 0)) p.push(x, y + A / (A - D));
    for (let q = 0; q < p.length; q += 4) { next.push(cell[i]); cell[i] = seg.length / 4; seg.push(p[q], p[q + 1], p[q + 2], p[q + 3]); }
  }
  // nearest outline cell for every pixel: columns, then the lower envelope along rows
  const up = new Float64Array(W * H), row = new Int32Array(W * H), arg = new Int32Array(W * H).fill(-1), f = new Float64Array(W), z = new Float64Array(W + 1), v = new Int32Array(W);
  for (let x = 0; x < W; x++) { let l = -1e6; for (let y = 0; y < H; y++) { const i = y * W + x; if (cell[i] >= 0) l = y; row[i] = l; } l = 1e6; for (let y = H - 1; y >= 0; y--) { const i = y * W + x; if (cell[i] >= 0) l = y; if (l - y < y - row[i]) row[i] = l; up[i] = Math.min(1e9, (y - row[i]) ** 2); } }
  for (let y = 0; y < H; y += 2) { const o = y * W; for (let x = 0; x < W; x++) f[x] = up[o + x]; let n = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < W; q++) { let t; do { const r = v[n]; t = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (t <= z[n] && --n > -1); n++; v[n] = q; z[n] = t; z[n + 1] = INF; } for (let q = 0, j = 0; q < W; q++) { while (z[j + 1] < q) j++; if (f[v[j]] < 1e9) arg[o + q] = row[o + v[j]] * W + v[j]; } }
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * 2 * W + x * 2, px = x * 2 + .5, py = y * 2 + .5, sg = a[i] + a[i + 1] + a[i + W] + a[i + W + 1] > 2 ? 1 : -1, n = arg[i]; if (n < 0) { d[y * w + x] = sg * 1e3; continue; }
    const cx = n % W, cy = (n / W) | 0; let m = 1e18;
    for (let v2 = Math.max(0, cy - 2); v2 <= Math.min(H - 1, cy + 2); v2++) for (let u = Math.max(0, cx - 2); u <= Math.min(W - 1, cx + 2); u++) for (let s = cell[v2 * W + u]; s >= 0; s = next[s]) {
      const x1 = seg[s * 4], y1 = seg[s * 4 + 1], ex = seg[s * 4 + 2] - x1, ey = seg[s * 4 + 3] - y1, t = Math.min(1, Math.max(0, ((px - x1) * ex + (py - y1) * ey) / (ex * ex + ey * ey || 1))), qx = px - x1 - ex * t, qy = py - y1 - ey * t, q = qx * qx + qy * qy; if (q < m) m = q;
    }
    d[y * w + x] = sg * Math.sqrt(m);
  }
  return d;
}

/** Distance field on the mesh grid (world units, positive inside) plus the balloon field. */
/* ---------- crumpled sheet ---------- */
/** Random heights joined by flat triangles: facets with a sharp fold between them, the way foil breaks. */
const facet = (x, y) => { const s = (x + y) * .3660254, i = Math.floor(x + s), j = Math.floor(y + s), u = x + s - i, v = y + s - j, a = hsh(i, j), b = hsh(i + 1, j + 1); return u > v ? a + u * (hsh(i + 1, j) - a) + v * (b - hsh(i + 1, j)) : a + v * (hsh(i, j + 1) - a) + u * (b - hsh(i, j + 1)); };
/** Which way is across the stroke, smoothed so it stays steady over the middle of a letter. Kept on a coarse grid fixed in world units. */
function across(d, w, h, c) {
  const st = Math.max(1, Math.round(.014 / c)), W = Math.ceil(w / st) + 1, H = Math.ceil(h / st) + 1; let A = new Float32Array(W * H), B = new Float32Array(W * H); const at = (x, y) => d[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x * st, Y = y * st, gx = at(X + 2, Y) - at(X - 2, Y), gy = at(X, Y - 2) - at(X, Y + 2), k = 1 / (gx * gx + gy * gy + 1e-9); A[y * W + x] = (gx * gx - gy * gy) * k; B[y * W + x] = 2 * gx * gy * k; }
  for (let i = 0; i < 5; i++) { A = soft3(A, W, H); B = soft3(B, W, H); }
  return (x, y) => { const u = x / st, v = y / st, i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * W + i, L = a => (a[k] * (1 - p) + a[k + 1] * p) * (1 - q) + (a[k + W] * (1 - p) + a[k + W + 1] * p) * q, an = Math.atan2(L(B), L(A)) / 2; return [Math.cos(an), Math.sin(an)]; };
}
/** Slow bow of the whole sheet, front and back alike. */
export const sheetBend = (g, x, y) => g.crease ? g.crease * 1.3 * (fbm2(x * 2.3 + 17, y * 2.3 + 5) - .5) * 2 : 0;
/** Height of the folds on every cell of the grid. Broad facets first, then straight pleats pressed across the strokes, steep on one side and fading on the other. Places come from the world, so every picture size gets the same ones. */
function creases(F, size) {
  const { d, w, h, c } = F, o = new Float32Array(w * h), dir = across(F.e, w, h, c), f = 7.5 / size, L = .07 * size, N = 5, X0 = (w - 1) / 2, Y0 = (h - 1) / 2;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (d[i] < -c * 2) continue; const X = (x - X0) * c, Y = (Y0 - y) * c, [a, b] = dir(x, y); let s = 0, t = 0, m = 0;
    for (let k = -N; k <= N; k++) { const q = k / N, z = 1 - q * q * .8, px = X + a * q * L, py = Y + b * q * L; s += z * facet(px * f + 40, py * f + 9); t += z * facet(px * f * 2.9 + 7, py * f * 2.9 + 60); m += z; }
    o[i] = (s / m - .5) * 1.9 + (t / m - .5) * .5;
  }
  const g = .082 * size, nx = Math.ceil(X0 * c / g) + 1, ny = Math.ceil(Y0 * c / g) + 1;
  for (let q = -ny; q <= ny; q++) for (let p = -nx; p <= nx; p++) {
    const H = k => hsh(p * 7 + k + 900, q * 13 + k * 31 + 400); if (H(0) > .56) continue; const X = (p + H(1) - .5) * g, Y = (q + H(2) - .5) * g, cx = X / c + X0, cy = Y0 - Y / c, ix = Math.round(cx), iy = Math.round(cy); if (ix < 2 || iy < 2 || ix > w - 3 || iy > h - 3 || d[iy * w + ix] <= 0) continue;
    const [a, b] = dir(cx, cy), an = Math.atan2(b, a) + (H(3) - .5) * 1.35 + (H(4) < .2 ? Math.PI / 2 : 0), ux = Math.cos(an), uy = Math.sin(an), len = size * (.05 + .11 * H(5)), soft = size * (.016 + .034 * H(6)), hard = .0045 * Math.sqrt(size), am = (.35 + .85 * H(7)) * (H(8) < .7 ? 1 : -.8), flip = H(9) < .5 ? 1 : -1, bow = (H(10) - .5) * 5, R = Math.ceil((len + soft * 3) / c);
    for (let y = Math.max(1, iy - R); y <= Math.min(h - 2, iy + R); y++) for (let x = Math.max(1, ix - R); x <= Math.min(w - 2, ix + R); x++) {
      const i = y * w + x; if (d[i] < -c * 2) continue; const rx = (x - cx) * c, ry = (cy - y) * c, l = rx * ux + ry * uy, k = Math.abs(l) / len; if (k >= 1) continue; const v = (rx * -uy + ry * ux + bow * l * l) * flip, z = v > 0 ? v / soft : -v / hard; if (z > 4) continue; const e = 1 - k * k; o[i] += am * e * e * (z < .25 ? 1 - z * z * 2 * .885 : Math.exp(-(z - .25)) * .8894);
    }
  }
  return o;
}
/** Torn, whiskery rim: short barbs that point straight out of the outline, in patches. */
function frayed(d, w, h, c, amt) {
  const dir = across(d, w, h, c), out = d.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (d[i] > amt * 1.6 || d[i] < -amt * 2.4) continue; const X = (x - (w - 1) / 2) * c, Y = ((h - 1) / 2 - y) * c, [a, b] = dir(x, y); let s = 0; for (let k = -3; k <= 3; k++) s += vn2((X + a * k * .008) * 62 + 11, (Y + b * k * .008) * 62); s /= 7;
    const g = Math.min(1, Math.max(0, (fbm2(X * 3.1 + 8, Y * 3.1 + 33) - .4) * 5)), q = Math.max(0, (s - .56) / .3); out[i] += amt * (g * (2.1 * q * q + (s - .5) * .9) + (fbm2(X * 15, Y * 15 + 9) - .5) * (.5 + g));
  }
  return out;
}
export function makeField(m, weight = 0, smooth = 0, rough = 0, melt = 0, meltSize = 1, fray = 0) {
  const { W, H, k } = m, w = W >> 1, h = H >> 1, c = 2 / k;
  let d = exactDistance(soft3(m.a, W, H), W, H, w, h); for (let i = 0; i < d.length; i++) d[i] = d[i] / k + weight;
  if (melt) { const f = 2.2 / meltSize; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x * c * f, Y = y * c * f, wx = fbm2(X * .6 + 31, Y * .6), wy = fbm2(X * .6, Y * .6 + 57); d[y * w + x] += melt * 2.4 * (fbm2(X + wx * 1.6 + 11, Y + wy * 1.6 + 40) - .5); } }
  if (rough) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const n = fbm2(x * c * 7, y * c * 7); d[y * w + x] -= rough * (.9 * Math.max(0, n - .4) + .5 * Math.max(0, .1 - Math.abs(n - .5)) * 4 * .25); }
  if (fray) d = frayed(d, w, h, c, fray);
  d = soft3(d, w, h);
  let e = soft3(d, w, h); const n = 2 + Math.round(smooth * 24 * w / 900);
  for (let i = 0; i < n; i++) e = soft3(e, w, h);
  return { d, e, w, h, c, r: null };
}
export function balloon(F) {
  if (F.r) return F.r;
  const levels = []; let ins = new Uint8Array(F.d.length); for (let i = 0; i < ins.length; i++) ins[i] = F.d[i] > 0 ? 1 : 0;
  levels.push({ m: ins, w: F.w, h: F.h, s: 1 });
  while (Math.min(levels.at(-1).w, levels.at(-1).h) > 24) {
    const p = levels.at(-1), w = p.w >> 1, h = p.h >> 1, m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * p.w + x * 2; m[y * w + x] = p.m[i] + p.m[i + 1] + p.m[i + p.w] + p.m[i + p.w + 1] >= 2 ? 1 : 0; }
    levels.push({ m, w, h, s: p.s * 2 });
  }
  let u = null, pw = 0, ph = 0;
  for (let l = levels.length - 1; l >= 0; l--) {
    const { m, w, h, s } = levels[l], v = new Float32Array(w * h), rhs = 2 * s * s;
    if (u) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) {
      const fx = Math.max(0, Math.min(pw - 1.001, x / 2 - .25)), fy = Math.max(0, Math.min(ph - 1.001, y / 2 - .25)), ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = iy * pw + ix;
      v[y * w + x] = (u[i] * (1 - a) + u[i + 1] * a) * (1 - b) + (u[i + pw] * (1 - a) + u[i + pw + 1] * a) * b;
    }
    const it = l === levels.length - 1 ? 60 : 18, om = 1.5;
    for (let n = 0; n < it; n++) for (let q = 0; q < 2; q++) for (let y = 1; y < h - 1; y++) for (let x = 1 + ((y + q) & 1); x < w - 1; x += 2) {
      const i = y * w + x; if (m[i]) v[i] += om * ((v[i - 1] + v[i + 1] + v[i - w] + v[i + w] + rhs) / 4 - v[i]);
    }
    u = v; pw = w; ph = h;
  }
  // u/d is smooth across the outline, which removes stair-steps at the edge.
  const { d, w, h, c } = F, r = new Float32Array(w * h), ok = new Uint8Array(w * h);
  for (let i = 0; i < r.length; i++) if (d[i] > 2.2 * c) { r[i] = u[i] * c * c / d[i]; ok[i] = 1; }
  for (let pass = 0; pass < 7; pass++) {
    const add = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (ok[i] || d[i] < -3 * c) continue; let s = 0, n = 0;
      for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (ok[j]) { s += r[j]; n++; }
      if (n) add.push(i, s / n); else if (pass === 6 && d[i] > 0) add.push(i, d[i]);
    }
    for (let q = 0; q < add.length; q += 2) { r[add[q]] = add[q + 1]; ok[add[q]] = 1; }
  }
  const o = r.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i] < 5 * c && ok[i]) { let s = 0, n = 0; for (const j of [i, i - 1, i + 1, i - w, i + w]) if (ok[j]) { s += r[j]; n++; } o[i] = s / n; } }
  return F.r = o;
}

const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const PROFILES = {
  round: t => Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)),
  chamfer: t => t,
  soft: t => Math.sin(t * Math.PI / 2),
  cove: t => 1 - Math.sqrt(Math.max(0, 1 - t * t)),
  rim: t => t < .3 ? Math.sqrt(1 - (1 - t / .3) ** 2) : 1 - .72 * ss(.42, .8, t),
  steps: t => .5 * ss(0, .16, t) + .5 * ss(.55, .72, t),
  tube: t => t < .16 ? Math.sqrt(Math.max(0, 1 - (1 - t / .16) ** 2)) : 1 - .8 * ss(.2, .28, t) + .55 * Math.exp(-(((t - .5) / .12) ** 2)),
  frame: t => t < .1 ? Math.sqrt(Math.max(0, 1 - (1 - t / .1) ** 2)) : 1 - ss(.72, .94, t),
  wave: t => t * .6 + .4 * Math.sin(t * Math.PI * 2.5) ** 2,
};

/** How far a stroke reaches past the letter outline. */
export const strokeOut = s => !s?.on ? 0 : s.pos === 'out' ? s.w + s.gap : s.pos === 'mid' ? s.w / 2 : 0;
/** The band a stroke occupies: outside, centred on, or inside the outline. */
export function ringField(F, s) {
  const [a, b] = s.pos === 'out' ? [s.w + s.gap, s.gap > .001 ? -s.gap : .004] : s.pos === 'mid' ? [s.w / 2, s.w / 2] : [.002 - s.gap, s.w + s.gap], n = F.d.length, d = new Float32Array(n); let e = new Float32Array(n);
  for (let i = 0; i < n; i++) { d[i] = Math.min(F.d[i] + a, b - F.d[i]); e[i] = Math.min(F.e[i] + a, b - F.e[i]); }
  return { ...F, d, e, r: null };
}
/** Tube along a path in space, wider across than it is thick. */
function sweep3(path, ra, rb, n, m = 16) {
  const pos = [], nor = [], idx = [], T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < n; i++) { const t = i / n, p = path(t), a = path(t - 1e-3), b = path(t + 1e-3); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); A.crossVectors(T, Z).normalize(); B.crossVectors(A, T); for (let j = 0; j < m; j++) { const q = j / m * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), e = Math.sign(s) * Math.abs(s) ** .75; pos.push(p[0] + A.x * c * ra + B.x * e * rb, p[1] + A.y * c * ra + B.y * e * rb, p[2] + A.z * c * ra + B.z * e * rb); N.set(0, 0, 0).addScaledVector(A, c * rb).addScaledVector(B, s * ra).normalize(); nor.push(N.x, N.y, N.z); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) % n * m + j, d = (i + 1) % n * m + (j + 1) % m; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
}
/** Round tube along a path in the XY plane, with a radius that may change on the way. */
function sweep(path, rad, n, closed, m = 18) {
  const pos = [], nor = [], idx = [], N = closed ? n : n + 1, h = 1e-3;
  for (let i = 0; i < N; i++) {
    const t = i / n, p = path(t), a = path(t - h), b = path(t + h), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), tx = dx / l, ty = dy / l, r = rad(t), sl = (rad(t + h) - rad(t - h)) / l;
    for (let j = 0; j < m; j++) { const q = j / m * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), w = Math.hypot(1, sl); pos.push(p[0] + ty * c * r, p[1] - tx * c * r, s * r); nor.push((ty * c - tx * sl) / w, (-tx * c - ty * sl) / w, s / w); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) % N * m + j, d = (i + 1) % N * m + (j + 1) % m; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
}
/** One link lying along Y, plus the spacing at which the next one hooks in. */
const LINKS = {
  cable(k) { const R = .058 * k, A = .062 * k, r = .0215 * k, P = 2 * Math.PI * R + 4 * A, path = t => { let s = ((t % 1 + 1) % 1) * P; if (s < 2 * A) return [R, s - A]; s -= 2 * A; if (s < Math.PI * R) return [Math.cos(s / R) * R, A + Math.sin(s / R) * R]; s -= Math.PI * R; if (s < 2 * A) return [-R, A - s]; s -= 2 * A; return [-Math.cos(s / R) * R, -A - Math.sin(s / R) * R]; }; return { parts: () => [sweep(path, () => r, 72, true)], pitch: 2 * (A + R) - 2.05 * r, wide: 1.15 }; },
  // curb link: the oval is twisted so each side goes over one neighbour and under the other
  cuban(k) { const X = .078 * k, Y = .07 * k, B = .025 * k, path = t => { const a = t * Math.PI * 2; return [Math.cos(a) * X, Math.sin(a) * Y, Math.sin(a * 2) * B]; }; return { parts: () => [sweep3(path, .03 * k, .021 * k, 56)], pitch: .099 * k, wide: 1.7, flat: true, seats: () => { const o = [], n = 17, e = 1e-3; for (let i = 0; i < n; i++) { const t = (i + .5) / n, p = path(t), a = path(t - e), b = path(t + e), T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...T), tx = T[0] / l, ty = T[1] / l, tz = T[2] / l, w = Math.hypot(tx, ty), nx = -tz * tx / w, ny = -tz * ty / w, nz = w; o.push([p[0] + nx * .0205 * k, p[1] + ny * .0205 * k, p[2] + nz * .0205 * k, nx, ny, nz, .0145 * k]); } return o; } }; },
  puff(k) { const X = .074 * k, Y = .128 * k, r = t => (.023 + .027 * Math.abs(Math.cos(t * Math.PI * 2)) ** 1.6) * k; return { parts: () => [sweep(t => [Math.cos(t * Math.PI * 2) * X, Math.sin(t * Math.PI * 2) * Y], r, 72, true, 24), sweep(t => [(t * 2 - 1) * X, 0], t => (.019 + .03 * Math.abs(t * 2 - 1) ** 2.6) * k, 24, false, 24)], pitch: 2 * Y - .05 * k, wide: 1.45 }; },
};
/** Bail, jump ring and a chain in the chosen style that hang the shape like a pendant. */
export function buildChain(F, off, k, len, kind) {
  const link = LINKS[kind]?.(k), bw = link?.wide || 1, seats = [], sv = new THREE.Vector3(), sn = new THREE.Vector3();
  let ax = 0, ay = -9; for (const R of [.1, .3, 9]) { for (let x = 0; x < F.w; x++) { const X = (x - (F.w - 1) / 2) * F.c; if (Math.abs(X) > R) continue; for (let y = 0; y < F.h; y++) if (F.d[y * F.w + x] + off > 0) { const Y = ((F.h - 1) / 2 - y) * F.c; if (Y > ay + .004 || (Y > ay - .004 && Math.abs(X) < Math.abs(ax))) { ax = X; ay = Math.max(ay, Y); } break; } } if (ay > -9) break; }
  const parts = [], put = (g, m) => { if (m) g.applyMatrix4(m); g.deleteAttribute('uv'); parts.push(g); }, V = (x, y, z) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4();
  put(new THREE.TorusGeometry(.062 * k, .015 * k, 14, 40), M().makeTranslation(ax, ay + .035 * k, 0));
  // bail: a tapered strap folded over the chain
  const base = ay + .03 * k, H = .3 * k, r0 = .034 * k, r1 = .07 * k * bw, line = []; for (let i = 0; i <= 10; i++) { const t = i / 10; line.push([base + H * t, r0 + (r1 - r0) * t]); } for (let i = 1; i < 16; i++) { const a = i / 16 * Math.PI; line.push([base + H + Math.sin(a) * r1, Math.cos(a) * r1]); } for (let i = 10; i >= 0; i--) { const t = i / 10; line.push([base + H * t, -(r0 + (r1 - r0) * t)]); }
  const th = .012 * k, pos = [], nor = [], idx = [], N = line.length, nn = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(N - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz) || 1; return [-dz / l, dy / l]; }), wd = y => bw ** .5 * (.05 + .045 * Math.min(1, Math.max(0, (y - base) / (H + r1)))) * k;
  const prof = [[-1, -.8, -.6, -.8], [-1, .5, -1, .1], [-.86, 1, -.35, 1], [.86, 1, .35, 1], [1, .5, 1, .1], [1, -.8, .6, -.8]], Q = prof.length;
  line.forEach((p, i) => prof.forEach(([u, v, a, b]) => { const w = wd(p[0]), n = nn[i], l = Math.hypot(a, b); pos.push(ax + u * w, p[0] + n[0] * v * th, p[1] + n[1] * v * th); nor.push(a / l, n[0] * b / l, n[1] * b / l); }));
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < Q; j++) { const a = i * Q + j, b = i * Q + (j + 1) % Q; idx.push(a, a + Q, b, b, a + Q, b + Q); }
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); const p = V(pos[6], pos[7], pos[8]), q = V(pos[6 + Q * 3], pos[7 + Q * 3], pos[8 + Q * 3]), s = V(pos[9], pos[10], pos[11]); if (q.sub(p).cross(s.sub(p)).dot(V(nor[6], nor[7], nor[8])) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); put(g); }
  // where stones would sit on the front of the strap
  { const q = .0125 * k, st = q * 2.12; let run = 0; const L2 = []; for (let i = 0; i < 20; i++) { const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (; run < l; run += st * .9) { const f = run / l; L2.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, nn[i][0] * (1 - f) + nn[i + 1][0] * f, nn[i][1] * (1 - f) + nn[i + 1][1] * f]); } run -= l; } L2.slice(1).forEach(([y, z, ny, nz], r) => { const w = wd(y) * .86 - q, n = Math.max(1, Math.floor(w * 2 / st) + (r & 1 ? 0 : 1)); for (let i = 0; i < n; i++) seats.push([ax + (n === 1 ? 0 : (i - (n - 1) / 2) * Math.min(st * 1.12, w * 2 / Math.max(1, n - 1))), y + ny * th * 1.02, z + nz * th * 1.02, 0, ny, nz, q]); }); }
  const top = base + H + r1, y0 = base + H + r1 - .045 * k, Yup = V(0, 1, 0);
  for (const sd of [-1, 1]) {
    const at = []; let x = 0, y = 0; const h = .01; for (let s = 0; s <= len; s += h) { at.push([x, y]); const a = .45 + .68 * (1 - Math.exp(-s / (.55 * k))); x += Math.cos(a) * h; y += Math.sin(a) * h; }
    const P = s => { const i = Math.min(at.length - 1.001, s / h), q = i | 0, f = i - q; return V(ax + sd * (at[q][0] * (1 - f) + at[q + 1][0] * f), y0 + at[q][1] * (1 - f) + at[q + 1][1] * f, 0); };
    const bead = (g, s, l) => { const a = P(Math.max(0, s - l)), b = P(s + l); put(g, M().compose(P(s), new THREE.Quaternion().setFromUnitVectors(Yup, b.sub(a).normalize()), V(1, 1, 1))); };
    if (link) { for (let n = 0, s = link.pitch / 2; s < len - link.pitch; n++, s += link.pitch) { const a = P(Math.max(0, s - link.pitch / 2)), b = P(s + link.pitch / 2), q = new THREE.Quaternion().setFromUnitVectors(Yup, b.clone().sub(a).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(Yup, link.flat ? .1 * sd : (n % 2 === (sd > 0 ? 0 : 1) ? 0 : Math.PI / 2) + .38 * sd)); if (link.seats) { const c = a.clone().add(b).multiplyScalar(.5); for (const e of link.seats()) { sv.set(e[0], e[1], e[2]).applyQuaternion(q).add(c); sn.set(e[3], e[4], e[5]).applyQuaternion(q); seats.push([sv.x, sv.y, sv.z, sn.x, sn.y, sn.z, e[6]]); } } for (const g of link.parts()) put(g, M().compose(a.add(b).multiplyScalar(.5), q, V(1, 1, 1))); } continue; }
    if (kind === 'ball') { const r = .034 * k; for (let s = r; s < len - .1 * k; s += r * 2.25) { bead(new THREE.SphereGeometry(r, 24, 16), s, r); bead(new THREE.CylinderGeometry(.009 * k, .009 * k, r, 10), s + r * 1.12, r * .5); } continue; }
    let s = .02; for (let n = 0; s < len - .2 * k; n++) { const bar = n % 2 === 0, l = (bar ? .17 : .072) * k; bead(bar ? new THREE.CapsuleGeometry(.03 * k, .11 * k, 8, 20) : new THREE.SphereGeometry(.036 * k, 24, 16), s + l / 2, l / 2); bead(new THREE.CylinderGeometry(.009 * k, .009 * k, .05 * k, 10), s + l + .008 * k, .02 * k); s += l + .016 * k; }
  }
  const G = mergeGeometries(parts); parts.forEach(p => p.dispose()); const info = new Float32Array(G.attributes.position.count * 2); for (let i = 0; i < info.length; i += 2) info[i] = 9; G.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2)); G.computeBoundingBox(); G.computeBoundingSphere();
  G.userData.seats = seats; G.userData.fitBox = new THREE.Box3(V(ax - .1 * k, ay, -r1), V(ax + .1 * k, top + .38 * k, r1)); return G;
}

/** Frames carried along a polyline without twisting. */
export function frames(P, closed) {
  const n = P.length, T = [], N = [], B = [];
  for (let i = 0; i < n; i++) { const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]; T.push(new THREE.Vector3().subVectors(b, a).normalize()); }
  const v = new THREE.Vector3(0, 0, 1); if (Math.abs(T[0].z) > .9) v.set(1, 0, 0);
  for (let i = 0; i < n; i++) { v.addScaledVector(T[i], -v.dot(T[i])).normalize(); N.push(v.clone()); B.push(new THREE.Vector3().crossVectors(T[i], v)); }
  return { T, N, B };
}
/** Round tube through points; rad(i) gives the radius at each point. */
export function tube(P, rad, closed, m = 8) {
  const n = P.length, { N, B } = frames(P, closed), pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3), idx = [], d = new THREE.Vector3();
  for (let i = 0; i < n; i++) { const r = rad(i); for (let j = 0; j < m; j++) { const q = j / m * Math.PI * 2, o = (i * m + j) * 3; d.copy(N[i]).multiplyScalar(Math.cos(q)).addScaledVector(B[i], Math.sin(q)); pos[o] = P[i].x + d.x * r; pos[o + 1] = P[i].y + d.y * r; pos[o + 2] = P[i].z + d.z * r; nor[o] = d.x; nor[o + 1] = d.y; nor[o + 2] = d.z; } }
  for (let i = 0; i < (closed ? n : n - 1); i++) { const k = (i + 1) % n; for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = k * m + j, e = k * m + (j + 1) % m; idx.push(a, b, c, b, e, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** Marching-squares surface with analytic normals. */
export function buildMesh(F, o) {
  const { d, e, w, h, c } = F, off = o.offset || 0, prof = PROFILES[o.profile] || PROFILES.round;
  const bw = Math.max(1e-4, o.bevel), bh = o.bevel > 1e-4 ? o.bevelH : 0, inf = o.inflate || 0, r = inf ? balloon(F) : null;
  const pos = [], nor = [], info = [], idx = [], bnd = [];
  const node = new Int32Array(w * h).fill(-1), eh = new Int32Array(w * h).fill(-1), ev = new Int32Array(w * h).fill(-1);
  const X = x => (x - (w - 1) / 2) * c, Y = y => ((h - 1) / 2 - y) * c, z0 = o.depth / 2;
  const gx = (f, x, y) => (f[y * w + Math.min(w - 1, x + 1)] - f[y * w + Math.max(0, x - 1)]) / (2 * c);
  const gy = (f, x, y) => -(f[Math.min(h - 1, y + 1) * w + x] - f[Math.max(0, y - 1) * w + x]) / (2 * c);
  let U = null; if (inf) { U = new Float32Array(w * h); for (let i = 0; i < U.length; i++) U[i] = d[i] * r[i]; }
  const cr = o.crease > 0 ? creases(F, o.creaseSize || 1) : null;
  const push = (x, y, dd, u, dx, dy, ux, uy, ci) => {
    const t = Math.min(1, Math.max(0, dd / bw)), a = Math.max(0, t - .004), b = Math.min(1, t + .004);
    const sl = Math.min(60, Math.max(-60, bh * (prof(b) - prof(a)) / ((b - a) * bw) * (t < 1 ? 1 : 0)));
    const su = inf ? Math.sqrt(Math.max(0, u)) : 0, iu = inf ? Math.min(60, inf / (2 * Math.max(su, 1e-3))) : 0;
    let z = z0 + bh * prof(t) + inf * su, nx = -(sl * dx + iu * ux), ny = -(sl * dy + iu * uy);
    if (cr && ci != null) { const k = o.crease, f = Math.min(1, dd / .035), F2 = f * (2 - f), W = cr[ci]; z += k * F2 * W; const df = f < 1 ? (2 - 2 * f) / .035 * W : 0; nx -= k * (F2 * (cr[ci + 1] - cr[ci - 1]) / (2 * c) + df * dx); ny -= k * (F2 * (cr[ci - w] - cr[ci + w]) / (2 * c) + df * dy); } if (o.rough) { const q = 4.5, m = o.rough * .55 * Math.min(1, dd / .06), n0 = fbm2(x * q + 80, y * q + 80), ep = .012; z += m * (n0 - .5) * 2; nx -= m * 2 * (fbm2((x + ep) * q + 80, y * q + 80) - n0) / ep; ny -= m * 2 * (fbm2(x * q + 80, (y + ep) * q + 80) - n0) / ep; } let ix = dd, iy = 0; if (o.emboss) { const q = o.emboss(x, y, dd, dx, dy), f = Math.min(1, dd / .03); z += q[0] * f; nx -= q[1] * f; ny -= q[2] * f; ix = q[3]; iy = q[4]; } const l = Math.hypot(nx, ny, 1);
    pos.push(x, y, z); nor.push(nx / l, ny / l, 1 / l); info.push(ix, iy); return pos.length / 3 - 1;
  };
  const vNode = (x, y) => { const i = y * w + x; if (node[i] >= 0) return node[i]; return node[i] = push(X(x), Y(y), d[i] + off, U ? U[i] : 0, gx(e, x, y), gy(e, x, y), U ? gx(U, x, y) : 0, U ? gy(U, x, y) : 0, i); };
  const edgeN = [];
  const vEdge = (x, y, vert) => {
    const m = vert ? ev : eh, i = y * w + x; if (m[i] >= 0) return m[i];
    const x2 = vert ? x : x + 1, y2 = vert ? y + 1 : y, j = y2 * w + x2, da = d[i] + off, db = d[j] + off, t = da / (da - db), L = (f, g) => g(f, x, y) * (1 - t) + g(f, x2, y2) * t;
    const dx = L(e, gx), dy = L(e, gy), id = push(X(x + (x2 - x) * t), Y(y + (y2 - y) * t), 0, 0, dx, dy, U ? L(U, gx) : 0, U ? L(U, gy) : 0);
    const l = Math.hypot(dx, dy) || 1; edgeN[id] = [-dx / l, -dy / l]; return m[i] = id;
  };
  const P = [], big = o.flat ? new Uint8Array(w * h) : null, Q = 8;
  if (big) for (let y = 0; y + Q < h; y += Q) for (let x = 0; x + Q < w; x += Q) { // the flat middle of a face needs no fine grid
    let ok = true; for (let j = 0; j <= Q && ok; j++) for (let i = 0; i <= Q; i++) if (d[(y + j) * w + x + i] + off < bw * 1.05 + c) { ok = false; break; } if (!ok) continue;
    for (let j = 0; j < Q; j++) big.fill(1, (y + j) * w + x, (y + j) * w + x + Q); const a = vNode(x, y), b = vNode(x + Q, y), q = vNode(x + Q, y + Q), s = vNode(x, y + Q); idx.push(a, s, q, a, q, b);
  }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    if (big && big[y * w + x]) continue; const i = y * w + x, A = d[i] + off > 0, B = d[i + 1] + off > 0, C = d[i + w + 1] + off > 0, D = d[i + w] + off > 0;
    if (!(A | B | C | D)) continue;
    if (A & B & C & D) { const a = vNode(x, y), b = vNode(x + 1, y), q = vNode(x + 1, y + 1), s = vNode(x, y + 1); if (Math.abs(d[i] - d[i + w + 1]) < Math.abs(d[i + 1] - d[i + w])) idx.push(a, s, q, a, q, b); else idx.push(a, s, b, b, s, q); continue; }
    P.length = 0; // walk clockwise on screen: A B C D
    if (A) P.push(vNode(x, y)); if (A !== B) P.push(~vEdge(x, y, 0)); if (B) P.push(vNode(x + 1, y)); if (B !== C) P.push(~vEdge(x + 1, y, 1));
    if (C) P.push(vNode(x + 1, y + 1)); if (C !== D) P.push(~vEdge(x, y + 1, 0)); if (D) P.push(vNode(x, y + 1)); if (D !== A) P.push(~vEdge(x, y, 1));
    const real = v => v < 0 ? ~v : v, n = P.length;
    // start the fan at an interior node so slivers stay small
    let st = P.findIndex(v => v >= 0); for (let q = 1; q < n - 1; q++) idx.push(real(P[st]), real(P[(st + q + 1) % n]), real(P[(st + q) % n]));
    for (let q = 0; q < n; q++) { const v = P[q], u2 = P[(q + 1) % n]; if (v < 0 && u2 < 0) bnd.push(~v, ~u2); }
  }
  const nf = pos.length / 3, ni = idx.length;
  // back side
  for (let i = 0; i < nf; i++) {
    if (o.back === false) { pos.push(pos[i * 3], pos[i * 3 + 1], -z0); nor.push(0, 0, -1); }
    else { pos.push(pos[i * 3], pos[i * 3 + 1], -pos[i * 3 + 2]); nor.push(nor[i * 3], nor[i * 3 + 1], -nor[i * 3 + 2]); }
    info.push(o.emboss ? 9 : info[i * 2], .5);
  }
  for (let i = 0; i < ni; i += 3) idx.push(idx[i] + nf, idx[i + 2] + nf, idx[i + 1] + nf);
  // walls
  const wf = new Map(), wv = id => { let q = wf.get(id); if (q === undefined) { const n = edgeN[id]; q = pos.length / 3; pos.push(pos[id * 3], pos[id * 3 + 1], z0, pos[id * 3], pos[id * 3 + 1], -z0); nor.push(n[0], n[1], 0, n[0], n[1], 0); info.push(0, 1, 0, 2); wf.set(id, q); } return q; };
  if (o.depth > 1e-4) for (let i = 0; i < bnd.length; i += 2) { const a = wv(bnd[i]), b = wv(bnd[i + 1]); idx.push(a, b, b + 1, a, b + 1, a + 1); }
  if (cr) for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], b = sheetBend(o, x, y), e = .01, nz = nor[i + 2]; pos[i + 2] += b; nor[i] -= (sheetBend(o, x + e, y) - b) / e * nz; nor[i + 1] -= (sheetBend(o, x, y + e) - b) / e * nz; const l = Math.hypot(nor[i], nor[i + 1], nz) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  const G = new THREE.BufferGeometry();
  if (o.loops) { const next = new Map(); for (let i = 0; i < bnd.length; i += 2) next.set(bnd[i], bnd[i + 1]); const L = G.userData.loops = []; while (next.size) { const s = next.keys().next().value, l = []; let a = s; while (next.has(a)) { const n = edgeN[a]; l.push([pos[a * 3], pos[a * 3 + 1], n[0], n[1]]); const b = next.get(a); next.delete(a); a = b; } L.push(l); } }
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2));
  G.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  G.computeBoundingBox(); G.computeBoundingSphere(); return G;
}

/** Outline of a finished mesh seen from the front, on the grid of F. For shapes whose outline moved after the field was made. */
export function silhouette(G, F) {
  const { w, h, c } = F, a = new Float32Array(w * h), P = G.attributes.position.array, I = G.index.array, X = i => P[I[i] * 3] / c + (w - 1) / 2, Y = i => (h - 1) / 2 - P[I[i] * 3 + 1] / c;
  for (let i = 0; i < I.length; i += 3) {
    const ax = X(i), ay = Y(i), bx = X(i + 1), by = Y(i + 1), qx = X(i + 2), qy = Y(i + 2), ar = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax); if (Math.abs(ar) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, qy))); y <= Math.min(h - 1, Math.max(ay, by, qy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, qx))); x <= Math.min(w - 1, Math.max(ax, bx, qx)); x++) {
      const u = ((bx - x) * (qy - y) - (by - y) * (qx - x)) / ar, v = ((qx - x) * (ay - y) - (qy - y) * (ax - x)) / ar; if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) a[y * w + x] = 1; }
  }
  let d = signed(soft3(a, w, h), w, h); for (let i = 0; i < d.length; i++) d[i] *= c; d = soft3(d, w, h); let e = d; for (let i = 0; i < 6; i++) e = soft3(e, w, h); return { ...F, d, e, r: null };
}

/** 1 on every background cell that is shut in by the outline. */
function holeCells(F) {
  const { w, h, d } = F, o = new Uint8Array(w * h).fill(1), st = [], go = i => { if (o[i]) { o[i] = 0; if (d[i] <= 0) st.push(i); } };
  for (let i = 0; i < d.length; i++) if (d[i] > 0) o[i] = 0;
  for (let x = 0; x < w; x++) { go(x); go((h - 1) * w + x); } for (let y = 0; y < h; y++) { go(y * w); go(y * w + w - 1); }
  while (st.length) { const q = st.pop(), y = q / w | 0, x = q - y * w; if (x > 0) go(q - 1); if (x < w - 1) go(q + 1); if (y > 0) go(q - w); if (y < h - 1) go(q + w); } return o;
}
/** Distance to the nearest closed hole of the outline (the middle of an O, A, B), 0 or less inside one. Open bays such as those of E do not count. Null when there is none.
 *  F0: the outline before it was pumped up. Gaps that only closed because two letters swelled into each other are not holes. */
export function holeField(F, F0) {
  const own = F0 && holeCells(F0);
  const { w, h, c, d } = F, id = new Uint8Array(w * h), st = [], a = new Float32Array(w * h); let any = false;
  const fill = (s, v) => { const l = [s]; id[s] = v; st.push(s); while (st.length) { const q = st.pop(), y = q / w | 0, x = q - y * w; for (const [j, ok] of [[q - 1, x > 0], [q + 1, x < w - 1], [q - w, y > 0], [q + w, y < h - 1]]) if (ok && d[j] <= 0 && !id[j]) { id[j] = v; st.push(j); if (v > 1) l.push(j); } } return l; };
  for (let x = 0; x < w; x++) for (const i of [x, (h - 1) * w + x]) if (d[i] <= 0 && !id[i]) fill(i, 1);
  for (let y = 0; y < h; y++) for (const i of [y * w, y * w + w - 1]) if (d[i] <= 0 && !id[i]) fill(i, 1);
  for (let i = 0; i < d.length; i++) if (d[i] <= 0 && !id[i]) { const l = fill(i, 2); if (l.length * c * c > .0004 && (!own || l.some(j => own[j]))) { any = true; for (const j of l) a[j] = 1; } }
  if (!any) return null; const s = signed(a, w, h); let o = s; for (let i = 0; i < o.length; i++) o[i] *= -c; for (let i = 0; i < 2; i++) o = soft3(o, w, h);
  return (x, y) => { const u = Math.max(0, Math.min(w - 1.001, x / c + (w - 1) / 2)), v = Math.max(0, Math.min(h - 1.001, (h - 1) / 2 - y / c)), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * w + i; return (o[k] * (1 - p) + o[k + 1] * p) * (1 - q) + (o[k + w] * (1 - p) + o[k + w + 1] * p) * q; };
}

/** Tells whether a ledge at pixel i belongs to the top third of its own letter. */
function letters(F) {
  const { w, h, d } = F, id = new Int32Array(w * h), box = [null], st = [];
  for (let i = 0; i < d.length; i++) { if (d[i] <= 0 || id[i]) continue; const n = box.length, b = [h, 0]; box.push(b); id[i] = n; st.push(i); while (st.length) { const q = st.pop(), y = q / w | 0, x = q - y * w; if (y < b[0]) b[0] = y; if (y > b[1]) b[1] = y; for (const [j, ok] of [[q - 1, x > 0], [q + 1, x < w - 1], [q - w, y > 0], [q + w, y < h - 1]]) if (ok && d[j] > 0 && !id[j]) { id[j] = n; st.push(j); } } }
  return (i, y) => { const b = box[id[i]]; return y < b[0] + (b[1] - b[0]) * .34; };
}

/** Snow resting on every ledge of the outline: discs strung along the tops, fused into one outline. R is the thickest it gets. */
export function snowField(F, R, g, seed0) {
  const mess = g.snowMess, dens = g.snowDens, seed = seed0 + g.snowSeed * 7.3, where = g.snowAt, spans = where === 'top' || where === 'low' ? letters(F) : null, thr = .74 - .52 * dens;
  const { w, h, c, e } = F, p = Math.ceil(R * 2.2 / c) + 3, W = w + 2 * p, H = h + 2 * p, d = new Float32Array(W * H).fill(-1), at = (x, y) => F.d[y * w + x], runs = [], open = [];
  if (where !== 'none') for (let x = 1; x < w - 1; x++) {
    const tops = []; for (let y = 1; y < h - 1; y++) if (at(x, y) > 0 && at(x, y - 1) <= 0) { const t = at(x, y) / (at(x, y) - at(x, y - 1)), i = y * w + x, gx = e[i + 1] - e[i - 1], gy = e[i + w] - e[i - w], ny = gy / (Math.hypot(gx, gy) || 1); if (ny > .42 && (!spans || spans(i, y) === (where === 'top'))) tops.push([x, y - t, ny]); }
    for (let i = open.length; i--;) { const r = open[i], q = r[r.length - 1], j = tops.findIndex(t => Math.abs(t[1] - q[1]) < 4); if (j < 0) open.splice(i, 1); else r.push(tops.splice(j, 1)[0]); }
    for (const t of tops) { const r = [t]; runs.push(r); open.push(r); }
  }
  for (const r of runs) { const n = r.length, len = n * c; if (len < R * .5) continue; const k = Math.min(1, .35 + len / (R * 7));
    const sf = Math.max(2, Math.round(R * .5 / c)), av = j => r.map((_, i) => { let s = 0, m = 0; for (let q = Math.max(0, i - sf); q <= Math.min(n - 1, i + sf); q++) { s += r[q][j]; m++; } return s / m; }), sn = av(2);
    r.forEach(([x, y], i) => { const ny = sn[i]; const end = Math.min(i, n - 1 - i) * c, X = x * c, Y = y * c, q = R * k * Math.min(1, .5 + .5 * Math.sqrt(Math.min(1, end / (R * 2.2)))) * ss(.6, .9, ny) * (1 + mess * 1.5 * (fbm2(X * 3.2 + seed + 5, Y * .8 + 9) - .5) + mess * .25 * (fbm2(X * 8 + 3, Y * 2 + seed) - .5)) * (dens >= 1 ? 1 : ss(thr - .05, thr + .05, fbm2(X * 2.6 + seed * 3.1 + 60, Y * 1.7 + 40))); if (q < c * 2) return;
      const cx = x + p, cy = y + p - q * .42 / c, m = Math.ceil(q / c) + 3; for (let b = Math.max(0, Math.floor(cy - m)); b <= Math.min(H - 1, cy + m); b++) for (let a = Math.max(0, Math.floor(cx - m)); a <= Math.min(W - 1, cx + m); a++) { const v = q - Math.hypot(a - cx, b - cy) * c, j = b * W + a; if (v > d[j]) d[j] = v; } }); }
  // brush strokes, in the order they were made: +1 adds snow that clings to the letter, -1 clears it
  for (const [k, r, ...q] of g.snowPaint || []) for (let i = 0; i < q.length; i += 2) {
    const G = j => [q[j] / c + (W - 1) / 2, (H - 1) / 2 - q[j + 1] / c], [ax, ay] = G(Math.max(0, i - 2)), [bx, by] = G(i), m = r * 1.3 / c + 2, vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy || 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - m)); y <= Math.min(H - 1, Math.max(ay, by) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - m)); x <= Math.min(W - 1, Math.max(ax, bx) + m); x++) {
      const t = Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / L)), v = (r - Math.hypot(x - ax - vx * t, y - ay - vy * t) * c) + (fbm2(x * c * 2.2 / (r + .1) + seed, y * c * 2.2 / (r + .1) + 21) - .5) * r * mess * .9, j = y * W + x;
      if (k < 0) { if (-v < d[j]) d[j] = -v; continue; }
      const u = Math.min(w - 2, Math.max(1, x - p)), z = Math.min(h - 2, Math.max(1, y - p)), n = z * w + u, gx = e[n + 1] - e[n - 1], gy = e[n + w] - e[n - w], s = Math.min(v, F.d[n] - Math.hypot(x - p - u, y - p - z) * c + R * (.12 + .6 * ss(-.2, .6, gy / (Math.hypot(gx, gy) || 1)))); if (s > d[j]) d[j] = s; }
  }
  // measure the fused outline afresh, so no trace of the single discs is left
  const a = new Float32Array(W * H); for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, d[i] / c + .5)); let b = a; for (let i = 0; i < 6; i++) b = soft3(b, W, H);
  let s = signed(b, W, H); for (let i = 0; i < s.length; i++) s[i] *= c; for (let i = 0; i < 6; i++) s = soft3(s, W, H); let e2 = s; for (let i = 0; i < 24; i++) e2 = soft3(e2, W, H);
  return { d: s, e: e2, w: W, h: H, c, r: null };
}

/** Low-res field for the VFX planes: R distance, G distance up from shape, B distance down from shape. */
export function makeFxField(F, long) {
  const P = { l: .8, r: .8, t: 1.7, b: 1.3 }, W0 = F.w * F.c, H0 = F.h * F.c, TW = W0 + P.l + P.r, TH = H0 + P.t + P.b;
  const s = (long ? Math.min(1500, Math.max(420, TW * 90)) : 420) / Math.max(TW, TH), W = Math.round(TW * s), H = Math.round(TH * s), a = new Float32Array(W * H), c = 1 / s;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = (x * c - P.l) / F.c, gy = (y * c - P.t) / F.c, ix = Math.round(gx), iy = Math.round(gy);
    a[y * W + x] = ix < 0 || iy < 0 || ix >= F.w || iy >= F.h ? 0 : Math.min(1, Math.max(0, F.d[iy * F.w + ix] / c + .5));
  }
  const d = signed(a, W, H); let up = new Float32Array(W * H), dn = new Float32Array(W * H);
  for (let x = 0; x < W; x++) {
    let v = 9; for (let y = H - 1; y >= 0; y--) { v = a[y * W + x] > .5 ? 0 : v + c; up[y * W + x] = Math.min(v, 3); }
    v = 9; for (let y = 0; y < H; y++) { v = a[y * W + x] > .5 ? 0 : v + c; dn[y * W + x] = Math.min(v, 3); }
  }
  up = boxBlur(boxBlur(up, W, H, 2), W, H, 2); dn = boxBlur(boxBlur(dn, W, H, 1), W, H, 1);
  const px = new Uint16Array(W * H * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, j = ((H - 1 - y) * W + x) * 4; px[j] = hf(d[i] * c); px[j + 1] = hf(up[i]); px[j + 2] = hf(dn[i]); px[j + 3] = hf(1); }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { tex: t, w: TW, h: TH, cx: (P.r - P.l) / 2, cy: (P.t - P.b) / 2 };
}
