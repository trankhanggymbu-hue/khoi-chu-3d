// ProRes 4444 frame encoder (SMPTE RDD 36 layout), run inside a Worker. 10-bit YCbCr + 16-bit alpha.
const SCAN = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31, 32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const DC_CB = [0x04, 0x28, 0x28, 0x4D, 0x4D, 0x70], RUN_CB = [6, 6, 5, 5, 4, 0x29, 0x29, 0x29, 0x29, 0x28, 0x28, 0x28, 0x28, 0x28, 0x28, 0x4C], LEV_CB = [4, 0x0A, 5, 6, 4, 0x28, 0x28, 0x28, 0x28, 0x4C];
const AAN = [1, 1.387039845, 1.306562965, 1.175875602, 1, .785694958, .5411961, .275899379];
let out = new Uint8Array(1 << 24), op = 0, acc = 0, nb = 0;
function bits(n, v) { for (; n > 16; n -= 16) { bits(16, Math.floor(v / 2 ** (n - 16)) & 0xffff); } acc = (acc << n) | (v & ((1 << n) - 1)); nb += n; while (nb >= 8) { nb -= 8; out[op++] = (acc >> nb) & 255; } acc &= (1 << nb) - 1; }
function flush() { if (nb) { out[op++] = (acc << (8 - nb)) & 255; } nb = 0; acc = 0; }
function vlc(cb, v) {
  const sw = (cb & 3) + 1, rice = cb >> 5, ex = (cb >> 2) & 7, lim = sw << rice;
  if (v >= lim) { v -= lim - (1 << ex); const e = 31 - Math.clz32(v); const z = e - ex + sw; if (z) bits(z, 0); bits(e + 1, v); }
  else { const e = v >> rice; if (e) bits(e, 0); bits(1, 1); if (rice) bits(rice, v & ((1 << rice) - 1)); }
}
function fdct(b, o) {
  for (let pass = 0; pass < 2; pass++) {
    const s = pass ? 8 : 1, n = pass ? 1 : 8;
    for (let i = 0; i < 8; i++) {
      const p = o + i * n, a0 = b[p], a1 = b[p + s], a2 = b[p + 2 * s], a3 = b[p + 3 * s], a4 = b[p + 4 * s], a5 = b[p + 5 * s], a6 = b[p + 6 * s], a7 = b[p + 7 * s];
      const t0 = a0 + a7, t7 = a0 - a7, t1 = a1 + a6, t6 = a1 - a6, t2 = a2 + a5, t5 = a2 - a5, t3 = a3 + a4, t4 = a3 - a4;
      let x0 = t0 + t3, x3 = t0 - t3, x1 = t1 + t2, x2 = t1 - t2; b[p] = x0 + x1; b[p + 4 * s] = x0 - x1; const z1 = (x2 + x3) * .707106781; b[p + 2 * s] = x3 + z1; b[p + 6 * s] = x3 - z1;
      x0 = t4 + t5; x1 = t5 + t6; x2 = t6 + t7; const z5 = (x0 - x2) * .382683433, z2 = .5411961 * x0 + z5, z4 = 1.306562965 * x2 + z5, z3 = x1 * .707106781, z11 = t7 + z3, z13 = t7 - z3;
      b[p + 5 * s] = z13 + z2; b[p + 3 * s] = z13 - z2; b[p + s] = z11 + z4; b[p + 7 * s] = z11 - z4;
    }
  }
}
const DIV = new Float32Array(64); for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) DIV[v * 8 + u] = 1 / (8 * AAN[u] * AAN[v]);
function plane(co, n, q) {
  const iq = 1 / q, lv = new Int32Array(n * 64);
  for (let i = 0; i < n; i++) { fdct(co, i * 64); for (let k = 0; k < 64; k++) { const x = co[i * 64 + k] * DIV[k] * iq; lv[i * 64 + k] = k ? (x < 0 ? -Math.floor(-x + .42) : Math.floor(x + .42)) : Math.round(x); } }
  const code = v => v < 0 ? -v * 2 - 1 : v * 2; let prev = lv[0]; vlc(0xB8, code(prev)); let sign = 0, c = 5;
  for (let i = 1; i < n; i++) { const dc = lv[i * 64]; let d = dc - prev; const ns = d < 0 ? -1 : 0; d = (d ^ sign) - sign; c = code(d); vlc(plane.cb, c); plane.cb = DC_CB[Math.min(c, 5)]; sign = ns; prev = dc; }
  plane.cb = 0x70; let run = 0, rc = 4, lc = 5;
  for (let k = 1; k < 64; k++) { const s = SCAN[k]; for (let i = 0; i < n; i++) { const l = lv[i * 64 + s]; if (l) { const a = Math.abs(l); vlc(rc, run); vlc(lc, a - 1); bits(1, l < 0 ? 1 : 0); rc = RUN_CB[Math.min(run, 15)]; lc = LEV_CB[Math.min(a, 9)]; run = 0; } else run++; } }
  flush();
}
plane.cb = 0x70;
function alphaPlane(a, n) {
  let prev = 0xffff, run = 0; const diff = v => { let d = (v - prev) & 0xffff; if (d >= 65536 - 64) d -= 65536; if (d < -64 || d > 64 || !d) { bits(1, 1); bits(16, d & 0xffff); } else { bits(1, 0); bits(6, Math.abs(d) - 1); bits(1, d < 0 ? 1 : 0); } prev = v; };
  const rn = () => { if (run) { bits(1, 0); bits(run < 16 ? 4 : 15, run); } else bits(1, 1); };
  diff(a[0]); for (let i = 1; i < n; i++) { if (a[i] !== prev) { rn(); diff(a[i]); run = 0; } else run++; } rn(); flush();
}
export function encodeFrame(px, W, H, q0 = 2) {
  op = 0; const u16 = v => { out[op++] = v >> 8; out[op++] = v & 255; }, u32 = v => { u16(v >>> 16); u16(v & 65535); };
  if (out.length < W * H * 9) out = new Uint8Array(W * H * 9);
  u32(0); out.set([0x69, 0x63, 0x70, 0x66], op); op += 4;
  u16(20); u16(1); out.set([0x6b, 0x68, 0x6f, 0x69], op); op += 4; u16(W); u16(H); out[op++] = 0xC0; out[op++] = 0; out[op++] = 1; out[op++] = 1; out[op++] = 1; out[op++] = 2; out[op++] = 0; out[op++] = 0;
  const mw = (W + 15) >> 4, mh = (H + 15) >> 4, sl = []; for (let x = 0, s = 8; x < mw;) { while (mw - x < s) s >>= 1; sl.push([x, s]); x += s; }
  const ps = op; out[op++] = 64; u32(0); u16(sl.length * mh); out[op++] = 3 << 4; let tab = op; op += sl.length * mh * 2;
  const Y = new Float32Array(2048), U = new Float32Array(2048), V = new Float32Array(2048), A = new Uint16Array(2048);
  for (let my = 0; my < mh; my++) for (const [sx, n] of sl) {
    let empty = true; const st = op; let q = q0;
    for (; ;) {
      op = st;
      for (let y = 0; y < 16; y++) { const yy = Math.min(H - 1, my * 16 + y); for (let x = 0; x < n * 16; x++) { const i = (yy * W + Math.min(W - 1, sx * 16 + x)) * 4, r = px[i], g = px[i + 1], b = px[i + 2]; const l = .2126 * r + .7152 * g + .0722 * b, m = x >> 4, bx = (x >> 3) & 1, by = y >> 3, o = m * 256 + (y & 7) * 8 + (x & 7), yo = o + (by * 2 + bx) * 64, co = o + (bx * 2 + by) * 64; Y[yo] = l * 3.4353 + 64 - 512; U[co] = (b - l) / 1.8556 * 3.5137; V[co] = (r - l) / 1.5748 * 3.5137; A[y * n * 16 + x] = px[i + 3] * 257; } }
      out[op++] = 64; out[op++] = q; const hs = op; op += 6; const w = (k, a) => { const s = op - a; out[hs + k] = s >> 8; out[hs + k + 1] = s & 255; };
      let a = op; plane(Y, n * 4, q); w(0, a); a = op; plane(U, n * 4, q); w(2, a); a = op; plane(V, n * 4, q); w(4, a); alphaPlane(A, n * 256);
      if (op - st < 65000 || q > 100) break; q *= 2;
    }
    const s = op - st; out[tab++] = s >> 8; out[tab++] = s & 255;
  }
  const end = op; op = ps + 1; u32(end - ps); op = 0; u32(end); return out.slice(0, end);
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => { const { px, W, H, i, q } = e.data, r = encodeFrame(px, W, H, q); self.postMessage({ i, r }, [r.buffer]); };

/** QuickTime container for a list of ProRes frames. */
export function muxMov(frames, W, H, fps) {
  const S = s => [...s].map(c => c.charCodeAt(0)), u32 = v => [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255], u16 = v => [v >> 8 & 255, v & 255], z = n => Array(n).fill(0);
  const box = (t, ...c) => { const b = c.flat(); return [...u32(b.length + 8), ...S(t), ...b]; };
  const ts = fps * 1000, dur = frames.length * 1000, mat = [...u32(65536), ...z(12), ...u32(65536), ...z(12), ...u32(0x40000000)], total = frames.reduce((a, f) => a + f.length, 0);
  const ftyp = box('ftyp', S('qt  '), u32(0x20050300), S('qt  ')), hd = [...u32(total + 8), ...S('mdat')]; let off = ftyp.length + 8; const sizes = [], offs = []; for (const f of frames) { sizes.push(...u32(f.length)); offs.push(...u32(off)); off += f.length; }
  const name = [16, ...S('Apple ProRes 4444').slice(0, 16), ...z(15)];
  const stsd = box('stsd', z(4), u32(1), box('ap4h', z(6), u16(1), z(4), S('appl'), z(4), u32(1023), u16(W), u16(H), u32(72 * 65536), u32(72 * 65536), z(4), u16(1), name, u16(32), u16(65535), box('fiel', [1, 0]), box('colr', S('nclc'), u16(1), u16(1), u16(1)), box('pasp', u32(1), u32(1))));
  const stbl = box('stbl', stsd, box('stts', z(4), u32(1), u32(frames.length), u32(1000)), box('stsc', z(4), u32(1), u32(1), u32(1), u32(1)), box('stsz', z(8), u32(frames.length), sizes), box('stco', z(4), u32(frames.length), offs));
  const h = (a, b) => box('hdlr', z(4), S(a), S(b), S('appl'), z(8), [0]);
  const moov = box('moov', box('mvhd', z(12), u32(ts), u32(dur), u32(65536), u16(256), z(10), mat, z(24), u32(2)), box('trak', box('tkhd', [0, 0, 0, 15], z(8), u32(1), z(4), u32(dur), z(12), u16(0), z(2), mat, u32(W * 65536), u32(H * 65536)), box('mdia', box('mdhd', z(12), u32(ts), u32(dur), z(4)), h('mhlr', 'vide'), box('minf', box('vmhd', [0, 0, 0, 1], u16(64), z(6)), h('dhlr', 'url '), box('dinf', box('dref', z(4), u32(1), box('url ', [0, 0, 0, 1]))), stbl))));
  return new Blob([new Uint8Array(ftyp), new Uint8Array(hd), ...frames, new Uint8Array(moov)], { type: 'video/quicktime' });
}
