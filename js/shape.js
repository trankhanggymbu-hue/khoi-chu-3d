// Turns text / SVG / image layers into a signed-distance field, then into a watertight 3D mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { planDrops, drawDrops } from './drop.js';
import { has as byHand, slots, quad, stacked, drawSlot, gapOf } from './glyph.js';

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
  cross: 'M50 1C57 1 62 6 62 13 62 21 53 27 51.2 43L51 45.5C54 44 62 41 68 39 72 33 78 32 82 34 90 37 91 49 84 54 77 58 70 55 67 50 62 50 56 49 51.2 49.5 51.5 58 53 64 62 70 55 74 52 84 50 99 48 84 45 74 38 70 47 64 48.5 58 48.8 49.5 44 49 38 50 33 50 30 55 23 58 16 54 9 49 10 37 18 34 22 32 28 33 32 39 38 41 46 44 49 45.5L48.8 43C47 27 38 21 38 13 38 6 43 1 50 1Z',
  thorn: 'M50 0C54 30 60 40 100 28 70 46 66 54 88 90 60 70 52 72 50 100 48 72 40 70 12 90 34 54 30 46 0 28 40 40 46 30 50 0Z',
};

const spacingOK = () => 'letterSpacing' in CanvasRenderingContext2D.prototype;

/** Draw a layer into an alpha mask. Returns mask pixels and the world mapping. */
/* `hand` tells the canvas where each letter stands; `off` how far the middle of the picture lies from the middle of the plain text. */
export function rasterize(layer, images, res) {
  const g = layer.geo, pad = 0.06 + Math.max(0, g.weight) + strokeOut(layer.stroke) + (g.plate && g.plateShape === 'outline' ? g.plateOffset + (g.plateWob || 0) : 0) + (g.spike || 0) * 2.7 + (g.claw || 0) * (.62 + (g.clawEnds || 0) * .75) + (g.drop > 0 ? .08 + (g.dropTail ?? .3) * .6 : 0) + (g.melt || 0) * 1.2 + (g.ooze || 0) * .24 + (g.tumble || 0) * .15 + (g.plate && g.plateShape === 'emboss' ? .16 : 0);
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let w, h, draw, drawLit, color = null, cuts = [], hand = null, off = [0, 0], plain = null;
  if (layer.type === 'text') {
    const F = 200, font = `${layer.weight || 400} ${F}px "${layer.font}", "Be Vietnam Pro", sans-serif`;
    const lines = Array(Math.max(1, layer.repeat || 1)).fill((layer.text || ' ').split('\n')).flat(), sp = (layer.tracking || 0) * F, lh = (layer.leading || 1) * F;
    cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px';
    let L = 1e9, R = -1e9, T = 1e9, B = -1e9;
    const xs = lines.map((s, i) => {
      const m = cx.measureText(s), adv = m.width - sp;
      const x = layer.align === 'left' ? 0 : layer.align === 'right' ? -adv : -adv / 2, z = (layer.stagger || 0) * F * (i % 2 ? .5 : -.5);
      if (s.trim()) {
        L = Math.min(L, x + z - m.actualBoundingBoxLeft); R = Math.max(R, x + z + m.actualBoundingBoxRight);
        T = Math.min(T, i * lh - m.actualBoundingBoxAscent); B = Math.max(B, i * lh + m.actualBoundingBoxDescent);
      }
      return x + z;
    });
    if (L > R) { L = 0; R = 10; T = 0; B = 10; }
    const sy = layer.stretch || 1;
    if (!layer.words && (layer.probe || byHand(layer))) { // letters set one by one: the box follows them, and says how far its middle went
      hand = slots(cx, layer, lines, xs, F, lh, font, sp); const c0 = [(L + R) / 2, (T + B) / 2], own = [(R - L) / F, (B - T) / F * sy], Q = hand.flatMap(r => quad(r, r.g, true)); if (Q.length) { L = Math.min(...Q.map(p => p[0])); R = Math.max(...Q.map(p => p[0])); T = Math.min(...Q.map(p => p[1])); B = Math.max(...Q.map(p => p[1])); }
      if (g.arc) { const x = Math.max(c0[0] - L, R - c0[0]), y = Math.max(c0[1] - T, B - c0[1]); plain = own; L = c0[0] - x; R = c0[0] + x; T = c0[1] - y; B = c0[1] + y; } off = [((L + R) / 2 - c0[0]) / F, ((T + B) / 2 - c0[1]) / F * sy];
    }
    w = (R - L) / F; h = (B - T) / F * sy;
    if (layer.words) for (let i = 1; i < layer.words.length; i++) { const a = layer.words.slice(0, i).join(' '); cuts.push(((cx.measureText(a).width + cx.measureText(a + ' ').width) / 2 + xs[0] - L) / F - w / 2); } // middle of every space
    draw = k => {
      cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px';
      cx.scale(k / F, k / F * sy); cx.translate(-L, -T); cx.fillStyle = '#000';
      lines.forEach((s, i) => cx.fillText(s, xs[i], i * lh));
    };
    // letters set down by hand: each a little turned, moved and bigger or smaller
    const put = (c, x, y, n, cut) => { const t = g.tumble; if (!t) return cx.fillText(c, x, y); const r = i => hsh(n * 7 + i, 13 + (g.tumbleSeed || 0) * 31) * 2 - 1, wd = cx.measureText(c).width - sp, s = 1 + r(1) * .13 * t; cx.save(); cx.translate(x + wd / 2 + r(2) * F * .02 * t, y - F * .36 + r(3) * F * .09 * t); cx.rotate((r(4) * .6 + (n % 2 ? .4 : -.4)) * .17 * t); cx.scale(s, s * (1 + r(5) * .08 * t));
      if (cut) { cx.globalCompositeOperation = 'destination-out'; cx.lineJoin = 'round'; cx.lineWidth = F * 2 * (Math.max(0, g.weight) * 2 + (g.knead || 0) * .05 + .015); cx.strokeText(c, -wd / 2, F * .36); cx.globalCompositeOperation = 'source-over'; } // a letter pressed against the one before it keeps its own outline
      cx.fillText(c, -wd / 2, F * .36); cx.restore(); };
    if (g.tumble) draw = k => { cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px'; cx.scale(k / F, k / F * sy); cx.translate(-L, -T); cx.fillStyle = '#000'; let n = 0; lines.forEach((s0, i) => { let q = ''; for (const c of s0.normalize('NFC')) { q += c; if (c.trim()) put(c, xs[i] + cx.measureText(q).width - cx.measureText(c).width, i * lh, n++, true); } }); };
    // the same drawing, letter by letter: only the chosen ones, or only the others
    drawLit = (k, on, LT, own) => { let n = 0, nn = -1; const all = (layer.text.normalize('NFC').match(/\S/gu) || []).length - (layer.seps?.length || 0), pick = new Set(LT); cx.font = font; if (spacingOK()) cx.letterSpacing = sp + 'px'; cx.scale(k / F, k / F * sy); cx.translate(-L, -T); cx.fillStyle = '#000';
      lines.forEach((s0, i) => { const s = s0.normalize('NFC'); let q = '', wd = 0; for (const c of s) { q += c; if (!c.trim()) { wd++; continue; } nn++; const sep = layer.seps?.includes(wd), hit = !sep && pick.has(n % Math.max(1, all)); if (own) { cx.fillStyle = `rgb(${n % Math.max(1, all) % 240 + 1},0,0)`; if (sep) continue; } if (!sep) n++; if (own || hit === on) put(c, xs[i] + cx.measureText(q).width - cx.measureText(c).width, i * lh, nn, own); } }); };
    if (hand) {
      const gap = gapOf(layer), S = stacked(hand), cutW = q => F * 2 * (Math.max(0, g.weight) * 2 + (g.knead || 0) * .05) + F * 2 * q, body = (r, q) => { cx.font = r.f; const t = g.tumble; if (t) { const u = i => hsh(r.n * 7 + i, 13 + (g.tumbleSeed || 0) * 31) * 2 - 1, s = 1 + u(1) * .13 * t; cx.translate(u(2) * F * .02 * t, u(3) * F * .09 * t); cx.rotate((u(4) * .6 + (r.n % 2 ? .4 : -.4)) * .17 * t); cx.scale(s, s * (1 + u(5) * .08 * t)); }
        if (q) { const f = cx.fillStyle; cx.globalCompositeOperation = 'destination-out'; cx.lineWidth = cutW(q); cx.strokeText(r.c, -r.wd / 2, F * .36); cx.globalCompositeOperation = 'source-over'; cx.fillStyle = f; } cx.fillText(r.c, -r.wd / 2, F * .36); };
      const set = k => { if (spacingOK()) cx.letterSpacing = sp + 'px'; cx.scale(k / F, k / F * sy); cx.translate(-L, -T); cx.fillStyle = '#000'; };
      draw = k => { set(k); for (const r of S) drawSlot(cx, r, gap, body); };
      drawLit = (k, on, LT, own) => { const pick = new Set(LT); set(k); for (const r of S) { if (own) cx.fillStyle = `rgb(${r.key % 240 + 1},0,0)`; if (own || pick.has(r.key) === on) drawSlot(cx, r, own ? gap : 0, body); } };
      const w1 = w, h1 = h, L1 = L, T1 = T; hand = { S: hand, at: (X, Y) => [(X - L1) / F - w1 / 2, (Y - T1) / F * sy - h1 / 2] };
    }
  } else if (layer.type === 'shape') {
    const p = new Path2D(SHAPES[layer.shape] || SHAPES.star); w = h = 1.4;
    draw = k => { cx.scale(k * 1.4 / 100, k * 1.4 / 100); cx.fill(p, layer.shape === 'ring' ? 'evenodd' : 'nonzero'); };
  } else {
    const im = images[layer.src]; if (!im) return null;
    const iw = im.naturalWidth || im.width || 300, ih = im.naturalHeight || im.height || 300, s = 1.8 / Math.max(iw, ih);
    w = iw * s; h = ih * s; draw = k => cx.drawImage(im, 0, 0, w * k, h * k);
  }
  // letters leaning over, and the line of text climbing
  const sl = g.slant || 0, up = layer.words ? 0 : g.rise || 0, lean = !!(sl || up);
  if (lean) { const d0 = draw, l0 = drawLit, w1 = w, h1 = h; w = w1 + Math.abs(sl) * h1; h = h1 + Math.abs(up) * w1; const tilt = f => (k, ...r) => { cx.transform(1, 0, 0, 1, w * k / 2, h * k / 2); cx.transform(1, -up, -sl, 1, 0, 0); cx.translate(-w1 * k / 2, -h1 * k / 2); f(k, ...r); }; draw = tilt(d0); if (l0) drawLit = tilt(l0); const lean2 = ([x, y]) => [x - sl * y, y - up * x]; if (hand) { const a0 = hand.at; hand.at = (X, Y) => lean2(a0(X, Y)); } off = lean2(off); if (plain) plain = [plain[0] + Math.abs(sl) * plain[1], plain[1] + Math.abs(up) * plain[0]]; }
  const W0 = w + pad * 2, H0 = h + pad * 2, bow = plain ? (plain[0] + pad * 2) / W0 : 1; // a bent line keeps its circle when a letter is pulled out of it
  const k = Math.min(res * 2 * (layer.kup || 1) / Math.max(W0, H0), layer.kmax || 1400);
  let W = Math.max(16, Math.ceil(W0 * k / 2) * 2), H = Math.max(16, Math.ceil(H0 * k / 2) * 2);
  if (g.arc && hand) { const M = bendMap(W, H, g.arc, bow), a0 = hand.at, p = bendMap((plain[0] + pad * 2) * k, (plain[1] + pad * 2) * k, g.arc).at(0, 0), q = M.at(0, 0); hand.at = (X, Y) => { const [x, y] = a0(X, Y), v = M.at(x * k, y * k); return [v[0] / k, v[1] / k]; }; off = [(p[0] - q[0]) / k, (p[1] - q[1]) / k]; }
  if (layer.probe) return hand;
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
  const mark = LT => { if (!drawLit || !LT?.length) return null; const get = on => { cx.clearRect(0, 0, W, H); cx.save(); cx.translate(pad * k, pad * k); drawLit(k, on, LT); cx.restore(); const q = cx.getImageData(0, 0, W, H).data; let o = new Float32Array(W * H), w2 = W, h2 = H; for (let i = 0; i < o.length; i++) o[i] = q[i * 4 + 3] / 255; if (g.arc) ({ a: o, W: w2, H: h2 } = bendArc(o, W, H, g.arc, bow)); return [boxBlur(boxBlur(o, w2, h2, Math.max(1, Math.round(k * .012))), w2, h2, Math.max(2, Math.round(k * .05))), w2, h2]; }, [A, w2, h2] = get(true), [B] = get(false);
    return (x, y) => { const u = Math.round(x * k + w2 / 2), v = Math.round(h2 / 2 - y * k); if (u < 0 || v < 0 || u >= w2 || v >= h2) return 0; const i = v * w2 + u; return A[i] > B[i] + 1e-5 ? 1 : 0; }; }, lit = mark(layer.lit), tint = mark(layer.tint);
  if (layer.dropPlan) return planDrops(a, W, H, k, g);
  if (g.drop > 0) a = drawDrops(a, W, H, k, g, rasterize({ ...layer, lit: null, tint: null, clawPlan: false, dropPlan: true, kmax: 150 }, images, 1500)); // planned at one fixed size
  if (g.spike > 0) growSpikes(a, W, H, k, g.spike, g.spikeCurve);
  if (g.claw > 0) { // where the needles grow is settled at one fixed size, so a preview and a large picture agree
    if (layer.clawPlan) return pullClaws(a, W, H, k, g, cuts); const plan = rasterize({ ...layer, lit: null, tint: null, clawPlan: true }, images, 620); a = pullClaws(a, W, H, k, g, cuts, plan); }
  if (g.arc) { ({ a, W, H } = bendArc(a, W, H, g.arc, bow)); }
  if (g.round > 0) a = roundMask(a, W, H, g.round * k);
  if (g.ooze > 0) { // short drips: where they hang is settled at one fixed size too
    if (layer.oozePlan) return oozeSpots(a, W, H, k, g); pullOoze(a, W, H, k, rasterize({ ...layer, lit: null, tint: null, oozePlan: true }, images, 620)); }
  return { a, W, H, k, cuts, lit, tint, hand, off, letter: drawLit && lazy(() => whoseMap(cv, cx, drawLit, W0, H0, pad, g.arc, bow)), own: g.claw > 0 }; // needles are drawn on letters that already have their weight
}

/** Where the letters of a layer stand, without drawing them. */
export const lettersAt = (l, res) => rasterize({ ...l, lit: null, tint: null, probe: true }, {}, res);
const lazy = f => { let v; return () => v ||= f(); };
/** Number of the letter nearest to a point, 0 for the first. Drawn small: only who is nearest matters. */
function whoseMap(cv, cx, draw, W0, H0, pad, arc, bow) {
  const k = 520 / Math.max(W0, H0); let W = cv.width = Math.ceil(W0 * k / 2) * 2, H = cv.height = Math.ceil(H0 * k / 2) * 2; cx.translate(pad * k, pad * k); draw(k, true, [], true);
  const q = cx.getImageData(0, 0, W, H).data; let id = new Float32Array(W * H), al = new Float32Array(W * H); for (let i = 0; i < id.length; i++) { al[i] = q[i * 4 + 3] / 255; id[i] = q[i * 4]; } if (arc) { const w = W, h = H; ({ a: id, W, H } = bendArc(id, w, h, arc, bow)); al = bendArc(al, w, h, arc, bow).a; }
  const o = new Int16Array(W * H).fill(-1), Q = new Int32Array(W * H); let n = 0; for (let i = 0; i < o.length; i++) if (al[i] > .995) { o[i] = Math.round(id[i]) - 1; Q[n++] = i; } if (!n) return () => 0;
  for (let j = 0; j < n; j++) { const i = Q[j], x = i % W; for (const [m, ok] of [[i - 1, x > 0], [i + 1, x < W - 1], [i - W, i >= W], [i + W, i < W * (H - 1)]]) if (ok && o[m] < 0) { o[m] = o[i]; Q[n++] = m; } }
  return (x, y) => o[Math.min(H - 1, Math.max(0, Math.round(H / 2 - y * k))) * W + Math.min(W - 1, Math.max(0, Math.round(x * k + W / 2)))];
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
/** Places along the lower edges where metal would gather and sag. Lowest points first, kept apart, with open air below. */
function oozeSpots(a, W, H, k, g) {
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < W && y < H && a[y * W + x] > .5; }, C = [], S = g.oozeSeed || 0, got = [];
  for (let x = 2; x < W - 2; x += 2) for (let y = 2; y < H - 2; y++) if (at(x, y) && !at(x, y + 1) && at(x, y - k * .05)) { let l = 0, r = 0; const m = k * .13; while (l < m && at(x - l, y - k * .012)) l++; while (r < m && at(x + r, y - k * .012)) r++; if (l + r < k * .05) continue; let flat = true; for (const s of [-1, 1]) { const u = s * k * .028; if (at(x + u, y + k * .035) || !at(x + u, y - k * .045)) { flat = false; break; } } if (!flat) continue; C.push([x, y, l / k, r / k, hsh((x / k * 11 | 0) + S * 17, (y / k * 5 | 0) + 3)]); }
  C.sort((p, q) => p[4] - q[4] || p[0] - q[0]);
  for (const [x, y, l, r, n] of C) {
    if (n > .2 + .5 * Math.min(1, g.ooze)) break; if (got.some(p => Math.hypot((p.x - x) / k, (p.y - y) / k * .6) < .24)) continue;
    const n2 = hsh((x / k * 23 | 0) + 5, (y / k * 23 | 0) + S), len = g.ooze * (.09 + .15 * n2 * n2); let free = 0; while (free < len + .07 && !at(x, y + 2 + free * k)) free += .01; { let q = 0; while (q < .34 && !at(x, y + 2 + q * k)) q += .02; if (q < .34) free = 0; } if (free < len + .06) continue;
    got.push({ x, y, l, r, len, tip: .013 + .012 * n2, lean: (n - .3) * .05 });
  }
  return got.map(p => ({ ...p, x: (p.x - W / 2) / k, y: (p.y - H / 2) / k }));
}
function pullOoze(a, W, H, k, spots) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true });
  for (const p of spots) {
    const x = p.x * k + W / 2, y = p.y * k + H / 2, L = p.len * k, t = p.tip * k, tx = x + p.lean * k, l = Math.max(t, p.l * k * .95), r = Math.max(t, p.r * k * .95), up = k * .035;
    c.beginPath(); c.moveTo(x - l, y - up); c.lineTo(x - l, y - k * .004); c.bezierCurveTo(x - l * .45, y + L * .06, tx - t * 1.5, y + L * .3, tx - t, y + L - t); c.arc(tx, y + L - t, t, Math.PI, 0, true); c.bezierCurveTo(tx + t * 1.5, y + L * .3, x + r * .45, y + L * .06, x + r, y - k * .004); c.lineTo(x + r, y - up); c.closePath(); c.fill();
  }
  const d = c.getImageData(0, 0, W, H).data; for (let i = 0; i < a.length; i++) a[i] = Math.max(a[i], d[i * 4 + 3] / 255);
}
/** Draw the letters out into long needles, the way soft metal pulls: each one starts as wide as the stroke it leaves, and the crooks between them fill with a skin. */
function pullClaws(a0, W, H, k, g, cuts, plan) {
  let a = roundMask(a0, W, H, k * .01); if (g.weight) { const f = signed(a, W, H); a = f.map(v => Math.min(1, Math.max(0, v + g.weight * k + .5))); a0 = a; } const sd = signed(a, W, H), r = Math.max(2, Math.round(k * .03)); let b = a0; for (let i = 0; i < 3; i++) b = boxBlur(b, W, H, r);
  const id = new Int32Array(W * H), L = [null], st = [];
  for (let i = 0; i < id.length; i++) { if (sd[i] <= 0 || id[i]) continue; const n = L.length, q = { x0: W, x1: 0, y0: H, y1: 0, c: [] }; L.push(q); id[i] = n; st.push(i); while (st.length) { const j = st.pop(), x = j % W, y = j / W | 0; if (x < q.x0) q.x0 = x; if (x > q.x1) q.x1 = x; if (y < q.y0) q.y0 = y; if (y > q.y1) q.y1 = y; if (sd[j] < 1.5 && b[j] < .47) q.c.push(j); for (const e of [j - 1, j + 1, j - W, j + W]) if (e >= 0 && e < id.length && sd[e] > 0 && !id[e]) { id[e] = n; st.push(e); } } }
  // open air is what the picture's corner can reach; the rest of the background is counters, which stay open and bare
  const air = new Uint8Array(W * H); air[0] = 1; st.push(0); while (st.length) { const j = st.pop(); for (const e of [j - 1, j + 1, j - W, j + W]) if (e >= 0 && e < air.length && !air[e] && sd[e] <= 0) { air[e] = 1; st.push(e); } }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true }), em = k, all = [], S = g.clawSeed || 0, at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 1 || y < 1 || x >= W - 1 || y >= H - 1 ? -1e3 : sd[y * W + x]; };
  const spikes = [], walls = cuts.map(c => c * k + W / 2), res = a.slice(), web = (g.clawWeb ?? .5) * em * .075;
  let inkL = W, inkR = 0; if (!plan && g.clawEnds) for (const q of L) if (q) { inkL = Math.min(inkL, q.x0); inkR = Math.max(inkR, q.x1); }
  L.forEach((q, qi) => {
    if (!q) return; const w = q.x1 - q.x0, h = q.y1 - q.y0; if (Math.max(w, h) < em * .1) return; const box = [q.x0, q.y0, q.x1, q.y1], mine = plan ? plan.filter(p => { const x = Math.round(p.x * k + W / 2), y = Math.round(p.y * k + H / 2); for (let t = 0; t < em * .03 + 3; t++) for (const [u, v] of [[t, 0], [-t, 0], [0, t], [0, -t]]) { const c = id[(y + v) * W + x + u]; if (c) return c === qi; } return false; }) : null, mx = (q.x0 + q.x1) / 2, my = (q.y0 + q.y1) / 2, small = Math.min(1, h / (em * .45)), want = Math.max(1, Math.round((g.clawNum ?? 6) * Math.max(1, Math.round(w / Math.max(1, h) * .8)) * Math.max(.35, small))), got = [];
    // sharp corners first, and those on the outside of the letter before those within
    const rank = plan ? [] : q.c.map(i => { const x = i % W, y = i / W | 0; return [b[i] - .13 * Math.hypot((x - mx) / Math.max(w, 1), (y - my) / Math.max(h, 1)) + .05 * hsh((x / em * 9 | 0) + S * 7, y / em * 9 | 0), x, y, i]; }).sort((u, v) => u[0] - v[0]);
    for (const [, x, y, i] of rank) {
      if (got.length >= want) break; if (got.some(p => Math.hypot(p[0] - x, p[1] - y) < em * .115)) continue; got.push([x, y]);
      let dx = -(b[i + r] - b[i - r]), dy = -(b[Math.min(b.length - 1, i + r * W)] - b[Math.max(0, i - r * W)]); let l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      { let q2 = i, t = 0; while (t < em * .03 && sd[q2] > 0) { t++; q2 = Math.round(y + dy * t) * W + Math.round(x + dx * t); } if (!air[q2]) { got.pop(); continue; } }
      const n1 = hsh(x / em * 40 | 0, (y / em * 40 | 0) + S * 13), n2 = hsh((y / em * 40 | 0) + 91, (x / em * 40 | 0) + S * 5), ox = (x - mx) / Math.max(w, 1), oy = (y - my) / Math.max(h, 1); dx += ox * .55; dy += oy * .55; l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      let base = 2, wd = Math.max(1.5, at(x, y)); for (let t = 1; t < em * .13; t++) { const v = at(x - dx * t, y - dy * t); if (v <= 0) break; if (v > wd) { wd = v; base = t; } } // where the stroke is widest behind the corner
      let len = g.claw * em * (.18 + .6 * n1 * n1 + .5 * Math.hypot(ox, oy)) * Math.max(.4, small), big = 1; if (g.clawEnds) { const u = (x - (inkL + inkR) / 2) / Math.max(1, (inkR - inkL) / 2), e = Math.min(1, Math.max(0, (Math.abs(u) - .55) / .4)), o = Math.max(0, dx * Math.sign(u) + .25) / 1.25; big = 1 + g.clawEnds * e * o; len = Math.min(em * 1.15, len * (big * 1.5 - .5)); } for (let t = em * .05; t < len; t += 2) if (at(x + dx * t, y + dy * t) > 0) { len = t * .8; break; }
      const turn = (g.clawBend ?? .5) * .34 * (n2 > .5 ? 1 : -1) * (.4 + n2 * .6), sx = x - dx * base, sy = y - dy * base, mid = (l, t) => { const u = t * (base + l), v = turn * l * t ** 2.4; return [sx + dx * u - dy * v, sy + dy * u + dx * v]; };
      for (let go = 0; go < 6; go++) { let hit = 0; for (let t = 1; t <= 24 && !hit; t++) { const u = base / (base + len) + (1 - base / (base + len)) * t / 22, [px, py] = mid(len, u), away = u * (base + len) - base; if (away < em * .05) continue; if (at(px, py) > -em * .012 || walls.some(c => (c - px) * (c - x) <= 0) || all.some(o => o.some(([ox, oy]) => Math.hypot(ox - px, oy - py) < em * .055))) hit = away; } if (!hit) break; len = Math.min(len * .9, hit * .75); } // a needle stops short of the letters and of the other needles
      if (len < em * .05) { got.pop(); continue; } all.push(Array.from({ length: 20 }, (_, t) => mid(len, base / (base + len) + (1 - base / (base + len)) * (t + 1) / 20)));
      spikes.push({ x: (sx - W / 2) / k, y: (sy - H / 2) / k, dx, dy, base: base / k, len: len / k, turn, wd: wd / k, big });
    }
    for (const p of mine || []) {
      const { dx, dy, turn } = p, sx = p.x * k + W / 2, sy = p.y * k + H / 2, base = p.base * k, len = p.len * k, wd = p.wd * k;
      const fat0 = Math.min(1, g.clawFat || 0), T = base + len, bend = turn * len, W0 = Math.min(wd * (.96 + fat0 * .5), em * (.1 + fat0 * .05) * Math.min(1.5, p.big || 1)), side = [[], []], N = 44;
      const fat = Math.min(1, g.clawFat || 0), pw = 1 + (Math.min(5, Math.max(1.7, 1 + 1.35 * T / Math.max(1, base + em * .1))) - 1) * (1 - fat * .75);
      for (let j = 0; j <= N; j++) { const t = j / N, u = t * T, v = bend * t ** 2.4, s = W0 * (.66 * (1 - t) ** pw + .34 * (1 - t) ** 1.15); if (s < (fat ? Math.max(.75, em * .0045) : .75)) break; /* thick needles end at one real width, so size does not change their length */ side[0].push([sx + dx * u - dy * (v + s), sy + dy * u + dx * (v + s)]); side[1].push([sx + dx * u - dy * (v - s), sy + dy * u + dx * (v - s)]); }
      for (const p of side[0].concat(side[1])) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      cx.beginPath(); side[0].concat(side[1].reverse()).forEach((p, j) => j ? cx.lineTo(...p) : cx.moveTo(...p)); cx.closePath(); cx.fill();
    }
    if (!plan) return;
    // fill the crooks of this letter alone, so that neighbours may touch but never run together
    const pd = Math.ceil(web) + 3, X = Math.max(0, Math.floor(box[0]) - pd), Y = Math.max(0, Math.floor(box[1]) - pd), bw = Math.min(W, Math.ceil(box[2]) + pd) - X, bh = Math.min(H, Math.ceil(box[3]) + pd) - Y, d = cx.getImageData(X, Y, bw, bh).data, m = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y + Y) * W + x + X; let own = id[i] === qi; if (!own && a[i] > 0) own = id[i - 1] === qi || id[i + 1] === qi || id[i - W] === qi || id[i + W] === qi; m[y * bw + x] = Math.max(own ? a[i] : 0, d[(y * bw + x) * 4 + 3] / 255); }
    if (web >= 1) { const out = signed(m, bw, bh), fat = new Float32Array(m.length); for (let i = 0; i < fat.length; i++) fat[i] = Math.min(1, Math.max(0, out[i] + web + .5)); const back = signed(fat, bw, bh); for (let i = 0; i < m.length; i++) { if (sd[((i / bw | 0) + Y) * W + i % bw + X] <= 0 && !air[((i / bw | 0) + Y) * W + i % bw + X]) continue; m[i] = Math.max(m[i], Math.min(1, Math.max(0, back[i] - web + .5))); } }
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y + Y) * W + x + X; res[i] = Math.max(res[i], m[y * bw + x]); }
    cx.clearRect(0, 0, W, H);
  });
  return plan ? res : spikes;
}
export const hsh = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
export const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hsh(i, j) * (1 - u) + hsh(i + 1, j) * u) * (1 - v) + (hsh(i, j + 1) * (1 - u) + hsh(i + 1, j + 1) * u) * v; };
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

/** Wrap the horizontal axis around a circle. arc = total angle / PI, for the share `bow` of the width. at: where a point goes, both measured from the middle, y down. */
function bendMap(W, H, arc, bow = 1) {
  const ang = arc * Math.PI * .95, R = W * bow / Math.abs(ang), s = Math.sign(ang);
  const half = Math.min(Math.abs(ang) / 2 / bow, Math.PI * .98), ro = R + H / 2, ri = Math.max(0, R - H / 2);
  const w2 = Math.ceil((half > Math.PI / 2 ? 2 * ro : 2 * ro * Math.sin(half)) / 2) * 2 + 8;
  const top = ro, bot = Math.min(ri * Math.cos(half), ro * Math.cos(half)), h2 = Math.ceil((top - bot) / 2) * 2 + 8;
  return { R, s, half, w2, h2, top, at: (x, y) => { const t = x / R, r = s > 0 ? R - y : R + y, Y = r * Math.cos(t); return [r * Math.sin(t), s > 0 ? top + 4 - Y - h2 / 2 : h2 / 2 - 1 - top - 4 + Y]; } };
}
function bendArc(a, W, H, arc, bow) {
  const { R, s, half, w2, h2, top } = bendMap(W, H, arc, bow);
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
/* ---------- stone pressed and chipped by hand ---------- */
/** Uneven lumps pushed against each other, each with its own tilt, so they meet in soft folds. Around 0, on every cell of the grid; places come from the world, so every picture size gets the same ones. */
function lumps(d, w, h, c, size) {
  const o = new Float32Array(w * h), rim = new Float32Array(w * h), X0 = (w - 1) / 2, Y0 = (h - 1) / 2;
  const oct = (f, sd, k0, k1) => { const T = new Map(); return (X, Y) => { const x = X * f + sd, y = Y * f + sd * 1.7, i = Math.floor(x), j = Math.floor(y), k = k0 + k1 * vn2(X * 3.1 + sd, Y * 3.1 + 5); let s = 1e-30, t = 0;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) { const id = a * 4099 + b; let q = T.get(id); if (!q) T.set(id, q = [a + .1 + .8 * hsh(a, b), b + .1 + .8 * hsh(a + 71, b + 13), hsh(a + 5, b + 97) - .5, (hsh(a + 31, b + 7) - .5) * 1.5, (hsh(a + 11, b + 53) - .5) * 1.5]); const u = x - q[0], v = y - q[1], e = Math.exp(-k * (u * u + v * v)); s += e; t += e * (q[2] * .5 + q[3] * u + q[4] * v); }
    return t / s + Math.log(s) / k * 1.15 + .14; }; }, A = oct(4.1 / size, 3, 8, 24), B = oct(10.5 / size, 40, 7, 7);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i] < -.12) continue; const X = (x - X0) * c, Y = (Y0 - y) * c, wx = (fbm2(X * 4 + 9, Y * 4) - .5) * .09, wy = (fbm2(X * 4, Y * 4 + 31) - .5) * .09; const a = A(X + wx, Y + wy); o[i] = a + .13 * B(X + wx, Y + wy); rim[i] = Math.max(-.3, Math.min(.35, a)) + (fbm2(X * 17 + 4, Y * 17) - .5) * .16 + (vn2(X * 75, Y * 75 + 8) - .5) * .05; }
  return [o, rim];
}
/** Soft clay after a pair of hands: slow swells, and thumb marks with the clay pushed up round them. First the face, then how far the outline wanders. */
function kneads(d, w, h, c, size) {
  const o = new Float32Array(w * h), rim = new Float32Array(w * h), X0 = (w - 1) / 2, Y0 = (h - 1) / 2, T = new Map(), f = 2.7 / size;
  const thumb = (a, b) => { const id = a * 4099 + b; let q = T.get(id); if (!q) { const an = hsh(a + 5, b + 97) * Math.PI, r = .3 + .2 * hsh(a + 31, b + 7); T.set(id, q = [a + .15 + .7 * hsh(a, b), b + .15 + .7 * hsh(a + 71, b + 13), Math.cos(an) / (r * (1.1 + .7 * hsh(a + 3, b + 41))), Math.sin(an) / (r * (1.1 + .7 * hsh(a + 3, b + 41))), Math.cos(an) / r, Math.sin(an) / r, hsh(a + 11, b + 53) > .72 ? 0 : .35 + .65 * hsh(a + 19, b + 61)]); } return q; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (d[i] < -.12) continue; const X = (x - X0) * c / size, Y = (Y0 - y) * c / size, wx = vn2(X * 3 + 9, Y * 3) * .16, wy = vn2(X * 3, Y * 3 + 31) * .16, u0 = (X + wx) * 2.7 + 40, v0 = (Y + wy) * 2.7 + 40, a0 = Math.floor(u0), b0 = Math.floor(v0); let s = 0;
    for (let b = b0 - 1; b <= b0 + 1; b++) for (let a = a0 - 1; a <= a0 + 1; a++) { const q = thumb(a, b); if (!q[6]) continue; const p = u0 - q[0], t = v0 - q[1], m = p * q[2] + t * q[3], n = -p * q[5] + t * q[4], r2 = m * m + n * n; if (r2 > 6) continue; const r = Math.sqrt(r2) - 1.35; s += q[6] * (.3 * Math.exp(-r * r * 7) - Math.exp(-r2 * 1.7)); }
    o[i] = s + (vn2(X * 2.3 + wy * 4 + 17, Y * 2.3 + wx * 4) - .5) * 1.5 + (vn2(X * 5.6 + 3, Y * 5.6 + 23) - .5) * .45; rim[i] = (vn2(X * 2.6 + 61, Y * 2.6 + 7) - .5) * 1.5 + (vn2(X * 6.5 + 29, Y * 6.5) - .5) * .6 + Math.max(-.4, s) * .35;
  }
  return [o, rim];
}
export function makeField(m, weight = 0, smooth = 0, rough = 0, melt = 0, meltSize = 1, fray = 0, carve = 0, carveSize = 1, knead = 0, kneadSize = 1) {
  if (m.own) weight = 0; const { W, H, k } = m, w = W >> 1, h = H >> 1, c = 2 / k;
  let d = exactDistance(soft3(m.a, W, H), W, H, w, h); for (let i = 0; i < d.length; i++) d[i] = d[i] / k + weight;
  if (melt) { const f = 2.2 / meltSize; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x * c * f, Y = y * c * f, wx = fbm2(X * .6 + 31, Y * .6), wy = fbm2(X * .6, Y * .6 + 57); d[y * w + x] += melt * 2.4 * (fbm2(X + wx * 1.6 + 11, Y + wy * 1.6 + 40) - .5); } }
  if (rough) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const n = fbm2(x * c * 7, y * c * 7); d[y * w + x] -= rough * (.9 * Math.max(0, n - .4) + .5 * Math.max(0, .1 - Math.abs(n - .5)) * 4 * .25); }
  if (fray) d = frayed(d, w, h, c, fray);
  let lump = null; if (carve) { let rim; [lump, rim] = lumps(d, w, h, c, carveSize); for (let i = 0; i < d.length; i++) d[i] += carve * .085 * Math.sqrt(carveSize) * rim[i]; }
  let hand = null; if (knead) { let rim; [hand, rim] = kneads(d, w, h, c, kneadSize); for (let i = 0; i < d.length; i++) d[i] += knead * .042 * Math.sqrt(kneadSize) * rim[i]; }
  d = soft3(d, w, h);
  let e = soft3(d, w, h); const n = 2 + Math.round(smooth * 24 * w / 900);
  for (let i = 0; i < n; i++) e = soft3(e, w, h);
  return { d, e, w, h, c, r: null, lump, hand };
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
  // two hollow faces that climb to a ridge down the middle: set wider than any stroke, so a wide stroke stands higher than a hairline
  chisel: t => .72 * t + .28 * t * t,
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
  const { d, e, w, h, c } = F, off = o.offset || 0, K = F.bite, q0 = K ? d.map((v, i) => Math.min(v, K[i] - off)) : d, prof = PROFILES[o.profile] || PROFILES.round;
  const bw = Math.max(1e-4, o.bevel), bh = o.bevel > 1e-4 ? o.bevelH : 0, inf = o.inflate || 0, r = inf ? balloon(F) : null;
  const pos = [], nor = [], info = [], idx = [], bnd = [];
  const node = new Int32Array(w * h).fill(-1), eh = new Int32Array(w * h).fill(-1), ev = new Int32Array(w * h).fill(-1);
  const X = x => (x - (w - 1) / 2) * c, Y = y => ((h - 1) / 2 - y) * c, z0 = o.depth / 2;
  const gx = (f, x, y) => (f[y * w + Math.min(w - 1, x + 1)] - f[y * w + Math.max(0, x - 1)]) / (2 * c);
  const gy = (f, x, y) => -(f[Math.min(h - 1, y + 1) * w + x] - f[Math.max(0, y - 1) * w + x]) / (2 * c);
  let U = null; if (inf) { U = new Float32Array(w * h); for (let i = 0; i < U.length; i++) U[i] = d[i] * r[i]; }
  const cr = o.crease > 0 ? creases(F, o.creaseSize || 1) : null;
  const lm = o.carve > 0 ? F.lump : null, lk = lm ? o.carve * .17 * Math.sqrt(o.carveSize || 1) : 0;
  const hm = o.knead > 0 ? F.hand : null, hk = hm ? o.knead * .062 * Math.sqrt(o.kneadSize || 1) : 0;
  const push = (x, y, dd, u, dx, dy, ux, uy, ci) => {
    const t = Math.min(1, Math.max(0, dd / bw)), a = Math.max(0, t - .004), b = Math.min(1, t + .004);
    const sl = Math.min(60, Math.max(-60, bh * (prof(b) - prof(a)) / ((b - a) * bw) * (t < 1 ? 1 : 0)));
    const su = inf ? Math.sqrt(Math.max(0, u)) : 0, iu = inf ? Math.min(60, inf / (2 * Math.max(su, 1e-3))) : 0;
    let z = z0 + bh * prof(t) + inf * su, nx = -(sl * dx + iu * ux), ny = -(sl * dy + iu * uy);
    if (lm && ci != null && dd > 0) { const f = Math.min(1, dd / .09), q = f * (2 - f), W = lm[ci], df = f < 1 ? (2 - 2 * f) / .09 * W : 0; z += lk * q * W; nx -= lk * (q * (lm[ci + 1] - lm[ci - 1]) / (2 * c) + df * dx); ny -= lk * (q * (lm[ci - w] - lm[ci + w]) / (2 * c) + df * dy); }
    if (hm && ci != null && dd > 0) { const f = Math.min(1, dd / .15), q = f * f * (3 - 2 * f), W = hm[ci], df = 6 * f * (1 - f) / .15 * W; z += hk * q * W; nx -= hk * (q * (hm[ci + 1] - hm[ci - 1]) / (2 * c) + df * dx); ny -= hk * (q * (hm[ci - w] - hm[ci + w]) / (2 * c) + df * dy); }
    if (cr && ci != null) { const k = o.crease, f = Math.min(1, dd / .035), F2 = f * (2 - f), W = cr[ci]; z += k * F2 * W; const df = f < 1 ? (2 - 2 * f) / .035 * W : 0; nx -= k * (F2 * (cr[ci + 1] - cr[ci - 1]) / (2 * c) + df * dx); ny -= k * (F2 * (cr[ci - w] - cr[ci + w]) / (2 * c) + df * dy); } if (o.rough) { const q = 4.5, m = o.rough * .55 * Math.min(1, dd / .06), n0 = fbm2(x * q + 80, y * q + 80), ep = .012; z += m * (n0 - .5) * 2; nx -= m * 2 * (fbm2((x + ep) * q + 80, y * q + 80) - n0) / ep; ny -= m * 2 * (fbm2(x * q + 80, (y + ep) * q + 80) - n0) / ep; } let ix = dd, iy = 0; if (o.emboss) { const q = o.emboss(x, y, dd, dx, dy), f = Math.min(1, dd / .03); z += q[0] * f; nx -= q[1] * f; ny -= q[2] * f; ix = q[3]; iy = q[4]; } const l = Math.hypot(nx, ny, 1);
    pos.push(x, y, z); nor.push(nx / l, ny / l, 1 / l); info.push(ix, iy); return pos.length / 3 - 1;
  };
  const vNode = (x, y) => { const i = y * w + x; if (node[i] >= 0) return node[i]; return node[i] = push(X(x), Y(y), d[i] + off, U ? U[i] : 0, gx(e, x, y), gy(e, x, y), U ? gx(U, x, y) : 0, U ? gy(U, x, y) : 0, i); };
  const edgeN = [], bit = new Set();
  const vEdge = (x, y, vert) => {
    const m = vert ? ev : eh, i = y * w + x; if (m[i] >= 0) return m[i];
    const x2 = vert ? x : x + 1, y2 = vert ? y + 1 : y, j = y2 * w + x2, da = q0[i] + off, db = q0[j] + off, t = da / (da - db), L = (f, g) => g(f, x, y) * (1 - t) + g(f, x2, y2) * t, V = f => f[i] * (1 - t) + f[j] * t, dk = K ? V(d) + off : 0;
    if (dk > c * .4) { const id = push(X(x + (x2 - x) * t), Y(y + (y2 - y) * t), dk, U ? V(U) : 0, L(e, gx), L(e, gy), U ? L(U, gx) : 0, U ? L(U, gy) : 0), a = L(K, gx), b = L(K, gy), l = Math.hypot(a, b) || 1; edgeN[id] = [-a / l, -b / l]; bit.add(id); return m[i] = id; } // a broken edge: the solid is as thick there as it was inside
    const dx = L(e, gx), dy = L(e, gy), id = push(X(x + (x2 - x) * t), Y(y + (y2 - y) * t), 0, 0, dx, dy, U ? L(U, gx) : 0, U ? L(U, gy) : 0);
    const l = Math.hypot(dx, dy) || 1; edgeN[id] = [-dx / l, -dy / l]; return m[i] = id;
  };
  const P = [], big = o.flat ? new Uint8Array(w * h) : null, Q = 8;
  if (big) for (let y = 0; y + Q < h; y += Q) for (let x = 0; x + Q < w; x += Q) { // the flat middle of a face needs no fine grid
    let ok = true; for (let j = 0; j <= Q && ok; j++) for (let i = 0; i <= Q; i++) if (d[(y + j) * w + x + i] + off < bw * 1.05 + c) { ok = false; break; } if (!ok) continue;
    for (let j = 0; j < Q; j++) big.fill(1, (y + j) * w + x, (y + j) * w + x + Q); const a = vNode(x, y), b = vNode(x + Q, y), q = vNode(x + Q, y + Q), s = vNode(x, y + Q); idx.push(a, s, q, a, q, b);
  }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    if (big && big[y * w + x]) continue; const i = y * w + x, A = q0[i] + off > 0, B = q0[i + 1] + off > 0, C = q0[i + w + 1] + off > 0, D = q0[i + w] + off > 0;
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
  const seam = o.make ? [] : null, wf = new Map(), wv = id => { let q = wf.get(id); if (q === undefined) { const n = edgeN[id]; q = pos.length / 3; pos.push(pos[id * 3], pos[id * 3 + 1], z0, pos[id * 3], pos[id * 3 + 1], -z0); nor.push(n[0], n[1], 0, n[0], n[1], 0); info.push(0, 1, 0, 2); wf.set(id, q); seam?.push(q, id); } return q; };
  if (o.depth > 1e-4) for (let i = 0; i < bnd.length; i += 2) { const a = wv(bnd[i]), b = wv(bnd[i + 1]); idx.push(a, b, b + 1, a, b + 1, a + 1); }
  if (cr) for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], b = sheetBend(o, x, y), e = .01, nz = nor[i + 2]; pos[i + 2] += b; nor[i] -= (sheetBend(o, x + e, y) - b) / e * nz; nor[i + 1] -= (sheetBend(o, x, y + e) - b) / e * nz; const l = Math.hypot(nor[i], nor[i + 1], nz) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  const G = new THREE.BufferGeometry(); if (seam) G.userData.make = { nf, ni, seam, rim: Uint8Array.from({ length: nf }, (_, i) => bit.has(i) ? 2 : edgeN[i] ? 1 : 0) };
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
