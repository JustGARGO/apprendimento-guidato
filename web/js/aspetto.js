// Aspetto del testo: font, dimensioni, spazi, colori.

export const FONT = [
  { nome: 'Atkinson Hyperlegible', css: '"Atkinson Hyperlegible", Verdana, sans-serif', nota: 'progettato per chi legge con fatica' },
  { nome: 'Lexend', css: 'Lexend, Verdana, sans-serif', nota: 'lettere larghe e regolari' },
  { nome: 'OpenDyslexic', css: 'OpenDyslexic, Verdana, sans-serif', nota: 'lettere "pesanti" in basso' },
  { nome: 'Verdana', css: 'Verdana, Geneva, sans-serif', nota: 'classico, molto leggibile' },
  { nome: 'Arial', css: 'Arial, Helvetica, sans-serif', nota: 'semplice' },
  { nome: 'Tahoma', css: 'Tahoma, Verdana, sans-serif', nota: 'compatto' },
  { nome: 'Segoe UI', css: '"Segoe UI", Roboto, sans-serif', nota: 'quello di Windows' },
  { nome: 'Georgia', css: 'Georgia, "Times New Roman", serif', nota: 'con le "grazie"' },
  { nome: 'Comic Sans MS', css: '"Comic Sans MS", "Comic Neue", cursive', nota: 'informale' },
];

// B45: ogni tema ha i suoi colori per frase letta, parole chiave e parole del glossario.
// Sfondo chiaro → scritte scure, evidenziazione chiara ma più scura dello sfondo; sfondo scuro → il contrario.
const CHIARO = { evidenziazione: '#FFE58A', paroleChiave: '#7A3E00', termini: '#1D4F86' };
export const TEMI = [
  { nome: 'Crema', sfondo: '#FBF6E9', testo: '#1F1F1F', ...CHIARO },
  { nome: 'Bianco', sfondo: '#FFFFFF', testo: '#222222', ...CHIARO },
  { nome: 'Seppia', sfondo: '#F4ECD8', testo: '#3B2F22', ...CHIARO, evidenziazione: '#F6D873' },
  { nome: 'Azzurro', sfondo: '#E8F1FA', testo: '#1C2733', ...CHIARO, termini: '#1B4A80' },
  { nome: 'Verde chiaro', sfondo: '#EAF5E6', testo: '#1E2A1C', ...CHIARO },
  { nome: 'Giallo pallido', sfondo: '#FFF9D6', testo: '#2A2618', ...CHIARO, evidenziazione: '#FFE070' },
  { nome: 'Grigio chiaro', sfondo: '#EDEDED', testo: '#1A1A1A', ...CHIARO },
  { nome: 'Scuro', sfondo: '#1E2124', testo: '#E8E6E1', evidenziazione: '#4D4220', paroleChiave: '#F2C38E', termini: '#A8CBF0' },
];

export const fontCss = (nome) => (FONT.find((f) => f.nome === nome) || { css: `"${nome}", sans-serif` }).css;

/** Posizione del testo nella lezione: 0 = tutto a sinistra, 0,5 = al centro dello spazio libero, 1 = vicino alle slide. */
export const descriviPosizione = (x) => `${Math.round(x * 100)}% – ${x < 0.05 ? 'tutto a sinistra' : x < 0.3 ? 'un po\' spostato' : x < 0.45 ? 'quasi al centro' : x <= 0.55 ? 'al centro' : 'verso le slide'}`;

/** Stile CSS (variabili) per un insieme di impostazioni di lettura. */
export function variabili(l) {
  return {
    '--font': fontCss(l.font),
    '--font-size': `${l.dimensione}px`,
    '--letter-spacing': `${l.spazioLettere}em`,
    '--word-spacing': `${l.spazioParole}em`,
    '--line-height': String(l.interlinea),
    '--line-width': `${l.larghezzaRiga}ch`,
    '--posizione-testo': String(l.posizioneTesto ?? 0.4),
    '--margine-min': (l.posizioneTesto ?? 0.4) > 0 ? '3%' : '0px',
    ...coloriLeggibili(l),
  };
}

// ---------------------------------------------------------------- B45: colori sempre leggibili
const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
export function contrasto(a, b) { const x = rgb(a), y = rgb(b); if (!x || !y) return 21; const l1 = lum(x), l2 = lum(y); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
const mescola = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
/** Avvicina "colore" al bianco o al nero finché non ha almeno "min" di contrasto con "sfondo". */
export function leggibile(colore, sfondo, min = 4.5) {
  if (!rgb(colore) || !rgb(sfondo)) return colore;
  const verso = scuro(sfondo) ? '#FFFFFF' : '#000000';
  let c = colore;
  for (let t = 0.1; contrasto(c, sfondo) < min && t <= 1.001; t += 0.1) c = mescola(colore, verso, t);
  return c;
}
/** Evidenziazione: diversa dallo sfondo ma con il testo sempre ben leggibile sopra. */
function evidenziazioneLeggibile(hl, sfondo, testo) {
  if (!rgb(hl) || !rgb(sfondo) || !rgb(testo)) return hl;
  let c = hl;
  for (let t = 0.1; contrasto(testo, c) < 4.5 && t <= 1.001; t += 0.1) c = mescola(hl, sfondo, t); // troppo simile al testo → verso lo sfondo
  if (contrasto(c, sfondo) < 1.15) c = mescola(sfondo, scuro(sfondo) ? '#FFFFFF' : '#000000', 0.14); // invisibile → un po' più chiaro/scuro dello sfondo
  return c;
}
function coloriLeggibili(l) {
  const bg = l.sfondo;
  const tema = TEMI.find((t) => t.sfondo.toLowerCase() === (bg || '').toLowerCase());
  const base = scuro(bg) ? TEMI[TEMI.length - 1] : (tema || TEMI[0]);
  const fg = leggibile(l.testo, bg, 7);
  return {
    '--bg': bg,
    '--fg': fg,
    '--hl': evidenziazioneLeggibile(l.evidenziazione || base.evidenziazione, bg, fg),
    '--kw': leggibile(l.paroleChiave || base.paroleChiave, bg, 4.5),
    '--term': leggibile(l.termini || base.termini, bg, 4.5),
  };
}

export function applicaStile(el, l) {
  for (const [k, v] of Object.entries(variabili(l))) el.style.setProperty(k, v);
}

/** Applica le impostazioni di lettura a tutta l'app. */
export const COLORI_SCURI = { sfondo: '#1B1D21', testo: '#E3E3E3', evidenziazione: '#4D4220', paroleChiave: '#F2C38E', termini: '#A8CBF0' };
let modoScuro = false;
export function impostaModoScuro(v) { modoScuro = !!v; }
export function inModoScuro() { return modoScuro; }

export function applicaAspetto(l) {
  // nel modo scuro valgono i colori scuri scelti dall'utente (Impostazioni → Lettura), se ci sono
  const eff = modoScuro ? { ...l, ...COLORI_SCURI, ...(l.coloriScuri || {}) } : l;
  applicaStile(document.documentElement, eff);
  document.documentElement.classList.toggle('tema-scuro', scuro(eff.sfondo));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', eff.sfondo);
  const b = document.getElementById('btn-tema');
  if (b) { b.textContent = modoScuro ? '☀️' : '🌙'; b.title = modoScuro ? 'Torna ai colori chiari' : 'Modo scuro'; }
}

export function scuro(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) < 110;
}

export const TESTO_CAMPIONE = 'La memoria non è un archivio fermo. Ogni volta che ricordiamo qualcosa, il cervello ricostruisce l\'informazione usando pezzi diversi: immagini, parole, emozioni. Per questo due persone possono ricordare in modo eterogeneo lo stesso episodio, cioè in modi molto diversi tra loro. Studiare bene significa aiutare il cervello a ritrovare le informazioni: ripetere a voce, fare esempi, collegare le idee.';
