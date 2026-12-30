// Search over every control, style and material. Accents are optional: "do bong" finds "Độ bóng".
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
/** list() gives [{ name, path, img?, go }]. */
export function finder({ h, dlg, list }) {
  return () => {
    const all = list().map(x => ({ ...x, a: plain(x.name), b: plain(x.path) })), out = h('div', { class: 'hits', role: 'listbox', 'aria-label': 'Kết quả' }), q = h('input', { class: 'txt', type: 'search', 'aria-label': 'Tìm', placeholder: 'Ví dụ: độ dày, máu, gió, chrome…', autocomplete: 'off', spellcheck: false }); let now = [], at = 0;
    const pick = x => { dlg.close(); x.go(); }, mark = () => [...out.querySelectorAll('button')].forEach((b, i) => { b.setAttribute('aria-selected', String(i === at)); if (i === at) b.scrollIntoView({ block: 'nearest' }); });
    const draw = () => {
      const W = plain(q.value).split(/\s+/).filter(Boolean), said = q.value.trim().toLowerCase().normalize('NFC'); at = 0;
      const score = x => { let n = 0; for (const w of W) { if (x.a.startsWith(w)) n += 5; else if ((' ' + x.a).includes(' ' + w)) n += 4; else if (x.a.includes(w)) n += 2; else if (x.b.includes(w)) n += 1; else return 0; } return n + (x.a === W.join(' ') ? 6 : 0) + (x.top || 0) + (said !== plain(said) && x.name.toLowerCase().normalize('NFC').includes(said) ? 8 : 0); };
      now = W.length ? all.map(x => [score(x), x]).filter(p => p[0]).sort((a, b) => b[0] - a[0]).slice(0, 40).map(p => p[1]) : [];
      out.replaceChildren(...(now.length ? now.map(x => h('button', { role: 'option', onclick: () => pick(x) }, x.img ? h('img', { src: x.img, alt: '' }) : h('i'), h('span', {}, x.name, h('small', {}, x.path)))) : [h('p', { class: 'note' }, W.length ? 'Không thấy mục nào khớp. Thử một từ ngắn hơn.' : 'Gõ tên thanh chỉnh, chất liệu, phong cách hoặc kiểu chuyển động. Không cần gõ dấu.')])); mark();
    };
    q.oninput = draw; q.onkeydown = e => { e.stopPropagation(); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(now.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); mark(); } if (e.key === 'Enter' && now[at]) { e.preventDefault(); pick(now[at]); } };
    dlg.classList.add('find'); dlg.replaceChildren(q, out); dlg.onclose = () => { dlg.classList.remove('find'); dlg.onclose = null; }; dlg.showModal(); draw(); q.focus();
  };
}
