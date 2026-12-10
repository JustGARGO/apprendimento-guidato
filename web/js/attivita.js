// Tempo di studio ATTIVO: conta solo nelle schermate di studio e solo se la persona sta facendo qualcosa.
import { stato, imp, secondiOggi } from './stato.js';
import { oggiISO, durata } from './util.js';

const PASSO = 5; // secondi
let contesto = null;        // {corso, lezione} quando si è in una schermata di studio
let ultimaAttivita = Date.now();
let pendenti = [];          // [{data, corso, lezione, secondi}]
let ultimoInvio = Date.now();
const fontiExtra = new Set(); // funzioni che dicono se c'è attività "passiva" (voce che legge, registrazione)
const ascoltatori = new Set();
let ultimoMovimento = 0;
let inPausa = () => false;  // impostato dal pomodoro

export const Attivita = {
  inizia(ctx) { contesto = ctx; ultimaAttivita = Date.now(); notifica(); },
  ferma() { invia(); contesto = null; notifica(); },
  get contesto() { return contesto; },
  segnala() { ultimaAttivita = Date.now(); },
  aggiungiFonte(fn) { fontiExtra.add(fn); return () => fontiExtra.delete(fn); },
  ascolta(fn) { ascoltatori.add(fn); return () => ascoltatori.delete(fn); },
  impostaPausa(fn) { inPausa = fn; },
  attivoOra,
  oggi() { return secondiOggi() + pendenti.reduce((s, p) => s + (p.data === oggiISO() ? p.secondi : 0), 0); },
  invia,
};

function attivoOra() {
  if (!contesto) return false;
  if (inPausa()) return false;
  const extra = [...fontiExtra].some((f) => { try { return f(); } catch (_) { return false; } });
  if (extra) return true;
  if (document.hidden) return false;
  const soglia = (imp().studio.sogliaAfkMin || 3) * 60000;
  return Date.now() - ultimaAttivita < soglia;
}

function notifica() {
  const attivo = attivoOra();
  for (const f of ascoltatori) f({ attivo, oggi: Attivita.oggi(), studio: !!contesto });
}

function tick() {
  if (contesto && attivoOra()) {
    const data = oggiISO();
    const ultimo = pendenti[pendenti.length - 1];
    if (ultimo && ultimo.data === data && ultimo.corso === contesto.corso && ultimo.lezione === contesto.lezione) ultimo.secondi += PASSO;
    else pendenti.push({ data, corso: contesto.corso || null, lezione: contesto.lezione || null, secondi: PASSO });
  }
  if (Date.now() - ultimoInvio > 30000) invia();
  notifica();
}

export async function invia(beacon = false) {
  ultimoInvio = Date.now();
  if (!pendenti.length) return;
  const da = pendenti; pendenti = [];
  // aggiorno subito la copia locale
  for (const p of da) {
    const g = stato.tempo[p.data] = stato.tempo[p.data] || { totale: 0, corsi: {} };
    g.totale += p.secondi;
    const c = g.corsi[p.corso || '_altro'] = g.corsi[p.corso || '_altro'] || { totale: 0, lezioni: {} };
    c.totale += p.secondi;
    if (p.lezione) c.lezioni[p.lezione] = (c.lezioni[p.lezione] || 0) + p.secondi;
  }
  const corpo = JSON.stringify(da);
  if (beacon && navigator.sendBeacon) { navigator.sendBeacon('/api/tempo', new Blob([corpo], { type: 'application/json' })); return; }
  try {
    await fetch('/api/tempo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo });
  } catch (e) {
    console.warn('Tempo non inviato, riprovo', e);
    // annullo l'aggiornamento locale e rimetto in coda
    for (const p of da) {
      const g = stato.tempo[p.data]; g.totale -= p.secondi;
      const c = g.corsi[p.corso || '_altro']; c.totale -= p.secondi;
      if (p.lezione) c.lezioni[p.lezione] -= p.secondi;
    }
    pendenti = da.concat(pendenti);
  }
}

// eventi che contano come attività
for (const ev of ['keydown', 'mousedown', 'wheel', 'scroll', 'touchstart', 'selectionchange']) {
  window.addEventListener(ev, () => { ultimaAttivita = Date.now(); }, { passive: true, capture: true });
}
window.addEventListener('mousemove', () => {
  const t = Date.now();
  if (t - ultimoMovimento > 2000) { ultimoMovimento = t; ultimaAttivita = t; }
}, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) invia(true); notifica(); });
window.addEventListener('pagehide', () => invia(true));
setInterval(tick, PASSO * 1000);

/** Testo del riquadro in alto. */
export function testoTempo(oggi) {
  const obiettivo = (imp().studio.oreGiorno || 4) * 3600;
  const resta = Math.max(0, obiettivo - oggi);
  return resta > 0 ? `⏱ Oggi ${durata(oggi, true)} · mancano ${durata(resta, true)}` : `⏱ Oggi ${durata(oggi, true)} · obiettivo raggiunto 🎉`;
}
