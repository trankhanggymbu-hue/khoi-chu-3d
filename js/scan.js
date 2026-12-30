// Photo-scanned surfaces: colour, height, slope, roughness and cavity shading, packed into one texture array.
import * as THREE from 'three';
import { VS } from './env.js';

/** avg stands in for the scan while it loads, and in GLB / OBJ files. Sources: Poly Haven, ambientCG and OpenGameArt (blood), all CC0; hoar from a public domain photo on Wikimedia Commons. */
export const SCANS = {
  boulder: { name: 'Đá xám', avg: '#a6998a' },
  lichen: { name: 'Đá bám địa y', avg: '#6a6955' },
  moss: { name: 'Rêu mịn', avg: '#486417' },
  // metal: the last picture says where the surface is bare metal, instead of how dark its hollows are
  smudge: { name: 'Kim loại vân tay', avg: '#dcdcdc', metal: 1 },
  worn: { name: 'Thép cũ xước dọc', avg: '#cdcdcd', metal: 1 },
  brushed: { name: 'Thép xước phay', avg: '#dcdcdc', metal: 1 },
  powder: { name: 'Thép sơn tĩnh điện', avg: '#dcdcdc', metal: 1 },
  foil: { name: 'Giấy bạc nhăn', avg: '#dcdcdc', metal: 1 },
  crumple: { name: 'Lá nhôm loang', avg: '#dcdcdc', metal: 1 },
  rust: { name: 'Kim loại rỉ', avg: '#76574c', metal: 1 },
  // metal 2: painted metal. The height picture is swapped for the distance to the paint's edge, .5 right on it
  peel: { name: 'Sơn bong tróc', avg: '#cfcac8', metal: 2 },
  // metal 3: the same for rust on bare steel
  corrode: { name: 'Thép gỉ loang', avg: '#9d8272', metal: 3 },
  eroded: { name: 'Thép đúc ăn mòn', avg: '#dcdcdc', metal: 1 },
  // metal 4: see-through ice, the photo is what floats inside it. 5: snow, with glints
  ice: { name: 'Nước đá nứt', avg: '#ffffff', metal: 4 },
  hoar: { name: 'Hoa băng', avg: '#d5dbe2' },
  snow: { name: 'Tuyết', avg: '#f2f5f9', metal: 5 },
  chalk: { name: 'Đá trắng phấn', avg: '#e6e8e6' },
  chip: { name: 'Sơn trầy xước', avg: '#e0e0e0', metal: 2 },
  // metal 6: polished stone. The picture only says where the veins are; both colours are the user's. share: how much of the face they take, calm: veins fade out in places
  marble: { name: 'Cẩm thạch', avg: '#ffffff', metal: 6, share: .07, calm: 1 },
  // metal 7: metal eaten by a crust. Colour is the grain alone, height says where the crust comes first, the last picture where the metal still shines. Metal026 and Rust005, ambientCG
  gore: { name: 'Gỉ máu lấm tấm', avg: '#b4b4b4', metal: 7 },
  // metal 8: leathery steel. Red is its own light and dark, green and blue the slope of the pores, height and the last picture belong to the pores too. Metal046A and Sponge001, ambientCG
  slick: { name: 'Thép da rỗ', avg: '#8c8c8c', metal: 8 },
  // metal 9: modelling clay. Red is its light and dark, green and blue the slope of the seams where clay was pressed onto clay, the last picture how deep those seams are. Clay005 and Clay009, ambientCG
  clay: { name: 'Đất nặn vân tay', avg: '#ffffff', metal: 9 },
  jade: { name: 'Đá vân sợi', avg: '#ffffff', metal: 6, share: .45, calm: 0 },
};
// Layer 0 is the plant sheet; each scan in use then gets a pair of layers, so memory only grows with what is on screen.
/** Blood: ink splats, runs and wiped paint from real scans. Colour is the distance to the film's edge (.5 on it), the data sheet its slope, height, how much was laid down, and how deep the pool is. Loaded only when a stain is on. */
SCANS.blood = { name: '', avg: '#ffffff', hidden: true };
const slots = [];
/** Grass blades (left half, eight strips) and daisies (right half). uPl turns on once the sheet is loaded. */
export const plantU = { value: 0 };
export const PLANT_GLSL = `vec3 plantTex(vec2 u){return pow(max(TXA(u,0.).rgb,vec3(0.)),vec3(2.2));}
vec3 bladeCol(vec2 u,vec3 ramp){vec3 t=plantTex(u)/vec3(.085,.136,.03);float l=dot(t,vec3(.3,.6,.1));return ramp*mix(vec3(l),t,.55);}
vec3 petalCol(vec2 u,vec3 tint){vec3 t=plantTex(u);float hi=max(t.r,max(t.g,t.b)),lo=min(t.r,min(t.g,t.b)),w=1.-smoothstep(.35,.6,(hi-lo)/max(hi,.001));return t*mix(vec3(1.),tint*1.15,w);}`;
const PACK = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { a: { value: null }, b: { value: null }, k: { value: 0 } },
  // b is a sheet of grey pictures: slope x and y on top, then height, roughness and cavity below
  fragmentShader: `varying vec2 vUv;uniform sampler2D a,b;uniform float k;
float at(vec2 o,vec2 s){vec2 t=.75/vec2(textureSize(b,0));return texture2D(b,o+clamp(vUv*s,t,s-t)).r;}
void main(){vec2 q=vec2(.25,1./3.);if(k<.5)gl_FragColor=vec4(texture2D(a,vUv).rgb,at(vec2(0.),q));
else gl_FragColor=vec4(at(vec2(0.,1./3.),vec2(.5,2./3.)),at(vec2(.5,1./3.),vec2(.5,2./3.)),at(vec2(.25,0.),q),at(vec2(.5,0.),q));}` });
const none = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1); none.needsUpdate = true;
export const scanU = { value: none };
const ready = {}, jobs = {}, sheets = {}; let R = null, rt = null, done = () => {};
export function initScans(renderer, onload) { R = renderer; done = onload; }
const picture = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(Error('Không tải được texture ' + src)); im.src = src; });
async function fetchScan(id) {
  const plant = id === 'plant', [a, b] = await Promise.all([picture(`scan/${id}-color.jpg`), plant ? null : picture(`scan/${id}-data.jpg`)]), n = innerWidth < 700 ? 1024 : 2048;
  sheets[id] = [a, b || a]; if (!plant && !slots.includes(id)) slots.push(id);
  if (rt && rt.depth >= 1 + slots.length * 2) return draw([id]);
  const old = rt; { rt = new THREE.WebGLArrayRenderTarget(n, n, 1 + slots.length * 2, { depthBuffer: false }); const t = rt.texture; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); }
  draw(Object.keys(sheets)); old?.dispose();
}
function draw(ids) {
  const gl = R.getContext(), old = R.getRenderTarget();
  for (const id of ids) {
  const plant = id === 'plant', tx = sheets[id].map(im => { const t = new THREE.Texture(im); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }), i = plant ? 0 : 1 + slots.indexOf(id) * 2;
  PACK.uniforms.a.value = tx[0]; PACK.uniforms.b.value = tx[1];
  for (const k of plant ? [0] : [0, 1]) { PACK.uniforms.k.value = id === 'pcb' ? 0 : k; if (id === 'pcb') PACK.uniforms.a.value = tx[k]; R.setRenderTarget(rt, i + k); R.render(quad, cam); }
  tx.forEach(t => t.dispose()); ready[id] = true; if (plant) plantU.value = 1;
  }
  R.setRenderTarget(old); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, R.properties.get(rt.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); R.state.unbindTexture();
  scanU.value = rt.texture;
}
const cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), PACK); quad.frustumCulled = false;
/** Layer number + 1 once the scan is on the GPU, else 0 (and start loading it). */
export function useScan(id) {
  if (!id || !SCANS[id]) return 0; if (ready[id]) return slots.indexOf(id) + 1;
  load(id); return 0;
}
function load(id) {
  jobs[id] ||= fetchScan(id).then(() => done(), e => { console.warn(e); setTimeout(() => { delete jobs[id]; }, 4000); });
}
export const usePlants = () => { if (!ready.plant) load('plant'); };
/** Two sheets of circuit photographs. Answers the layer of the first, or 0 while they are on their way. */
export const usePcb = () => { if (ready.pcb) return 1 + slots.indexOf('pcb') * 2; load('pcb'); return 0; };
export const pcbSheets = () => sheets.pcb || null;
export const scansReady = () => Promise.all(Object.values(jobs));
