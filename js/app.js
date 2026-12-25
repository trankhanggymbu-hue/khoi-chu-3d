// Interface: panels, history, saved presets, input handling and exports.
import { camAt, closed } from './motion.js';
import { SCANS } from './scan.js';
import { Engine, ASPECTS } from './engine.js';
import { LIQUIDS } from './flow.js';
import { SHAPES } from './shape.js';
import { ENVS } from './env.js';
import * as P from './presets.js';
import { glyphs } from './deco.js';
import { WARPS, WARP_POSE, warpOf } from './warp.js';
import * as X from './export.js';
import { Real } from './real.js';
import { Bend } from './bend.js';
import * as FL from './fonts.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const h = (tag, at = {}, ...kids) => { const e = document.createElement(tag); for (const k in at) k.startsWith('on') ? e.addEventListener(k.slice(2), at[k]) : k in e && k !== 'list' && typeof at[k] !== 'string' ? e[k] = at[k] : e.setAttribute(k, at[k]); e.append(...kids.filter(x => x != null)); return e; };
let toastT; const toast = (m, ms = 3200) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };
const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };

/* ---------- state ---------- */
let framed = true; // selection frame shown on the canvas
let st, sel, mode = 'pick', playing = false, files = {}, tab = 'look';
const eng = new Engine($('#cv')); const real = new Real(eng); window.khoi = { real, busy: v => { busy = v; eng.dirty = true; },  get st() { return st; }, eng, X, P, load, commit: () => commit(), refresh: () => { apply(true); panels(); } };
const cur = () => st.layers.find(l => l.id === sel) || st.layers[0];
let past = [], future = [], last = '';
const DRAFT = 440, FULL = 960; let res = FULL, fullT;
function apply(geo, live) {
  if (geo && live) { res = DRAFT; clearTimeout(fullT); fullT = setTimeout(() => { res = FULL; eng.sync(st, res); }, 260); } else if (geo) { clearTimeout(fullT); res = FULL; }
  eng.sync(st, res); eng.sel = sel;
}
const bare = s => s.replace(/,"ref":\[[^\]]*\]/, ''); // the auto-framing box is not a user edit
function commit() { const s = JSON.stringify(st); if (s === last) return; if (last && bare(s) === bare(last)) { last = s; return; } past.push(last); if (past.length > 120) past.shift(); future = []; last = s; hist(); saveDraft(); }
function hist() { $('#undo').disabled = !past.length; $('#redo').disabled = !future.length; }
function step(a, b) { if (!a.length) return; b.push(last); last = a.pop(); st = JSON.parse(last); if (!st.layers.some(l => l.id === sel)) sel = st.layers[0]?.id; hist(); after(); saveDraft(); }
const undo = () => { commit(); step(past, future); }, redo = () => { commit(); step(future, past); };
/* Reset compares against a fresh copy of the chosen look, so the text and layers survive. */
function fresh() { const r = P.clone(st); r.layers.forEach(l => l.stroke.user = false); P.applyLook(r, P.LOOKS[st.look] ? st.look : st.look === 'gold' ? 'pgold' : 'chrome', true); return r; }
/* Restart: back to the scene a first-time visitor sees. Saved presets stay, and Undo still brings the old design back. */
async function resetAll() {
  commit(); if (playing) setPlay(false); sel = null; mode = 'pick'; withFont = withShape = true; fontsOpen = false; delete open.look; delete open.mat; tab = lt = 'look'; rt = 'shape'; aim = ''; eng.t = 0; eng.refit = true;
  await load(P.newScene()); $('#left').scrollTop = $('#right').scrollTop = 0; toast('Đã làm mới từ đầu. Bấm Hoàn tác nếu muốn lấy lại thiết kế cũ.', 5000);
}
const RESET = {
  shape: ['khối', (l, r) => { if (l.warp.kind) eng.refit = true; l.warp = P.clone(P.LOOKS[st.look]?.warp ? r.warp : P.WARP); l.deco = P.clone(P.LOOKS[st.look]?.deco ? r.deco : P.DECO); l.geo = r.geo; l.tf.r = [0, 0, 0]; l.tf.s = 1; for (const k of ['tracking', 'leading', 'stretch', 'repeat']) l[k] = r[k]; }], stroke: ['stroke', (l, r) => { l.stroke = r.stroke; }],
  mat: ['chất liệu', (l, r) => { const D = aimed(l); if (D) { const o = P.LOOKS[st.look]?.deco ? r.deco : P.DECO; if (D === 'all') Object.assign(l.deco, { own: false, preset: '', mat: P.clone(o.mat), mats: {} }); else delete l.deco.mats[D]; return; } if (P.MATERIALS[l.preset] && l.preset !== r.preset) { P.applyMaterial(l, l.preset); l.mat = { ...l.mat, tex: '' }; if (withShape) Object.assign(l.geo, P.shapeOf(l.preset)); } else { l.mat = { ...r.mat, tex: '' }; l.grow = r.grow; } }],
  light: ['ánh sáng', (l, r, s) => { st.light = s.light; }], cam: ['camera', (l, r, s) => { st.cam = s.cam; eng.refit = true; }], move: ['chuyển động', () => { setPlay(false); st.anim = P.clone(P.ANIM); }], fx: ['hiệu ứng', (l, r, s) => { l.vfx = r.vfx; st.fx = s.fx; }], bg: ['nền', (l, r, s) => { st.bg = s.bg; }],
};
const resetBtn = k => btn('Đặt lại ' + RESET[k][0], () => { const s = fresh(), l = cur(); RESET[k][1](l, s.layers.find(x => x.id === l.id), s); commitAfterLoad(); toast('Đã đặt lại ' + RESET[k][0]); }, { class: 'rst' });
let draftT; function saveDraft() { clearTimeout(draftT); draftT = setTimeout(() => { if (!LS.set('khoi.draft', { st, sel, files: used(st) })) LS.set('khoi.draft', { st, sel, files: {} }); }, 500); }
function after() { $('#proj').value = st.name; $('#aspect').value = st.aspect; loadFonts().then(() => { apply(true); eng.gizmo(sel, mode); }); panels(); }
async function load(s, keepHist = true) { st = P.migrate(s); sel = st.layers.some(l => l.id === sel) ? sel : st.layers[0].id; if (keepHist && last) commit(); else { last = JSON.stringify(st); past = []; future = []; hist(); } after(); }

/* ---------- fonts and files ---------- */
{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?' + P.FONTS.filter(f => f[0] !== 'Be Vietnam Pro').map(f => 'family=' + f[0].replace(/ /g, '+') + (f[1] !== 400 ? ':wght@' + f[1] : '')).join('&') + '&display=swap'; document.head.append(l); var fontCss = new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 6000); }); }
eng.fontRev = 0;
async function loadFonts() { await fontCss; const need = st.layers.filter(l => l.type === 'text'); await Promise.race([Promise.all(need.map(l => document.fonts.load(`${l.weight} 40px "${l.font}"`, l.text || 'a').catch(() => 0))), new Promise(r => setTimeout(r, 5000))]); eng.fontRev = need.map(l => l.font + document.fonts.check(`${l.weight} 40px "${l.font}"`, l.text || 'a')).join(); }
const toUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
const toBlob = u => { const [a, b] = u.split(','), s = atob(b), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return new Blob([o], { type: a.slice(5).split(';')[0] }); };
async function register(id, f) {
  if (f.google) { const w = await FL.google(f.name); if (!w.length) throw Error('Không tải được font ' + f.name); f.weights = w; f.viet = await FL.viet(f.name, w[0]); files[id] = f; return; }
  if (f.kind !== 'font') files[id] = f; let url = f.data; if (!url && f.blob) { const r = await fetch('/_blob/' + f.blob); if (!r.ok) throw Error('Không tải được tệp ' + f.name); url = f.data = await toUrl(await r.blob()); }
  if (f.kind === 'font') { const ff = new FontFace(f.name, await toBlob(url).arrayBuffer()); try { await ff.load(); } catch { throw Error('Tệp font này bị hỏng hoặc không đúng định dạng'); } document.fonts.add(ff); f.viet = await FL.viet(f.name, 400); files[id] = f; }
  else { const im = new Image(); im.src = url; await im.decode().catch(() => new Promise((ok, no) => { im.onload = ok; im.onerror = no; if (im.complete) ok(); })); eng.images[id] = im; }
}
function used(s) { const t = JSON.stringify(s), o = {}; for (const id in files) if (t.includes(`"${id}"`) || files[id].kind === 'font' && t.includes(JSON.stringify(files[id].name))) o[id] = files[id]; return o; }
/* The user's own fonts: files and Google families, kept in this browser and, when signed in, with the account. */
const ownFonts = () => Object.entries(files).filter(([, f], i, a) => f.kind === 'font' && !f.gone && a.findIndex(([, g]) => g.kind === 'font' && !g.gone && g.name === f.name) === i);
const fontList = () => [...ownFonts().map(([id, f]) => [f.name, bestWeight(f), 'Font của bạn', f.viet, id]), ...P.FONTS];
const bestWeight = f => f.weights ? [700, 900, 400].find(w => f.weights.includes(w)) : 400;
function useFont(name) { const l = cur(), f = fontList().find(x => x[0] === name); if (l?.type === 'text' && f) { l.font = name; l.weight = f[1]; eng.refit = true; } }
function keepFont(id) { FL.put(id, files[id]); store.putFont(id).catch(e => console.warn(e)); }
async function addFontFiles(list) {
  let n = 0, bad = ''; for (const f of list) try { if (!/\.(ttf|otf|woff2?)$/i.test(f.name)) throw Error('Chỉ nhận font TTF, OTF, WOFF, WOFF2'); await importFile(f); n++; } catch (e) { bad = f.name + ': ' + e.message; }
  if (n) { fontsOpen = true; await commitAfterLoad(); } toast(bad || (n > 1 ? `Đã thêm ${n} font` : 'Đã thêm font ' + (cur().type === 'text' ? cur().font : '')) + (cur().type === 'text' ? '' : '. Chọn một lớp chữ để dùng.'));
}
const pickFonts = () => { const f = $('#file'); f.multiple = true; f.accept = '.ttf,.otf,.woff,.woff2'; f.value = ''; f.onchange = guard(() => { f.multiple = false; return addFontFiles([...f.files]); }); f.click(); };
function googleDlg() {
  const n = h('input', { class: 'txt', id: 'gfont', maxlength: '60', placeholder: 'Ví dụ: Bungee Shade', 'aria-label': 'Tên font trên Google Fonts', spellcheck: 'false' }), msg = h('p', { class: 'note warn', role: 'alert' }); n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#dlg .hot').click(); } };
  dialog('Thêm từ Google Fonts', [n, h('p', { class: 'note' }, 'Gõ đúng tên font như trên fonts.google.com.'), msg], 'Thêm', async () => {
    msg.textContent = ''; const q = n.value.trim().replace(/["\\]/g, '').replace(/\s+/g, ' '), known = fontList().find(x => x[0].toLowerCase() === q.toLowerCase()); if (!q) return false; let name = known?.[0];
    if (!name) { const id = 'f' + P.uid(); for (const t of new Set([q, q.replace(/(^|\s)\S/g, c => c.toUpperCase())])) { try { await register(id, { kind: 'font', google: true, name: t, data: '' }); name = t; break; } catch { /* try the next spelling */ } } if (!name) { msg.textContent = `Không tìm thấy “${q}”. Kiểm tra lại tên hoặc kết nối mạng.`; return false; } keepFont(id); }
    useFont(name); fontsOpen = true; await commitAfterLoad(); toast('Đã thêm font ' + name);
  }); n.focus();
}
function dropFont(id) { const f = files[id]; if (st.layers.some(l => l.font === f.name)) return toast('Font này đang được dùng. Hãy đổi font của lớp trước.'); for (const [k, g] of Object.entries(files)) if (g.kind === 'font' && g.name === f.name) { g.gone = true; FL.del(k); store.delFont(k).catch(e => console.warn(e)); } panels(); toast('Đã gỡ font ' + f.name); }
async function importFile(f) {
  const id = 'f' + P.uid(), n = f.name.replace(/\.[^.]+$/, '');
  if (/\.(ttf|otf|woff2?)$/i.test(f.name)) {
    let name = n.replace(/["\\]/g, '').trim() || 'Font'; if (P.FONTS.some(x => x[0].toLowerCase() === name.toLowerCase())) name += ' (của bạn)';
    const data = (await toUrl(f)).replace(/^data:[^;]*/, 'data:font/' + f.name.split('.').pop().toLowerCase()), old = ownFonts().find(([, x]) => x.name === name);
    if (old && old[1].data === data) { useFont(name); return old[0]; } if (old) { let k = 2; while (ownFonts().some(([, x]) => x.name === `${name} ${k}`)) k++; name += ' ' + k; }
    await register(id, { kind: 'font', name, data }); keepFont(id); useFont(name); return id;
  }
  let data;
  if (/svg/.test(f.type) || /\.svg$/i.test(f.name)) {
    const d = new DOMParser().parseFromString(await f.text(), 'image/svg+xml'), s = d.documentElement; if (s.nodeName !== 'svg') throw Error('Tệp SVG không hợp lệ'); d.querySelectorAll('script,foreignObject').forEach(e => e.remove());
    const vb = (s.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), w = parseFloat(s.getAttribute('width')) || vb[2] || 300, H = parseFloat(s.getAttribute('height')) || vb[3] || 300, k = 1600 / Math.max(w, H); if (vb.length < 4) s.setAttribute('viewBox', `0 0 ${w} ${H}`); s.setAttribute('width', w * k); s.setAttribute('height', H * k);
    data = await toUrl(new Blob([new XMLSerializer().serializeToString(d)], { type: 'image/svg+xml' }));
  } else if (/^image\//.test(f.type)) { const b = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); data = c.toDataURL('image/webp', .9); }
  else throw Error('Chỉ nhận SVG, PNG, JPG, WebP hoặc font');
  await register(id, { kind: 'image', name: n, data }); return id;
}
const pickFile = accept => new Promise(r => { const f = $('#file'); f.multiple = false; f.accept = accept; f.value = ''; f.onchange = () => r(f.files[0]); f.click(); });
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast(e.message || 'Có lỗi, hãy thử lại'); } };

/* ---------- control builders ---------- */
const DEF = {};
function range(o, k, label, min, max, stp, geo, unit = 1) {
  const id = 'c-' + label.replace(/\W/g, '') + k + Math.random().toString(36).slice(2, 6), dflt = P.clone(o[k]);
  const r = h('input', { type: 'range', id, min: String(min), max: String(max), step: String(stp) }), n = h('input', { type: 'number', step: String(stp * unit), 'aria-label': label });
  const show = () => { r.value = o[k]; r.style.setProperty('--f', (o[k] - min) / (max - min) * 100 + '%'); n.value = +(o[k] * unit).toFixed(3); };
  const set = (v, live) => { if (!isFinite(v)) return show(); o[k] = v; show(); apply(geo, live); live || commit(); };
  r.oninput = () => set(+r.value, true); r.onchange = () => { apply(geo); commit(); }; n.onchange = () => set(n.value / unit); n.onkeydown = e => e.stopPropagation(); show();
  return h('div', { class: 'row' }, h('label', { for: id, title: 'Nhấp đúp để về giá trị lúc mở', ondblclick: () => set(dflt) }, label), r, n);
}
const color = (o, k, label, geo) => h('label', {}, label, h('input', { type: 'color', value: o[k], oninput: e => { o[k] = e.target.value; apply(geo, geo); }, onchange: commit }));
const colors = (...c) => h('div', { class: 'colors' }, ...c);
const toggle = (o, k, label, geo, re) => { const i = h('input', { type: 'checkbox', 'aria-label': label, checked: !!o[k], onchange: () => { o[k] = i.checked; apply(geo); commit(); re && panels(); } }); return h('div', { class: 'row wide' }, h('span', { class: 'lb' }, label), i); };
const select = (o, k, label, opts, geo, re) => { const s = h('select', { 'aria-label': label, onchange: () => { const v = s.value; o[k] = typeof o[k] === 'number' ? +v : v; apply(geo); commit(); re && panels(); } }, ...opts.map(([v, t]) => h('option', { value: String(v) }, t))); s.value = o[k]; return h('div', { class: 'row wide' }, h('span', { class: 'lb' }, label), s); };
const seg = (o, k, opts, geo, re) => h('div', { class: 'seg' }, ...opts.map(([v, t]) => h('button', { 'aria-pressed': String(o[k] === v), onclick: e => { o[k] = v; [...e.target.parentNode.children].forEach(b => b.setAttribute('aria-pressed', b === e.target)); apply(geo); commit(); re && panels(); } }, t)));
const openSet = new Set(['Tạo hình', 'Trang trí quanh chữ', 'Gió', 'Lông', 'Khối', 'Dây chuyền', 'Mọc trên bề mặt', 'Màu', 'Vệt máu', 'Texture chụp thật', 'Bề mặt', 'Phản chiếu', 'Đèn chính', 'Góc nhìn', 'Quầng sáng & màu', 'Nền', 'Chuyển động']);
const fold = (title, ...kids) => h('details', { open: openSet.has(title), ontoggle: e => e.target.open ? openSet.add(title) : openSet.delete(title) }, h('summary', {}, title), ...kids);
const btn = (t, fn, at = {}) => h('button', { onclick: guard(fn), ...at }, t);
const card = (img, name, on, fn, del, real) => h('div', { style: 'position:relative' }, h('button', { class: 'card', 'aria-pressed': String(!!on), onclick: guard(fn), title: name }, img ? h('img', { src: img, alt: '', loading: 'lazy' }) : h('i'), h('span', {}, name)), real ? h('b', { class: 'tag', title: 'Texture từ ảnh hoặc bộ vật liệu chi tiết cao' }, 'Thật') : null, del ? h('button', { class: 'del', 'aria-label': 'Xoá ' + name, onclick: guard(del) }, '×') : null);

/* ---------- panels ---------- */
const open = {};
/** Group buttons, then the cards of the chosen group, or every group under its own heading. */
function groupTabs(id, groups, cls, make, first) {
  const now = open[id] ?? first ?? '', grid = k => h('div', { class: cls || 'grid' }, ...groups[k].map(make));
  return [h('div', { class: 'cats', role: 'group', 'aria-label': 'Lọc theo nhóm' }, ...['', ...Object.keys(groups)].map(k => h('button', { 'aria-pressed': String(now === k), onclick: () => { open[id] = k; panels(); } }, k || 'Tất cả'))),
    ...(now ? [grid(now)] : Object.keys(groups).flatMap(k => [h('h2', {}, k), grid(k)]))];
}
/** Choosing another kind starts from settings that suit it: strands of fur are far finer than blades of grass. */
function growKind(g) {
  const r = select(g, 'kind', 'Loại', [['none', 'Không'], ['grass', 'Cỏ & hoa'], ['fur', 'Lông'], ['crystal', 'Tinh thể'], ['balls', 'Hạt tròn'], ['gems', 'Kim cương đính']], 0, 1);
  r.addEventListener('change', e => { const was = g.kind, on = g.on; if (e.target.value === 'fur') Object.assign(g, P.clone(P.GROW), P.clone(P.MATERIALS.fur.grow), { on }); else if (was === 'fur') Object.assign(g, P.clone(P.GROW), { on }); }, true); return r;
}
function furPanel(g, l) {
  const same = c => Object.keys(c).every(k => c[k] === g[k]), dots = c => c.furPat === 6 ? 'conic-gradient(#f0607a,#f0c060,#7ad070,#60b8f0,#a070f0,#f0607a)' : c.furPat ? `linear-gradient(135deg,${c.g2} 36%,${c.g3} 36% 66%,${c.g4} 66%)` : `linear-gradient(135deg,${c.g2} 60%,${c.g3} 60%)`;
  const own = ['Màu chính', ...(g.furPat === 6 ? [] : [{ 0: 'Mảng đậm', 1: 'Ở giữa', 2: 'Ở giữa', 3: 'Màu 2', 4: 'Vằn', 5: 'Đốm' }[g.furPat]]), ...([0, 6].includes(g.furPat) ? [] : [{ 1: 'Bên dưới', 2: 'Bên phải', 3: 'Màu 3', 4: 'Mảng sáng', 5: 'Lõi đốm' }[g.furPat]])];
  return fold('Lông', h('div', { class: 'furs', role: 'group', 'aria-label': 'Bộ màu lông' }, ...P.FURS.map(([n, c]) => h('button', { 'aria-pressed': String(same(c)), title: n, onclick: guard(() => { Object.assign(g, c); apply(); commit(); panels(); }) }, h('i', { style: 'background:' + dots(c) }), h('span', {}, n)))),
    colors(...own.map((n, i) => color(g, ['g2', 'g3', 'g4'][i], n))), select(g, 'furPat', 'Kiểu màu', P.FUR_PATS, 0, 1), ...(g.furPat ? [range(g, 'furScale', g.furPat === 6 ? 'Số vòng màu' : 'Độ nhỏ hoa văn', .3, 3, .01, 0, 100)] : []), range(g, 'patch', { 0: 'Mảng màu', 4: 'Độ dày vằn', 5: 'Cỡ đốm', 3: 'Nét mép mảng' }[g.furPat] || 'Loang lổ', 0, 1, .01, 0, 100), range(g, 'root', 'Gốc tối', 0, 1, .01, 0, 100), range(g, 'tip', 'Ngọn sáng', 0, 1, .01, 0, 100),
    ...(g.on === 'plate' ? [] : [h('h2', {}, 'Lỗ chữ'), toggle(g, 'bare', 'Để trống, không lông', false, true), ...(g.bare ? [range(g, 'bareW', 'Lan ra quanh lỗ', 0, .12, .001, 0, 1000), colors(color(g, 'skin', 'Màu da')), h('p', { class: 'note' }, 'Áp dụng cho lỗ kín như trong chữ O, A, B, D, R. Khe hở của E, S vẫn có lông.')] : [])]),
    h('h2', {}, 'Dáng lông'), range(g, 'len', 'Độ dài', .015, .3, .001, 0, 1000), range(g, 'lay', 'Độ rạp', 0, 1, .01, 0, 100), range(g, 'comb', 'Hướng chải', -180, 180, 1), range(g, 'swirl', 'Xoáy', 0, 1.5, .01, 0, 100), range(g, 'clump', 'Chụm túm', 0, 1, .01, 0, 100), range(g, 'mess', 'Rối', 0, 1.5, .01, 0, 100), range(g, 'width', 'Bề rộng sợi', .001, .01, .0001, 0, 10000), range(g, 'count', 'Mật độ', 10, 320, 1), range(g, 'sway', 'Độ lay theo gió', 0, 2, .01, 0, 100), range(g, 'top', 'Chỉ mặt trên', 0, .9, .01, 0, 100), ...(l.geo.plate ? [select(g, 'on', 'Mọc trên', [['main', 'Chữ'], ['plate', 'Đế']], 0, 1)] : []), h('p', { class: 'note' }, 'Máy chậm thì giảm Mật độ và tăng Bề rộng sợi.'));
}
let withFont = true, withShape = true, fontsOpen = false;
/** Art shapes: bend the words round a ring, a ribbon, a tunnel or a ball. */
function setWarp(l, k) {
  const w = l.warp, had = w.kind; if (had === k) return; w.kind = k; w.rep = 0; eng.refit = true;
  if (k) { Object.assign(w, WARP_POSE[k]); Object.assign(st.cam, { az: 0, el: 0, roll: 0, x: 0, y: 0, dist: { ring: .68, ribbon: .78, tunnel: 1, ball: .8 }[k], hold: false }); w.core = k === 'ball' || k === 'ribbon'; if (w.core) coreLook(l); if (!had) st.anim.type = 'run'; if (l.geo.plate && l.geo.plateShape === 'emboss') l.geo.plateShape = 'outline'; }
  else if (!st.layers.some(x => x.warp.kind) && st.anim.type === 'run') st.anim.type = 'spin';
  apply(true); commit(); panels();
}
/* The body takes a dark colour of its own, or letters and body in one metal cannot be told apart. */
const coreLook = l => { if (!l.mat.plateColorOn) { l.mat.plateColorOn = true; l.mat.plateColor = '#121212'; } };
const warpFold = l => {
  const w = l.warp, k = w.kind, r = (q, t, a, b, s, m) => { const e = range(w, q, t, a, b, s, true, m); e.addEventListener('input', () => eng.refit = true, true); return e; }, txt = l.type === 'text';
  return fold('Tạo hình', h('div', { class: 'grid c' }, ...Object.entries(WARPS).map(([q, n]) => card(`thumbs/warp-${q}.jpg`, n, k === q, () => setWarp(l, k === q ? '' : q)))), ...(!k ? [] : [btn('Trở về chữ thẳng', () => setWarp(l, ''), { style: 'width:100%;margin-bottom:8px' }),
    ...(k === 'ring' ? [toggle(w, 'face', 'Cả hai nửa quay ra trước', true, true), ...(w.face && txt ? [h('p', { class: 'note' }, 'Gõ hai dòng: dòng đầu nằm nửa trên, dòng sau nằm nửa dưới.')] : [])] : []),
    ...(k === 'tunnel' ? [] : [(() => { const t = toggle(w, 'core', k === 'ball' ? 'Lõi quả cầu đặc' : 'Dải băng sau chữ', true, true); t.addEventListener('click', () => coreLook(l)); return t; })(), ...(w.core ? [colors(color(l.mat, 'plateColor', k === 'ball' ? 'Màu lõi' : 'Màu dải')), ...(k === 'ball' ? [] : [r('coreW', 'Bề rộng dải', 1, 2.5, .01, 100)])] : [])]),
    r('rep', 'Lặp chữ (0 = tự động)', 0, 12, 1), r('gap', 'Khoảng cách từ', .05, 2, .01, 100), ...(txt ? [select(w, 'sep', 'Dấu ngăn', [['', 'Không'], ['•', '•'], ['—', '—'], ['/', '/'], ['+', '+'], ['*', '*']], true)] : []),
    ...(k === 'ribbon' ? [r('twist', 'Số nửa vòng xoắn', 0, 6, 1), r('wave', 'Uốn lượn', 0, 1, .01, 100)] : []), ...(k === 'tunnel' ? [r('deep', 'Độ sâu', 0, 3, .01, 100)] : []), ...(k === 'ball' || k === 'tunnel' ? [r('rows', k === 'ball' ? 'Giãn hàng' : 'Giãn vòng', .9, 2.5, .01, 100)] : []),
    r('tilt', 'Ngả trước sau', -90, 90, 1), r('lean', 'Nghiêng', -90, 90, 1), r('turn', 'Xoay chữ quanh dáng', -180, 180, 1),
    h('p', { class: 'note' }, 'Khi xem thử và xuất video, chữ chạy theo dáng này. Đổi ở tab Motion. Cong mắt cá, tuyết đọng, dây chuyền và dây thép gai tạm ẩn khi đang tạo hình.')]));
};
/** Dressing around the letters. */
let aim = ''; // what the material tab is dressing: '' the letters, 'all' the dressing, or one part of it
const aimed = l => { const on = P.decoParts(l); return aim && on.length && (aim === 'all' || on.length > 1 && on.includes(aim)) ? aim : aim && on.length ? 'all' : ''; };
const aimDeco = (id, part = 'all') => { sel = id; aim = part; rt = 'mat'; if (matchMedia('(max-width:1020px)').matches) tab = 'mat'; framed = true; eng.gizmo(sel, mode); $('#right').scrollTop = 0; panels(); };
/** Letters or dressing, then which part of the dressing. */
function aimBar(l) {
  const on = P.decoParts(l), a = aimed(l), d = l.deco; if (!on.length) return [];
  const row = o => h('div', { class: 'seg' }, ...o.map(([v, t, yes]) => h('button', { 'aria-pressed': String(yes), onclick: () => { aim = v; panels(); } }, t)));
  return [h('h2', {}, 'Đang chỉnh chất liệu của'), row([['', l.type === 'text' ? 'Chữ' : 'Hình', !a], ['all', 'Trang trí', !!a]]),
    ...(a && on.length > 1 ? [h('div', { class: 'cats', role: 'group', 'aria-label': 'Phần trang trí' }, ...[['all', 'Dùng chung'], ...on.map(k => [k, P.DECO_PARTS[k]])].map(([v, t]) => h('button', { 'aria-pressed': String(a === v), onclick: () => { aim = v; panels(); } }, t)))] : []),
    ...(a ? [toggle(d, 'own', 'Theo chất liệu chữ', false, true)] : [])];
}
const decoFold = l => {
  const d = l.deco, g = l.geo; if (g.plate && g.plateShape === 'emboss') return fold('Trang trí quanh chữ', h('p', { class: 'note' }, 'Đế dập liền tấm không dùng được phần trang trí này.'));
  const m = d.metal, b = d.beads, s = d.shards, w = d.glow, G = glyphs(l.text), any = m.on || b.on || s.on || d.screws.on || d.web.on, r = (o, k, t, a, z, c = .01, p = 100) => range(o, k, t, a, z, c, false, p), sw = (o, t, f) => { const e = toggle(o, 'on', t, false, true); e.addEventListener('click', v => { if (v.target.type !== 'checkbox') return; eng.refit = true; f?.(); }, true); return e; };
  return fold('Trang trí quanh chữ',
    ...(d.hide && any ? [btn('Đang ẩn, bấm để hiện lại', () => { d.hide = false; apply(); commit(); panels(); }, { style: 'width:100%' })] : []), sw(m, 'Kim loại lỏng sau chữ'), ...(m.on ? [r(m, 'amount', 'Lượng', .1, 2), r(m, 'size', 'Độ dày', .3, 2), r(m, 'drip', 'Giọt chảy', 0, 2.5)] : []),
    sw(b, 'Chuỗi hạt và gai'), ...(b.on ? [r(b, 'amount', 'Lượng hạt', 0, 2.5), r(b, 'spikes', 'Lượng gai', 0, 2.5), r(b, 'size', 'Cỡ', .4, 2), r(b, 'len', 'Vươn xa', .3, 2)] : []),
    sw(s, 'Mảnh vỡ bay'), ...(s.on ? [r(s, 'count', 'Số mảnh', 0, 120, 1, 1), r(s, 'size', 'Cỡ mảnh', .3, 2.5), r(s, 'spread', 'Bay xa', 0, 3), r(s, 'dust', 'Bụi sao', 0, 900, 10, 1)] : []),
    sw(d.drip, 'Giọt đông cứng'), ...(d.drip.on ? [r(d.drip, 'amount', 'Số giọt', .1, 3), r(d.drip, 'len', 'Độ dài', .2, 2.5), r(d.drip, 'size', 'Độ dày', .4, 3)] : []),
    sw(d.screws, 'Ốc vít bắt mặt chữ'), ...(d.screws.on ? [r(d.screws, 'amount', 'Số lượng', .2, 3), r(d.screws, 'size', 'Cỡ ốc', .4, 2)] : []),
    sw(d.web, 'Tơ nhện và nhện', () => { d.mats = { ...P.clone(P.WEB_MATS), ...d.mats }; }), ...(d.web.on ? [r(d.web, 'amount', 'Lượng tơ', .1, 3), r(d.web, 'size', 'Cỡ mạng', .4, 2), r(d.web, 'thick', 'Độ dày sợi', .5, 4), r(d.web, 'spiders', 'Số nhện', 0, 20, 1, 1), ...(d.web.spiders > 0 ? [r(d.web, 'body', 'Cỡ nhện', .4, 3)] : [])] : []),
    ...(any ? [btn('Chọn màu, texture riêng', () => aimDeco(l.id), { class: 'hot', style: 'width:100%;margin-bottom:8px' }), btn('Đổi cách sắp xếp', () => { d.seed = d.seed % 999 + 1; apply(); commit(); }, { style: 'width:100%;margin-bottom:8px' })] : []),
    ...(l.type !== 'text' ? [] : [sw(d.tint, 'Vài chữ màu khác', () => { if (!d.tint.pick.length) d.tint.pick = [0]; }), ...(d.tint.on ? [h('p', { class: 'note' }, 'Bấm vào chữ muốn đổi màu.'), h('div', { class: 'lit' }, ...G.map((c, i) => h('button', { 'aria-pressed': String(d.tint.pick.includes(i)), 'aria-label': `Đổi màu chữ ${c}, vị trí ${i + 1}`, onclick: () => { const t = d.tint; t.pick = t.pick.includes(i) ? t.pick.filter(x => x !== i) : [...t.pick, i].sort((a, z) => a - z); apply(true); commit(); panels(); } }, c))), colors(color(d.tint, 'color', 'Màu chữ đó'))] : [])]),
    ...(l.type !== 'text' ? [] : [sw(w, 'Chữ phát sáng riêng', () => { if (w.on) return; if (!w.pick.length) w.pick = [0]; if (st.fx.bloom < .5) st.fx.bloom = .6; }), ...(!w.on ? [] : l.grow.kind === 'gems' ? [h('p', { class: 'note' }, 'Chữ đính đá chưa phát sáng riêng được.')] : [h('p', { class: 'note' }, 'Bấm vào chữ muốn cho sáng.'), h('div', { class: 'lit' }, ...G.map((c, i) => h('button', { 'aria-pressed': String(w.pick.includes(i)), 'aria-label': `Chữ ${c}, vị trí ${i + 1}`, onclick: () => { w.pick = w.pick.includes(i) ? w.pick.filter(x => x !== i) : [...w.pick, i].sort((a, z) => a - z); apply(true); commit(); panels(); } }, c))), colors(color(w, 'color', 'Màu sáng')), r(w, 'power', 'Độ sáng', .3, 8)])]));
};
const blockFold = (g, ...more) => fold('Khối', toggle(g, 'puff', 'Bơm hơi thật', true, true), range(g, 'depth', 'Độ dày', 0, 1.6, .005, true, 100), ...(g.puff ? [range(g, 'puffP', 'Độ căng', 0, 1, .01, true, 100), range(g, 'puffW', 'Nếp nhăn', 0, 1, .01, true, 100), h('p', { class: 'note' }, 'Chữ được bơm lên như phao, nếp nhăn tự sinh ra ở lỗ và khe chữ. Kéo thanh sẽ xem bản nháp, thả tay ra bản mịn.')] : [range(g, 'inflate', 'Độ phồng', 0, 1.8, .01, true, 100), range(g, 'bevel', 'Vát mép rộng', 0, .35, .002, true, 100), range(g, 'bevelH', 'Vát mép cao', -.12, .3, .002, true, 100), select(g, 'profile', 'Kiểu vát', [['round', 'Bo tròn'], ['chamfer', 'Vát thẳng'], ['cove', 'Lõm'], ['rim', 'Viền nổi'], ['steps', 'Bậc thang'], ['wave', 'Gợn sóng'], ['tube', 'Rãnh đèn']], true)]), range(g, 'smooth', 'Làm mượt', 0, 1, .01, true, 100), ...(g.puff ? [] : [range(g, 'crease', 'Nếp gấp lá kim loại', 0, .1, .001, true, 1000), ...(g.crease > 0 ? [range(g, 'creaseSize', 'Cỡ nếp gấp', .4, 2.5, .01, true, 100), ...(g.panel ? [h('p', { class: 'note' }, 'Tắt Tấm ốp mặt chữ để thấy nếp gấp.')] : [])] : []), toggle(g, 'panel', 'Tấm ốp mặt chữ', true, true), ...(!g.panel ? [] : g.inflate >= .02 ? [h('p', { class: 'note' }, 'Tấm ốp cần mặt phẳng, kéo Độ phồng về 0 để thấy.')] : [range(g, 'panelIn', 'Lùi vào mép', .01, .25, .002, true, 100), range(g, 'panelUp', 'Tấm nhô ra', -.05, .12, .002, true, 100), range(g, 'panelBevel', 'Bo mép tấm', .002, .05, .001, true, 100)])]), ...more);
function useMaterial(l, id) { P.applyMaterial(l, id); if (withShape) Object.assign(l.geo, P.shapeOf(id)); apply(withShape); commit(); panels(); }
/** The first pattern plus up to three more stacked on the same material, each with its own colour, relief and place. */
function patLayers(m) {
  const block = (o, n, w, del) => h('div', { class: 'player' }, h('div', { class: 'playerh' }, h('b', {}, 'Lớp ' + n), del ? h('button', { class: 'mini', onclick: del, 'aria-label': 'Xoá lớp hoa văn ' + n }, 'Xoá') : ''),
    select(o, 'pat', 'Loại', P.PATTERNS.map((t, i) => [i, t]).filter(([i]) => del ? i : 1), 0, 1), select(o, w, 'Vị trí', P.WHERE), range(o, 'patScale', 'Mật độ', .2, 10, .05), range(o, 'patBump', 'Nổi khối', -1.5, 1.5, .01, 0, 100), range(o, 'patMix', 'Lên màu', 0, 1, .01, 0, 100), range(o, 'patRough', 'Lên nhám', -.5, .8, .01, 0, 100), range(o, 'patAngle', 'Xoay', -180, 180, 1), range(o, 'patStretch', 'Kéo dài', .1, 8, .05), colors(color(o, 'patColor', 'Màu hoa văn')));
  const L = m.pats ||= [];
  return [h('p', { class: 'note' }, 'Chồng tối đa 4 lớp hoa văn lên cùng một chất liệu, ví dụ lỗ rỗ + gỉ sét ở mép + hạt sần.'), block(m, 1, 'patWhere'), ...L.map((q, i) => block(q, i + 2, 'where', () => { L.splice(i, 1); apply(); commit(); panels(); })),
    h('div', { class: 'acts' }, btn('+ Thêm lớp hoa văn', () => { L.push({ ...P.clone(P.PAT_LAYER), pat: [22, 24, 1][L.length] }); apply(); commit(); panels(); }, { disabled: L.length >= 3 })), range(m, 'seed', 'Biến thể', 0, 50, 1)];
}
/** Every material setting that works on both the letters and the dressing (D). */
function matFolds(l, m, D) {
  const g = l.grow;
  return [
    ...(!D && g.kind === 'fur' && g.soft && g.on !== 'plate' ? [] : [fold('Màu', colors(color(m, 'color', 'Màu chính'), color(m, 'color2', 'Màu loang')), range(m, 'grad', 'Loang màu', 0, 1, .01, 0, 100), range(m, 'gradAngle', 'Góc loang', -180, 180, 1), range(m, 'gradPos', 'Vị trí', 0, 1, .01, 0, 100), range(m, 'gradSoft', 'Độ mềm', 0, 2, .01, 0, 100), range(m, 'gradNoise', 'Loang lổ', 0, 1.5, .01, 0, 100), ...(D ? [] : [colors(color(m, 'sideColor', 'Mặt bên'), color(m, 'edgeColor', 'Viền')), range(m, 'side', 'Tô mặt bên', 0, 1, .01, 0, 100), ...(m.side > 0 ? [colors(color(m, 'sideColor2', 'Mặt bên phía sau')), range(m, 'sideGrad', 'Chuyển màu ra sau', 0, 1, .01, 0, 100), range(m, 'sideMid', 'Vị trí chuyển', 0, 1, .01, 0, 100), range(m, 'sideGlow', 'Mặt bên tự sáng', 0, 2, .01, 0, 100)] : []), range(m, 'edge', 'Tô viền', 0, 1, .01, 0, 100), range(m, 'edgeW', 'Rộng viền', .005, .15, .001, 0, 1000)]))]),
    fold('Bề mặt', range(m, 'metal', 'Kim loại', 0, 1, .01, 0, 100), range(m, 'rough', 'Nhám', 0, 1, .01, 0, 100), range(m, 'coat', 'Lớp phủ bóng', 0, 1, .01, 0, 100), range(m, 'env', 'Phản chiếu', 0, 3, .01, 0, 100), range(m, 'reflect', 'Cong phản chiếu', -1.5, 1.5, .01, 0, 100), range(m, 'irid', 'Óng cầu vồng', 0, 1, .01, 0, 100), range(m, 'iridT', 'Dải cầu vồng', 100, 1000, 5), range(m, 'sheen', 'Ánh vải', 0, 1, .01, 0, 100)),
    fold('Hoa văn', ...patLayers(m)),
    fold('Vệt máu', h('div', { class: 'row wide' }, h('span', { class: 'lb' }, 'Vấy máu lên chất liệu'), h('input', { type: 'checkbox', 'aria-label': 'Bật vệt máu', checked: m.bloodOn, onchange: e => { m.bloodOn = e.target.checked; m.bloodUser = m.bloodOn; apply(); commit(); panels(); } })), ...(m.bloodOn ? [range(m, 'blood', 'Độ phủ', 0, 1, .01, 0, 100), range(m, 'bloodScale', 'Độ nhỏ vệt', .3, 3, .01, 0, 100), range(m, 'bloodDark', 'Đốm đen', 0, 1, .01, 0, 100), range(m, 'bloodGlow', 'Rực sáng', 0, 3, .01, 0, 100), range(m, 'bloodEdge', 'Bám mép', 0, 1.5, .01, 0, 100), range(m, 'bloodWet', 'Độ ướt', 0, 1, .01, 0, 100), range(m, 'bloodSeed', 'Biến thể', 0, 50, 1), colors(color(m, 'bloodColor', 'Màu vệt'))] : [])),
    fold('Texture ảnh', select(m, 'scan', 'Bề mặt', [['', 'Không'], ...Object.entries(SCANS).map(([k, s]) => [k, s.name])], 0, 1), ...(m.scan ? [range(m, 'scanScale', 'Mật độ', .15, 3, .01, 0, 100), ...(SCANS[m.scan]?.metal === 6 ? [] : [range(m, 'scanBump', 'Gồ ghề', 0, 2.5, .01, 0, 100)]), ...(SCANS[m.scan]?.metal ? [] : [range(m, 'scanAO', 'Tối trong khe', 0, 1, .01, 0, 100)]), ...(SCANS[m.scan]?.metal === 6 ? [range(m, 'scanMix', 'Độ rõ vân', 0, 2, .01, 0, 100), colors(color(m, 'color', 'Màu đá'), color(m, 'baseColor', 'Màu vân'))] : SCANS[m.scan]?.metal === 3 ? [range(m, 'paintCover', 'Độ gỉ', 0, 1, .01, 0, 100), colors(color(m, 'color', 'Màu gỉ'), color(m, 'baseColor', 'Màu thép'))] : SCANS[m.scan]?.metal === 2 ? [range(m, 'paintCover', 'Độ phủ sơn', 0, 1, .01, 0, 100), colors(color(m, 'color', 'Màu sơn'), color(m, 'baseColor', 'Kim loại bên dưới')), h('p', { class: 'note' }, 'Kéo Độ phủ sơn xuống để sơn bong nhiều hơn.')] : [range(m, 'scanMix', 'Giữ màu gốc', 0, 1.5, .01, 0, 100), h('p', { class: 'note' }, 'Muốn nhuộm màu bề mặt thì đổi Màu chính. Trắng là giữ nguyên.')])] : []), h('h2', {}, 'Rêu phủ lên'), range(m, 'moss', 'Độ phủ', 0, 1, .01, 0, 100), range(m, 'mossSize', 'Độ nhỏ mảng', .3, 5, .01, 0, 100), range(m, 'mossScale', 'Độ mịn rêu', .3, 4, .01, 0, 100), range(m, 'mossThick', 'Độ dày', 0, 1, .01, 0, 100)),
    fold('Hoa băng phủ', range(m, 'hoar', 'Độ phủ', 0, 1, .01, 0, 100), range(m, 'hoarScale', 'Độ mịn', .25, 3, .01, 0, 100), range(m, 'hoarSize', 'Độ nhỏ mảng', .3, 5, .01, 0, 100), range(m, 'hoarThick', 'Độ nổi', 0, 1.5, .01, 0, 100), h('p', { class: 'note' }, 'Phủ được lên mọi chất liệu. Bật hoa băng thì rêu phủ tạm ẩn.')),
    fold('Ảnh texture', h('div', { class: 'acts' }, btn('Tải ảnh lên', async () => { const f = await pickFile('image/*'); if (f) { m.tex = await importFile(f); apply(); commit(); panels(); } }), ...(l.type === 'image' && !D ? [btn('Dùng màu gốc', () => { m.tex = 'self'; m.color = '#ffffff'; m.texMix = 1; apply(); commit(); panels(); })] : []), btn('Bỏ ảnh', () => { m.tex = ''; apply(); commit(); panels(); }, { disabled: !m.tex })), ...(m.tex ? [range(m, 'texScale', 'Mật độ', .1, 6, .02), range(m, 'texMix', 'Lên màu', 0, 1, .01, 0, 100), range(m, 'texBump', 'Nổi khối', -1, 1, .01, 0, 100)] : [])),
    fold('Kính', range(m, 'glass', 'Trong suốt', 0, 1, .01, 0, 100), range(m, 'ior', 'Khúc xạ', 1.02, 2.2, .01), range(m, 'dens1', 'Đặc màu chính', 0, 1, .01, 0, 100), range(m, 'dens2', 'Đặc màu loang', 0, 1, .01, 0, 100), range(m, 'glassEdge', 'Viền kính', 0, 2, .01, 0, 100), range(m, 'glassLit', 'Viền sáng', 0, 1, .01, 0, 100), range(m, 'disp', 'Tán sắc', 0, 1.5, .01, 0, 100)),
    fold('Ánh màu một vùng', range(m, 'zone', 'Cường độ', 0, 1, .01, 0, 100), ...(m.zone > 0 ? [colors(color(m, 'zoneColor', 'Màu ánh')), range(m, 'zoneX', 'Tâm ngang', -1.5, 1.5, .01, 0, 100), range(m, 'zoneY', 'Tâm dọc', -1.5, 1.5, .01, 0, 100), range(m, 'zoneR', 'Độ rộng', .1, 4, .01, 0, 100), range(m, 'zoneAngle', 'Mặt bắt ánh', -180, 180, 1)] : [h('p', { class: 'note' }, 'Kéo cường độ lên để nhuộm màu các mặt vát ở một góc chữ, như có đèn màu hắt vào.')])),
    fold('Phát sáng', range(m, 'emit', 'Cường độ', 0, 12, .05), select(m, 'emitMode', 'Vùng sáng', [[0, 'Toàn khối'], [1, 'Lõi than'], [2, 'Theo hoa văn'], [3, 'Dọc viền'], [4, 'Theo màu loang'], [6, 'Mặt bên và hốc'], [7, 'Ống đèn dọc viền'], [9, 'Sáng xuyên khối băng']].filter(([v]) => !D || [0, 2, 4].includes(v)), 0, 1), colors(color(m, 'emitColor', 'Màu sáng'), color(m, 'emitColor2', 'Điểm nóng')), range(m, 'emitNoise', 'Loang lổ', 0, 1, .01, 0, 100), ...([1, 3, 6, 7, 9].includes(m.emitMode) ? [range(m, 'emitR', 'Độ rộng', .05, 3, .01, 0, 100)] : []), ...(m.emitMode === 1 ? [range(m, 'emitX', 'Tâm ngang', -1, 1, .01, 0, 100), range(m, 'emitY', 'Tâm dọc', -1, 1, .01, 0, 100)] : [])),
  ];
}
const PANES = {
  look() { return [h('p', { class: 'note' }, 'Chọn một phong cách để đổi toàn bộ chất liệu, ánh sáng, camera và hiệu ứng.'), ...groupTabs('look', P.LOOK_GROUPS, '', k => card(`thumbs/look-${k}.jpg`, P.LOOKS[k].name, st.look === k, () => { P.applyLook(st, k, withFont); st.look = k; commitAfterLoad(); })), toggleLocal('Đổi cả font', withFont, v => withFont = v)]; },
  layers() {
    const eye = v => { const d = h('span'); d.innerHTML = v ? '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M3 9c5 6 13 6 18 0M5 15l2-3m5 5v-4m7 2-2-3"/></svg>'; return d.firstChild; };
    return [h('h2', {}, 'Thêm phần tử'), h('div', { class: 'adds' }, btn('Chữ', () => add(P.newLayer('text', { text: 'MỚI', name: 'MỚI' }))), btn('SVG / ảnh', addImage), btn('Font riêng', pickFonts)),
    h('h2', {}, 'Hình có sẵn'), h('div', { class: 'shapes' }, ...Object.entries(SHAPES).map(([k, d]) => { const b = h('button', { title: k, 'aria-label': 'Thêm hình ' + k, onclick: () => add(P.newLayer('shape', { shape: k, name: 'Hình ' + k })) }); b.innerHTML = `<svg viewBox="0 0 100 100"><path fill-rule="${k === 'ring' ? 'evenodd' : 'nonzero'}" d="${d}"/></svg>`; return b; })),
    h('h2', {}, 'Các lớp'), ...[...st.layers].reverse().flatMap(l => [h('div', { class: 'lay', 'aria-current': String(l.id === sel && !aimed(l)) }, h('button', { onclick: () => choose(l.id) }, l.type === 'text' ? l.text.replace(/\n/g, ' ') || 'Chữ trống' : l.name), h('button', { 'aria-label': 'Ẩn hoặc hiện', onclick: () => { l.visible = !l.visible; apply(); commit(); panels(); } }, eye(l.visible))), ...(P.decoParts(l).length ? [h('div', { class: 'lay sub', 'aria-current': String(l.id === sel && !!aimed(l)) }, h('button', { onclick: () => aimDeco(l.id) }, 'Trang trí quanh chữ'), h('button', { 'aria-label': 'Ẩn hoặc hiện trang trí', onclick: () => { l.deco.hide = !l.deco.hide; apply(); commit(); panels(); } }, eye(!l.deco.hide)))] : [])]),
    h('div', { class: 'acts' }, btn('Nhân đôi', dup), btn('Xoá lớp', del, { disabled: st.layers.length < 2 })), h('div', { class: 'acts' }, btn('Chép chất liệu sang mọi lớp', () => { const c = cur(); st.layers.forEach(l => { if (l !== c) { const tex = l.mat.tex; l.mat = { ...P.clone(c.mat), tex: c.mat.tex === 'self' ? tex : c.mat.tex }; l.grow = P.clone(c.grow); l.preset = c.preset; if (withShape) Object.assign(l.geo, P.pickShape(c.geo)); } }); apply(true); commit(); toast(withShape ? 'Đã chép chất liệu và khối' : 'Đã chép chất liệu'); }))];
  },
  mine() {
    return [h('p', { class: 'note' }, store.note()), h('div', { class: 'acts' }, btn('Lưu mẫu hiện tại', () => saveDlg('look'), { class: 'hot' }), btn('Lưu chất liệu', () => saveDlg('mat'))),
    ...[['look', 'Mẫu'], ['mat', 'Chất liệu']].flatMap(([k, t]) => { const l = store.list.filter(x => x.kind === k); return [h('h2', {}, t), l.length ? h('div', { class: 'grid' }, ...l.map(x => card(/^data:image\//.test(x.thumb) ? x.thumb : '', x.name, false, () => openSaved(x), () => askDel(x)))) : h('p', { class: 'note' }, k === 'look' ? 'Chưa có mẫu nào. Lưu một thiết kế để dùng lại sau.' : 'Chưa có chất liệu nào được lưu.')]; }),
    h('div', { class: 'acts' }, btn('Tạo dự án mới', () => { sel = null; load(P.newScene()); }))];
  },
  shape() {
    const l = cur(), g = l.geo, out = [];
    if (l.type === 'text') {
      const f = fontList().find(x => x[0] === l.font), own = ownFonts().find(([, x]) => x.name === l.font)?.[1], viet = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(l.text) && f && !f[3];
      out.push(h('textarea', { id: 'text', 'aria-label': 'Nội dung chữ', spellcheck: false, oninput: async e => { l.text = e.target.value; eng.refit = true; await loadFonts(); apply(true, true); eng.refit = true; }, onchange: () => { commit(); if (tab === 'layers') panels(); } }, l.text), h('div', { style: 'height:8px' }),
        h('button', { style: `width:100%;text-align:left;font:${l.weight} 20px "${l.font}";min-height:44px;margin-bottom:6px`, 'aria-expanded': String(fontsOpen), onclick: () => { fontsOpen = !fontsOpen; panels(); } }, l.font),
        h('div', { class: 'adds two' }, btn('Thêm font từ máy', pickFonts), btn('Google Fonts', googleDlg)));
      if (own?.weights?.length > 1) out.push(h('div', { class: 'seg', style: 'margin-bottom:8px' }, ...own.weights.map(w => h('button', { 'aria-pressed': String(l.weight === w), onclick: () => { l.weight = w; eng.refit = true; commitAfterLoad(); } }, { 400: 'Thường', 700: 'Đậm', 900: 'Rất đậm' }[w]))));
      if (viet) out.push(h('p', { class: 'note warn' }, 'Font này thiếu dấu tiếng Việt, các chữ có dấu sẽ dùng font thay thế. Font có dấu được ghi “Việt”.'));
      if (fontsOpen) { const all = fontList(); out.push(h('div', { class: 'fonts' }, ...[...new Set(all.map(x => x[2]))].flatMap(c => [h('b', {}, c), ...all.filter(x => x[2] === c).map(([n, w, , v, id]) => { const b = h('button', { style: `font-family:"${n}";font-weight:${w}`, 'aria-pressed': String(n === l.font), onclick: async () => { l.font = n; l.weight = w; await loadFonts(); eng.refit = true; apply(true); commit(); panels(); } }, n + (v ? '  · Việt' : '')); return id ? h('div', { class: 'ownf' }, b, h('button', { class: 'x', title: 'Gỡ font', 'aria-label': 'Gỡ font ' + n, onclick: () => dropFont(id) }, '×')) : b; })]))); }
      out.push(seg(l, 'align', [['left', 'Trái'], ['center', 'Giữa'], ['right', 'Phải']], true), range(l, 'tracking', 'Giãn chữ', -.15, .6, .005, true, 100), ...(l.warp.kind ? [] : [range(l, 'leading', 'Giãn dòng', .5, 2, .01, true)]), range(l, 'stretch', 'Kéo dọc', .4, 3, .01, true, 100), ...(l.warp.kind ? [] : [range(l, 'repeat', 'Lặp dòng', 1, 8, 1, true)]));
    } else if (l.type === 'image') out.push(btn('Thay tệp', async () => { const f = await pickFile('image/*,.svg'); if (f) { l.src = await importFile(f); apply(true); commit(); } }), select(l, 'mask', 'Tách hình', [['auto', 'Tự động'], ['alpha', 'Theo nền trong'], ['dark', 'Lấy phần tối'], ['light', 'Lấy phần sáng']], true), range(l, 'threshold', 'Ngưỡng', .05, .95, .01, true, 100));
    else out.push(select(l, 'shape', 'Hình', Object.keys(SHAPES).map(k => [k, k]), true));
    out.push(warpFold(l), decoFold(l), blockFold(g),
      fold('Đường nét', range(g, 'weight', 'Đậm / mảnh', -.05, .12, .001, true, 1000), range(g, 'round', 'Bo góc', 0, .08, .001, true, 1000), range(g, 'arc', 'Uốn cung', -1.6, 1.6, .02, true, 100), range(g, 'fish', 'Cong mắt cá', 0, 1, .01, true, 100), range(g, 'spike', 'Gai nhọn', 0, 1, .01, true, 100), range(g, 'spikeCurve', 'Cong gai', -1.5, 1.5, .02, true, 100), range(g, 'rough', 'Sứt mẻ', 0, .1, .001, true, 1000), range(g, 'fray', 'Mép xơ', 0, .04, .001, true, 1000), range(g, 'melt', 'Méo chảy', 0, .12, .001, true, 1000), range(g, 'meltSize', 'Cỡ gợn méo', .3, 3, .01, true, 100), toggle(g, 'back', 'Vát cả mặt sau', true)),
      fold('Tuyết đọng', range(g, 'snow', 'Lượng tuyết', 0, 1, .01, true, 100), ...(g.plate && g.plateShape === 'emboss' ? [h('p', { class: 'note' }, 'Đế dập liền tấm chưa có tuyết đọng.')] : [select(g, 'snowAt', 'Chỗ đọng', [['all', 'Mọi gờ ngang'], ['top', 'Chỉ đỉnh chữ'], ['low', 'Chỉ gờ bên dưới'], ['none', 'Chỉ chỗ tôi quét']], true, true),
        ...(g.snowAt === 'none' ? [] : [range(g, 'snowDens', 'Mật độ', 0, 1, .01, true, 100)]), range(g, 'snowMess', 'Độ lồi lõm', 0, 1, .01, true, 100), ...(g.snowAt === 'none' ? [] : [btn('Đổi chỗ các mảng', () => { if (g.snowDens >= 1) g.snowDens = .6; if (!(g.snow > 0)) g.snow = .5; g.snowSeed = (g.snowSeed + 1) % 999; apply(true); commit(); panels(); })]),
        btn(mode === 'snow' ? 'Xong, thôi quét' : 'Quét tuyết trên canvas', () => mode === 'snow' ? setMode('pick') : startSnow(), { class: 'hot' }), ...(g.snowPaint?.length ? [btn('Bỏ phần đã quét', () => { g.snowPaint = null; apply(true); commit(); panels(); toast('Đã bỏ phần quét tay. Bấm Hoàn tác nếu muốn lấy lại.'); })] : [])])),
      fold('Đế nền', toggle(g, 'plate', 'Thêm đế', true, true), ...(g.plate ? [select(g, 'plateShape', 'Hình đế', [['outline', 'Ôm theo chữ'], ['rect', 'Khối vuông'], ['emboss', 'Dập liền tấm']], true, true), range(g, 'plateOffset', 'Rộng ra', .02, .8, .005, true, 100), range(g, 'plateDepth', 'Dày đế', .01, 1.5, .005, true, 100), ...(g.plateShape === 'emboss' ? [range(g, 'plateStars', 'Sao nổi', 0, 40, 1, true)] : []), ...(['rect', 'emboss'].includes(g.plateShape) ? [range(g, 'plateFrame', 'Khung nổi', 0, .4, .005, true, 100)] : []), ...(g.plateShape === 'outline' ? [range(g, 'plateWob', 'Méo viền', 0, .2, .002, true, 100)] : []), range(l.mat, 'plateEmit', 'Đế phát sáng', 0, 12, .05), range(g, 'plateBevel', 'Bo mép đế', 0, .12, .002, true, 100), range(g, 'plateZ', 'Khoảng cách', -.4, .3, .005, true, 100), toggle(l.mat, 'plateColorOn', 'Màu riêng cho đế', false, true), ...(l.mat.plateColorOn ? [colors(color(l.mat, 'plateColor', 'Màu đế'))] : [])] : [])),
      fold('Dây chuyền', toggle(g, 'chain', 'Móc và dây', true, true), h('div', { class: 'grid c' }, ...Object.entries(P.CHAINS).map(([k, n]) => card(`thumbs/chain-${k}.jpg`, n, g.chain && g.chainKind === k, () => { if (!g.chain) eng.refit = true; g.chain = true; g.chainKind = k; apply(true); commit(); panels(); }))), ...(g.chain ? [range(g, 'chainSize', 'Cỡ dây', .4, 2.5, .01, true, 100), range(g, 'chainLen', 'Độ dài', .5, 6, .05, true), toggle(l.mat, 'chainOwn', 'Màu riêng cho dây', false, true), ...(l.mat.chainOwn ? [colors(color(l.mat, 'chainColor', 'Màu dây')), range(l.mat, 'chainRough', 'Nhám', 0, 1, .01, 0, 100)] : [])] : [])),
      fold('Dây thép gai', toggle(g, 'wire', 'Quấn dây thép gai', true, true), ...(g.wire ? [btn(mode === 'wire' ? 'Xong, thôi uốn dây' : 'Uốn dây trên canvas', () => setMode(mode === 'wire' ? 'pick' : 'wire'), { class: 'hot' }), ...(g.wirePath ? [h('p', { class: 'note' }, 'Dây đang theo đường bạn uốn.'), btn('Quấn lại tự động', () => { g.wirePath = null; bend.i = -1; apply(true); commit(); panels(); toast('Đã bỏ đường uốn. Bấm Hoàn tác nếu muốn lấy lại.'); })] : [seg(g, 'wireKind', P.WIRES, true), range(g, 'wireCount', 'Số vòng', 1, 8, 1, true)]), range(g, 'wireSize', 'Cỡ dây', .3, 3, .01, true, 100), range(g, 'wireBarb', 'Khoảng gai', .3, 3, .01, true, 100), ...(g.wirePath ? [] : [range(g, 'wireGap', 'Độ hở', .6, 2.5, .01, true, 100), range(g, 'wireTilt', 'Nghiêng', -1, 1, .01, true, 100), range(g, 'wireMess', 'Độ rối', 0, 1.5, .01, true, 100)]), range(g, 'wireSeed', 'Biến thể', 0, 50, 1, true), toggle(l.mat, 'wireOwn', 'Màu riêng cho dây', false, true), ...(l.mat.wireOwn ? [colors(color(l.mat, 'wireColor', 'Màu dây')), range(l.mat, 'wireRough', 'Nhám', 0, 1, .01, 0, 100), range(l.mat, 'wireRust', 'Độ gỉ', 0, 1, .01, 0, 100)] : [])] : [])),
      fold('Vị trí', ...['X', 'Y', 'Z'].map((a, i) => range(l.tf.p, i, a, -4, 4, .01, false, 100)), ...['X', 'Y', 'Z'].map((a, i) => range(l.tf.r, i, 'Xoay ' + a, -180, 180, 1)), range(l.tf, 's', 'Cỡ', .05, 6, .01, false, 100), btn('Đặt lại vị trí', () => { l.tf = { p: [0, 0, 0], r: [0, 0, 0], s: 1 }; apply(); commit(); panels(); })));
    return out;
  },
  stroke() {
    const l = cur(), s = l.stroke, on = h('input', { type: 'checkbox', 'aria-label': 'Bật stroke', checked: s.on, onchange: () => { s.on = on.checked; if (s.on && !s.user) { s.user = true; s.depth = +Math.max(.06, l.geo.depth * .9).toFixed(3); } eng.refit = true; apply(true); commit(); panels(); } });
    if (!s.on) return [h('div', { class: 'row wide' }, h('span', { class: 'lb' }, 'Bật stroke'), on), h('p', { class: 'note' }, 'Stroke là đường viền 3D chạy quanh chữ hoặc logo, có màu và chất liệu riêng, không đổi theo chữ.')];
    return [h('div', { class: 'row wide' }, h('span', { class: 'lb' }, 'Bật stroke'), on),
    h('h2', {}, 'Màu'), h('div', { class: 'sw' }, ...['#ffffff', '#000000', '#ff4f00', '#ff1f3d', '#ffd000', '#a8ff00', '#00d5ff', '#2f5bff', '#b04dff', '#ff5fb0'].map(c => h('button', { style: 'background:' + c, 'aria-label': 'Màu ' + c, 'aria-pressed': String(s.color === c), onclick: () => { s.color = c; apply(); commit(); panels(); } }))),
    colors(color(s, 'color', 'Màu stroke'), color(s, 'color2', 'Màu loang')), range(s, 'grad', 'Loang màu', 0, 1, .01, 0, 100), range(s, 'gradAngle', 'Góc loang', -180, 180, 1),
    h('h2', {}, 'Chất liệu'), select(s, 'kind', 'Loại', P.STROKE_KINDS, 0, 1), ...(['gloss', 'metal', 'glass'].includes(s.kind) ? [range(s, 'rough', 'Nhám', 0, 1, .01, 0, 100)] : []), ...(s.kind === 'neon' ? [range(s, 'glow', 'Độ sáng', 0, 4, .01, 0, 100)] : []),
    h('h2', {}, 'Hình dạng'), seg(s, 'pos', [['out', 'Ngoài'], ['mid', 'Giữa'], ['in', 'Trong']], true), range(s, 'w', 'Độ rộng', .004, .3, .002, true, 100), ...(s.pos === 'mid' ? [] : [range(s, 'gap', 'Khoảng hở', 0, .2, .002, true, 100)]), range(s, 'depth', 'Độ dày', .01, 1.6, .005, true, 100), range(s, 'z', 'Tiến / lùi', -.6, .6, .005, true, 100), range(s, 'bevel', 'Bo mép', 0, .08, .001, true, 1000), select(s, 'profile', 'Kiểu mép', [['round', 'Bo tròn'], ['chamfer', 'Vát thẳng'], ['cove', 'Lõm']], true)];
  },
  mat() {
    const l = cur(), g = l.grow, D = aimed(l), part = D === 'all' ? '' : D, own = D && l.deco.own, alone = D && (!part || l.deco.mats[part]), T = D ? l.deco.mats[part] || l.deco : l, m = T.mat;
    if (D) {
      const groups = Object.fromEntries(Object.entries(P.MAT_GROUPS).map(([k, v]) => [k, v.filter(x => !P.DECO_SKIP.includes(x))])), [cats, ...cards] = groupTabs('mat', groups, 'grid m', id => { const x = P.MATERIALS[id]; return card(`thumbs/mat-${id}.jpg`, x.name, !own && T.preset === id, () => { P.setDecoMat(l, part, id); apply(); commit(); panels(); }, null, x.mat.scan); }, Object.keys(groups).find(k => groups[k].includes(T.preset)));
      const split = Object.keys(l.deco.mats).length;
      return [...aimBar(l), cats, h('div', { class: 'pick', tabindex: '-1' }, ...cards),
        ...(own ? [h('p', { class: 'note' }, 'Trang trí đang theo chất liệu chữ. Chọn một chất liệu ở trên để tách riêng.')]
          : !alone ? [h('p', { class: 'note' }, `${P.DECO_PARTS[part]} đang dùng chung chất liệu với ${part === 'drip' ? 'chữ' : 'cả phần trang trí'}. Chọn một chất liệu ở trên, hoặc tách ra để chỉnh riêng.`), btn('Tách riêng phần này', () => { l.deco.mats[part] = part === 'drip' ? { preset: l.preset, mat: P.clone(l.mat) } : { preset: l.deco.preset, mat: P.clone(l.deco.mat) }; apply(); commit(); panels(); }, { style: 'width:100%' })]
          : [...(part ? [btn(part === 'drip' ? 'Dùng lại chất liệu của chữ' : 'Dùng chung lại với cả phần trang trí', () => { delete l.deco.mats[part]; apply(); commit(); panels(); }, { style: 'width:100%' })] : split ? [h('p', { class: 'note' }, 'Phần nào đã tách riêng thì giữ nguyên khi kéo thanh ở đây. Chọn chất liệu mới sẽ gộp tất cả lại.')] : []), ...matFolds(l, m, true)])];
    }
    const [cats, ...cards] = groupTabs('mat', P.MAT_GROUPS, 'grid m', id => { const x = P.MATERIALS[id]; return card(`thumbs/mat-${id}.jpg`, x.name, l.preset === id, () => useMaterial(l, id), null, x.mat.scan || x.grow?.real || x.grow?.soft); }, Object.keys(P.MAT_GROUPS).find(k => P.MAT_GROUPS[k].includes(l.preset)));
    return [...aimBar(l), cats, h('div', { class: 'pick', tabindex: '-1' }, ...cards),
    toggleLocal('Đổi cả khối theo chất liệu', withShape, v => withShape = v),
    blockFold(l.geo, ...(P.shapeOf(l.preset) ? [btn('Về khối gốc của chất liệu', () => { Object.assign(l.geo, P.shapeOf(l.preset)); apply(true); commit(); panels(); })] : []), h('p', { class: 'note' }, 'Nội dung chữ, font, đế và dây nằm ở tab Khối.')),
    ...(g.kind === 'fur' && g.soft ? [furPanel(g, l)] : []),
    ...matFolds(l, m, false),
    fold('Mọc trên bề mặt', growKind(g), ...(g.kind === 'none' ? [] : g.kind === 'fur' && g.soft ? [h('p', { class: 'note' }, 'Màu và dáng lông nằm ở mục “Lông” phía trên.')] : g.kind === 'gems' ? [range(g, 'gem', 'Cỡ viên', .022, .11, .001, true, 1000), range(g, 'gemGap', 'Khoảng hở', 0, .4, .01, true, 100), range(g, 'gemRim', 'Viền chrome', .004, .05, .001, true, 1000), toggle(g, 'gemSide', 'Đính cả mặt bên', true), range(g, 'gemFire', 'Tia cầu vồng', 0, 3, .01, 0, 100), colors(color(g, 'gemColor', 'Màu đá')), h('p', { class: 'note' }, 'Đá đính trên mặt phẳng, nên Độ phồng và Vát mép tạm không có tác dụng.')] : [range(g, 'count', 'Mật độ', 2, 140, 1), range(g, 'len', 'Độ dài', .01, .5, .005, 0, 100), range(g, 'mess', 'Rối', 0, 1.5, .01, 0, 100), range(g, 'top', 'Chỉ mặt trên', 0, .9, .01, 0, 100), ...(l.geo.plate ? [select(g, 'on', 'Mọc trên', [['main', 'Chữ'], ['plate', 'Đế']])] : []), colors(color(g, 'g1', 'Màu gốc'), color(g, 'g2', 'Màu ngọn')), ...(['grass', 'fur'].includes(g.kind) ? [range(g, 'width', 'Bề rộng sợi', .002, .05, .001, 0, 1000), range(g, 'curl', 'Uốn cong', 0, 2, .01, 0, 100), range(g, 'up', 'Hướng lên', -1, 2, .01, 0, 100), range(g, 'sway', 'Độ lay theo gió', 0, 2, .01, 0, 100)] : []), ...(g.kind === 'grass' ? [toggle(g, 'real', 'Dùng ảnh cỏ, hoa thật'), range(g, 'flowers', 'Số hoa', 0, 800, 5), range(g, 'fsize', 'Cỡ hoa', .01, .2, .002, 0, 1000), range(g, 'drift', 'Cánh bay', 0, 1, .01, 0, 100), colors(color(g, 'f1', 'Hoa lớn'), color(g, 'f2', 'Hoa nhỏ'))] : [])]))];
  },
  light() {
    const L = st.light, dome = h('div', { class: 'dome', role: 'img', 'aria-label': 'Kéo để đặt hướng đèn chính' }), put = () => { dome.style.setProperty('--x', 50 + Math.sin(L.keyAz * Math.PI / 180) * Math.cos(L.keyEl * Math.PI / 180) * 44 + '%'); dome.style.setProperty('--y', 50 - Math.sin(L.keyEl * Math.PI / 180) * 44 + '%'); dome.style.setProperty('--lc', L.keyColor); };
    const mv = e => { const b = dome.getBoundingClientRect(), x = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width - .5) / .44)), y = Math.max(-1, Math.min(1, (.5 - (e.clientY - b.top) / b.height) / .44)); L.keyEl = Math.round(Math.asin(y) * 57.3); L.keyAz = Math.round(Math.asin(Math.max(-1, Math.min(1, x / Math.max(.05, Math.sqrt(1 - y * y))))) * 57.3); put(); apply(); };
    dome.onpointerdown = e => { dome.setPointerCapture(e.pointerId); mv(e); dome.onpointermove = mv; }; dome.onpointerup = () => { dome.onpointermove = null; commit(); panels(); }; put();
    return [fold('Phản chiếu', select(L, 'env', 'Môi trường', Object.entries(ENVS).map(([k, e]) => [k, e.name])), range(L, 'envInt', 'Độ sáng', 0, 3, .01, 0, 100), range(L, 'envRot', 'Xoay', -180, 180, 1), range(L, 'envContrast', 'Tương phản', .4, 2.2, .01, 0, 100), colors(color(L, 'envTint', 'Nhuộm màu')), h('div', { class: 'acts' }, btn('Dùng ảnh 360°', async () => { const f = await pickFile('image/*'); if (f) { L.envImg = await importFile(f); apply(); commit(); panels(); } }), btn('Bỏ ảnh', () => { L.envImg = ''; apply(); commit(); panels(); }, { disabled: !L.envImg }))),
    fold('Đèn chính', dome, range(L, 'keyInt', 'Cường độ', 0, 10, .05), range(L, 'keyAz', 'Hướng ngang', -180, 180, 1), range(L, 'keyEl', 'Độ cao', -89, 89, 1), colors(color(L, 'keyColor', 'Màu đèn'))),
    fold('Đèn viền & đèn nền', range(L, 'rimInt', 'Đèn viền', 0, 10, .05), range(L, 'rimAz', 'Hướng viền', -180, 180, 1), range(L, 'rimEl', 'Cao viền', -89, 89, 1), range(L, 'fillInt', 'Đèn nền', 0, 3, .01, 0, 100), colors(color(L, 'rimColor', 'Màu viền'), color(L, 'fillColor', 'Màu nền'))),
    fold('Bóng đổ', select(L, 'shadow', 'Đổ lên', [['none', 'Không'], ['wall', 'Tường sau'], ['floor', 'Mặt sàn']], 0, 1), ...(L.shadow === 'none' ? [] : [range(L, 'shadowOp', 'Độ đậm', 0, 1, .01, 0, 100), range(L, 'shadowSoft', 'Độ mềm', 1, 20, .5), range(L, 'shadowDist', 'Khoảng cách', 0, 2, .01, 0, 100)]))];
  },
  cam() {
    const c = st.cam;
    return [fold('Góc nhìn', h('div', { class: 'grid', style: 'grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:8px' }, ...Object.entries(P.VIEWS).map(([, v]) => btn(v[0], () => view(v), { style: 'padding:0 4px;font-size:13px' }))), range(c, 'az', 'Xoay ngang', -180, 180, 1), range(c, 'el', 'Nâng hạ', -88, 88, 1), range(c, 'roll', 'Nghiêng', -90, 90, 1), range(c, 'fov', 'Góc ống kính', 6, 100, 1), range(c, 'dist', 'Xa gần', .3, 4, .01, 0, 100), range(c, 'x', 'Dời ngang', -1, 1, .005, 0, 100), range(c, 'y', 'Dời dọc', -1, 1, .005, 0, 100)),
    fold('Lấy nét', range(st.fx, 'dof', 'Xoá phông', 0, 1.5, .01, 0, 100), range(st.fx, 'dofFocus', 'Điểm nét', -3, 3, .01, 0, 100), range(st.fx, 'dofRange', 'Vùng nét', .1, 5, .01, 0, 100))];
  },
  move() {
    const a = st.anim, K = a.keys, name = { spin: 'Xoay chữ', keys: 'Theo góc tôi đặt', dive: 'Lao vào ống kính', swing: 'Lắc nhẹ', float: 'Bồng bềnh', ...(st.layers.some(l => l.warp.kind) || a.type === 'run' ? { run: 'Chữ chạy theo dáng' } : {}), still: 'Đứng yên' };
    const shot = () => Object.fromEntries(['az', 'el', 'roll', 'dist', 'x', 'y'].map(k => [k, +st.cam[k].toFixed(3)])), redo = () => { apply(); commit(); panels(); };
    const grab = () => { if (eng.pose != null) { const c = camAt(a, eng.pose, st.cam); if (c) Object.assign(st.cam, c); setPlay(false); } return shot(); };
    const scrub = h('input', { type: 'range', id: 'scrub', min: '0', max: '1', step: '.001', value: String(eng.pose ?? 0), 'aria-label': 'Tua', oninput: () => { const v = +scrub.value; if (playing) setPlay(false); eng.pose = Math.min(v, .9999); scrub.style.setProperty('--f', v * 100 + '%'); eng.dirty = true; } }); scrub.style.setProperty('--f', (eng.pose ?? 0) * 100 + '%');
    const loops = (...o) => { const s = select(a, 'loop', 'Kiểu chạy', o, 0, 1); if (!o.some(x => x[0] === a.loop)) s.querySelector('select').value = 'once'; return s; };
    const L = cur().grow, soft = st.layers.some(l => ['grass', 'fur'].includes(l.grow.kind));
    return [h('div', { class: 'acts' }, btn(playing ? 'Dừng' : 'Xem thử', () => setPlay(!playing), { class: 'hot', id: 'try' }), btn('Đứng yên, chỉ có gió', () => { a.type = 'still'; a.wind = Math.max(a.wind, .5); apply(); commit(); setPlay(true); }), btn('Đứng yên, đèn chạy quanh', () => { a.type = 'still'; a.lit = 'orbit'; a.dur = 8; a.litTurns = 8; openSet.add('Ánh sáng chạy'); apply(); commit(); setPlay(true); panels(); })),
    h('div', { class: 'row wide' }, h('span', { class: 'lb', style: 'min-width:44px' }, 'Tua'), h('div', { style: 'flex:1;display:flex' }, scrub)),
    fold('Chuyển động', select(a, 'type', 'Kiểu', Object.entries(name), 0, 1),
      ...(a.type === 'spin' ? [seg(a, 'dir', [[1, 'Sang phải'], [-1, 'Sang trái']]), range(a, 'turn', 'Góc quay (độ)', 5, 1080, 5), range(a, 'start', 'Bắt đầu từ góc', -180, 180, 1), select(a, 'axis', 'Trục xoay', [['y', 'Quay ngang'], ['x', 'Lật dọc'], ['z', 'Xoay như kim đồng hồ']]), loops(['once', 'Chạy một lượt'], ['back', 'Đi rồi về'])] : []),
      ...(a.type === 'run' ? [seg(a, 'dir', [[1, 'Sang phải'], [-1, 'Sang trái']]), range(a, 'laps', 'Số lượt', 1, 8, 1), h('p', { class: 'note' }, 'Mỗi lượt là trọn một vòng, với đường hầm là một cụm chữ đi qua. Vòng nhẫn có hai nửa quay ra trước thì đung đưa qua lại để chữ luôn đọc được.')] : []),
      ...(a.type === 'keys' ? [h('p', { class: 'note' }, K.length < 2 ? 'Kéo chỗ trống trên canvas để chọn góc nhìn rồi bấm “Thêm góc đang nhìn”. Cần ít nhất 2 góc.' : 'Camera đi lần lượt qua các góc này.'), ...K.map((k, i) => h('div', { class: 'acts keys' }, btn('Góc ' + (i + 1), () => { setPlay(false); Object.assign(st.cam, k); redo(); }, { title: 'Xem góc này' }), btn('Đổi góc', () => { K[i] = grab(); redo(); toast('Đã đổi góc ' + (i + 1) + ' theo góc đang nhìn'); }, { title: 'Thay bằng góc đang nhìn' }), btn('Xoá', () => { setPlay(false); K.splice(i, 1); redo(); }))), btn('Thêm góc đang nhìn', () => { K.push(grab()); redo(); toast('Đã thêm góc ' + K.length); }, { class: 'hot', style: 'width:100%;margin:8px 0', disabled: K.length >= 12 }), loops(['once', 'Chạy một lượt'], ['back', 'Đi rồi về'], ['ring', 'Vòng kín, về góc đầu'])] : []),
      ...(a.type === 'dive' ? [h('p', { class: 'note' }, 'Máy quay trôi chậm, lao vào một bên, lùi ra rồi lao vào bên kia. Hết vòng khớp lại điểm đầu.'), seg(a, 'dir', [[1, 'Bên phải trước'], [-1, 'Bên trái trước']]), range(a, 'near', 'Lao gần', 0, 1, .01, 0, 100), range(a, 'lens', 'Độ rộng ống kính', 30, 95, 1), range(a, 'punch', 'Độ gắt', 0, 1, .01, 0, 100), range(a, 'lean', 'Nghiêng máy', 0, 1, .01, 0, 100)] : []),
      ...(['swing', 'float'].includes(a.type) ? [...(a.type === 'swing' ? [seg(a, 'dir', [[1, 'Sang phải'], [-1, 'Sang trái']])] : []), range(a, 'amp', 'Biên độ', 2, 90, 1)] : []),
      ...(['spin', 'keys'].includes(a.type) && a.loop !== 'back' ? [range(a, 'ease', 'Êm đầu và cuối', 0, 1, .01, 0, 100)] : []), range(a, 'dur', 'Thời lượng (s)', 1, 20, .5),
      ...(closed(a) ? [] : [h('p', { class: 'note' }, 'Điểm cuối khác điểm đầu nên khi lặp lại sẽ giật về. Muốn lặp mượt thì chọn “Đi rồi về”.')])),
    fold('Ánh sáng chạy', seg(a, 'lit', [['', 'Tắt'], ['orbit', 'Vòng quanh chữ'], ['sweep', 'Quét ngang']], 0, 1),
      ...(a.lit ? [h('p', { class: 'note' }, a.lit === 'orbit' ? 'Một bóng đèn chạy sát quanh chữ, tới đâu mép chữ lóe sáng tới đó. Ghép được với mọi kiểu chuyển động ở trên.' : 'Một bóng đèn lướt ngang trước mặt chữ. Ghép được với mọi kiểu chuyển động ở trên.'), seg(a, 'litDir', a.lit === 'orbit' ? [[1, 'Xuôi kim đồng hồ'], [-1, 'Ngược']] : [[1, 'Sang phải'], [-1, 'Sang trái']]), range(a, 'litTurns', a.lit === 'orbit' ? 'Số vòng' : 'Số lượt', 1, 20, 1), range(a, 'litPow', 'Độ mạnh đèn', 0, 4, .01, 0, 100), range(a, 'litNear', 'Sát chữ', 0, 1, .01, 0, 100), range(a, 'litJit', 'Nhịp không đều', 0, 1, .01, 0, 100), range(a, 'litEnv', 'Phản chiếu chạy theo', 0, 1, .01, 0, 100), range(a, 'litDim', 'Giảm đèn cố định', 0, 1, .01, 0, 100), colors(color(a, 'litColor', 'Màu đèn')), h('p', { class: 'note' }, `Mỗi ${a.lit === 'orbit' ? 'vòng' : 'lượt'} khoảng ${(a.dur / a.litTurns).toFixed(1).replace('.', ',')} giây. Kim loại và đồ bóng bắt sáng rõ nhất.`)] : [])),
    fold('Gió', ...(soft ? [] : [h('p', { class: 'note' }, 'Gió chỉ thổi vào cỏ, hoa và lông. Thiết kế này chưa có chất liệu đó.')]), range(a, 'wind', 'Sức gió', 0, 1.5, .01, 0, 100), select(a, 'windAz', 'Hướng thổi', [[90, 'Sang phải'], [-90, 'Sang trái'], [180, 'Từ trước ra sau'], [0, 'Từ sau ra trước']]), range(a, 'windSp', 'Tốc độ gió', .3, 2.5, .01, 0, 100), range(a, 'gust', 'Thổi từng cơn', 0, 1, .01, 0, 100),
      ...(['grass', 'fur'].includes(L.kind) ? [range(L, 'sway', 'Độ lay của lớp này', 0, 2, .01, 0, 100)] : []), h('p', { class: 'note' }, 'Gió chạy khi xem thử và khi xuất video. Ảnh tĩnh giữ dáng lúc lặng gió, hoặc đúng lúc bạn đang tua.'))];
  },
  fx() {
    const F = st.fx, v = cur().vfx, fx = (k, t, ...c) => fold(t, toggle(v[k], 'on', 'Bật', 0, 1), ...(v[k].on ? c : [])), std = (p, s = 'Kích thước', c3) => [range(p, 'size', s, .05, 3, .01, 0, 100), range(p, 'power', 'Cường độ', 0, 3, .01, 0, 100), range(p, 'speed', 'Tốc độ', 0, 3, .01, 0, 100), range(p, 'scale', 'Độ chi tiết', .3, 4, .01, 0, 100), colors(color(p, 'c1', 'Màu lõi'), color(p, 'c2', 'Màu giữa'), ...(c3 ? [color(p, 'c3', 'Màu rìa')] : []))];
    const w = v.flow, liquid = fold('Chất lỏng chảy', toggle(w, 'on', 'Bật', 0, 1), ...(w.on ? [h('div', { class: 'seg' }, ...['blood', 'slime', 'gold'].map(k => h('button', { 'aria-pressed': String(w.kind === k), onclick: () => { w.kind = k; w.color = LIQUIDS[k].color; apply(); commit(); panels(); } }, LIQUIDS[k].name))),
      colors(color(w, 'color', 'Màu')), range(w, 'amount', 'Lượng', 0, 2.5, .01, 0, 100), range(w, 'coat', 'Lớp phủ', 0, 1.6, .01, 0, 100), range(w, 'size', 'Cỡ giọt', .4, 2.2, .01, 0, 100), range(w, 'len', 'Độ dài sợi', .1, 2.5, .01, 0, 100), range(w, 'visc', 'Độ đặc', 0, 1, .01, 0, 100), range(w, 'speed', 'Tốc độ', 0, 3, .01, 0, 100), ...(w.kind === 'gold' ? [range(w, 'heat', 'Độ nóng', 0, 1.5, .01, 0, 100)] : []), h('p', { class: 'note' }, 'Kéo Tốc độ về 0 để giữ nguyên khoảnh khắc đang đẹp.'), btn('Chảy lại từ đầu', () => { const f = eng.items.get(cur().id)?.flow; if (f) { f.kSim = ''; apply(); } })] : [])),
      cold = fx('cold', 'Hơi lạnh', ...std(v.cold, 'Độ trôi xa').slice(0, 4), range(v.cold, 'dew', 'Hạt sương đọng', 0, 1.5, .01, 0, 100), range(v.cold, 'frost', 'Mặt phủ sương', 0, 1.5, .01, 0, 100), colors(color(v.cold, 'c1', 'Màu sáng'), color(v.cold, 'c2', 'Màu tối')));
    return [h('h2', {}, 'Hiệu ứng quanh lớp đang chọn'), liquid, cold, fx('fire', 'Lửa', ...std(v.fire, 'Cao lửa', 1)), fx('plasma', 'Tia plasma', ...std(v.plasma, 'Độ lan', 1)), fx('streak', 'Vệt sáng', seg(v.streak, 'dir', [['down', 'Xuống'], ['up', 'Lên']]), ...std(v.streak, 'Độ dài')), fx('mist', 'Khói sương', ...std(v.mist, 'Độ lan')), fx('wisp', 'Khói sợi', range(v.wisp, 'count', 'Số làn khói', 1, 40, 1), ...std(v.wisp, 'Độ dài')), fx('part', 'Hạt & lấp lánh', select(v.part, 'mode', 'Kiểu', [[0, 'Tàn lửa'], [1, 'Lấp lánh'], [2, 'Bụi bay'], [3, 'Tuyết rơi']]), range(v.part, 'count', 'Số hạt', 5, 2000, 5), range(v.part, 'size', 'Cỡ hạt', .1, 4, .01, 0, 100), range(v.part, 'power', 'Độ sáng', 0, 3, .01, 0, 100), range(v.part, 'speed', 'Tốc độ', 0, 3, .01, 0, 100), range(v.part, 'scale', 'Độ toả', 0, 3, .01, 0, 100), colors(color(v.part, 'c1', 'Màu 1'), color(v.part, 'c2', 'Màu 2'))),
    h('h2', {}, 'Hậu kỳ toàn cảnh'), fold('Bóng tiếp xúc & soi lẫn nhau', range(F, 'near', 'Độ mạnh', 0, 2, .01, 0, 100), h('p', { class: 'note' }, 'Kim loại soi thấy chữ bên cạnh và tối lại ở chỗ chạm nhau. Có tác dụng khi bật trang trí, dây chuyền hoặc dây thép gai. Render thật tự có sẵn.')), fold('Quầng sáng & màu', range(F, 'bloom', 'Quầng sáng', 0, 3, .01, 0, 100), range(F, 'bloomTh', 'Ngưỡng sáng', 0, 3, .01, 0, 100), range(F, 'bloomR', 'Độ lan', 0, 1, .01, 0, 100), colors(color(F, 'bloomTint', 'Màu quầng')), range(F, 'exposure', 'Phơi sáng', .1, 3, .01, 0, 100), range(F, 'contrast', 'Tương phản', .5, 1.8, .01, 0, 100), range(F, 'sat', 'Bão hoà', 0, 2, .01, 0, 100), select(F, 'tone', 'Kiểu màu', [[1, 'Trung thực'], [2, 'Điện ảnh'], [0, 'Thô']])), fold('Ống kính & hạt', range(F, 'grain', 'Hạt phim', 0, 1.5, .01, 0, 100), range(F, 'vignette', 'Tối góc', 0, 1, .01, 0, 100), range(F, 'ca', 'Tách màu', 0, 2, .01, 0, 100))];
  },
  bg() {
    const B = st.bg; return [fold('Nền', select(B, 'kind', 'Kiểu', [['none', 'Trong suốt'], ['solid', 'Một màu'], ['linear', 'Loang thẳng'], ['radial', 'Loang tròn'], ['grunge', 'Grunge'], ['image', 'Ảnh']], 0, 1), ...(B.kind === 'none' ? [] : B.kind === 'image' ? [btn(B.img ? 'Thay ảnh' : 'Tải ảnh lên', async () => { const f = await pickFile('image/*'); if (f) { B.img = await importFile(f); apply(); commit(); panels(); } })] : [colors(color(B, 'c1', B.kind === 'radial' ? 'Ở giữa' : B.kind === 'grunge' ? 'Nền' : 'Màu 1'), ...(B.kind === 'solid' ? [] : [color(B, 'c2', B.kind === 'radial' ? 'Ở rìa' : B.kind === 'grunge' ? 'Vệt loang' : 'Màu 2')]))]), ...(B.kind === 'linear' ? [range(B, 'angle', 'Góc', -180, 180, 1)] : [])), h('p', { class: 'note' }, 'Khi xuất, bạn có thể bỏ nền mà không cần đổi ở đây.')];
  },
};
const toggleLocal = (t, v, f) => { const i = h('input', { type: 'checkbox', checked: v, 'aria-label': t, onchange: () => f(i.checked) }); return h('div', { class: 'row wide', style: 'margin-top:10px' }, h('span', { class: 'lb' }, t), i); };
const LEFT = ['look', 'layers', 'mine']; let lt = 'look', rt = 'shape';
function panels() {
  for (const k in PANES) { const e = $('#p-' + k), on = k === lt || k === rt; e.classList.toggle('on', on); if (!on) { e.replaceChildren(); continue; } const a = e.parentNode, s = a.scrollTop, fs = e.querySelector('.fonts')?.scrollTop, ps = e.querySelector('.pick')?.scrollTop; e.replaceChildren(...PANES[k](), ...(RESET[k] ? [resetBtn(k)] : [])); a.scrollTop = s; const f2 = e.querySelector('.fonts'); if (f2 && fs) f2.scrollTop = fs; const p2 = e.querySelector('.pick'); if (p2 && ps) p2.scrollTop = ps; }
  $('#left').classList.toggle('on', LEFT.includes(tab)); $('#right').classList.toggle('on', !LEFT.includes(tab)); const narrow = matchMedia('(max-width:1020px)').matches;
  $$('nav button').forEach(b => { b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', narrow ? b.dataset.t === tab : b.dataset.t === lt || b.dataset.t === rt); });
  if (mode === 'wire' && !cur().geo.wire) { mode = 'pick'; eng.gizmo(sel, mode); } $('#tools [data-mode=wire]').hidden = !cur().geo.wire;
  if (mode === 'snow' && !canSnow()) { mode = 'pick'; eng.gizmo(sel, mode); } $('#tools [data-mode=snow]').hidden = !canSnow();
  $$('#tools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode)); wireBar();
}
$$('nav button').forEach(b => b.onclick = () => { tab = b.dataset.t; if (LEFT.includes(tab)) lt = tab; else rt = tab; b.closest('nav').id === 'lt' ? $('#left').scrollTop = 0 : $('#right').scrollTop = 0; panels(); }); matchMedia('(max-width:1020px)').onchange = panels;

/* ---------- layer actions ---------- */
async function commitAfterLoad() { await loadFonts(); apply(true); commit(); after(); }
function choose(id) { sel = id; aim = ''; framed = true; eng.gizmo(sel, mode); panels(); }
function add(l) { const c = cur(); if (c) { l.mat = { ...P.clone(c.mat), tex: '' }; l.grow = P.clone(c.grow); l.geo = { ...P.clone(c.geo), arc: 0, chain: false, wirePath: null, snowPaint: null }; l.stroke = P.clone(c.stroke); l.preset = c.preset; if (l.type === 'text') { l.font = c.type === 'text' ? c.font : 'Montserrat'; l.weight = c.type === 'text' ? c.weight : 900; } if (st.cam.hold) l.tf.p = [+eng.center.x.toFixed(2), +eng.center.y.toFixed(2), +(eng.bounds.max.z + .1).toFixed(2)]; else l.tf.p[1] = +(eng.bounds.min.y - .6).toFixed(2); } st.layers.push(l); sel = l.id; framed = true; eng.refit = true; rt = 'shape'; commitAfterLoad(); }
const addImage = async () => { const f = await pickFile('image/*,.svg'); if (f) await dropImage(f); };
async function dropImage(f) { if (/\.(ttf|otf|woff2?|ttc)$/i.test(f.name)) return addFontFiles([f]); const src = await importFile(f); add(P.newLayer('image', { src, name: files[src].name })); }
function dup() { const l = P.clone(cur()); l.id = P.uid(); l.tf.p[0] += .3; l.tf.p[1] -= .3; st.layers.push(l); sel = l.id; after(); commit(); }
function del() { if (st.layers.length < 2) return toast('Cần giữ ít nhất một lớp'); st.layers = st.layers.filter(l => l.id !== sel); sel = st.layers.at(-1).id; after(); commit(); }
function view(v) { st.cam.az = v[1]; st.cam.el = v[2]; st.cam.roll = 0; apply(); commit(); panels(); }
$('#views').append(...Object.values(P.VIEWS).map(v => h('button', { onclick: () => view(v) }, v[0])));
$('#aspect').append(...Object.keys(ASPECTS).map(a => h('option', {}, a))); $('#aspect').onchange = e => { st.aspect = e.target.value; apply(); commit(); };
$('#fit').onclick = () => { Object.assign(st.cam, { x: 0, y: 0, dist: 1, hold: false }); eng.refit = true; apply(); commit(); panels(); };
const setMode = m => { if ((m === 'wire' || m === 'snow') && playing) setPlay(false); mode = m; framed = true; bend.i = -1; brush.cut = false; eng.gizmo(sel, mode); panels(); }; $$('#tools button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
const setPlay = v => { playing = v; eng.playing = v; if (!v) eng.pose = null; playT = 0; $('#playb').textContent = v ? 'Dừng' : 'Phát'; $('#playb').setAttribute('aria-pressed', v); const t = $('#try'); if (t) t.textContent = v ? 'Dừng' : 'Xem thử'; const k = $('#scrub'); if (k && !v) { k.value = 0; k.style.setProperty('--f', '0%'); } eng.dirty = true; }; $('#playb').onclick = () => setPlay(!playing);
$('#reset').onclick = resetAll; $('#undo').onclick = undo; $('#redo').onclick = redo; $('#proj').onchange = e => { st.name = e.target.value.trim() || 'Chưa đặt tên'; commit(); };
addEventListener('keydown', e => {
  const ed = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox', k = e.key.toLowerCase(); if ($('#dlg').open || realBar) return;
  if ((e.metaKey || e.ctrlKey) && k === 'z' && !(ed && e.target.id === 'text' && document.activeElement === e.target && false)) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; } if (ed) return;
  if ((e.metaKey || e.ctrlKey)) { if (k === 'y') { e.preventDefault(); redo(); } if (k === 'd') { e.preventDefault(); dup(); } if (k === 's') { e.preventDefault(); saveDlg('look'); } return; }
  if (mode === 'wire') { const p = bend.point(), a = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k]; if (k === 'escape') return setMode('pick'); if ((k === 'delete' || k === 'backspace')) { e.preventDefault(); if (p) cutPoint(); return; } if (a && p && (e.target === cv || e.target === document.body)) { e.preventDefault(); const q = e.shiftKey ? .05 : .01; bend.nudge(a[0] * q, a[1] * q); clearTimeout(nudgeT); nudgeT = setTimeout(() => bend.done(), 300); return; } }
  if (mode === 'snow' && k === 'escape') return setMode('pick'); if (k === 't') return canSnow() ? setMode('snow') : undefined;
  if (k === 'w') return cur().geo.wire ? setMode('wire') : undefined;
  const m = { v: 'pick', h: 'orbit', g: 'translate', r: 'rotate', s: 'scale' }[k]; if (m) setMode(m); else if (k === 'f') $('#fit').click(); else if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(); } else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); setPlay(!playing); }
  else if (mode === 'pick' && k.startsWith('arrow') && (e.target === cv || e.target === document.body)) { e.preventDefault(); const l = cur(), q = e.shiftKey ? .1 : .01, i = k === 'arrowleft' || k === 'arrowright' ? 0 : 1; l.tf.p[i] = +(l.tf.p[i] + (k === 'arrowright' || k === 'arrowup' ? q : -q)).toFixed(3); st.cam.hold = true; eng.place(l); clearTimeout(nudgeT); nudgeT = setTimeout(() => { apply(); commit(); panels(); }, 300); }
});

/* ---------- viewport ---------- */
const cv = $('#cv'), ptr = new Map(); let drag = null, wheelT, nudgeT;
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
eng.tc.addEventListener('objectChange', () => { const it = eng.items.get(sel), l = cur(), g = it.group, d = 180 / Math.PI; l.tf.p = g.position.toArray().map(v => +v.toFixed(3)); l.tf.r = [g.rotation.x, g.rotation.y, g.rotation.z].map(v => +(v * d).toFixed(1)); if (mode === 'scale') { const s = g.scale.toArray().sort((a, b) => Math.abs(b - l.tf.s) - Math.abs(a - l.tf.s))[0]; l.tf.s = +Math.max(.05, s).toFixed(3); g.scale.setScalar(l.tf.s); } eng.dirty = true; });
eng.tc.addEventListener('dragging-changed', e => { eng.dirty = true; if (!e.value) { if (mode !== 'rotate') st.cam.hold = true; apply(); commit(); panels(); } });
const ndc = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2]; };
/* Selection frame: drag inside to move, drag a corner to resize from the opposite corner. */
const frm = $('#frame'), grips = [...frm.querySelectorAll('button')];
function drawFrame() {
  const b = mode === 'pick' && framed && !playing && !busy && !realBar && eng.screenBox(sel); frm.hidden = !b; if (!b) return; const W = cv.clientWidth, H = cv.clientHeight, X = v => (v + 1) / 2 * W, Y = v => (1 - v) / 2 * H, x0 = X(b[0]), x1 = X(b[2]), y0 = Y(b[3]), y1 = Y(b[1]);
  frm.firstElementChild.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`; const lim = (v, m) => Math.max(9, Math.min(m - 9, v)); grips.forEach((g, i) => { g.style.left = lim(i & 1 ? x1 : x0, W) + 'px'; g.style.top = lim(i & 2 ? y1 : y0, H) + 'px'; });
}
grips.forEach((g, i) => {
  let s = null; const corner = (b, k) => [b[k & 1 ? 2 : 0], b[k & 2 ? 1 : 3]], px = ([x, y]) => [x * cv.clientWidth, y * cv.clientHeight];
  g.onpointerdown = e => { e.preventDefault(); g.setPointerCapture(e.pointerId); const l = cur(), a = corner(eng.screenBox(sel), 3 - i), A = px(a), q = px(ndc(e)); s = { l, a, A, v: [q[0] - A[0], q[1] - A[1]], s: l.tf.s, p: [...l.tf.p] }; };
  g.onpointermove = e => {
    if (!s) return; const q = px(ndc(e)), k = ((q[0] - s.A[0]) * s.v[0] + (q[1] - s.A[1]) * s.v[1]) / Math.max(1, s.v[0] ** 2 + s.v[1] ** 2), l = s.l; l.tf.s = +Math.max(.05, Math.min(6, s.s * k)).toFixed(3); l.tf.p = [...s.p]; eng.place(l);
    for (let n = 0; n < 3; n++) { const c = eng.slide(...corner(eng.screenBox(sel), 3 - i), l.tf.p), t = eng.slide(...s.a, l.tf.p); if (!c || !t) break; l.tf.p = [l.tf.p[0] + t.x - c.x, l.tf.p[1] + t.y - c.y, l.tf.p[2] + t.z - c.z]; eng.place(l); }
    l.tf.p = l.tf.p.map(v => +v.toFixed(3)); eng.place(l); tip.textContent = Math.round(l.tf.s * 100) + '%'; tip.hidden = false;
  };
  g.onpointerup = g.onpointercancel = () => { if (!s) return; s = null; tip.hidden = true; st.cam.hold = true; apply(); commit(); panels(); };
  g.onkeydown = e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const l = cur(); l.tf.s = +Math.max(.05, Math.min(6, l.tf.s * (d > 0 ? 1.04 : 1 / 1.04))).toFixed(3); eng.place(l); clearTimeout(nudgeT); nudgeT = setTimeout(() => { apply(); commit(); panels(); }, 300); };
});
const tip = $('#frame output');
/* Wire bending: the bar acts on the selected point and the active wire. */
let wireLive = false;
const bend = new Bend({ eng, cv, svg: $('#wire'), layer: cur, on: () => mode === 'wire' && !playing && !busy && !realBar, touch: () => { wireLive = eng.dirty = true; }, done: () => { wireLive = false; apply(); commit(); panels(); } });
window.khoi.bend = bend;
/* Snow brush: strokes are kept in the layer's own space, so they follow it when it moves or turns. */
const brush = { size: .22, cut: false, at: null }, canSnow = () => { const g = cur().geo; return g.snow > 0 && !cur().warp.kind && !(g.plate && g.plateShape === 'emboss'); }, snowOn = () => mode === 'snow' && st && !playing && !busy && !realBar;
function startSnow() { const g = cur().geo; if (!(g.snow > 0)) { g.snow = .5; g.snowAt = 'none'; } setMode('snow'); }
function drawBrush(e) {
  const v = $('#brush'), cut = brush.cut !== !!e?.shiftKey, q = e && snowOn() && eng.brushAt(sel, ...ndc(e)); brush.at = q; v.toggleAttribute('hidden', !q); if (!q) return; v.classList.toggle('cut', cut);
  const W = cv.clientWidth, H = cv.clientHeight, p = q.ring(brush.size * q.u).map(([x, y]) => `${((x + 1) / 2 * W).toFixed(1)},${((1 - y) / 2 * H).toFixed(1)}`).join(' '); v.querySelectorAll('polygon').forEach(o => o.setAttribute('points', p));
}
const near = q => q && q.in > -(brush.size + cur().geo.snow * .3) * q.u;
function snowDown(e) { drawBrush(e); const q = brush.at, g = cur().geo; if (!near(q)) return false; const s = [brush.cut !== e.shiftKey ? -1 : 1, +(brush.size * q.u).toFixed(3), +q.x.toFixed(3), +q.y.toFixed(3)]; g.snowPaint = [...(g.snowPaint || []), s]; drag.snow = s; eng.snowFast = true; wireLive = eng.dirty = true; return true; }
function snowMove(e) { drawBrush(e); const q = brush.at, s = drag.snow, n = s.length; if (!q || Math.hypot(q.x - s[n - 2], q.y - s[n - 1]) < s[1] * .22) return; s.push(+q.x.toFixed(3), +q.y.toFixed(3)); wireLive = eng.dirty = true; }
function snowEnd(keep) { eng.snowFast = false; wireLive = false; if (!keep) { const g = cur().geo; g.snowPaint = g.snowPaint.slice(0, -1); if (!g.snowPaint.length) g.snowPaint = null; } apply(); if (keep) { commit(); panels(); } eng.dirty = true; }
function snowBar(b) {
  const one = (c, t, tip) => h('button', { title: tip, 'aria-pressed': String(brush.cut === c), onclick: () => { brush.cut = c; snowBar(b); } }, t), z = h('input', { type: 'range', min: .06, max: .6, step: .01, value: brush.size, 'aria-label': 'Cỡ cọ' }); z.oninput = () => brush.size = +z.value;
  b.replaceChildren(h('div', {}, one(false, 'Thêm tuyết', 'Kéo trên chữ để đắp tuyết'), one(true, 'Xoá tuyết', 'Kéo để gạt tuyết đi. Giữ Shift để đổi nhanh giữa thêm và xoá')), h('label', {}, 'Cỡ cọ', z), h('p', {}, 'Kéo trên chữ để quét, kéo chỗ trống để xoay.'), h('button', { class: 'hot', onclick: () => setMode('pick') }, 'Xong'));
}
cv.addEventListener('pointerleave', () => { if (!drag) drawBrush(); });
const cutPoint = () => { if (!bend.remove()) toast('Vòng dây cần ít nhất 4 điểm'); };
function wireBar() {
  const b = $('#wbar'), on = mode === 'wire' && !!cur().geo.wire, sn = mode === 'snow'; b.setAttribute('aria-label', sn ? 'Quét tuyết' : 'Uốn dây'); b.hidden = !on && !sn; $('#views').hidden = on || sn; if (!sn) drawBrush(); else return snowBar(b); if (!on) return; const p = bend.point(), m = p?.[3], kind = m === 2 ? 2 : m === 3 ? 3 : m ? m : 0, one = (k, t, tip, f) => h('button', { title: tip, 'aria-pressed': String(kind === k), onclick: f }, t);
  const z = p && h('input', { type: 'range', min: Math.abs(m) === 1 ? -.3 : -1, max: 1, step: .01, value: p[2], 'aria-label': 'Độ nhô của điểm', title: 'Độ nhô khỏi bề mặt' }); if (z) { z.oninput = () => bend.lift(+z.value); z.onchange = () => bend.done(); }
  b.replaceChildren(...(p ? [h('div', {}, one(1, 'Ôm trước', 'Dây nằm sát mặt trước tại điểm này', () => bend.rest(1)), one(-1, 'Ôm sau', 'Dây vòng ra sau khối tại điểm này', () => bend.rest(-1)), one(2, 'Xuyên khe', 'Luồn qua khe gần nhất, đoạn sau đổi sang mặt bên kia', () => { if (!bend.thread()) toast('Quanh đây không có khe nên dây xuyên thẳng qua khối'); }), one(3, 'Tự do', 'Không bám bề mặt', () => bend.loose())), h('label', {}, 'Nhô', z), h('button', { onclick: cutPoint, title: 'Xoá điểm (Delete)' }, 'Xoá điểm')] : [h('p', {}, 'Kéo dây ở chỗ bạn muốn uốn. Bấm một điểm để cho ôm hoặc xuyên khe.')]),
    h('div', {}, ...(p ? [] : [h('button', { onclick: () => bend.hugAll(), title: 'Cho cả vòng đang chọn bám sát bề mặt' }, 'Siết cả vòng'), h('button', { onclick: () => bend.addLoop() }, 'Thêm vòng'), h('button', { onclick: () => { if (!bend.removeLoop()) toast('Cần giữ ít nhất một vòng dây'); } }, 'Xoá vòng')]), h('button', { class: 'hot', onclick: () => setMode('pick') }, 'Xong')));
}
cv.addEventListener('dblclick', e => { if (mode === 'pick' && eng.onWire(sel, ...ndc(e))) setMode('wire'); });
const at = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
cv.addEventListener('pointermove', e => { if (drag) return; if (mode === 'snow') { drawBrush(e); cv.style.cursor = near(brush.at) ? 'crosshair' : 'grab'; return; } if (mode === 'wire') { cv.style.cursor = st && bend.on() && bend.hit(...at(e)) ? 'grab' : ''; return; } const [x, y] = ndc(e), hit = mode === 'pick' && st?.layers.some(l => (l.id !== sel || framed) && (b => b && x > b[0] && x < b[2] && y > b[1] && y < b[3])(eng.screenBox(l.id))); cv.style.cursor = hit ? 'move' : ''; });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { cv.focus({ preventScroll: true, focusVisible: false }); if (eng.tc.enabled && eng.tc.axis) return; if (drag?.snow) snowEnd(false); if (eng.pose != null && st.anim.type === 'dive') setPlay(false); if (eng.pose != null && st.anim.type === 'keys') { const c = camAt(st.anim, eng.pose, st.cam); setPlay(false); if (c) Object.assign(st.cam, c); } ptr.set(e.pointerId, e); cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, moved: 0, pan: e.button > 0 || e.shiftKey, c: { ...st.cam } };
  if (snowOn() && !e.button && !e.altKey && ptr.size < 2 && snowDown(e)) { drag.pan = false; return; }
  if (mode === 'wire' && !e.button && !e.altKey && ptr.size < 2 && bend.on() && bend.down(...at(e), e.pointerType === 'touch')) { drag.wire = true; drag.pan = false; cv.style.cursor = 'grabbing'; wireBar(); eng.dirty = true; return; }
  if (mode !== 'pick' || e.button > 0 || e.altKey || ptr.size > 1) return; if (playing || eng.pose != null) { setPlay(false); eng.draw(); }
  const [x, y] = ndc(e), b = framed && eng.screenBox(sel), over = eng.pick(x, y), id = over && over !== sel && !eng.pick(x, y, sel) ? over : over || (b && x > b[0] && x < b[2] && y > b[1] && y < b[3] ? sel : null);
  if (!id) return; drag.pan = false; drag.under = over; drag.was = sel; if (id !== sel && over !== sel) { if (!eng.pick(x, y, sel)) choose(id); } framed = true; eng.dirty = true; const l = cur(); drag.l = l; drag.p = [...l.tf.p]; drag.g = eng.slide(x, y, l.tf.p);
});
cv.addEventListener('pointermove', e => {
  eng.dirty = eng.dirty || eng.tc.enabled; if (!ptr.has(e.pointerId) || !drag) return; const H = eng.frameRect(cv.clientWidth, cv.clientHeight)[3];
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2; ptr.set(e.pointerId, e); const [p, q] = [...ptr.values()], d1 = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); st.cam.dist = Math.min(4, Math.max(.3, st.cam.dist * d0 / d1)); st.cam.x += ((p.clientX + q.clientX) / 2 - mx) / H; st.cam.y -= ((p.clientY + q.clientY) / 2 - my) / H; drag.moved = 99; eng.dirty = true; return; }
  if (drag.snow) { snowMove(e); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy)); if (drag.moved < 4) return;
  if (drag.wire) { bend.move(...at(e), e.shiftKey); return; }
  if (drag.l) { const w = drag.g && eng.slide(...ndc(e), drag.p); if (!w) return; const v = [w.x - drag.g.x, w.y - drag.g.y, w.z - drag.g.z]; if (e.shiftKey) v[Math.abs(v[0]) > Math.abs(v[1]) ? 1 : 0] = 0; drag.l.tf.p = drag.p.map((q, i) => +(q + v[i]).toFixed(3)); eng.place(drag.l); return; }
  if (drag.pan) { st.cam.x = drag.c.x + dx / H; st.cam.y = drag.c.y - dy / H; } else { st.cam.az = Math.round(wrap(drag.c.az - dx * .4)); st.cam.el = Math.round(Math.max(-88, Math.min(88, drag.c.el + dy * .4))); } eng.dirty = true;
});
const up = e => { if (!ptr.delete(e.pointerId) || !drag || ptr.size) return; if (drag.snow) snowEnd(true); else if (drag.wire) { cv.style.cursor = 'grab'; bend.up(); wireBar(); eng.dirty = true; } else if (mode === 'wire' && drag.moved < 4 && !drag.pan) { bend.i = -1; wireBar(); eng.dirty = true; } else if (drag.moved < 4 && !drag.pan) { const id = mode === 'pick' && drag.l ? drag.under : eng.pick(...ndc(e)); if (id && id !== sel) choose(id); else if (!id && mode === 'pick') { framed = !!drag.l; eng.dirty = true; } } else if (drag.l) { st.cam.hold = true; apply(); commit(); panels(); } else { commit(); if (rt === 'cam') panels(); } drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); st.cam.dist = Math.min(4, Math.max(.3, st.cam.dist * Math.exp(e.deltaY * .0012))); eng.dirty = true; clearTimeout(wheelT); wheelT = setTimeout(() => { commit(); if (rt === 'cam') panels(); }, 300); }, { passive: false });
let depth = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { depth++; document.body.classList.add('drop'); } }); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('drop'); } }); addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', guard(async e => { e.preventDefault(); depth = 0; document.body.classList.remove('drop'); const all = [...e.dataTransfer.files], isF = f => /\.(ttf|otf|woff2?|ttc)$/i.test(f.name), fs = all.filter(isF); if (fs.length) await addFontFiles(fs); for (const f of all) if (!isF(f)) await dropImage(f); }));
const size = () => { const b = $('#stage').getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2, 2200 / Math.max(b.width, b.height, 1)); eng.r.setPixelRatio(1); eng.r.setSize(Math.max(4, Math.round(b.width * k)), Math.max(4, Math.round(b.height * k)), false); eng.dirty = true; }; new ResizeObserver(size).observe($('#stage'));
let t0 = 0, playT = 0, busy = false; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
function loop(t) { requestAnimationFrame(loop); if (!busy && st) eng.work(); const dt = Math.min(.05, (t - t0) / 1000); t0 = t; if (busy || !st) { frm.hidden = true; bend.svg.setAttribute('hidden', ''); return; } if (playing) { playT += dt; eng.pose = playT / st.anim.dur % 1; const k = $('#scrub'); if (k) { k.value = eng.pose; k.style.setProperty('--f', eng.pose * 100 + '%'); } } if (eng.animated && (!calm || playing)) eng.t += dt; if (eng.dirty || playing || (eng.animated && !calm)) { if (wireLive) { wireLive = false; eng.sync(st, res); } eng.dirty = false; eng.draw(); drawFrame(); bend.draw(); } }

/* ---------- saved presets, per account ---------- */
const use = async n => { try { return self.claude?.use ? await Promise.race([claude.use(n), new Promise(r => setTimeout(() => r(null), 65000))]) : null; } catch { return null; } };
const store = {
  list: LS.get('khoi.saved') || [], col: null, assets: null, state: self.claude?.use ? 'wait' : 'local',
  note() { return { wait: 'Đang kết nối tài khoản…', local: 'Mẫu đang được lưu trong trình duyệt này.', cloud: 'Mẫu được lưu riêng theo tài khoản Claude của bạn. Người khác không xem được.', err: 'Chưa đọc được mẫu trong tài khoản. Hãy tải lại trang.' }[this.state]; },
  async init() {
    if (this.state === 'local') return; const [db, user] = await Promise.all([use('db'), use('user')]), id = db && user && await user.id(); if (!id) { this.state = 'local'; return panels(); } this.assets = await use('assets');
    this.col = db.collection('data/users/' + id); this.col.onSnapshot(s => { const all = s.docs.map(d => ({ id: d.id, ...d.data() })); this.syncFonts(all.filter(x => x.kind === 'font')); this.list = all.filter(x => x.kind && x.kind !== 'font' && x.state).sort((a, b) => b.at - a.at); this.state = 'cloud'; if (lt === 'mine') panels(); }, () => { this.state = 'err'; if (lt === 'mine') panels(); });
  },
  /** Fonts kept with the account show up in every session and on every device. */
  async syncFonts(l) { let n = 0; for (const x of l) if (!files[x.fid]) try { await register(x.fid, { kind: 'font', name: x.name, ...(x.google ? { google: true, data: '' } : { blob: x.blob }) }); n++; } catch (e) { console.warn(e); } if (n) { if (st && ownFonts().some(([, f]) => st.layers.some(y => y.font === f.name))) after(); else if (st) panels(); } },
  async putFont(id) { const f = files[id]; if (!this.col) return; if (!f.google && !f.blob) { if (!this.assets) return; f.blob = (await this.assets.upload(toBlob(f.data))).id; } await this.col.doc('font-' + id).set({ kind: 'font', fid: id, name: f.name, at: Date.now(), ...(f.google ? { google: true } : { blob: f.blob }) }); },
  async delFont(id) { if (this.col) await this.col.doc('font-' + id).delete(); },
  async put(x) {
    const fs = {}; for (const [id, f] of Object.entries(x.files)) { if (f.google) { fs[id] = { kind: f.kind, name: f.name, google: true, data: '' }; continue; } if (this.assets && !f.blob) { try { f.blob = (await this.assets.upload(toBlob(f.data))).id; } catch (e) { console.warn(e); } } if (this.col && f.blob) fs[id] = { kind: f.kind, name: f.name, blob: f.blob }; else if (f.data.length < 180000 || !this.col) fs[id] = { kind: f.kind, name: f.name, data: f.data }; else throw Error(`Tệp “${f.name}” quá lớn để lưu cùng mẫu. Hãy dùng tệp nhỏ hơn.`); }
    const doc = { kind: x.kind, name: x.name, thumb: x.thumb, state: JSON.stringify(x.state), files: JSON.stringify(fs), at: Date.now() };
    if (this.col) await this.col.doc(P.uid()).set(doc); else { const l = [{ id: P.uid(), ...doc }, ...this.list]; if (!LS.set('khoi.saved', l)) throw Error('Bộ nhớ trình duyệt đã đầy. Hãy xoá bớt mẫu cũ.'); this.list = l; }
  },
  async del(id) { if (this.col) await this.col.doc(id).delete(); else { this.list = this.list.filter(x => x.id !== id); LS.set('khoi.saved', this.list); } },
};
async function openSaved(x) { const s = JSON.parse(x.state), fs = JSON.parse(x.files || '{}'); for (const id in fs) if (!files[id]) await register(id, fs[id]); if (x.kind === 'mat' && aimed(cur())) { const l = cur(), D = aimed(l); P.setDecoMat(l, D === 'all' ? '' : D, '', s.mat); apply(); commit(); panels(); } else if (x.kind === 'mat') { const l = cur(); l.mat = { ...P.clone(P.MAT), ...s.mat }; l.grow = { ...P.clone(P.GROW), ...s.grow }; l.preset = ''; if (withShape && s.geo) Object.assign(l.geo, P.pickShape(s.geo)); apply(true); commit(); panels(); } else { sel = null; await load(s); } toast('Đã mở “' + x.name + '”'); }
async function thumb(w = 220) { const px = eng.frame(w, w / eng.aspect() | 0, {}), hh = w / eng.aspect() | 0, c = document.createElement('canvas'); c.width = c.height = 160; const a = document.createElement('canvas'); a.width = w; a.height = hh; a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, hh), 0, 0); const k = Math.max(160 / w, 160 / hh); c.getContext('2d').drawImage(a, (160 - w * k) / 2, (160 - hh * k) / 2, w * k, hh * k); return c.toDataURL('image/jpeg', .82); }
function dialog(title, body, okText, ok) { const d = $('#dlg'), b = h('button', { class: 'hot' }, okText), close = () => d.close(); d.replaceChildren(h('h2', {}, title), ...body, h('div', { class: 'foot' }, h('button', { onclick: close }, 'Huỷ'), b)); b.onclick = guard(async () => { b.disabled = true; try { if (await ok(b) !== false) close(); } finally { b.disabled = false; } }); d.showModal(); return d; }
function saveDlg(kind) { const n = h('input', { class: 'txt', id: 'savename', maxlength: '40', 'aria-label': 'Tên mẫu', value: kind === 'mat' ? 'Chất liệu mới' : st.name === 'Chưa đặt tên' ? (cur().text || cur().name).replace(/\n/g, ' ').slice(0, 30) : st.name }); n.onkeydown = e => { if (e.key === 'Enter') $('#dlg .hot').click(); }; dialog(kind === 'mat' ? 'Lưu chất liệu' : 'Lưu mẫu', [n, h('p', { class: 'note' }, store.note())], 'Lưu', async () => { const l = cur(), D = kind === 'mat' && aimed(l) && !l.deco.own ? aimed(l) : '', s = D ? { mat: (l.deco.mats[D] || l.deco).mat, grow: P.clone(P.GROW) } : kind === 'mat' ? { mat: { ...l.mat, tex: l.mat.tex === 'self' ? '' : l.mat.tex }, grow: l.grow, geo: P.pickShape(l.geo) } : st; await store.put({ kind, name: n.value.trim() || 'Không tên', thumb: await thumb(), state: s, files: used(s) }); lt = 'mine'; panels(); toast('Đã lưu'); }); n.select(); }
function askDel(x) { dialog('Xoá mẫu này?', [h('p', {}, `“${x.name}” sẽ bị xoá hẳn và không khôi phục được.`)], 'Xoá', async () => { await store.del(x.id); panels(); }); }
$('#save').onclick = () => saveDlg('look');

/* ---------- export ---------- */
const inClaude = !!self.claude?.use; let dl; use('downloads').then(d => dl = d);
async function deliver(name, blob) {
  if (dl) { try { await dl.save({ filename: name, data: blob }); toast('Đã lưu ' + name); return true; } catch (e) { const m = { declined: 'Bạn đã huỷ lưu.', too_large: 'Tệp quá lớn. Hãy giảm kích thước hoặc thời lượng.', rate_limited: 'Đang có một yêu cầu lưu khác. Hãy thử lại sau giây lát.', extension_not_enabled: 'Định dạng này không được phép lưu ở đây.' }[e.code]; toast(m || 'Không lưu được tệp ở chế độ xem này.'); return false; } }
  if (inClaude) { toast('Trang này không cho lưu tệp. Hãy mở bằng tài khoản sở hữu trên máy tính.'); return false; }
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return true;
}
const FMT = [['png', 'Ảnh PNG', 'Nền trong, giữ cả quầng sáng', 'img'], ['mp4', 'Video MP4', 'Có nền, mở được ở mọi nơi', 'vid'], ['webm', 'WebM nền trong', 'Có alpha, cho web và OBS', 'vid'], ['mov', 'MOV ProRes 4444', inClaude ? 'claude.ai chặn MOV tự tạo. Dùng khi mở tool trên máy bạn' : 'Có alpha, cho Premiere, After Effects, Final Cut', 'vid'], ['seq', 'Chuỗi PNG (ZIP)', 'Có alpha, cho After Effects, Premiere, DaVinci', 'vid'], ['glb', 'GLB (ZIP)', 'Mô hình kèm vật liệu cho Blender, web, AR', '3d'], ['obj', 'OBJ + MTL (ZIP)', 'Lưới 3D cho mọi phần mềm', '3d']];
const ex = { fmt: 'png', size: 2160, alpha: true, fps: 30, blur: 4, premult: false, ...(LS.get('khoi.export') || {}) }; if (inClaude && ex.fmt === 'mov') ex.fmt = 'webm';
/** Average of n moments inside one frame: the blur a real camera leaves on moving strands. */
function blend(n, shot, straight) {
  if (n < 2) return shot(0); let S; for (let k = 0; k < n; k++) { const p = shot(k), L = p.length; S ||= new Float32Array(L); if (straight) for (let i = 0; i < L; i += 4) { const a = p[i + 3]; S[i] += p[i] * a; S[i + 1] += p[i + 1] * a; S[i + 2] += p[i + 2] * a; S[i + 3] += a; } else for (let i = 0; i < L; i++) S[i] += p[i]; }
  const o = new Uint8Array(S.length); if (straight) for (let i = 0; i < o.length; i += 4) { const a = S[i + 3]; if (!a) continue; o[i] = S[i] / a + .5; o[i + 1] = S[i + 1] / a + .5; o[i + 2] = S[i + 2] / a + .5; o[i + 3] = a / n + .5; } else for (let i = 0; i < o.length; i++) o[i] = S[i] / n + .5; return o;
}
export async function runExport(o, prog = () => { }, stop = () => false) {
  const name = (st.name || 'khoi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'khoi', a = eng.aspect(), even = v => Math.round(v / 2) * 2, W = even(a >= 1 ? o.size : o.size * a), H = even(a >= 1 ? o.size / a : o.size);
  const keep = { t: eng.t, pose: playing ? null : eng.pose }; busy = true; clearTimeout(fullT); if (playing) setPlay(false);
  try {
    if (o.fmt === 'png') { res = 1500; eng.sync(st, res); prog(.4); await new Promise(r => setTimeout(r, 30)); return [name + '.png', await X.pngBlob(eng.frame(W, H, { alpha: o.alpha }), W, H)]; }
    if (o.fmt === 'glb' || o.fmt === 'obj') { res = 560; eng.sync(st, res); eng.settle(); prog(.2); await new Promise(r => setTimeout(r, 30)); const root = X.exportScene([...eng.items.values()].filter(i => i.layer.visible && i.meshes.length).map(i => ({ layer: i.layer, group: i.group, meshes: i.meshes.filter(m => m.visible), grow: i.grow, flows: [i.flow, i.dew].filter(f => f?.g.visible && (f.K.rate || f.p.amount > 0)) }))); prog(.5); if (o.fmt === 'glb') return [name + '-glb.zip', await X.zip([[name + '.glb', await X.glb(root)]])]; const r = X.obj(root, name); return [name + '-obj.zip', await X.zip([[name + '.obj', r.obj], [name + '.mtl', r.mtl]])]; }
    res = FULL; eng.sync(st, res); const N = Math.round(st.anim.dur * o.fps), alpha = o.fmt !== 'mp4' && o.alpha, png = []; let w = o.fmt === 'mp4' ? await X.mp4Writer(W, H, o.fps) : o.fmt === 'webm' ? await X.webmWriter(W, H, o.fps, alpha) : o.fmt === 'mov' ? await X.movWriter(W, H, o.fps) : null, ext = o.fmt; if (o.fmt === 'mp4' && !w) { w = await X.webmWriter(W, H, o.fps, false); ext = 'webm'; toast('Trình duyệt không mã hoá được MP4 ở cỡ này, chuyển sang WebM.'); }
    for (let i = 0; i < N; i++) { if (stop()) { w?.abort?.(); return null; } const pm = o.fmt === 'mov' && o.premult, B = o.blur || 1, shut = closed(st.anim), px = blend(B, k => { const f = B < 2 ? 0 : ((k + .5) / B - .5) * .5, p = (i + f) / N; return eng.frame(W, H, { t: keep.t + (i + f) / o.fps, pose: shut ? (p + 1) % 1 : Math.min(.9999, Math.max(0, p)), alpha, premult: pm, seed: i % 61 }); }, alpha && !pm); if (w) await w.add(px, i); else png.push([`${name}_${String(i).padStart(4, '0')}.png`, await X.pngBlob(px, W, H)]); prog((i + 1) / N); if (i % 3 === 0) await new Promise(r => setTimeout(r)); }
    return w ? [name + '.' + ext, await w.end()] : [name + '-png.zip', await X.zip(png)];
  } finally { busy = false; eng.t = keep.t; eng.pose = keep.pose; res = FULL; eng.sync(st, res); }
}
window.khoi.runExport = runExport;
$('#export').onclick = () => {
  let halt = false; const opt = h('div'), bar = h('div'); const draw = () => { const f = FMT.find(x => x[0] === ex.fmt), row = (t, e) => h('div', { class: 'row' }, h('span', { class: 'lb' }, t), e), sl = (k, os) => { const s = h('select', { 'aria-label': k, onchange: () => { ex[k] = +s.value; draw(); } }, ...os.map(([v, t]) => h('option', { value: String(v) }, t))); s.value = ex[k]; return s; }, tg = (k, l) => h('input', { type: 'checkbox', 'aria-label': l, checked: ex[k], onchange: e => { ex[k] = e.target.checked; } }); opt.replaceChildren(...(f[3] === '3d' ? [h('p', { class: 'note' }, 'Khối, đế, cỏ hoa và màu được xuất. Hoa văn, lửa, khói và hậu kỳ là hiệu ứng dựng hình nên không đi theo tệp 3D.')] : [row('Cạnh dài', sl('size', (f[3] === 'img' ? [1080, 2160, 3840] : [720, 1080, 1920]).map(v => [v, v + ' px'])))]), ...(['png', 'webm', 'seq', 'mov'].includes(f[0]) ? [row('Nền trong', tg('alpha', 'Nền trong'))] : []), ...(f[0] === 'mov' ? [row('Alpha nhân sẵn', tg('premult', 'Alpha nhân sẵn'))] : []), ...(f[3] === 'vid' ? [row('Khung hình/giây', sl('fps', [[24, '24'], [30, '30'], [60, '60']])), row('Nhoè chuyển động', sl('blur', [[1, 'Tắt'], [4, 'Vừa'], [8, 'Mịn, xuất lâu gấp đôi']])), h('p', { class: 'note' }, `Chuyển động: ${{ spin: `xoay ${st.anim.turn}°`, keys: `theo ${st.anim.keys.length} góc đã đặt`, swing: 'lắc nhẹ', float: 'bồng bềnh', dive: 'lao vào ống kính', run: 'chữ chạy theo dáng', still: 'đứng yên' }[st.anim.type]}${st.anim.lit ? ', đèn chạy' : ''}, ${st.anim.dur} giây. Đổi trong tab Motion.`)] : [])); };
  const pick = f => { ex.fmt = f[0]; const s = f[3] === 'img' ? [1080, 2160, 3840] : [720, 1080, 1920]; if (!s.includes(ex.size)) ex.size = s[1]; draw(); }; pick(FMT.find(f => f[0] === ex.fmt) || FMT[0]);
  const d = dialog('Xuất tệp', [h('div', { class: 'fmt' }, ...FMT.map(f => h('label', {}, h('input', { type: 'radio', name: 'fmt', checked: f[0] === ex.fmt, disabled: f[0] === 'mov' && inClaude, onchange: () => pick(f) }), h('span', {}, h('b', {}, f[1]), h('small', {}, f[2]))))), h('div', { style: 'margin-top:12px' }, opt), bar], 'Xuất', async b => {
    if (b.ready) return deliver(...b.ready); LS.set('khoi.export', ex); halt = false; const p = h('progress', { max: 1, value: 0 }); bar.replaceChildren(h('p', { class: 'note' }, 'Đang dựng, hãy giữ tab này mở.'), p); await new Promise(r => setTimeout(r, 40));
    let r; try { r = await runExport(ex, v => p.value = v, () => halt); } catch (e) { bar.replaceChildren(h('p', { class: 'note warn' }, 'Xuất không thành công: ' + (e.message || e.name))); throw e; } if (!r) return false; bar.replaceChildren(h('p', { class: 'note' }, `${r[0]}, ${(r[1].size / 1048576).toFixed(1)} MB`)); if (await deliver(...r)) return true; b.ready = r; b.textContent = 'Lưu lại tệp'; return false;
  }); d.onclose = () => halt = true;
};

/* ---------- path-traced still ---------- */
const RQ = [['Nháp', 60], ['Đẹp', 250], ['Rất đẹp', 1000]], rq = { q: 1, size: 1080, alpha: false, ...(LS.get('khoi.real') || {}) };
const lock = v => { for (const s of ['header', '#left', '#right', '#lt', '#rt', '#tools', '#views', '#play']) $(s).inert = v; };
$('#real').onclick = () => {
  const pickR = (k, os, label) => { const s = h('select', { 'aria-label': label, onchange: () => { rq[k] = +s.value; } }, ...os.map(([v, t]) => h('option', { value: String(v) }, t))); s.value = rq[k]; return h('div', { class: 'row' }, h('span', { class: 'lb' }, label), s); };
  dialog('Render thật', [h('p', { class: 'note' }, 'Dò tia sáng cho thiết kế đang mở để có phản chiếu, khúc xạ và bóng thật. Kết quả là một ảnh tĩnh, thiết kế không bị đổi.'), pickR('q', RQ.map((r, i) => [i, `${r[0]} (${r[1]} lượt)`]), 'Chất lượng'), pickR('size', [[720, '720 px'], [1080, '1080 px'], [1620, '1620 px'], [2160, '2160 px']], 'Cạnh dài')], 'Bắt đầu', () => { LS.set('khoi.real', rq); setTimeout(() => realRun().catch(e => { console.error(e); realEnd(); toast('Render thật không chạy được trên máy này: ' + (e.message || e.name), 6000); }), 60); });
};
let realBar; function realEnd() { realBar?.remove(); realBar = null; lock(false); busy = false; res = FULL; eng.sync(st, res); eng.dirty = true; }
async function realRun() {
  const a = eng.aspect(), W = Math.round(a >= 1 ? rq.size : rq.size * a), H = Math.round(a >= 1 ? rq.size / a : rq.size), goal = RQ[rq.q][1]; if (playing) setPlay(false); let stop = false, closed = false, target = goal;
  const msg = h('p', { role: 'status' }, 'Đang chuẩn bị khối và ánh sáng. Lần đầu sẽ lâu hơn một chút…'), bar = h('progress', { max: 1, value: 0 }), acts = h('div', { class: 'acts' }), box = realBar = h('div', { id: 'rbar' }, h('div', {}, msg, bar, acts));
  const save = al => btn(al ? 'Lưu nền trong' : 'Lưu PNG', async () => { const name = (st.name || 'khoi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'khoi'; await deliver(name + '-render.png', await X.pngBlob(real.pixels(al), W, H)); }, al ? {} : { class: 'hot' });
  const close = btn('Đóng', () => { closed = true; if (stop || real.samples >= target) realEnd(); });
  $('#stage').append(box); lock(true); busy = true; clearTimeout(fullT); acts.replaceChildren(btn('Dừng và giữ ảnh', () => { stop = true; }), close); await new Promise(r => setTimeout(r, 60));
  eng.sync(st, 900); await real.setup(W, H); if (closed) return realEnd();
  for (;;) {
    let t0 = 0, shown = 0, s0 = 0;
    while (!stop && !closed && real.samples < target) {
      await real.tile(); const n = real.samples, now = performance.now(); if (n < .1) continue; if (!t0 && n >= 1) { t0 = now; s0 = n; } if (now - shown < (n < 12 ? 250 : 900) && n < target) continue; if (n >= 1) real.show(); shown = performance.now();
      const left = t0 && n > s0 + 1 ? (now - t0) / (n - s0) * (target - n) / 1000 : 0; bar.value = n / target; msg.textContent = `Đang render, ${Math.floor(n)} trên ${target} lượt` + (left ? left > 90 ? `, còn khoảng ${Math.ceil(left / 60)} phút` : `, còn khoảng ${Math.ceil(left)} giây` : '');
    }
    if (closed) return realEnd(); real.show(); bar.value = 1; msg.textContent = `Xong sau ${Math.floor(real.samples)} lượt, ${W} × ${H} px.`; stop = true;
    const more = await new Promise(r => { acts.replaceChildren(save(false), save(true), btn('Render thêm cho mịn', () => r(true)), close); const iv = setInterval(() => { if (closed || !realBar) { clearInterval(iv); r(false); } }, 200); }); if (!more) return; target = Math.floor(real.samples) + goal; stop = false; acts.replaceChildren(btn('Dừng và giữ ảnh', () => { stop = true; }), close);
  }
}
new ResizeObserver(() => { if (realBar && real.pt && real.samples >= 1) requestAnimationFrame(() => realBar && real.show()); }).observe($('#stage'));

/* ---------- start ---------- */
self.claude?.hot?.snapshot?.(() => ({ st, sel, files: used(st) }));
async function start(d) {
  const s = d?.st ? d : LS.get('khoi.draft'); if (s?.files) for (const id in s.files) { await register(id, s.files[id]).catch(() => 0); if (s.files[id].gone && files[id]) files[id].gone = true; } sel = s?.sel; const kept = (await FL.all()).filter(([id]) => !files[id]).map(([id, f]) => [f, register(id, f).catch(e => console.warn(e))]); await Promise.all(kept.filter(([f]) => !f.google).map(x => x[1])); Promise.all(kept.map(x => x[1])).then(() => kept.length && st && panels()); await fontCss;
  await load(s?.st || P.newScene(), false); size(); await loadFonts(); $('#boot').remove(); requestAnimationFrame(loop); store.init(); window.khoi.ready = true;
}
const go = d => start(d).catch(e => { console.error(e); const b = $('#boot'); if (b) b.textContent = 'Không khởi động được bộ dựng 3D: ' + e.message + '. Hãy thử Chrome hoặc Edge bản mới có bật WebGL 2.'; });
self.claude?.hot?.ready ? claude.hot.ready(go) : go(self.claude?.hot?.data);
