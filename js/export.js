// File writers: zip, WebM with alpha, MP4, MOV, OBJ, GLB.
import { footed } from './ferro.js';
import * as THREE from 'three';
import { bakeFur } from './fur.js';
import { muxMov } from './prores.js';
import { bakeColors } from './material.js';

const enc = new TextEncoder();
let T; const crc = b => { T ||= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; }); let c = -1; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
export async function zip(files) {
  const out = [], dir = []; let off = 0;
  for (const [name, data] of files) {
    const b = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : typeof data === 'string' ? enc.encode(data) : new Uint8Array(data), n = enc.encode(name), c = crc(b);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, c, true); h.setUint32(18, b.length, true); h.setUint32(22, b.length, true); h.setUint16(26, n.length, true);
    const d = new DataView(new ArrayBuffer(46)); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 33, true); d.setUint32(16, c, true); d.setUint32(20, b.length, true); d.setUint32(24, b.length, true); d.setUint16(28, n.length, true); d.setUint32(42, off, true);
    out.push(h.buffer, n, b); dir.push(d.buffer, n); off += 30 + n.length + b.length;
  }
  const ds = dir.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, ds, true); e.setUint32(16, off, true);
  return new Blob([...out, ...dir, e.buffer], { type: 'application/zip' });
}

/* ---- WebM with a VP9 alpha side stream ---- */
function vint(n) { if (n < 127) return [n | 128]; if (n < 16383) return [n >> 8 | 64, n & 255]; if (n < 2097151) return [n >> 16 | 32, n >> 8 & 255, n & 255]; return [n >> 24 & 15 | 16, n >> 16 & 255, n >> 8 & 255, n & 255]; }
const idb = id => { const a = []; while (id) { a.unshift(id & 255); id = Math.floor(id / 256); } return a; }, num = n => { const a = []; do { a.unshift(n & 255); n = Math.floor(n / 256); } while (n); return a; };
function el(id, ...parts) { const p = parts.map(x => x instanceof Uint8Array ? x : typeof x === 'string' ? enc.encode(x) : Uint8Array.from(x)), n = p.reduce((a, x) => a + x.length, 0), h = [...idb(id), ...vint(n)], o = new Uint8Array(h.length + n); o.set(h); let i = h.length; for (const x of p) { o.set(x, i); i += x.length; } return o; }
const f64 = v => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); return new Uint8Array(d.buffer); };
export function muxWebm(main, alpha, W, H, fps) {
  const ms = i => Math.round(i * 1000 / fps);
  const head = el(0x1A45DFA3, el(0x4286, [1]), el(0x42F7, [1]), el(0x42F2, [4]), el(0x42F3, [8]), el(0x4282, 'webm'), el(0x4287, [4]), el(0x4285, [2]));
  const info = el(0x1549A966, el(0x2AD7B1, num(1e6)), el(0x4D80, 'KhoiChu'), el(0x5741, 'KhoiChu'), el(0x4489, f64(ms(main.length))));
  const tracks = el(0x1654AE6B, el(0xAE, el(0xD7, [1]), el(0x73C5, [1]), el(0x83, [1]), el(0x9C, [0]), el(0x23E383, num(Math.round(1e9 / fps))), ...(alpha ? [el(0x55EE, [1])] : []), el(0x86, 'V_VP9'), el(0xE0, el(0xB0, num(W)), el(0xBA, num(H)), ...(alpha ? [el(0x53C0, [1])] : []))));
  const cl = []; let cur = null, base = 0;
  main.forEach((f, i) => {
    if (f.key || !cur) { if (cur) cl.push(el(0x1F43B675, ...cur)); base = ms(i); cur = [el(0xE7, num(base))]; }
    const t = ms(i) - base, hd = Uint8Array.from([0x81, t >> 8 & 255, t & 255, 0]), next = ms(i + 1) - ms(i);
    cur.push(el(0xA0, el(0xA1, hd, f.data), el(0x9B, num(next)), ...(alpha ? [el(0x75A1, el(0xA6, el(0xEE, [1]), el(0xA5, alpha[i].data)))] : []), ...(f.key ? [] : [el(0xFB, [(ms(i - 1) - ms(i)) & 255])])));
  }); cl.push(el(0x1F43B675, ...cur));
  return new Blob([head, el(0x18538067, info, tracks, ...cl)], { type: 'video/webm' });
}
function encoder(cfg) { const list = []; let err; const e = new VideoEncoder({ output: c => { const data = new Uint8Array(c.byteLength); c.copyTo(data); list.push({ key: c.type === 'key', data }); }, error: x => { err = x; } }); e.configure(cfg); return { e, list, check() { if (err) throw err; } }; }
export async function webmWriter(W, H, fps, alpha) {
  if (!('VideoEncoder' in self)) throw Error('Trình duyệt này chưa hỗ trợ mã hoá video. Hãy dùng Chrome hoặc Edge bản mới.');
  const cfg = br => ({ codec: 'vp09.00.41.08', width: W, height: H, bitrate: br, framerate: fps, latencyMode: 'quality' }), A = encoder(cfg(W * H * fps * .16)), B = alpha && encoder(cfg(W * H * fps * .06));
  return {
    async add(px, i) {
      const o = { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps), codedWidth: W, codedHeight: H }, key = { keyFrame: i % (fps * 2) === 0 };
      const f = new VideoFrame(px, { format: 'RGBX', ...o }); A.e.encode(f, key); f.close();
      if (B) { const y = new Uint8Array(W * H * 1.5).fill(128); for (let k = 0; k < W * H; k++) y[k] = px[k * 4 + 3]; const g = new VideoFrame(y, { format: 'I420', ...o }); B.e.encode(g, key); g.close(); }
      while (A.e.encodeQueueSize > 4 || B && B.e.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4)); A.check(); B && B.check();
    },
    async end() { await A.e.flush(); if (B) await B.e.flush(); A.check(); return muxWebm(A.list, B && B.list, W, H, fps); }
  };
}
export async function mp4Writer(W, H, fps) {
  if (!('VideoEncoder' in self)) throw Error('Trình duyệt này chưa hỗ trợ mã hoá video. Hãy dùng Chrome hoặc Edge bản mới.');
  let codec; for (const c of ['avc1.640034', 'avc1.640033', 'avc1.64002a', 'avc1.4d002a', 'avc1.42002a']) if ((await VideoEncoder.isConfigSupported({ codec: c, width: W, height: H, bitrate: 2e7, framerate: fps })).supported) { codec = c; break; }
  if (!codec) return null;
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer'), target = new ArrayBufferTarget(), mux = new Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: 'in-memory' });
  let err; const e = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: x => { err = x; } }); e.configure({ codec, width: W, height: H, bitrate: Math.min(6e7, W * H * fps * .22), framerate: fps });
  return { async add(px, i) { const f = new VideoFrame(px, { format: 'RGBX', codedWidth: W, codedHeight: H, timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); e.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close(); while (e.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4)); if (err) throw err; }, async end() { await e.flush(); if (err) throw err; mux.finalize(); return new Blob([target.buffer], { type: 'video/mp4' }); } };
}
export async function movWriter(W, H, fps) {
  const n = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)), frames = [], ws = [...Array(n)].map(() => new Worker(new URL('./prores.js', import.meta.url), { type: 'module' })), wait = ws.map(() => Promise.resolve());
  return { async add(px, i) { const k = i % n; await wait[k]; wait[k] = new Promise((ok, no) => { ws[k].onmessage = e => { frames[e.data.i] = e.data.r; ok(); }; ws[k].onerror = no; ws[k].postMessage({ px, W, H, i, q: 2 }, [px.buffer]); }); }, async end() { await Promise.all(wait); ws.forEach(w => w.terminate()); return muxMov(frames, W, H, fps); }, abort() { ws.forEach(w => w.terminate()); } };
}
export async function pngBlob(px, W, H) { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), W, H), 0, 0); return new Promise(r => c.toBlob(r, 'image/png')); }

/* ---- geometry ---- */
export function bakeBlades(mesh) { // unroll instanced grass on the CPU
  const g = mesh.geometry, u = {}; const iP = g.attributes.iP.array, iN = g.attributes.iN.array, iR = g.attributes.iR.array, base = g.attributes.position.array, bi = g.index.array, n = Math.min(g.instanceCount, 60000), bv = base.length / 3, pos = new Float32Array(n * bv * 3), nor = new Float32Array(n * bv * 3), col = new Float32Array(n * bv * 3), idx = new Uint32Array(n * bi.length), leaf = !!mesh.userData.leaf, uv = leaf && new Float32Array(n * bv * 2);
  const U = mesh.parent.userData.u, v3 = (...a) => new THREE.Vector3(...a), d = v3(), s = v3(), r = v3(), N = v3(), b = v3(), p = v3(), C = new THREE.Color();
  for (let i = 0; i < n; i++) { const q = i * 4; r.set(iR[q] * 2 - 1, iR[q + 1] * 2 - 1, iR[q + 3] * 2 - 1); N.fromArray(iN, i * 3); d.copy(N).addScaledVector(r, U.uMess.value); d.y += U.uUp.value; d.normalize(); s.crossVectors(d, v3(r.x + .01, r.y + .02, r.z + 1).normalize()).normalize(); b.set(r.x, r.y - .6, r.z).normalize(); const L = U.uLen.value * (.45 + .75 * iR[q + 2]);
    for (let k = 0; k < bv; k++) { const x = base[k * 3], y = base[k * 3 + 1], o = (i * bv + k) * 3; p.fromArray(iP, i * 3).addScaledVector(d, y * L).addScaledVector(s, x * U.uW.value * (1 - (leaf ? y * y * y * .95 : y * y * .92))).addScaledVector(b, y * y * L * U.uCurl.value * .6); p.toArray(pos, o); if (leaf) { uv[(i * bv + k) * 2] = (Math.floor((iR[q + 3] * 7.31) % 1 * 8) + .5 + x * .94) / 16; uv[(i * bv + k) * 2 + 1] = y * .97 + .01; } N.toArray(nor, o); C.copy(U.uG1.value).lerp(U.uG2.value, y).multiplyScalar((.35 + .65 * y) * (leaf ? .65 + .7 * iR[q + 2] : 1)); C.toArray(col, o); }
    for (let k = 0; k < bi.length; k++) idx[i * bi.length + k] = bi[k] + i * bv; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (uv) o.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); o.setIndex(new THREE.BufferAttribute(idx, 1)); return o;
}
export function bakeInst(m) {
  const g = m.userData.low || m.geometry, P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, I = g.index ? g.index.array : Uint32Array.from({ length: P.count }, (_, i) => i), n = m.count, bv = P.count, pos = new Float32Array(n * bv * 3), nor = new Float32Array(n * bv * 3), col = new Float32Array(n * bv * 3), idx = new Uint32Array(n * I.length), M = new THREE.Matrix4(), v = new THREE.Vector3(), K2 = new THREE.Vector3(), w = new THREE.Vector3(), C = new THREE.Color();
  for (let i = 0; i < n; i++) { m.getMatrixAt(i, M); m.getColorAt(i, C); { const e = M.elements, q = [0, 4, 8].map(j => 1 / Math.max(1e-12, e[j] ** 2 + e[j + 1] ** 2 + e[j + 2] ** 2)); K2.set(1, q[1] / q[0], q[2] / q[0]); } /* stretched pieces keep right-angled normals */ for (let k = 0; k < bv; k++) { const o = (i * bv + k) * 3; v.fromBufferAttribute(P, k); w.fromBufferAttribute(N, k); if (m.userData.bend) footed(m, i, v, w); v.applyMatrix4(M).toArray(pos, o); w.multiply(K2).transformDirection(M).toArray(nor, o); const s = K ? K.getX(k) : 1; col[o] = C.r * s; col[o + 1] = C.g * s; col[o + 2] = C.b * s; } for (let k = 0; k < I.length; k++) idx[i * I.length + k] = I[k] + i * bv; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (m.userData.leaf) { const s = g.attributes.uv.array, u = new Float32Array(n * bv * 2); for (let i = 0; i < n; i++) u.set(s, i * bv * 2); o.setAttribute('uv', new THREE.BufferAttribute(u, 2)); } o.setIndex(new THREE.BufferAttribute(idx, 1)); return o;
}
export function exportScene(items) {
  const root = new THREE.Group();
  for (const { layer, group, meshes, grow, chip, flows = [] } of items) {
    const g = new THREE.Group(); g.name = layer.name; g.position.copy(group.position); g.quaternion.copy(group.quaternion); g.scale.copy(group.scale);
    const std = p => { const m = new THREE.MeshPhysicalMaterial({ name: layer.name, color: '#fff', vertexColors: true, metalness: p.metal, roughness: p.rough, clearcoat: p.coat, clearcoatRoughness: p.coatRough, iridescence: p.irid }); if (p.glass > 0) { m.transmission = p.glass * .9; m.ior = p.ior; m.thickness = layer.geo.depth; } if (p.emit > 0 && [0, 8].includes(p.emitMode)) { m.emissive.set(p.emitColor); m.emissiveIntensity = p.emit; } return m; };
    meshes.forEach((m, i) => { if (m.userData.hollow) return; const G = m.geometry.clone(); G.boundingBox = m.geometry.boundingBox; const p = m.userData.p || layer.mat, q = p.emitMode === 8 ? { ...p, color: p.emitColor, color2: p.emitColor2 } : p.emitMode === 9 && p.emit > 0 ? { ...p, color: p.emitColor2 } : p; G.setAttribute('color', bakeColors(G, m.material.userData.torn ? { ...q, torn: m.material.userData.torn } : q)); G.deleteAttribute('aInfo'); G.deleteAttribute('aBare'); G.deleteAttribute('aTurn'); G.deleteAttribute('aKd'); const o = new THREE.Mesh(G, std(p)); o.name = m.name; o.position.copy(m.position); g.add(o); });
    grow?.children.forEach((m, i) => { if (m.isInstancedMesh && !m.count) return; const o = new THREE.Mesh(m.isInstancedMesh ? bakeInst(m) : m.userData.fur ? bakeFur(m) : bakeBlades(m), m.userData.kind === 'cloud' ? new THREE.MeshPhysicalMaterial({ name: 'MayHat', color: m.material.color, metalness: m.material.metalness, roughness: m.material.roughness, emissive: m.material.userData.u.uCbA.value, emissiveIntensity: .12 }) : m.userData.kind ? new THREE.MeshPhysicalMaterial({ name: m.userData.kind === 'gem' ? 'KimCuong' : 'Chau', color: m.material.color, vertexColors: true, metalness: m.userData.kind === 'gem' ? 0 : 1, roughness: m.userData.kind === 'gem' ? 0 : .1, ...(m.userData.kind === 'gem' ? { transmission: 1, ior: 2.33, thickness: .03 } : {}) }) : new THREE.MeshStandardMaterial({ name: 'Phu' + i, vertexColors: true, roughness: .6, side: THREE.DoubleSide })); o.name = 'Phu' + i; o.position.copy(grow.position); g.add(o); });
    for (const f of flows) { const G = f.bake(700), m = f.plain(), c = new Float32Array(G.attributes.position.count * 3); if (!G.attributes.color) { for (let i = 0; i < c.length; i += 3) (f.hollow ? m.attenuationColor : m.color).toArray(c, i); G.setAttribute('color', new THREE.BufferAttribute(c, 3)); } m.color.set('#ffffff'); m.vertexColors = true; const o = new THREE.Mesh(G, m); o.name = m.name; g.add(o); }
    if (chip) g.add(...chip.meshes());
    root.add(g);
  }
  root.traverse(o => o.geometry?.deleteAttribute('aLt')); root.updateMatrixWorld(true); return root;
}
export async function glb(root) { const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'); return new Blob([await new GLTFExporter().parseAsync(root, { binary: true })], { type: 'model/gltf-binary' }); }
export function obj(root, name) {
  const out = [`mtllib ${name}.mtl\n`], mtl = []; let base = 1, k = 0; const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  root.traverse(m => {
    if (!m.isMesh) return; const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, K = m.geometry.attributes.color, I = m.geometry.index.array, id = 'mat' + k++; nm.getNormalMatrix(m.matrixWorld); let a = [`o ${m.name}_${id}\nusemtl ${id}\n`]; const avg = [0, 0, 0];
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(K, i); avg[0] += c.r; avg[1] += c.g; avg[2] += c.b; c.convertLinearToSRGB(); a.push(`v ${v.x.toFixed(5)} ${v.y.toFixed(5)} ${v.z.toFixed(5)} ${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)}\n`); if (a.length > 5000) { out.push(a.join('')); a = []; } }
    for (let i = 0; i < N.count; i++) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); a.push(`vn ${v.x.toFixed(3)} ${v.y.toFixed(3)} ${v.z.toFixed(3)}\n`); if (a.length > 5000) { out.push(a.join('')); a = []; } }
    for (let i = 0; i < I.length; i += 3) { const x = I[i] + base, y = I[i + 1] + base, z = I[i + 2] + base; a.push(`f ${x}//${x} ${y}//${y} ${z}//${z}\n`); if (a.length > 5000) { out.push(a.join('')); a = []; } } out.push(a.join('')); base += P.count;
    const M = m.material, s = avg.map(x => (x / P.count).toFixed(4)).join(' '); mtl.push(`newmtl ${id}\nKd ${s}\nKs ${M.metalness > .5 ? s : '0.5 0.5 0.5'}\nNs ${((1 - M.roughness) ** 2 * 900).toFixed(0)}\nPm ${M.metalness}\nPr ${M.roughness}\nd ${M.transmission ? .35 : 1}\n`);
  }); return { obj: new Blob(out), mtl: mtl.join('\n') };
}
