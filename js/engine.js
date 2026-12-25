// The live scene: layers -> meshes, lights, camera, animation, picking and offline frames.
import { screwMesh, webMesh, dripMesh } from './rig.js';
import { setPose, camAt, lampAt, outline } from './motion.js';
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { rasterize, makeField, buildMesh, makeFxField, wobble, rectField, buildEmboss, fbm2, ringField, buildChain, strokeOut, snowField, silhouette, holeField } from './shape.js';
import { Surface, buildWire, wirePaths, resolveWire, wireR } from './wire.js';
import { makeMaterial, syncMaterial } from './material.js';
import { initScans } from './scan.js';
import { buildPuff, puffing, fisheye } from './puff.js';
import { makeGems, syncGems, setting } from './gems.js';
import { strokeMat, decoMat, MAT, MATERIALS } from './presets.js';
import { warpOf, rowLayer, splitAt, plan, warpMesh, coreMesh, warpInst, runWarp } from './warp.js';
import { patches, metalLines, melt, beadMesh, shardMeshes, driftShards, repeatTurns, splitGlow, bodyTree } from './deco.js';
import { Env } from './env.js';
import { Post } from './post.js';
import { Flow } from './flow.js';
import { LayerFx, makeGrow, syncGrow, FX_KEYS } from './vfx.js';

const D = Math.PI / 180;
export const ASPECTS = { '1:1': 1, '4:5': .8, '9:16': 9 / 16, '3:4': .75, '16:9': 16 / 9, '3:2': 1.5, '2:1': 2 };
const halve = F => { const w = (F.w + 1) >> 1, h = (F.h + 1) >> 1, pk = a => { const b = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b[y * w + x] = a[y * 2 * F.w + x * 2]; return b; }; return { ...F, w, h, c: F.c * 2, d: pk(F.d), e: pk(F.e), r: null }; };
/** Everything about the shape except the wire, which can be bent without rebuilding the body. */
const bodyOf = g => Object.fromEntries(Object.entries(g).filter(([k]) => !k.startsWith('wire') && !k.startsWith('snow')));
const hasPanel = g => g.panel && !g.puff && g.inflate < .02;
const panelMesh = (F, g, box, flat) => buildMesh(F, { depth: Math.max(.01, box.max.z - box.min.z + 2 * g.panelUp - 2 * g.panelBevel), bevel: g.panelBevel, bevelH: g.panelBevel, profile: 'round', offset: -g.panelIn, flat });
export class Engine {
  /** Dressing is planned on a copy of the letters that is the same at every picture size, so nothing moves between the preview and an export. */
  plan(it, l, g, wp) {
    const key = JSON.stringify([JSON.parse(it.kMask).filter((_, i) => i !== 18), it.kField, it.kGeo]); if (it.low?.key === key) return it.low;
    const m = rasterize(wp ? rowLayer(l, wp, 560) : l, this.images, 560); if (!m) return null; const F = makeField(m, g.weight, g.smooth, g.rough, g.melt, g.meltSize, g.fray), G = buildMesh(F, hasPanel(g) ? { ...g, crease: 0 } : g); if (!G.index.count) return null;
    G.computeBoundingBox(); const box = G.boundingBox.clone(), S = wp ? plan(G, m.cuts || [], wp, splitAt(l, wp)) : null, flat = [G]; if (hasPanel(g)) { const p = panelMesh(F, g, box, false); if (p.index.count) flat.push(p); }
    if (g.fish) for (const q of flat) fisheye(q, g.fish, Math.max(F.w, F.h) * F.c / 2, 0); const mesh = L => bodyTree(L.map(geometry => ({ visible: true, geometry })));
    return it.low = { key, F, box, S, flat: () => mesh(flat), body: () => it.low.tree ||= mesh(S ? flat.map(q => warpMesh(q, S, 0)) : flat) };
  }
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.scene.add(this.root); this.cam = new THREE.PerspectiveCamera(28, 1, .1, 200);
    this.key = new THREE.DirectionalLight(); this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -.0006; this.key.shadow.normalBias = .012; this.rim = new THREE.DirectionalLight(); this.fill = new THREE.AmbientLight(); this.orb = new THREE.PointLight(); this.orb.visible = false; this.scene.add(this.orb);
    this.scene.add(this.key, this.key.target, this.rim, this.fill);
    this.catch = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial()); this.catch.receiveShadow = true; this.scene.add(this.catch);
    initScans(r, () => { if (this.st) this.sync(this.st, this.res); }); this.env = new Env(r, () => { if (this.st) this.sync(this.st, this.res); }); this.post = new Post(r); this.items = new Map(); this.images = {}; this.texs = {}; this.t = 0; this.pose = null; this.dirty = true; this.quality = 900; this.radius = 2;
    this.over = new THREE.Scene(); this.box = new THREE.Box3Helper(new THREE.Box3(), '#ff4f00'); this.box.visible = false; this.over.add(this.box);
    this.tc = new TransformControls(this.cam, canvas); this.over.add(this.tc.getHelper()); this.tc.setSize(.8); this.tc.enabled = false; this.tc.getHelper().visible = false;
  }
  image(id) { return this.images[id]; }
  tex(id, srgb = true) { if (!id || !this.images[id]) return null; const k = id + srgb; return this.texs[k] ||= (() => { const im = this.images[id], c = document.createElement('canvas'), s = Math.min(1, 2048 / Math.max(im.naturalWidth || 512, im.naturalHeight || 512)); c.width = Math.max(1, (im.naturalWidth || 512) * s); c.height = Math.max(1, (im.naturalHeight || 512) * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.asp = c.width / c.height; return t; })(); }

  /** The pumped-up body. Kept per shape, so a picture exported at any size has the very same wrinkles as the preview. */
  puff(it, g, res) {
    // entry 18 of the mask key is the resolution, which must not matter here
    const key = q => JSON.stringify([q, JSON.parse(it.kMask).filter((_, i) => i !== 18), it.kField, g.depth, g.puffP, g.puffW]), c = it.puffs ||= new Map(), keep = (k, G) => { c.set(k, G); if (c.size > 4) c.delete(c.keys().next().value); return G; }, k = key(0);
    let G = c.get(k); it.job = null; if (!G) { if (res >= 500) it.job = { run: puffing(it.field, g, false), done: v => { keep(k, v); it.kGeo = ''; } }; G = c.get(key(1)) || keep(key(1), buildPuff(it.field, g, true)); }
    const o = new THREE.BufferGeometry(); for (const n in G.attributes) o.setAttribute(n, G.attributes[n].clone()); if (G.index) o.setIndex(G.index.clone()); return G.index ? o : o.setIndex([]);
  }
  /** Pump unfinished bags a little further; ms = Infinity finishes them. */
  work(ms = 14) {
    let hit = false; const end = performance.now() + ms; for (const it of this.items.values()) while (it.job && performance.now() < end) { const r = it.job.run.next(); if (r.done) { it.job.done(r.value); it.job = null; hit = true; } } if (hit) this.sync(this.st, this.res);
  }
  settle() { if ([...this.items.values()].some(i => i.job)) this.work(Infinity); }
  /** Rebuild only what the changed keys require. */
  syncLayer(l, res) {
    let it = this.items.get(l.id); if (!it) { it = { group: new THREE.Group(), pivot: new THREE.Group(), meshes: [], fx: new LayerFx() }; it.group.add(it.pivot); it.group.add(it.fx.g); it.group.userData.id = l.id; this.root.add(it.group); this.items.set(l.id, it); }
    it.layer = l; const dc = l.geo.plate && l.geo.plateShape === 'emboss' ? null : l.deco, lit = dc?.glow.on && dc.glow.pick.length && l.type === 'text' && l.grow.kind !== 'gems' ? dc.glow.pick : null, tint = dc?.tint.on && dc.tint.pick.length && l.type === 'text' && l.grow.kind !== 'gems' ? dc.tint.pick : null, wp = warpOf(l), g = wp ? { ...l.geo, fish: 0, snow: 0, chain: false, wire: false, plateShape: l.geo.plateShape === 'rect' ? 'outline' : l.geo.plateShape } : l.geo, sk = l.stroke, so = strokeOut(sk), im = l.type === 'image' ? !!this.images[l.src] : 1, fontOK = l.type === 'text' ? document.fonts.check(`${l.weight} 40px "${l.font}"`, l.text || 'a') : 1;
    const kMask = JSON.stringify([l.type, l.text, l.font, l.weight, l.tracking, l.leading, l.stretch, l.repeat, l.align, l.shape, l.src, l.mask, l.threshold, g.round, g.arc, g.melt, g.spike, g.spikeCurve, res, im, fontOK, l.type === 'text' ? this.fontRev : 0, g.plate && g.plateShape === 'outline' ? g.plateOffset + g.plateWob : 0, Math.max(0, g.weight), g.plate && g.plateShape === 'emboss', so, wp && [wp.kind, wp.sep, wp.kind === 'ring' && wp.face], lit, tint]);
    if (it.kMask !== kMask) { it.kMask = kMask; it.mask = rasterize({ ...(wp ? rowLayer(l, wp, res) : l), lit, tint }, this.images, res); it.kField = ''; }
    if (!it.mask) return;
    const kField = JSON.stringify([g.weight, g.smooth, g.rough, g.melt, g.meltSize, g.fray]); if (it.kField !== kField) { it.kField = kField; it.field = makeField(it.mask, g.weight, g.smooth, g.rough, g.melt, g.meltSize, g.fray); it.kGeo = ''; it.fxField?.tex.dispose(); it.fxField = null; }
    const pv = l.grow.kind === 'gems' && !(g.plate && g.plateShape === 'emboss') ? l.grow : null, kGeo = JSON.stringify([bodyOf(g), pv && [pv.gem, pv.gemGap, pv.gemRim, pv.gemSide], sk.on && [sk.w, sk.gap, sk.pos, sk.depth, sk.z, sk.bevel, sk.profile], wp, lit, tint]); if (it.kGeo !== kGeo) {
      it.kGeo = kGeo; it.job = null; it.bodyTree = null; it.meshes.forEach(m => m.geometry.dispose());
      const add = (i, G) => { let m = it.meshes[i]; if (!m) { m = it.meshes[i] = new THREE.Mesh(G, makeMaterial()); m.castShadow = m.receiveShadow = true; it.pivot.add(m); } m.geometry = G; m.visible = true; return m; };
      const empty = G => { if (!G.index.count) { G.dispose(); return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1], 3)).setAttribute('aInfo', new THREE.Float32BufferAttribute([0, 0], 2)).setIndex([0, 0, 0]); } return G; };
      const F = it.field, stamped = g.plate && g.plateShape === 'emboss', bw = F.w * F.c / 2, bh = F.h * F.c / 2; const G = empty(stamped ? buildEmboss(F, g, Math.min(1500, res * 1.15 | 0)) : pv ? buildMesh(F, { ...g, inflate: 0, rough: 0, crease: 0, profile: 'round', bevel: .004, bevelH: .002, depth: Math.max(.02, g.depth - 2 * setting(pv).h), offset: pv.gemSide ? -setting(pv).h : 0, loops: true }) : g.puff ? this.puff(it, g, res) : buildMesh(F, g.panel && !wp && !g.fish && g.inflate < .02 && !g.rough ? { ...g, crease: 0, flat: true } : hasPanel(g) ? { ...g, crease: 0 } : g)); G.computeBoundingBox(); const fbox = G.boundingBox.clone(), gl = lit && it.mask.lit; let on = null; if (gl) { const P = G.attributes.position; on = new Uint8Array(P.count); for (let i = 0; i < P.count; i++) on[i] = gl(P.getX(i), P.getY(i)); } const S = it.warp = wp && G.attributes.position.count > 3 ? plan(G, it.mask.cuts || [], wp, splitAt(l, wp)) : null, bend = i => { const m = it.meshes[i]; if (!S || !m?.visible) return; const o = m.geometry, z = m.position.z; if (i) o.computeBoundingBox(); m.geometry = warpMesh(o, S, z); m.position.z = 0; if (i) o.dispose(); }; it.flatG = S ? G : null; if (wp) { it.fxField?.tex.dispose(); it.fxField = null; } add(0, G).material.userData.ao = stamped ? .92 : 0;
      if (stamped) { if (it.meshes[1]) it.meshes[1].visible = false; }
      else if (g.plate && g.plateShape === 'rect') { const o = g.plateOffset, P = empty(buildMesh(rectField(bw + o, bh + o, Math.min(bw, bh) * .22, g.rough, res * .8 | 0), { depth: g.plateDepth, bevel: g.plateFrame > 0 ? Math.max(.06, o * .8) : g.plateBevel, bevelH: g.plateFrame > 0 ? g.plateFrame : g.plateBevel, profile: g.plateFrame > 0 ? 'frame' : 'round', rough: g.rough })); P.computeBoundingBox(); add(1, P).position.set(0, 0, -(g.depth / 2 + g.plateDepth / 2) + g.plateZ); }
      else if (g.plate) { const P = empty(buildMesh(g.plateWob ? wobble(it.field, g.plateWob) : it.field, { depth: g.plateDepth, bevel: g.plateBevel, bevelH: g.plateBevel, profile: 'round', offset: g.plateOffset + so })); P.computeBoundingBox(); const m = add(1, P); m.position.set(0, 0, 0); m.position.z = -(g.depth / 2 + g.plateDepth / 2 + g.plateBevel) + g.plateZ; } else if (it.meshes[1]) it.meshes[1].visible = false;
      if (sk.on) { const f = stamped ? g.plateDepth / 2 : 0, S = empty(buildMesh(ringField(F, sk), { depth: sk.depth, bevel: Math.min(sk.bevel, sk.w * .48), bevelH: Math.min(sk.bevel, sk.w * .48), profile: sk.profile, back: g.back })); add(2, S).position.set(0, 0, sk.z + f); } else if (it.meshes[2]) it.meshes[2].visible = false;
      for (const i of [4, 5]) if (pv) { const { h, rim } = setting(pv), dp = h + .004, e = Math.min(rim * .4, dp * .4), R = empty(buildMesh(ringField(F, { pos: 'in', w: rim, gap: 0 }), { depth: dp - e, bevel: e, bevelH: e, profile: 'round' })); add(i, R).position.set(0, 0, (i === 4 ? 1 : -1) * (g.depth / 2 - dp / 2)); } else if (it.meshes[i]) it.meshes[i].visible = false;
      const pn = !stamped && !pv && hasPanel(g) ? empty(panelMesh(F, g, fbox, !wp && !g.fish)) : null; if (pn) add(14, pn).position.set(0, 0, 0); else if (it.meshes[14]) it.meshes[14].visible = false; it.flatP = pn;
      if (g.chain) add(3, buildChain(F, so + (g.plate && g.plateShape === 'outline' ? g.plateOffset : 0), g.chainSize, g.chainLen, g.chainKind)); else if (it.meshes[3]) it.meshes[3].visible = false;
      if (g.fish && !pv) for (const i of [0, 1, 2, 3, 14]) { const m = it.meshes[i]; if (m?.visible) fisheye(m.geometry, g.fish, Math.max(bw, bh), m.position.z); }
      for (const i of [0, 1, 2, 3, 4, 5, 14]) bend(i);
      it.patch = [F, fbox, S]; it.patchH = (fbox.max.y - fbox.min.y) / (S ? 1 : l.type === 'text' ? Math.max(1, l.text.split('\n').length * l.repeat) : 1);
      { const M = it.meshes[0], f = M.geometry.userData.flat; if (gl && f) { on = new Uint8Array(f.length / 3); for (let i = 0; i < on.length; i++) on[i] = gl(f[i * 3], f[i * 3 + 1]); } const Q = on && splitGlow(M.geometry, on); if (Q) add(10, Q); else if (it.meshes[10]) it.meshes[10].visible = false;
        const cut = (m, fn) => { const o = m.geometry, f = o.userData.flat || o.attributes.position.array, on = new Uint8Array(f.length / 3); for (let i = 0; i < on.length; i++) on[i] = fn(f[i * 3], f[i * 3 + 1]); return splitGlow(o, on); }, pm = pn && it.meshes[14]; if (gl && pm) cut(pm, gl)?.dispose(); // a lit letter shines whole
        const q = it.mask.tint && cut(pm || M, it.mask.tint); if (q) add(18, q); else if (it.meshes[18]) it.meshes[18].visible = false; }
      const CG = S && coreMesh(S); it.core = !!CG; if (CG) { it.meshes[1]?.geometry.dispose(); add(1, CG).position.set(0, 0, 0); }
      { const r = S?.run.spiral && S.run; it.meshes.forEach(m => { const u = m.material.userData.u; if (r) { u.uSpA.value.set(r.apex.x, r.apex.y, r.apex.z, Math.log(r.z)); u.uSpB.value.set(r.axis.x, r.axis.y, r.axis.z, r.d); } }); }
      it.kWire = ''; it.surf = null;
      it.kGrow = ''; const fix = !pv && !g.puff && !(wp?.kind === 'tunnel') && it.low?.key === JSON.stringify([JSON.parse(it.kMask).filter((_, i) => i !== 18), it.kField, kGeo]); if (!fix) it.kDeco = ''; // a new picture size alone leaves the dressing be
    }
    const dk = dc && !dc.hide ? dc : null;
    const kDeco = dk ? JSON.stringify([dk.seed, dk.metal, dk.beads, dk.shards, res >= 500, dk.screws, dk.web, dk.drip]) : 'off'; if (it.kDeco !== kDeco) {
      const was = it.kDeco ? JSON.parse(it.kDeco === 'off' ? '[]' : it.kDeco) : null, now = dk ? [dk.seed, dk.metal, dk.beads, dk.shards, res >= 500, dk.screws, dk.web, dk.drip] : [], same = (i, any) => was && JSON.stringify([was[0], was[i], any || was[4]]) === JSON.stringify([now[0], now[i], any || now[4]]); it.kDeco = kDeco;
      const set = (i, G, up = it.pivot) => { let m = it.meshes[i]; if (!G) { if (m) m.visible = false; return; } if (!m) { m = it.meshes[i] = new THREE.Mesh(G, makeMaterial()); m.castShadow = m.receiveShadow = true; up.add(m); } else if (m.geometry !== G) { m.geometry.dispose(); m.geometry = G; } m.visible = true; const r = it.warp?.run.spiral && it.warp.run, u = m.material.userData.u; if (r) { u.uSpA.value.set(r.apex.x, r.apex.y, r.apex.z, Math.log(r.z)); u.uSpB.value.set(r.axis.x, r.axis.y, r.axis.z, r.d); } };
      const low = dk && ['metal', 'beads', 'shards', 'screws', 'web', 'drip'].some(k => dk[k].on) && !pv && !g.puff && wp?.kind !== 'tunnel' ? this.plan(it, l, g, wp) : null, [F, fb, S] = low ? [low.F, low.box, low.S] : it.patch, on = k => dk?.[k].on, P = on('metal') || on('beads') || on('shards') || on('web') || on('screws') || on('drip') ? patches(F, fb, S, l.type === 'text' ? Math.max(1, l.text.split('\n').length * l.repeat) : 1) : null, mb = it.meshes[0].geometry, keep = G => { if (G && !G.userData.fitBox) G.userData.fitBox = G.boundingBox.clone().intersect((mb.userData.fitBox || mb.boundingBox).clone().expandByScalar(P.h * .16)); return G; }, turn = G => keep(G && S?.run.spiral ? repeatTurns(G, S) : G);
      const body = P && (on('web') || !S?.run.spiral && (on('metal') || on('beads'))) ? low ? low.body() : it.bodyTree ||= bodyTree([0, 10, 14, 18].map(i => it.meshes[i])) : null;
      if (!same(1)) set(8, on('metal') ? turn(melt(metalLines(P, dk), P.h, res >= 500 ? S?.run.spiral ? 2.4e5 : 4.5e6 : S?.run.spiral ? 1.2e5 : 7e5, S?.run.spiral ? null : body)) : null);
      if (!same(2)) set(9, on('beads') ? turn(beadMesh(P, dk, S?.run.spiral ? null : body)) : null);
      if (!same(5, 1)) { const t = on('screws') ? low ? low.flat() : bodyTree(S ? [it.flatG, it.flatP].filter(Boolean).map(geometry => ({ visible: true, geometry })) : [0, 10, 14, 18].map(i => it.meshes[i])) : null, G = t && screwMesh(F, t, P.h, dk.seed, dk.screws, hasPanel(g) ? g.panelIn + g.panelBevel : g.puff ? .02 : g.bevel * .9); set(15, G && S ? warpMesh(G, S, 0) : G || null); }
      if (!same(6, 1)) { const [a, b] = on('web') ? webMesh(P, dk, body) : []; set(16, a ? turn(a) : null); set(17, b ? turn(b) : null); }
      if (!same(7, 1)) { const G = on('drip') ? dripMesh(P, dk, hasPanel(g) || g.puff || pv ? {} : g, !S) : null; set(19, G && S?.run.spiral ? repeatTurns(G, S) : G); }
      if (!same(3)) { const B = it.meshes[0].geometry.userData.fitBox || it.meshes[0].geometry.boundingBox, q = on('shards') ? shardMeshes(B, P.h, dk) : null; it.shardC = q?.c; for (let i = 0; i < 3; i++) { const G = q?.list[i]; if (G) { G.userData.fitBox = B.clone().translate(q.c.clone().negate()); } set(11 + i, G || null, it.group); if (G) driftShards(it.meshes[11 + i], i, q.c, null); } }
    }
    const kSnow = this.snowable(g) && !(g.plate && g.plateShape === 'emboss') ? JSON.stringify([it.kGeo, g.snow, g.snowMess, g.snowAt, g.snowDens, g.snowSeed, g.snowPaint, l.mat.seed, !!it.job, this.snowFast]) : 'off'; if (it.kSnow !== kSnow) {
      it.kSnow = kSnow; let m = it.meshes[7];
      if (kSnow !== 'off') {
        const ks = it.kGeo + !!it.job; if (g.puff && it.silK !== ks) { it.sil = silhouette(it.meshes[0].geometry, it.field); it.silK = ks; } let F = g.puff ? it.sil : it.field; it.snowF = F; if (this.snowFast) F = halve(F); const u = (it.meshes[0].geometry.boundingBox.max.y - it.meshes[0].geometry.boundingBox.min.y) / (l.type === 'text' ? Math.max(1, l.text.split('\n').length * l.repeat) : 2), R = g.snow * .17 * u, B = it.meshes[0].geometry.boundingBox, zf = (B.max.z - B.min.z) / 2 * (g.puff || g.inflate > .3 ? .72 : 1), bh = zf * .55 + R * .35; it.snowU = u; it.snowR = R;
        const G = buildMesh(snowField(F, R, g, l.mat.seed), { depth: zf * .9, bevel: R * .9, bevelH: bh, profile: 'soft', rough: R * .1 }); if (!G.index.count) G.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1], 3)).setAttribute('aInfo', new THREE.Float32BufferAttribute([0, 0], 2)).setIndex([0, 0, 0]);
        if (g.fish && !g.puff) fisheye(G, g.fish, Math.max(F.w, F.h) * F.c / 2, 0); else if (g.fish) { const P = G.attributes.position, Q = Math.max(F.w, F.h) * F.c / 2; for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) - g.fish * .55 / Q * (P.getX(i) ** 2 + P.getY(i) ** 2)); } G.computeBoundingBox();
        if (!m) { m = it.meshes[7] = new THREE.Mesh(G, makeMaterial()); m.castShadow = m.receiveShadow = true; it.pivot.add(m); } else { m.geometry.dispose(); m.geometry = G; } m.position.z = (B.max.z + B.min.z) / 2; m.visible = true;
      } else if (m) m.visible = false;
    }
    const kWire = g.wire ? JSON.stringify(Object.entries(g).filter(([k]) => k.startsWith('wire'))) : 'off'; if (it.kWire !== kWire) {
      it.kWire = kWire; it.wi = null;
      if (g.wire) {
        const B = it.meshes[0].geometry.boundingBox.clone(); B.min.x -= so; B.max.x += so; B.min.y -= so; B.max.y += so; if (sk.on) { B.min.z = Math.min(B.min.z, sk.z - sk.depth / 2); B.max.z = Math.max(B.max.z, sk.z + sk.depth / 2); }
        it.wbox = B; const G = buildWire(B, g, g.wirePath && this.surface(it)); let m = it.meshes[6]; if (!m) { m = it.meshes[6] = new THREE.Mesh(G, makeMaterial()); m.castShadow = m.receiveShadow = true; it.pivot.add(m); } else { m.geometry.dispose(); m.geometry = G; } m.visible = true;
      } else if (it.meshes[6]) it.meshes[6].visible = false;
    }
    const gr = l.grow, kGrow = JSON.stringify([gr.kind, gr.real, gr.kind === 'fur' && gr.soft, gr.count, gr.flowers, gr.f1, gr.f2, gr.fsize, gr.drift, gr.top, gr.on, ['crystal', 'balls'].includes(gr.kind) ? [gr.g1, gr.g2, gr.len, gr.mess] : 0, gr.kind === 'grass' && gr.flowers ? gr.len : 0, gr.kind === 'fur' && gr.soft && gr.bare ? gr.bareW : -1, !!pv, l.mat.seed]);
    if (it.kGrow !== kGrow) { it.kGrow = kGrow; if (it.grow) { it.pivot.remove(it.grow); it.grow.children.forEach(c => { if (!c.isInstancedMesh) c.geometry.dispose(); else c.dispose(); c.material.dispose(); }); } const pl = gr.on === 'plate' && it.meshes[1]?.visible, src = it.meshes[pl ? 1 : 0], F = it.field; let keep = null;
      if (pv) { it.grow = makeGems(F, it.flatG || it.meshes[0].geometry, g, pv, it.meshes[3]?.visible ? it.meshes[3].geometry : null); if (it.warp) { const L = it.grow.children.map(m => warpInst(m, it.warp)); it.grow.clear(); it.grow.add(...L); } it.pivot.add(it.grow); } else {
      if (gr.top > 0) keep = (x, y, z, ny, r) => ny > gr.top - .35 && ny + (fbm2(x * 3 + 9, z * 3 + y) - .5) * .9 > gr.top;
      else if (pl && !it.core) keep = (X, Y, z, ny, r, x = X, y = Y) => { const ix = Math.round(x / F.c + (F.w - 1) / 2), iy = Math.round((F.h - 1) / 2 - y / F.c); return ix < 0 || iy < 0 || ix >= F.w || iy >= F.h || F.d[iy * F.w + ix] < -.012; };
      let grown = null; it.bare = false; if (gr.kind === 'fur' && gr.soft && gr.bare && !pl && !(g.plate && g.plateShape === 'emboss')) { // closed holes stay bare skin; the coat comes up shorter around them
        const to = g.puff || g.fish ? holeField(silhouette(it.flatG || src.geometry, F), F) : holeField(F); if (to) { const at = (x, y) => to(x, y) - gr.bareW - .008 + (fbm2(x * 9 + 5, y * 9) - .5) * Math.min(.03, gr.bareW), S = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }, k0 = keep; it.bare = true;
          keep = (x, y, z, ny, r, u = x, v = y) => (!k0 || k0(x, y, z, ny, r, u, v)) && r < S(-.012, .06, at(u, v)) ** 1.5; grown = (x, y) => .34 + .66 * S(-.01, .15, at(x, y));
          const P = src.geometry.userData.flat || src.geometry.attributes.position.array, A = new Float32Array(P.length / 3); for (let i = 0; i < A.length; i++) A[i] = 1 - S(.01, .075, at(P[i * 3], P[i * 3 + 1])); src.geometry.setAttribute('aBare', new THREE.BufferAttribute(A, 1)); } }
      it.grow = makeGrow(src.geometry, gr, l.mat.seed, keep, grown); it.grow.position.copy(src.position); it.pivot.add(it.grow); } }
    if (pv) syncGems(it.grow, gr, l.mat); else syncGrow(it.grow, gr);
    const own = l.mat.tex === 'self', tex = own ? this.tex(l.src) : this.tex(l.mat.tex);
    it.meshes.forEach((m, i) => { m.name = ['Khoi', 'De', 'Stroke', 'Day', 'Vien', 'VienSau', 'ThepGai', 'Tuyet', 'KimLoaiLong', 'HatGai', 'ChuSang', 'Manh1', 'Manh2', 'Manh3', 'TamOp', 'OcVit', 'ToNhen', 'Nhen', 'ChuMau', 'GiotCung'][i]; const p = i === 10 ? !dc ? MAT : { ...MAT, color: '#0a0a0a', metal: 0, rough: .5, env: .2, emit: dc.glow.power, emitMode: 0, emitNoise: 0, emitColor: dc.glow.color, emitColor2: dc.glow.color } : i === 14 ? { ...l.mat, side: 0, edge: 0, ...(l.mat.emitMode === 3 ? { emit: 0 } : {}) } : i === 19 ? dc ? decoMat(l, 'drip') : MAT : i === 18 ? { ...l.mat, ...(it.flatP ? { side: 0, edge: 0, ...(l.mat.emitMode === 3 ? { emit: 0 } : {}) } : {}), color: dc?.tint.color || l.mat.color, grad: 0 } : i > 14 ? dc ? decoMat(l, ['screws', 'web', 'spider'][i - 15]) : MAT : i >= 8 ? dc ? decoMat(l, i === 8 ? 'metal' : i === 9 ? 'beads' : 'shards') : MAT : i === 7 ? { ...MAT, ...MATERIALS.snow.mat } : i === 2 ? strokeMat(l) : i === 6 ? l.mat.wireOwn ? { ...MAT, ...(l.mat.wireRust > 0 ? { color: '#dcbfae', baseColor: l.mat.wireColor, scan: 'corrode', scanScale: 1.7, scanBump: 1.2, paintCover: .15 + l.mat.wireRust * .85, rough: l.mat.wireRough + .3 } : { color: l.mat.wireColor, rough: l.mat.wireRough }) } : { ...l.mat, emit: 0, glass: 0, edge: 0, side: 0, reflect: 0 } : i === 3 ? l.mat.chainOwn ? { ...MAT, color: l.mat.chainColor, rough: l.mat.chainRough } : { ...l.mat, emit: 0, glass: 0, edge: 0, side: 0, reflect: 0 } : gr.kind === 'fur' && gr.soft && i === (gr.on === 'plate' ? 1 : 0) ? { ...l.mat, color: '#' + new THREE.Color(gr.g2).lerp(new THREE.Color(gr.g3), .5).multiplyScalar(.42).getHexString(), bareColor: it.bare ? gr.skin : '' } : l.mat; m.userData.p = i === 1 && l.mat.plateColorOn ? { ...l.mat, color: l.mat.plateColor, grad: 0 } : p; syncMaterial(m.material, p, i > 10 && m.geometry.userData.fitBox || it.meshes[0].geometry.boundingBox, i > 7 && i !== 10 ? this.tex(p.tex) : i > 1 || (i && own) ? null : tex, i === 1, own && i < 8); });
    if (FX_KEYS.some(k => l.vfx[k].on)) { if (!it.fxField) it.fxField = makeFxField(it.field, !!it.warp); it.fx.sync(l.vfx, it.fxField, it.meshes[0].geometry, g.depth / 2 + .02, l.mat.seed, it.warp); it.fx.g.visible = true; } else it.fx.g.visible = false;
    // liquids, and the frost and beads that come with cold vapour
    const fl = l.vfx.flow, cd = l.vfx.cold, dew = cd.on && (cd.dew > 0 || cd.frost > 0), flow = (k, on, p) => { let f = it[k]; if (!on) { if (f) f.g.visible = false; return; } if (!f) { f = it[k] = new Flow(this.r); it.pivot.add(f.g); } f.g.visible = true; f.sync(p, it.meshes, JSON.stringify([JSON.parse(it.kMask).filter((_, i) => i !== 18), it.kField, it.kGeo]), l.type === 'text' ? Math.max(1, l.text.split('\n').length * l.repeat) : 2, l.mat.seed); };
    flow('flow', fl.on, fl); flow('dew', dew, { kind: 'dew', amount: cd.dew, size: 1, coat: 0, visc: 1, len: 1, speed: 0, color: '#eef6ff', frost: cd.frost });
    it.group.visible = l.visible; if (!this.tc.dragging) { it.group.position.fromArray(l.tf.p); it.group.rotation.set(l.tf.r[0] * D, l.tf.r[1] * D, l.tf.r[2] * D); it.group.scale.setScalar(l.tf.s); }
  }
  sync(st, res) {
    this.st = st; this.res = res; const ids = new Set(st.layers.map(l => l.id)); for (const [id, it] of this.items) if (!ids.has(id)) { this.root.remove(it.group); it.meshes.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); it.fx.dispose(); it.flow?.dispose(); it.dew?.dispose(); it.fxField?.tex.dispose(); this.items.delete(id); }
    for (const l of st.layers) this.syncLayer(l, res || this.quality);
    this.fit(); const L = st.light, dir = (az, el) => new THREE.Vector3(Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)), R = this.radius;
    this.scene.environment = this.env.update(L, this.tex(L.envImg, false)); this.scene.environmentIntensity = L.envInt; this.scene.environmentRotation.y = L.envRot * D;
    this.key.position.copy(dir(L.keyAz, L.keyEl)).multiplyScalar(R * 4).add(this.center); this.key.target.position.copy(this.center); this.key.color.set(L.keyColor); this.key.intensity = L.keyInt;
    const s = this.key.shadow, c = s.camera; c.left = c.bottom = -R * 1.7; c.right = c.top = R * 1.7; c.near = R; c.far = R * 9; c.updateProjectionMatrix(); s.radius = L.shadow === 'none' ? 2 : L.shadowSoft; s.blurSamples = 16;
    this.rim.position.copy(dir(L.rimAz, L.rimEl)).multiplyScalar(9); this.rim.color.set(L.rimColor); this.rim.intensity = L.rimInt; this.fill.color.set(L.fillColor); this.fill.intensity = L.fillInt;
    this.catch.visible = L.shadow !== 'none'; this.catch.material.opacity = L.shadowOp; if (L.shadow === 'floor') { this.catch.rotation.set(-Math.PI / 2, 0, 0); this.catch.position.set(0, this.bounds.min.y - L.shadowDist * .3, 0); } else { this.catch.rotation.set(0, 0, 0); this.catch.position.set(0, 0, this.bounds.min.z - L.shadowDist); }
    this.animated = st.layers.some(l => l.visible && (FX_KEYS.some(k => l.vfx[k].on) || (l.vfx.flow.on && l.vfx.flow.speed > 0))); this.dirty = true;
  }
  fit() {
    this.rimPath = null;
    const b = new THREE.Box3(); for (const it of this.items.values()) { if (!it.meshes.length || !it.layer.visible) continue; it.group.updateMatrixWorld(true); it.meshes.forEach(m => { if (m.visible) b.union((m.geometry.userData.fitBox || m.geometry.boundingBox).clone().applyMatrix4(new THREE.Matrix4().compose(it.group.position, it.group.quaternion, it.group.scale).multiply(m.matrix))); }); }
    if (b.isEmpty()) b.set(new THREE.Vector3(-1, -1, -.1), new THREE.Vector3(1, 1, .1)); this.bounds = b; const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), cm = this.st.cam; if (!cm.ref || (this.refit && !cm.hold)) cm.ref = [...c.toArray(), ...s.toArray()].map(v => +v.toFixed(4)); this.refit = false;
    this.center = new THREE.Vector3(...cm.ref.slice(0, 3)); this.size = new THREE.Vector3(...cm.ref.slice(3)); this.radius = Math.max(.6, this.size.length() / 2, s.length() / 2);
  }
  aspect() { return ASPECTS[this.st.aspect] || 1; }
  /** Camera for a frame of the given aspect, optionally extended around it. */
  setCam(view) {
    const c = camAt(this.st.anim, this.pose, this.st.cam) || this.st.cam, a = this.aspect(), cam = this.cam, half = Math.tan(c.fov * D / 2), s = this.size, need = Math.max(s.y / 2, s.x / 2 / a) * 1.32 / half + s.z / 2, d = need * c.dist;
    const p = new THREE.Vector3(Math.sin(c.az * D) * Math.cos(c.el * D), Math.sin(c.el * D), Math.cos(c.az * D) * Math.cos(c.el * D)), t = this.center.clone();
    cam.up.set(0, 1, 0); cam.position.copy(t).addScaledVector(p, d); cam.lookAt(t); cam.updateMatrix(); const X = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0), Y = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1); this.unit = d * half * 2;
    cam.position.addScaledVector(X, -c.x * this.unit).addScaledVector(Y, -c.y * this.unit); cam.rotateZ(c.roll * D); cam.fov = c.fov; cam.aspect = a; cam.near = Math.max(.05, d - this.radius * 6 - 3); cam.far = d + this.radius * 6 + 30;
    if (view) cam.setViewOffset(...view); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); this.dist = d;
  }
  frameRect(w, h) { const a = this.aspect(), m = 1; let fw = w * m, fh = fw / a; if (fh > h * m) { fh = h * m; fw = fh * a; } return [(w - fw) / 2, (h - fh) / 2, fw, fh]; }
  /** The moving lamp. The fixed lights step back while it is on, or its trail would not read. */
  lamp(pose) {
    const a = this.st.anim, L = this.st.light, o = this.orb, k = a.lit ? 1 - a.litDim : 1; this.key.intensity = L.keyInt * k; this.rim.intensity = L.rimInt * k; o.visible = !!a.lit; this.scene.environmentRotation.y = L.envRot * D; if (!a.lit) return;
    if (!this.rimPath) { const M = [...this.items.values()].filter(i => i.layer.visible).flatMap(i => [i.meshes[0], i.meshes[18], i.meshes[1]].filter(m => m?.visible && m.geometry.index?.count > 3)), b = new THREE.Box3(); this.root.position.set(0, 0, 0); this.root.quaternion.identity(); this.root.updateMatrixWorld(true); M.forEach(m => b.union(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld))); this.rimMid = M.length ? b.getCenter(new THREE.Vector3()) : this.center.clone(); this.rimPath = outline(M, this.rimMid); setPose(this.root, a, pose, this.center, this.radius); }
    o.intensity = lampAt(a, pose, this.size, this.radius, o.position, this.rimPath) * a.litPow * this.radius ** 2 * 3.8; this.scene.environmentRotation.y += Math.max(-1, Math.min(1, o.position.x / (this.size.x / 2 + 1e-3))) * a.litEnv * 1.3; o.position.add(this.rimMid); o.color.set(a.litColor);
  }
  tick(t, pose) {
    setPose(this.root, this.st.anim, pose, this.center, this.radius); this.lamp(pose);
    for (const it of this.items.values()) { for (let i = 0; i < 3; i++) if (it.meshes[11 + i]?.visible) driftShards(it.meshes[11 + i], i, it.shardC, pose); runWarp(it.pivot, it.warp, pose == null || this.st.anim.type !== 'run' ? 0 : pose * this.st.anim.laps * this.st.anim.dir); if (it.warp || it.fxTurn) { const a = it.fx.g, b = it.pivot; a.position.copy(b.position); a.quaternion.copy(b.quaternion); a.scale.copy(b.scale); it.fxTurn = !!it.warp; } it.fx.tick(t, this.H); if (it.flow?.g.visible) it.flow.tick(t); if (it.dew?.g.visible) it.dew.tick(t); if (it.grow?.userData.u) { const u = it.grow.userData.u; u.uT.value = t; if (u.uPx) u.uPx.value = 1.7 / (this.H * this.cam.projectionMatrix.elements[5]) / (it.layer.tf.s || 1); } it.meshes.forEach(m => m.material.userData.u.uTime.value = t); }
  }
  render(target, w, h, o = {}) {
    const f = o.full ? [0, 0, w, h] : this.frameRect(w, h); this.H = f[3]; this.setCam(o.full ? null : [f[2], f[3], -f[0], -f[1], w, h]); this.tick(this.t, this.pose);
    const im = this.st.bg.kind === 'image' ? this.tex(this.st.bg.img, false) : null; this.post.size(w, h);
    this.post.render(target, this.scene, this.cam, this.st, { frame: [f[0] / w, 1 - (f[1] + f[3]) / h, f[2] / w, f[3] / h], aspect: this.aspect(), near: this.touching() ? this.st.fx.near : 0, nearScale: o.full ? .75 : .5, reach: this.reach, focus: this.dist - this.st.fx.dofFocus - (this.size.z / 2) * .6, bgImg: im, bgAsp: im?.asp, seed: o.seed ?? (this.animated ? Math.floor(this.t * 12) % 61 : 0), alpha: o.alpha, straight: o.straight, flip: o.flip, mask: !o.full });
  }
  /** Is there anything resting on or running past the letters? */
  touching() { this.reach = 0; for (const it of this.items.values()) if (it.layer.visible && [3, 6, 8, 9, 14, 15, 16, 19].some(i => it.meshes[i]?.visible)) this.reach = Math.max(this.reach, (it.patchH || .8) * .3 * it.layer.tf.s); return this.reach > 0; }
  draw() {
    const r = this.r, c = r.domElement, w = c.width, h = c.height; if (w < 4 || h < 4) return; this.render(null, w, h);
    if (this.overlay) { r.setRenderTarget(null); r.clearDepth(); const it = this.items.get(this.sel); this.box.visible = !!it && !this.playing && this.tc.enabled; if (this.box.visible) { this.box.box.makeEmpty(); it.group.updateMatrixWorld(true); it.meshes.forEach((m, i) => m.visible && (i < 8 || i === 10) && this.box.box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld))); } r.render(this.over, this.cam); }
  }
  /** Offline frame as straight RGBA bytes, top row first. */
  frame(w, h, o = {}) {
    this.settle(); const vw = this.r.domElement.width; if (!this.rt || this.rt.width !== w || this.rt.height !== h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); }
    if (o.t != null) this.t = o.t; const pp = this.pose; if (o.pose !== undefined) this.pose = o.pose; this.render(this.rt, w, h, { full: true, alpha: o.alpha, straight: !o.premult, flip: true, seed: o.seed }); this.pose = pp;
    const px = new Uint8Array(w * h * 4); this.r.readRenderTargetPixels(this.rt, 0, 0, w, h, px); this.r.setRenderTarget(null); this.dirty = true; return px;
  }
  gizmo(id, mode) { this.sel = id; const it = this.items.get(id), on = !!it && mode && mode !== 'orbit' && mode !== 'pick' && mode !== 'wire' && mode !== 'snow'; if (on) { this.tc.attach(it.group); this.tc.setMode(mode); } else this.tc.detach(); this.tc.enabled = on; this.tc.getHelper().visible = on; this.overlay = true; this.dirty = true; }
  /** Screen rectangle of a layer in -1..1 canvas units: [left, bottom, right, top]. */
  screenBox(id) {
    const it = this.items.get(id); if (!it?.layer.visible || !it.meshes.length) return null; it.group.updateWorldMatrix(true, true); const v = new THREE.Vector3(), o = [9, 9, -9, -9];
    for (const [i, m] of it.meshes.entries()) { if (!m?.visible || (i > 7 && i !== 10)) continue; const P = m.geometry.attributes.position, q = Math.max(1, Math.floor(P.count / 1800)); for (let i = 0; i < P.count; i += q) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).project(this.cam); o[0] = Math.min(o[0], v.x); o[1] = Math.min(o[1], v.y); o[2] = Math.max(o[2], v.x); o[3] = Math.max(o[3], v.y); } }
    return o[2] > o[0] ? o : null;
  }
  /** Point under the cursor on the plane a layer slides along: its own depth, or facing the camera when seen from the side. */
  slide(nx, ny, p) { const rc = new THREE.Raycaster(), d = this.cam.getWorldDirection(new THREE.Vector3()), n = Math.abs(d.z) > .4 ? new THREE.Vector3(0, 0, 1) : d; rc.setFromCamera(new THREE.Vector2(nx, ny), this.cam); return rc.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(...p)), new THREE.Vector3()); }
  /** Cheap transform update while dragging. */
  place(l) { const g = this.items.get(l.id)?.group; if (!g) return; g.position.fromArray(l.tf.p); g.scale.setScalar(l.tf.s); this.dirty = true; }
  surface(it) { const pv = it.layer.grow.kind === 'gems' && it.meshes[4]?.visible; return it.surf ||= new Surface([0, 1, 2, 10, 14, 18].map(i => it.meshes[i]).filter(m => m?.visible), pv ? setting(it.layer.grow).h : 0); }
  snowable(g) { return g.snow > 0 && !(g.plate && g.plateShape === 'emboss') && (g.snowAt !== 'none' || !!g.snowPaint?.length); }
  /** Where a pointer meets the letter's front (or back) plane, in the layer's own space, and how far inside the ink that is. */
  brushAt(id, nx, ny) {
    const it = this.items.get(id), M = it?.meshes[0], F = it?.snowF || it?.field; if (!M || !F) return null; M.updateWorldMatrix(true, false); const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), this.cam);
    const q = rc.ray.clone().applyMatrix4(M.matrixWorld.clone().invert()), B = M.geometry.boundingBox, z = q.direction.z < 0 ? B.max.z : B.min.z; if (Math.abs(q.direction.z) < .06) return null; const t = (z - q.origin.z) / q.direction.z; if (t <= 0) return null;
    const x = q.origin.x + q.direction.x * t, y = q.origin.y + q.direction.y * t, gx = Math.round(x / F.c + (F.w - 1) / 2), gy = Math.round((F.h - 1) / 2 - y / F.c), cx = Math.min(F.w - 1, Math.max(0, gx)), cy = Math.min(F.h - 1, Math.max(0, gy));
    const lines = it.layer.type === 'text' ? Math.max(1, it.layer.text.split('\n').length * it.layer.repeat) : 2; return { x, y, z, in: F.d[cy * F.w + cx] - Math.hypot(gx - cx, gy - cy) * F.c, u: (B.max.y - B.min.y) / lines, ring: r => Array.from({ length: 40 }, (_, i) => { const v = new THREE.Vector3(x + r * Math.cos(i * Math.PI / 20), y + r * Math.sin(i * Math.PI / 20), z).applyMatrix4(M.matrixWorld).project(this.cam); return [v.x, v.y]; }) };
  }
  /** Control points and centre lines of a layer's wire, in the layer's own space. */
  wire(id) {
    const it = this.items.get(id), g = it?.layer.geo; if (!g?.wire || !it.wbox || !it.meshes[6]) return null; const r = wireR(g), S = this.surface(it).grow(r * 2.4);
    if (!it.wi) { const paths = wirePaths(it.wbox, g); it.wi = { paths, curves: g.wirePath ? it.meshes[6].geometry.userData.curves : paths.map(p => resolveWire(p, S, r)) }; }
    const m = it.meshes[6]; m.updateWorldMatrix(true, false); const inv = m.matrixWorld.clone().invert(); return { ...it.wi, S, box: it.wbox, M: m.matrixWorld, inv, eye: this.cam.position.clone().applyMatrix4(inv) };
  }
  /** Cursor ray in a layer's own space. */
  ray(nx, ny, inv) { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), this.cam); return rc.ray.applyMatrix4(inv); }
  onWire(id, nx, ny) { const m = this.items.get(id)?.meshes[6]; if (!m?.visible) return false; const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), this.cam); return rc.intersectObject(m, false).length > 0; }
  pick(nx, ny, only) { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), this.cam); let best = null; for (const [id, it] of this.items) { if (!it.layer.visible || (only && id !== only)) continue; const h = rc.intersectObjects(it.meshes.filter(m => m.visible), false)[0]; if (h && (!best || h.distance < best.d)) best = { id, d: h.distance }; } return best?.id; }
}
