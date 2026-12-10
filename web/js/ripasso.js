// Logica del ripasso con ripetizione spaziata (intervalli 1, 3, 7, 15, 30 giorni, poi 60).
import { stato, salva, imp } from './stato.js';
import { oggiISO, aggiungiGiorni, diffGiorni } from './util.js';
import { FATTORE_INTERVALLO } from './difficolta.js';
import { aggiorna as aggiornaFsrs, giorniPerRitenzione, daIntervalliFissi, VOTO } from './fsrs.js';

export const INTERVALLI = [1, 3, 7, 15, 30, 60];
export const NOMI_PASSI = ['1 giorno', '3 giorni', '7 giorni', '15 giorni', '1 mese', 'consolidata'];

const R = () => stato.ripasso;
export const chiave = (cid, lid, qid) => `${cid}|${lid}|${qid}`;

/** Inserisce una domanda nel ripasso (se non c'è già). Il primo ripasso è domani. */
export function aggiungiScheda(cid, lid, q) {
  const k = chiave(cid, lid, q.id);
  if (R().schede[k]) return false;
  R().schede[k] = {
    corso: cid, lezione: lid, domanda: q.id, blocco: q.blocco || null, tipo: q.tipo || 'paragrafo', testo: q.testo,
    passo: 0, prossimo: aggiungiGiorni(oggiISO(), 1), errori: 0, storico: [], creata: oggiISO(),
    difficolta: R().difficolta?.[k] || 0,
  };
  salva('ripasso');
  return true;
}

const peso = (s) => (s.tipo === 'esame' ? 2 : 1);

/** Elenco delle schede di oggi (calcolato una volta al giorno, poi fisso). */
export function elencoOggi() {
  const oggi = oggiISO();
  const g = R().giorni[oggi];
  if (g && g.elenco) return g.elenco.filter((k) => R().schede[k]);
  const dovute = Object.entries(R().schede).filter(([, s]) => s.prossimo <= oggi);
  dovute.sort(([, a], [, b]) => (diffGiorni(b.prossimo, oggi) - diffGiorni(a.prossimo, oggi))
    || ((b.difficolta || 3) - (a.difficolta || 3)) || (b.errori - a.errori));
  const max = imp().studio.maxSchedeRipasso || 20;
  const elenco = [];
  let tot = 0;
  for (const [k, s] of dovute) {
    if (tot + peso(s) > max && elenco.length) continue; // le altre restano "dovute" e slittano a domani
    elenco.push(k); tot += peso(s);
  }
  R().giorni[oggi] = { elenco, fatte: [] };
  if (elenco.length) salva('ripasso');
  return elenco;
}

export function statoOggi(cid = null) {
  const oggi = oggiISO();
  const elenco = elencoOggi().filter((k) => !cid || R().schede[k].corso === cid);
  const fatte = (R().giorni[oggi]?.fatte || []).filter((k) => elenco.includes(k));
  const minuti = elenco.filter((k) => !fatte.includes(k)).reduce((s, k) => s + (R().schede[k].tipo === 'esame' ? 4 : 1.5), 0);
  return { totale: elenco.length, fatte: fatte.length, completato: elenco.length > 0 && fatte.length >= elenco.length, daFare: elenco.filter((k) => !fatte.includes(k)), minuti: Math.ceil(minuti) };
}

/** Giorni fino al prossimo ripasso: l'intervallo del passo, un po' più corto per le domande votate difficili (B21). */
export function intervallo(s) {
  if (s.fsrs && s.ultimoIntervallo) return s.ultimoIntervallo;
  const base = INTERVALLI[s.passo];
  return Math.max(1, Math.round(base * (FATTORE_INTERVALLO[s.difficolta || 0] || 1)));
}

export const usaFsrs = () => (imp().studio.algoritmoRipasso || 'fsrs') === 'fsrs';
/** Il "passo" (per statistiche e grafici) che corrisponde a un intervallo in giorni. */
const passoDaGiorni = (g) => Math.min(INTERVALLI.length - 1, INTERVALLI.filter((x) => x < g).length);

/** B38: aggiorna la scheda con FSRS. */
function esitoFsrs(s, esito, oggi) {
  const ultimo = s.storico.length ? s.storico[s.storico.length - 1].data : null;
  const t = ultimo ? Math.max(0, -diffGiorni(oggi, ultimo)) : 0;
  let fs = s.fsrs;
  if (!fs && ultimo) fs = daIntervalliFissi(intervallo(s), s.errori, s.difficolta); // scheda che arriva dagli intervalli fissi
  const G = VOTO[esito] || 3;
  // il voto di difficoltà dato dalla studentessa/dallo studente (B21) sposta un poco la difficoltà FSRS
  const nuovo = aggiornaFsrs(fs, G, t);
  if (s.difficolta) nuovo.D = Math.min(10, Math.max(1, nuovo.D * 0.8 + (1 + (s.difficolta - 1) * 2.25) * 0.2));
  s.fsrs = { S: Math.round(nuovo.S * 100) / 100, D: Math.round(nuovo.D * 100) / 100 };
  const g = giorniPerRitenzione(nuovo.S, imp().studio.ritenzione || 0.9);
  s.ultimoIntervallo = g;
  s.passo = passoDaGiorni(g);
  if (esito === 'no') s.errori += 1;
  return g;
}

/** Registra l'esito di una scheda: 'bene' | 'parte' | 'no'. */
export function registraEsito(k, esito, risposta, secondi) {
  const s = R().schede[k];
  if (!s) return;
  const oggi = oggiISO();
  if (usaFsrs()) {
    let g = esitoFsrs(s, esito, oggi);
    // se c'è la data dell'esame, l'ultimo ripasso non deve cadere dopo: al massimo 2 giorni prima dell'esame
    const esame = stato.progresso.corsi?.[s.corso]?.piano?.dataEsame;
    if (esame) { const mancano = diffGiorni(oggi, esame); if (mancano > 3 && g > mancano - 2) { g = mancano - 2; s.ultimoIntervallo = g; } }
    s.prossimo = aggiungiGiorni(oggi, g);
  } else {
    if (esito === 'bene') s.passo = Math.min(INTERVALLI.length - 1, s.passo + 1);
    else if (esito === 'no') { s.passo = 0; s.errori += 1; }
    // 'parte': stesso passo, stesso intervallo
    delete s.ultimoIntervallo;
    s.prossimo = aggiungiGiorni(oggi, intervallo(s));
  }
  s.storico.push({ data: oggi, esito, risposta: (risposta || '').slice(0, 4000), secondi: Math.round(secondi || 0) });
  if (s.storico.length > 30) s.storico = s.storico.slice(-30);
  const g = R().giorni[oggi] = R().giorni[oggi] || { elenco: [], fatte: [] };
  if (!g.fatte.includes(k)) g.fatte.push(k);
  salva('ripasso');
}

/** Giorni consecutivi con il ripasso completato (oggi conta solo se già fatto). */
export function serie() {
  let n = 0;
  let giorno = oggiISO();
  const g0 = R().giorni[giorno];
  if (!(g0 && g0.elenco?.length && g0.fatte.length >= g0.elenco.length)) giorno = aggiungiGiorni(giorno, -1);
  for (let i = 0; i < 1000; i++) {
    const g = R().giorni[giorno];
    if (!g || !g.elenco) break;
    if (g.elenco.length === 0) { giorno = aggiungiGiorni(giorno, -1); continue; } // niente da fare: non interrompe
    if (g.fatte.length < g.elenco.length) break;
    n += 1; giorno = aggiungiGiorni(giorno, -1);
  }
  return n;
}

export function statistiche(cid = null) {
  const schede = Object.entries(R().schede).filter(([, s]) => !cid || s.corso === cid);
  const perPasso = INTERVALLI.map(() => 0);
  let bene = 0, tot = 0;
  const limite = aggiungiGiorni(oggiISO(), -30);
  const difficili = {};
  for (const [, s] of schede) {
    perPasso[s.passo] += 1;
    for (const e of s.storico) {
      if (e.data >= limite) { tot += 1; if (e.esito === 'bene') bene += 1; }
    }
    if (s.errori > 0) {
      const kp = `${s.corso}|${s.lezione}|${s.blocco || ''}`;
      difficili[kp] = difficili[kp] || { corso: s.corso, lezione: s.lezione, blocco: s.blocco, errori: 0, esempi: [] };
      difficili[kp].errori += s.errori;
      if (difficili[kp].esempi.length < 2) difficili[kp].esempi.push(s.testo);
    }
  }
  const prossimi = [];
  for (let i = 1; i <= 7; i++) {
    const d = aggiungiGiorni(oggiISO(), i);
    prossimi.push({ data: d, n: schede.filter(([, s]) => s.prossimo === d).length });
  }
  return {
    totale: schede.length, perPasso, percentualeBene: tot ? Math.round((bene / tot) * 100) : null, risposte30: tot,
    serie: serie(), difficili: Object.values(difficili).sort((a, b) => b.errori - a.errori).slice(0, 8), prossimi,
  };
}
