// Stato dell'app: dati salvati in dati/*.json sul computer.
import { api } from './api.js';
import { debounce, oggiISO } from './util.js';

export const PREDEFINITE = {
  lettura: {
    font: 'Atkinson Hyperlegible', dimensione: 20, spazioLettere: 0.02, spazioParole: 0.08,
    interlinea: 1.7, larghezzaRiga: 60, sfondo: '#FBF6E9', testo: '#1F1F1F',
    evidenziazione: '#FFE58A', paroleChiave: '#7A3E00', termini: '#1D4F86', posizioneTesto: 0.4,
  },
  voce: { velocita: 1, scala13: true, pausaVirgolaAttiva: false, pausaVirgola: 150, pausaPunto: 600, pausaParagrafo: 1200, voceBrowser: '', motore: 'auto', motoreAudio: '', fermaDopoDomande: true },
  studio: {
    oreGiorno: 4, cuscinettoMinimoGiorni: 14, imprevistiPercento: 20, sogliaAfkMin: 3, limiteRispostaMin: 3,
    pdfSincronizzato: true, mappaSincronizzata: true, mantieniZoom: true, clicFraseLegge: true, seguiLettura: true,
    minutiRipassoGiorno: 20, maxSchedeRipasso: 20,
    algoritmoRipasso: 'fsrs', ritenzione: 0.9, // B38: 'fsrs' (adattivo) oppure 'fissi' (1, 3, 7, 15, 30, 60 giorni)
  },
  palestra: { minutiGiorno: 10, eserciziScheda: 12, nuovePerScheda: 3, voce: true, suoni: true }, // B68: Palestra delle parole (tempo a parte)
  interfaccia: { scuro: false, stileHome: 'bello', grandezza: 1, compensaZoom: true, schermoIntero: true }, // modo scuro di tutta l'app (sostituisce i colori di lettura)
  pomodoro: { attivo: true, modalita: 'classico', studio: 45, pausaBreve: 5, pausaLunga: 20, cicliPrimaDellaLunga: 2, suono: true, avviaInLezione: true,
    flowFrazione: 5, flowPausaMin: 3, flowPausaMax: 30, flowPromemoria: 90 }, // B37: Flowtime = pausa di 1/flowFrazione del tempo studiato
};

const copia = (o) => JSON.parse(JSON.stringify(o));

/** Unisce in profondità i valori salvati con quelli predefiniti (per campi nuovi). */
export function completa(val, base = PREDEFINITE) {
  const out = copia(base);
  for (const k of Object.keys(val || {})) {
    if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = { ...out[k], ...val[k] };
    else out[k] = val[k];
  }
  return out;
}

export const stato = {
  profilo: null,      // {nome, saluto, inizializzato, impostazioni, presetPredefinito, presetAttivo, congratulazioni}
  preset: [],         // [{id, nome, creato, valori}]
  progresso: null,    // {corsi:{cid:{lezioni:{lid:{...}}, piano, pianoSaltato}}, ultimo}
  risposte: null,     // {cid:{lid:{qid:{testo, aggiornata, storico}}}}
  vocabolario: null,  // {parole:{parola:{...}}}
  ripasso: null,      // {schede:{}, giorni:{}}
  tempo: {},          // dal server
  palestra: null,     // B68: {parole:{}, tempo:{}, giorni:{}, fase, xpTotale, prove:{}}
  sistema: null,
};

const salvatori = {};
function salvatore(nome) {
  if (!salvatori[nome]) {
    salvatori[nome] = debounce(() => api.put(`/api/dati/${nome}`, stato[nome]).catch((e) => console.error('Salvataggio', nome, e)), 600);
  }
  return salvatori[nome];
}
export function salva(nome, subito = false) {
  const s = salvatore(nome);
  if (subito) s.subito(); else s();
}
window.addEventListener('pagehide', () => {
  for (const n of Object.keys(salvatori)) salvatori[n].subito();
});

// ------------------------------------------------------------------ genere (B9)
// Solo per le poche scritte rivolte alla persona (saluto e complimenti). '' = non specificato → forma neutra.
export const GENERI = [['f', 'Femminile'], ['m', 'Maschile'], ['', 'Preferisco non specificare']];
export function gen(f, m, neutro, genere = stato.profilo?.genere) {
  return genere === 'f' ? f : genere === 'm' ? m : neutro;
}
export function testoSaluto(saluto = stato.profilo?.saluto, genere = stato.profilo?.genere) {
  return saluto === 'ciao' || saluto === 'Ciao' ? 'Ciao' : gen('Benvenuta', 'Benvenuto', 'Ti do il benvenuto', genere);
}
/** "Bravissima, Sara!" / "Bravissimo, Luca!" / "Ottimo lavoro, Alex!" */
export function complimento(nome = stato.profilo?.nome) {
  return `${gen('Bravissima', 'Bravissimo', 'Ottimo lavoro')}${nome ? ', ' + nome : ''}!`;
}

export async function caricaTutto() {
  const [profilo, preset, progresso, risposte, vocabolario, tempo, ripasso, sistema, stili, palestra] = await Promise.all([
    api.get('/api/dati/profilo'), api.get('/api/dati/preset'), api.get('/api/dati/progresso'),
    api.get('/api/dati/risposte'), api.get('/api/dati/vocabolario'), api.get('/api/dati/tempo'),
    api.get('/api/dati/ripasso'), api.sistema().catch(() => null), api.get('/api/dati/stili').catch(() => null),
    api.get('/api/dati/palestra').catch(() => null),
  ]);
  // B40/B41: test del livello delle lezioni e stili per creare le lezioni
  stato.stili = (stili && stili.stili) ? stili : { stili: [], test: [], predefinito: null };
  stato.profilo = profilo || { nome: '', genere: '', saluto: 'benvenuto', inizializzato: false, impostazioni: copia(PREDEFINITE) };
  // B9: profili vecchi senza genere → lo deduco dal saluto scelto allora
  if (stato.profilo.genere === undefined) {
    stato.profilo.genere = stato.profilo.saluto === 'Benvenuta' ? 'f' : stato.profilo.saluto === 'Benvenuto' ? 'm' : '';
  }
  if (/^benvenut[oa]$/i.test(stato.profilo.saluto || '')) stato.profilo.saluto = 'benvenuto';
  // B23: la scala della velocità è cambiata (1× = 1,3 reale): si riparte da 1×
  const vv = stato.profilo.impostazioni?.voce;
  if (vv && !vv.scala13) { vv.velocita = 1; vv.scala13 = true; }
  if (vv && vv.motoreAudio && vv.motoreAudio !== '__browser') vv.motoreAudio = '';
  stato.profilo.impostazioni = completa(stato.profilo.impostazioni);
  stato.preset = preset || [];
  stato.progresso = progresso || { corsi: {}, ultimo: null };
  stato.risposte = risposte || {};
  stato.vocabolario = vocabolario || { parole: {} };
  stato.tempo = tempo || {};
  stato.ripasso = (ripasso && ripasso.schede) ? ripasso : { schede: {}, giorni: {} };
  stato.sistema = sistema;
  stato.palestra = palestra || {}; // B68
}

export const imp = () => stato.profilo.impostazioni;

export function progressoCorso(cid) {
  const c = stato.progresso.corsi;
  if (!c[cid]) c[cid] = { lezioni: {}, piano: null, pianoSaltato: false };
  if (!c[cid].lezioni) c[cid].lezioni = {};
  return c[cid];
}
export function progressoLezione(cid, lid) {
  const pc = progressoCorso(cid);
  if (!pc.lezioni[lid]) pc.lezioni[lid] = { completata: false, letti: [] };
  return pc.lezioni[lid];
}

export function rispostaDi(cid, lid, qid) {
  return stato.risposte?.[cid]?.[lid]?.[qid] || null;
}
export function salvaRisposta(cid, lid, qid, testo) {
  const r = stato.risposte;
  r[cid] = r[cid] || {}; r[cid][lid] = r[cid][lid] || {};
  const prima = r[cid][lid][qid];
  const ora = new Date().toISOString();
  const voce = prima || { testo: '', storico: [] };
  // nello storico tengo la versione precedente se era diversa e di più di 10 minuti fa
  if (prima && prima.testo && prima.testo !== testo && Date.now() - new Date(prima.aggiornata).getTime() > 600000) {
    voce.storico = [...(voce.storico || []), { testo: prima.testo, data: prima.aggiornata }].slice(-10);
  }
  voce.testo = testo; voce.aggiornata = ora;
  r[cid][lid][qid] = voce;
  salva('risposte');
}

/** Secondi di studio attivo per una lezione (somma su tutti i giorni). */
export function secondiLezione(cid, lid) {
  let tot = 0;
  for (const g of Object.values(stato.tempo || {})) tot += g?.corsi?.[cid]?.lezioni?.[lid] || 0;
  return tot;
}
export function secondiOggi() { return stato.tempo?.[oggiISO()]?.totale || 0; }
/** B32: secondi di studio in tutto (di un corso, se indicato). */
export function secondiTotali(cid = null) {
  let tot = 0;
  for (const g of Object.values(stato.tempo || {})) tot += cid ? (g?.corsi?.[cid]?.totale || 0) : (g?.totale || 0);
  return tot;
}

/** Fattore di velocità personale: tempo reale / tempo stimato (ultime 10 lezioni completate). */
export function fattoreVelocita() {
  const voci = [];
  for (const [cid, c] of Object.entries(stato.progresso.corsi || {})) {
    for (const [lid, l] of Object.entries(c.lezioni || {})) {
      if (l.completata && l.minutiStimati && l.secondiReali > 60) voci.push({ data: l.completataIl, stima: l.minutiStimati * 60, reale: l.secondiReali });
    }
  }
  voci.sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const ultime = voci.slice(-10);
  if (ultime.length < 2) return { fattore: 1, lezioni: ultime.length };
  const f = ultime.reduce((s, v) => s + v.reale, 0) / ultime.reduce((s, v) => s + v.stima, 0);
  return { fattore: Math.min(2.5, Math.max(0.5, f)), lezioni: ultime.length };
}

export function nuovoId() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
