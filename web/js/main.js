// Avvio dell'app e navigazione tra le pagine.
import { caricaTutto, stato, imp, salva, complimento } from './stato.js';
import { applicaAspetto, impostaModoScuro } from './aspetto.js';
import { Attivita, testoTempo } from './attivita.js';
import { initPomodoro } from './pomodoro.js';
import { initSchermo } from './schermo.js';
import { h, modale, oggiISO } from './util.js';

const ROTTE = [
  [/^$/, () => import('./viste/home.js'), []],
  [/^inizializzazione$/, () => import('./viste/inizializzazione.js'), []],
  [/^impostazioni(?:\/([\w-]+))?$/, () => import('./viste/impostazioni.js'), ['sezione']],
  [/^corsi$/, () => import('./viste/corsi.js'), []],
  [/^corsi\/nuovo$/, () => import('./viste/aggiungi.js'), []],
  [/^corso\/([^/]+)\/aggiungi$/, () => import('./viste/aggiungi.js'), ['cid']],
  [/^corso\/([^/]+)$/, () => import('./viste/corso.js'), ['cid']],
  [/^corso\/([^/]+)\/piano$/, () => import('./viste/piano.js'), ['cid']],
  [/^corso\/([^/]+)\/domande$/, () => import('./viste/domande.js'), ['cid']],
  [/^corso\/([^/]+)\/statistiche$/, () => import('./viste/statistiche.js'), ['cid']],
  [/^corso\/([^/]+)\/lezione\/([^/]+)$/, () => import('./viste/lezione.js'), ['cid', 'lid']],
  [/^ripasso(?:\/([^/]+))?$/, () => import('./viste/ripasso.js'), ['cid']],
  [/^vocabolario$/, () => import('./viste/vocabolario.js'), []],
  [/^palestra$/, () => import('./viste/palestra.js'), []],
  [/^stili(?:\/([\w-]+))?$/, () => import('./viste/stili.js'), ['parte']],
];

let pulizia = null;
let numeroNavigazione = 0;

async function naviga() {
  const n = ++numeroNavigazione;
  const [percorso, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  if (typeof pulizia === 'function') { try { pulizia(); } catch (e) { console.error(e); } }
  pulizia = null;
  Attivita.ferma();
  document.getElementById('strato-modali').innerHTML = '';

  // primo avvio: inizializzazione obbligatoria
  if (!stato.profilo.inizializzato && percorso !== 'inizializzazione') { location.hash = '#/inizializzazione'; return; }

  const vista = document.getElementById('vista');
  for (const [re, carica, nomi] of ROTTE) {
    const m = percorso.match(re);
    if (!m) continue;
    const params = {};
    nomi.forEach((k, i) => { if (m[i + 1] !== undefined) params[k] = decodeURIComponent(m[i + 1]); });
    try {
      const mod = await carica();
      if (n !== numeroNavigazione) return;
      vista.innerHTML = '';
      window.scrollTo(0, 0);
      pulizia = await mod.mostra(vista, params, query);
    } catch (e) {
      console.error(e);
      vista.innerHTML = '';
      vista.append(h('div.pagina-stretta.scheda', h('h2', 'Qualcosa non ha funzionato'), h('p', String(e.message || e)),
        h('a.btn', { href: '#/' }, 'Torna alla Home')));
    }
    return;
  }
  location.hash = '#/';
}

function aggiornaTestata({ attivo, oggi, studio }) {
  const el = document.getElementById('tempo-oggi');
  el.textContent = testoTempo(oggi) + (studio && !attivo ? ' · in pausa' : '');
  el.classList.toggle('inattivo', studio && !attivo);
  controllaCongratulazioni(oggi);
}

function controllaCongratulazioni(oggi) {
  const p = stato.profilo;
  if (!p.inizializzato) return;
  const obiettivo = (imp().studio.oreGiorno || 4) * 3600;
  if (oggi >= obiettivo && p.congratulazioni !== oggiISO()) {
    p.congratulazioni = oggiISO();
    salva('profilo');
    festeggia(complimento(p.nome), `Hai completato le tue ${imp().studio.oreGiorno} ore di studio di oggi. Ottimo lavoro!`);
  }
}

export function festeggia(titolo, testo) {
  const m = modale(h('div.festa', h('div.emoji', '🎉'), h('h2', titolo), h('p', { style: { fontSize: '20px' } }, testo),
    h('button.btn.btn-grande', { onclick: () => m.chiudi() }, 'Grazie!')));
}

async function avvio() {
  try {
    await caricaTutto();
  } catch (e) {
    document.getElementById('vista').append(h('div.pagina-stretta.scheda', h('h2', 'Il server non risponde'),
      h('p', 'Assicurati che la finestra nera "Apprendimento Guidato" sia aperta (doppio clic su AVVIA.bat), poi ricarica la pagina.')));
    return;
  }
  impostaModoScuro(imp().interfaccia?.scuro);
  applicaAspetto(imp().lettura);
  initSchermo(); // zoom di Chrome annullato, Ctrl+/Ctrl− sul testo, schermo intero
  document.getElementById('btn-tema').addEventListener('click', () => {
    imp().interfaccia.scuro = !imp().interfaccia.scuro;
    impostaModoScuro(imp().interfaccia.scuro);
    applicaAspetto(imp().lettura);
    salva('profilo');
  });
  initPomodoro();
  // B53: tasto 🔄 degli aggiornamenti: si accende se c'è una versione nuova (controllo a ogni avvio)
  import('./api.js').then(({ api }) => api.get('/api/aggiornamenti')).then((r) => {
    const b = document.getElementById('btn-aggiornamenti');
    if (!b) return;
    if (!r.configurato) { b.title = 'Aggiornamenti (non ancora collegati a GitHub)'; return; }
    if (r.nuova) { b.classList.add('nuova-versione'); b.title = `È uscita la versione ${r.ultima} dell'app: clicca per aggiornare`; b.textContent = '🔄 Nuova versione'; }
    else b.title = `Versione ${r.versione}: è l'ultima versione`;
  }).catch(() => {});
  import("./requisiti.js").then((m) => m.leggi().then((r) => { if (r.in_corso) m.segui(); })).catch(() => {}); // B34: download ancora in corso
  Attivita.ascolta(aggiornaTestata);
  aggiornaTestata({ attivo: false, oggi: Attivita.oggi(), studio: false });
  window.addEventListener('hashchange', naviga);
  naviga();
}

avvio();
