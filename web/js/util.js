// Funzioni di utilità condivise.

/** Crea un elemento: h('div.classe#id', {attr}, ...figli) */
export function h(tag, attr, ...figli) {
  const m = tag.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) {
    for (const p of m[2].match(/[.#][\w-]+/g)) {
      if (p[0] === '.') el.classList.add(p.slice(1)); else el.id = p.slice(1);
    }
  }
  if (attr && (typeof attr !== 'object' || attr instanceof Node || Array.isArray(attr))) { figli.unshift(attr); attr = null; }
  if (attr) {
    for (const [k, v] of Object.entries(attr)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'class') el.className = v;
      else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  aggiungi(el, figli);
  return el;
}
function aggiungi(el, figli) {
  for (const f of figli.flat(Infinity)) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function oggiISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function daISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function aggiungiGiorni(iso, n) { const d = daISO(iso); d.setDate(d.getDate() + n); return oggiISO(d); }
export function diffGiorni(a, b) { return Math.round((daISO(b) - daISO(a)) / 86400000); }

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export function dataLunga(iso) { const d = typeof iso === 'string' ? daISO(iso) : iso; return `${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`; }
export function dataConGiorno(iso) { const d = daISO(iso); return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`; }
export const nomeMese = (i) => MESI[i];

export function durata(sec, breve = false) {
  sec = Math.max(0, Math.round(sec));
  const o = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (breve) return o ? `${o}:${String(m).padStart(2, '0')}` : `${m} min`;
  if (o && m) return `${o} h ${m} min`;
  if (o) return `${o} h`;
  return `${m} min`;
}
export function oreDecimali(ore) {
  const o = Math.floor(ore), m = Math.round((ore - o) * 60);
  if (m === 60) return `${o + 1} h`;
  return m ? (o ? `${o} h ${m} min` : `${m} min`) : `${o} h`;
}
export const num = (x, dec = 1) => Number(x).toLocaleString('it-IT', { maximumFractionDigits: dec, minimumFractionDigits: 0 });

export function avviso(testo, ms = 2600) {
  const el = h('div.avviso', testo);
  document.getElementById('avvisi').append(el);
  setTimeout(() => el.remove(), ms);
}

/** Finestra modale. Ritorna {el, chiudi}. */
export function modale(contenuto, { larghezza, chiudibile = true, onChiudi } = {}) {
  const box = h('div.modale', { style: larghezza ? { width: `min(${larghezza}px, 100%)` } : null });
  const velo = h('div.velo', box);
  const chiudi = () => { velo.remove(); document.removeEventListener('keydown', esc_); onChiudi && onChiudi(); };
  const esc_ = (e) => { if (e.key === 'Escape' && chiudibile) chiudi(); };
  if (chiudibile) {
    box.append(h('button.btn.btn-chiaro.btn-piccolo.chiudi', { onclick: chiudi, title: 'Chiudi' }, '✕'));
    velo.addEventListener('mousedown', (e) => { if (e.target === velo) chiudi(); });
    document.addEventListener('keydown', esc_);
  }
  box.append(...[contenuto].flat(Infinity).filter((x) => x != null && x !== false));
  document.getElementById('strato-modali').append(velo);
  return { el: box, chiudi };
}

export function conferma(testo, { si = 'Sì', no = 'Annulla', pericolo = false } = {}) {
  return new Promise((ok) => {
    const m = modale([
      h('p', { style: { fontSize: '19px' } }, testo),
      h('div.riga-bottoni', { style: { justifyContent: 'flex-end' } },
        no === null ? null : h('button.btn.btn-chiaro', { onclick: () => { m.chiudi(); ok(false); } }, no), // no: null = solo il tasto "sì"
        h(`button.btn${pericolo ? '.btn-rosso' : ''}`, { onclick: () => { m.chiudi(); ok(true); } }, si)),
    ], { chiudibile: false });
  });
}

/** Copia negli appunti (funziona anche senza HTTPS). */
export async function copia(testo) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(testo); return true; }
  } catch (_) { /* uso il metodo vecchio */ }
  const ta = h('textarea', { style: { position: 'fixed', left: '-9999px', top: '0' } });
  ta.value = testo; document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.subito = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

export function confrontoNaturale(a, b) {
  return String(a).localeCompare(String(b), 'it', { numeric: true, sensitivity: 'base' });
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const enc = encodeURIComponent;
