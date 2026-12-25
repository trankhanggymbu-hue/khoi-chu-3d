// The user's own fonts: a small IndexedDB library, Google families by name, and a Vietnamese check.
const open = () => new Promise((ok, no) => { const r = indexedDB.open('khoi', 1); r.onupgradeneeded = () => r.result.createObjectStore('fonts'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function run(mode, fn) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('fonts', mode), q = fn(t.objectStore('fonts')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
const quiet = p => p.catch(e => { console.warn('Không dùng được kho font của trình duyệt', e); });
export const put = (id, f) => quiet(run('readwrite', s => s.put({ id, kind: 'font', name: f.name, data: f.data, google: !!f.google }, id)));
export const del = id => quiet(run('readwrite', s => s.delete(id)));
export const all = async () => (await quiet(run('readonly', s => s.getAll())) || []).map(({ id, ...f }) => [id, f]);

const asked = {};
/** Load a Google family by name; answers which of the three weights exist. */
export const google = name => asked[name] ||= Promise.all([400, 700, 900].map(w => new Promise(ok => { const l = document.createElement('link'), end = v => { clearTimeout(t); if (!v) l.remove(); ok(v); }, t = setTimeout(() => end(0), 9000); l.rel = 'stylesheet'; l.onload = () => end(w); l.onerror = () => end(0); l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@${w}&display=swap`; document.head.append(l); }))).then(v => { const w = v.filter(Boolean); if (!w.length) delete asked[name]; return w; });

/** True when the font itself draws Vietnamese letters: a missing glyph changes width with the fallback font. */
export async function viet(name, w) {
  const T = ['ệ', 'ữ', 'Ặ', 'đ', 'ơ']; await document.fonts.load(`${w} 80px ${JSON.stringify(name)}`, T.join('')).catch(() => 0); const c = document.createElement('canvas').getContext('2d'), m = (t, f) => { c.font = `${w} 80px ${JSON.stringify(name)}, ${f}`; return c.measureText(t).width; };
  return T.every(t => Math.abs(m(t, 'monospace') - m(t, 'serif')) < .01);
}
