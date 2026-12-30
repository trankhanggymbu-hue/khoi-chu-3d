// The time strip under the canvas: play, scrub, see how the clip is divided and drag the joints between its parts.
import { hasInto, INTO } from './motion.js';
import { hits } from './beat.js';

const sec = v => String(+v.toFixed(1)).replace('.', ',') + 's';
/** Parts of a clip, [name, seconds, class], in order. */
export function parts(a, name) {
  if (hasInto(a)) { const out = a.leave ? Math.min(a.inDur, 2.2) : 0; return [['Vào', a.inDur, 'way'], [name, a.rollDur, 'main'], ...(out ? [['Ra', out, 'way']] : [])]; }
  if (a.type === 'chain' && a.fly3 === 'hold') return [['Giữ sát', a.tIn, 'way'], ['Lùi ra', a.tPull, 'main'], ['Đứng yên', a.tOut, 'way']];
  return [[name, a.dur, 'main']];
}
export class Timeline {
  constructor({ box, h, state, name, play, playing, seek, change, done, loops }) {
    Object.assign(this, { state, name, playing, change, done, loops });
    this.btn = h('button', { id: 'tplay', class: 'hot', title: 'Phát hoặc dừng (Space)', onclick: play }, 'Phát');
    this.now = h('output', { id: 'tnow' }); this.segs = h('div', { class: 'segs' }); this.ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' }); this.cuts = h('div', { class: 'cuts' });
    this.scrub = h('input', { type: 'range', id: 'scrub', min: '0', max: '1', step: '.001', value: '0', 'aria-label': 'Tua', oninput: () => seek(+this.scrub.value) });
    this.strip = h('div', { id: 'strip' }, this.segs, this.ticks, this.scrub, this.cuts);
    this.len = h('input', { type: 'number', min: '1', max: '30', step: '.1', 'aria-label': 'Độ dài cả clip, giây', onchange: () => { const v = +this.len.value; if (v > 0) this.setLen(v); this.done(); }, onkeydown: e => e.stopPropagation() });
    this.loop = h('span', { id: 'tloop' });
    box.append(this.btn, this.now, this.strip, h('label', { id: 'tlen' }, 'Cả clip', this.len, 'giây'), this.loop); this.h = h;
  }
  setLen(v) {
    const a = this.state().anim; v = Math.max(1, Math.min(30, v));
    if (hasInto(a)) a.rollDur = Math.max(1, +(v - a.inDur - (a.leave ? Math.min(a.inDur, 2.2) : 0)).toFixed(2));
    else if (a.type === 'chain' && a.fly3 === 'hold') a.tPull = Math.max(.5, +(v - a.tIn - a.tOut).toFixed(2));
    else if (INTO.includes(a.type)) a.rollDur = v; else a.dur = v;
    this.change();
  }
  /** Move the joint after part i to the moment t. The whole clip keeps its length. */
  cut(i, t) {
    const a = this.state().anim, T = a.dur, r = v => +v.toFixed(2);
    if (hasInto(a)) { const out = v => a.leave ? Math.min(v, 2.2) : 0; let v = Math.max(1, Math.min(8, t)); while (v > 1 && T - v - out(v) < 1) v -= .05; a.inDur = r(v); a.rollDur = r(Math.max(1, T - v - out(v))); }
    else if (i === 0) { const v = Math.max(0, Math.min(a.tIn + a.tPull - .5, 8, t)); a.tPull = r(a.tPull + a.tIn - v); a.tIn = r(v); }
    else { const v = Math.max(0, Math.min(a.tOut + a.tPull - .5, 10, T - t)); a.tPull = r(a.tPull + a.tOut - v); a.tOut = r(v); }
    this.change();
  }
  draw() {
    const s = this.state(), a = s?.anim; if (!a) return; const P = parts(a, this.name(a)), T = a.dur, sig = JSON.stringify([P, T, s.beat.on && s.beat, a.loop, a.fly3, a.leave]); if (sig === this.sig) return; this.sig = sig; const h = this.h;
    this.segs.replaceChildren(...P.filter(p => p[1] > 0).map(([n, v, c]) => h('span', { class: c, style: `flex:${v} 1 0`, title: n + ' ' + sec(v) }, h('b', {}, n), ' ' + sec(v))));
    this.ticks.replaceChildren(...(s.beat.on ? hits(s.beat, T).map(([t, k]) => h('i', { style: `left:${t / T * 100}%;height:${Math.max(20, Math.min(100, k * 70))}%` })) : []));
    if (!this.held) { let at = 0; const L = P.slice(0, hasInto(a) ? 1 : -1); this.cuts.replaceChildren(...L.map(([n, v], i) => { at += v; return this.grip(i, at, T, n); })); }
    else { let at = 0; P.slice(0, this.held.i + 1).forEach(p => at += p[1]); this.held.e.style.left = at / T * 100 + '%'; }
    this.len.value = +T.toFixed(1); const ok = this.loops(a); this.loop.textContent = ok ? 'Lặp mượt' : 'Lặp bị giật'; this.loop.className = ok ? 'ok' : 'no'; this.loop.title = ok ? 'Điểm cuối khớp điểm đầu' : 'Điểm cuối khác điểm đầu, khi lặp lại hình sẽ nhảy'; this.tick(+this.scrub.value);
  }
  grip(i, at, T, n) {
    const e = this.h('button', { style: `left:${at / T * 100}%`, 'aria-label': `Kéo để đổi độ dài đoạn ${n}. Dùng phím trái, phải để chỉnh.`, title: 'Kéo để chia lại thời gian' }), move = q => { const b = this.strip.getBoundingClientRect(); this.cut(i, (q.clientX - b.left) / b.width * this.state().anim.dur); };
    e.onpointerdown = q => { q.preventDefault(); e.setPointerCapture(q.pointerId); this.held = { i, e }; }; e.onpointermove = q => { if (this.held) move(q); };
    e.onpointerup = e.onpointercancel = () => { if (!this.held) return; this.held = null; this.sig = ''; this.done(); };
    e.onkeydown = q => { const d = { ArrowLeft: -.1, ArrowRight: .1 }[q.key]; if (!d) return; q.preventDefault(); q.stopPropagation(); const T = this.state().anim.dur; this.cut(i, parseFloat(e.style.left) / 100 * T + d); this.done(); this.cuts.children[i]?.focus(); }; return e;
  }
  /** Follow the clip: x is the moment, 0 to 1. */
  tick(x) { const a = this.state().anim; if (document.activeElement !== this.scrub || this.playing()) this.scrub.value = x; this.strip.style.setProperty('--at', x * 100 + '%'); this.now.textContent = (x * a.dur).toFixed(1).replace('.', ',') + ' s'; }
  state_(on) { this.btn.textContent = on ? 'Dừng' : 'Phát'; }
}
