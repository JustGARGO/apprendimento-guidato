// Dimensioni dello schermo (zoom), Ctrl+ / Ctrl−, schermo intero, testata compatta.
// - Lo zoom di Chrome (Ctrl+ fatto per sbaglio, o rimasto da altri siti) viene annullato: l'app si vede
//   sempre alla grandezza scelta in Impostazioni → Schermo ("Grandezza dei comandi", 100% di base).
// - Ctrl+ / Ctrl− / Ctrl+rotellina dentro l'app ingrandiscono SOLO il testo da leggere, non i bottoni.
// - All'avvio l'app va a schermo intero (al primo clic: i browser non lo permettono prima).
import { imp, salva } from './stato.js';
import { applicaAspetto } from './aspetto.js';
import { h } from './util.js';

const LIVELLI_CHROME = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const SCALE_WINDOWS = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4];
let scalaAttuale = 1;

/** Lo zoom del browser (1 = 100%). Se la misura è incerta (pannelli laterali aperti, finestra strana) dice 1. */
export function zoomBrowser() {
  const r = window.outerWidth / window.innerWidth;
  if (!r || !isFinite(r)) return 1;
  const z = LIVELLI_CHROME.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
  if (Math.abs(z - r) > 0.04 * z) return 1;
  const sistema = window.devicePixelRatio / z; // la scala di Windows che ne risulta deve essere una di quelle vere
  if (!SCALE_WINDOWS.some((s) => Math.abs(s - sistema) < 0.03)) return 1;
  return z;
}

/** Fattore con cui è rimpicciolita/ingrandita la pagina dall'app (serve per posizionare i menu sui punti del mouse). */
export const scala = () => scalaAttuale;

export function applicaScala() {
  const i = imp().interfaccia;
  const zb = i.compensaZoom === false ? 1 : zoomBrowser();
  const z = (i.grandezza || 1) / zb;
  scalaAttuale = Math.abs(z - 1) < 0.01 ? 1 : z;
  const root = document.documentElement;
  root.style.zoom = scalaAttuale === 1 ? '' : String(scalaAttuale);
  // le altezze "a tutto schermo" (vh) con lo zoom vanno ricalcolate a mano
  root.style.setProperty('--vh', `${window.innerHeight / scalaAttuale / 100}px`);
  return { zoomBrowser: zb, scala: scalaAttuale };
}

// ------------------------------------------------------------ Ctrl+ / Ctrl−: solo il testo
function cambiaTesto(d) {
  const l = imp().lettura;
  if (d === 0) l.dimensione = 20;
  else l.dimensione = Math.max(12, Math.min(60, Math.round(l.dimensione + d)));
  applicaAspetto(l);
  salva('profilo');
  mostraEtichetta(`🔠 Testo: ${l.dimensione} px   (Ctrl 0 = come all'inizio)`);
  window.dispatchEvent(new Event('testo-ridimensionato'));
}

let etichetta = null, timerEtichetta = 0;
function mostraEtichetta(t) {
  if (!etichetta) { etichetta = h('div.etichetta-zoom'); document.body.append(etichetta); }
  etichetta.textContent = t;
  etichetta.classList.add('vista');
  clearTimeout(timerEtichetta);
  timerEtichetta = setTimeout(() => etichetta.classList.remove('vista'), 1600);
}

function ascoltaTasti() {
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key;
    if (k === '+' || k === '=' || e.code === 'NumpadAdd') { e.preventDefault(); cambiaTesto(+2); }
    else if (k === '-' || k === '_' || e.code === 'NumpadSubtract') { e.preventDefault(); cambiaTesto(-2); }
    else if (k === '0' || e.code === 'Numpad0') { e.preventDefault(); cambiaTesto(0); }
  }, { capture: true });
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    if (e.target.closest?.('.pdf-corpo')) { e.preventDefault(); return; } // sulle slide e sulla mappa Ctrl+rotellina fa il loro zoom
    e.preventDefault();
    cambiaTesto(e.deltaY < 0 ? +1 : -1);
  }, { passive: false, capture: true });
}

// ------------------------------------------------------------ schermo intero
const aSchermoIntero = () => !!document.fullscreenElement || window.matchMedia('(display-mode: fullscreen)').matches
  || (window.outerHeight >= screen.height && window.outerWidth >= screen.width && window.innerHeight * zoomBrowser() >= screen.height - 2);

function schermoIntero() {
  let scritta = null;
  const mostraScritta = () => {
    scritta?.remove();
    scritta = h('div.scritta-schermo-intero', 'Schermo intero · per uscire premi Esc (o F11)');
    document.body.append(scritta);
    setTimeout(() => scritta?.classList.add('via'), 4500);
    setTimeout(() => { scritta?.remove(); scritta = null; }, 5500);
  };
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) mostraScritta();
    else sessionStorage.setItem('uscitoSchermoIntero', '1'); // è uscita apposta: non ci torno fino al prossimo avvio
  });
  const prova = () => {
    if (imp().interfaccia.schermoIntero === false || sessionStorage.getItem('uscitoSchermoIntero') || aSchermoIntero()) return;
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  };
  // i browser permettono lo schermo intero solo dopo un clic o un tasto: lo chiedo al primo
  window.addEventListener('click', prova, { capture: true });
  window.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key !== 'Escape' && e.key !== 'F11') prova(); }, { capture: true });
  // avviata già a schermo intero (Chrome aperto da AVVIA.bat con --start-fullscreen): mostro comunque come uscire
  setTimeout(() => { if (aSchermoIntero() && !sessionStorage.getItem('scrittaVista')) { sessionStorage.setItem('scrittaVista', '1'); mostraScritta(); } }, 800);
}

// ------------------------------------------------------------ testata compatta
function testata() {
  const t = document.getElementById('testata');
  if (!t) return;
  // B61: si vedono solo i timer; "⋯" (o il mouse sopra) mostra Home, modo scuro, aggiornamenti e impostazioni
  document.getElementById('btn-altro')?.addEventListener('click', () => t.classList.toggle('aperta'));
  t.addEventListener('click', (e) => { if (e.target.closest('a')) t.classList.remove('aperta'); });
  const aggiorna = () => (t.matches(':hover') || t.classList.contains('aperta')) ? null : document.documentElement.style.setProperty('--largh-testata', `${Math.ceil(t.getBoundingClientRect().width / scalaAttuale)}px`);
  new ResizeObserver(aggiorna).observe(t);
  aggiorna();
}

export function initSchermo() {
  applicaScala();
  let attesa = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(attesa); attesa = requestAnimationFrame(() => applicaScala()); });
  ascoltaTasti();
  schermoIntero();
  testata();
}

export { cambiaTesto };
