// B68 – Palestra delle parole: esercizi sul vocabolario italiano, a schede (come Duolingo), con ripetizione spaziata.
//
// Il database (cartella web/parole/, una fase = 50 parole) per ogni parola ha: due definizioni, sinonimi, contrari,
// 5 frasi con la parola al posto giusto e 3 frasi in cui è usata male. Da questi dati l'app costruisce ~25 esercizi
// diversi per parola, di 9 tipi (vedi TIPI): così non si impara a memoria "l'esercizio", ma la parola.
//
// Livello di una parola (0–5):
//   0 = non ancora vista · 1 = presentata · 2–4 = la sto imparando · 5 = padroneggiata.
//   Una risposta giusta fa salire di 1 (dal livello 3 in su servono esercizi "difficili": frase giusta, testo bucato,
//   sinonimi, contrari); una sbagliata fa scendere di 1. Il livello 5 si raggiunge solo con almeno 6 risposte giuste
//   date in 2 giorni diversi (il sonno fissa i ricordi: una parola "saputa" solo oggi non è ancora imparata).
// Dopo il livello 5 la parola entra nel ripasso a lungo termine con FSRS (lo stesso algoritmo del ripasso delle lezioni):
// torna poco prima di essere dimenticata, dopo giorni, poi settimane, poi mesi. Se la sbagli torna al livello 4.
//
// Fasi: si studiano le 50 parole di una fase; quando sono tutte padroneggiate c'è la "prova della fase" (20 esercizi,
// almeno l'80%) che apre la fase dopo. Ogni scheda finisce con qualche ripasso di parole vecchie; ogni 4 schede (o se
// le parole vecchie da ripassare sono tante) la scheda successiva è un ripasso obbligatorio delle fasi passate.
import { stato, imp, salva } from './stato.js';
import { api } from './api.js';
import { oggiISO, aggiungiGiorni, diffGiorni } from './util.js';
import { aggiorna as aggiornaFsrs, giorniPerRitenzione } from './fsrs.js';

export const TIPI = {
  significato: { nome: 'Che cosa vuol dire?', peso: 1 },
  inverso: { nome: 'Qual è la parola?', peso: 1 },
  ascolta: { nome: 'Ascolta e riconosci', peso: 1 },
  veroFalso: { nome: 'Usata bene o male?', peso: 1 },
  sinonimo: { nome: 'Parola simile', peso: 2 },
  contrario: { nome: 'Il contrario', peso: 2 },
  usoGiusto: { nome: 'La frase giusta', peso: 3 },
  buco: { nome: 'Testo bucato', peso: 3 },
  abbina: { nome: 'Collega parole e significati', peso: 2 },
};
// che esercizi si fanno a ogni livello: dai più facili (riconoscere) ai più difficili (usare la parola)
const TIPI_LIVELLO = {
  1: ['significato', 'ascolta', 'inverso'],
  2: ['veroFalso', 'sinonimo', 'significato', 'inverso'],
  3: ['usoGiusto', 'buco', 'sinonimo', 'contrario'],
  4: ['buco', 'usoGiusto', 'veroFalso', 'contrario', 'inverso'],
  5: ['buco', 'usoGiusto', 'sinonimo', 'inverso', 'veroFalso', 'contrario', 'significato'],
};
export const PADRONANZA = 5;
export const PAROLE_PER_FASE = 50;
const SOGLIA_PROVA = 0.8;
const DOMANDE_PROVA = 20;

// ------------------------------------------------------------------ database delle parole
let DB = null;
export async function caricaParole() {
  if (DB) return DB;
  const r = await api.get('/api/palestra/parole');
  const perId = new Map();
  for (const f of r.fasi) for (const p of f.parole) { p.id = p.parola; p.fase = f.fase; perId.set(p.id, p); }
  DB = { fasi: r.fasi, perId, tutte: [...perId.values()] };
  return DB;
}
export const parola = (id) => DB?.perId.get(id);

// ------------------------------------------------------------------ dati della persona (dati/palestra.json)
export function dati() {
  if (!stato.palestra) stato.palestra = {};
  const d = stato.palestra;
  d.parole = d.parole || {};       // id → {liv, giusti, sbagliati, errori, tipi, giorni, introdotta, ultimo, fs, prossimo}
  d.tempo = d.tempo || {};         // data → secondi (tempo a parte rispetto allo studio)
  d.giorni = d.giorni || {};       // data → {esercizi, giusti, schede, xp}
  d.fase = d.fase || 1;
  d.xpTotale = d.xpTotale || 0;
  d.schedeDaRipasso = d.schedeDaRipasso || 0;
  d.prove = d.prove || {};         // fase → {migliore, superata, data}
  return d;
}
const st = (id) => dati().parole[id];
const nuovoStato = () => ({ liv: 1, giusti: 0, sbagliati: 0, errori: 0, tipi: {}, giorni: [], introdotta: oggiISO(), ultimo: null, fs: null, prossimo: null });
const giornoOggi = () => { const g = dati().giorni; return (g[oggiISO()] = g[oggiISO()] || { esercizi: 0, giusti: 0, schede: 0, xp: 0 }); };
const giorniTra = (a, b) => diffGiorni(a, b);
const piuGiorni = (iso, n) => aggiungiGiorni(iso, n);

// ------------------------------------------------------------------ utilità
export const mescola = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const uno = (a) => a[Math.floor(Math.random() * a.length)];
/** "Il {compromesso} è..." → testo con la parola, oppure con il buco. */
export const riempi = (frase) => frase.replace(/\{([^{}]+)\}/, '$1');
export const conBuco = (frase) => frase.replace(/\{([^{}]+)\}/, '_____');
export const formaNellaFrase = (frase) => (frase.match(/\{([^{}]+)\}/) || [])[1] || '';
export const evidenzia = (frase) => frase.replace(/\{([^{}]+)\}/, '<mark>$1</mark>');

/** Altre parole da usare come risposte sbagliate: stesso tipo, di preferenza già viste e della stessa fase. */
function distrattori(p, n, { stessoTipo = true, escludi = [] } = {}) {
  const no = new Set([p.id, ...escludi]);
  const pool = DB.tutte.filter((x) => !no.has(x.id) && (!stessoTipo || x.tipo === p.tipo));
  const pesato = (x) => (st(x.id) ? 0 : 1) + (x.fase === p.fase ? 0 : 1) + Math.random() * 1.5;
  return pool.sort((a, b) => pesato(a) - pesato(b)).slice(0, n);
}

// ------------------------------------------------------------------ esercizi
/** Costruisce un esercizio del tipo dato per la parola p. Ritorna null se per quella parola il tipo non si può fare. */
export function creaEsercizio(p, tipo) {
  const voce = imp().palestra?.voce !== false && 'speechSynthesis' in window;
  switch (tipo) {
    case 'significato': {
      const def = Math.random() < 0.6 ? p.definizione : p.definizione2;
      const altri = distrattori(p, 2).map((x) => (Math.random() < 0.5 ? x.definizione : x.definizione2));
      return { tipo, id: p.id, domanda: `Che cosa vuol dire «${p.parola}»?`, parlato: p.parola,
        opzioni: mescola([{ testo: def, giusta: true }, ...altri.map((t) => ({ testo: t }))]) };
    }
    case 'inverso': {
      const def = Math.random() < 0.5 ? p.definizione : p.definizione2;
      return { tipo, id: p.id, domanda: 'Quale parola vuol dire:', citazione: def,
        opzioni: mescola([{ testo: p.parola, giusta: true }, ...distrattori(p, 2).map((x) => ({ testo: x.parola }))]) };
    }
    case 'ascolta': {
      if (!voce) return null;
      // parole che si somigliano nella scrittura (stesse prime lettere o stessa fine): allena a riconoscerle
      const simili = DB.tutte.filter((x) => x.id !== p.id && (x.parola.slice(0, 2) === p.parola.slice(0, 2) || x.parola.slice(-3) === p.parola.slice(-3)));
      const altri = mescola(simili).slice(0, 2);
      if (altri.length < 2) altri.push(...distrattori(p, 2 - altri.length, { stessoTipo: false, escludi: altri.map((x) => x.id) }));
      return { tipo, id: p.id, domanda: 'Ascolta: quale parola hai sentito?', parlato: p.parola, parlaSubito: true,
        opzioni: mescola([{ testo: p.parola, giusta: true }, ...altri.map((x) => ({ testo: x.parola }))]) };
    }
    case 'veroFalso': {
      const bene = Math.random() < 0.5;
      const frase = bene ? riempi(uno(p.frasi)) : uno(p.sbagliate);
      return { tipo, id: p.id, domanda: `In questa frase «${p.parola}» è usata nel modo giusto?`, citazione: frase, parlato: frase,
        opzioni: [{ testo: '👍 Sì, è usata bene', giusta: bene }, { testo: '👎 No, è usata male', giusta: !bene }],
        spiega: bene ? 'La frase è corretta.' : `Qui «${p.parola}» non ha senso: vuol dire ${p.definizione}.` };
    }
    case 'sinonimo': {
      if (!p.sinonimi?.length) return null;
      const giusto = uno(p.sinonimi);
      const vietati = new Set([...p.sinonimi, ...(p.contrari || [])]);
      const altri = mescola(distrattori(p, 6).flatMap((x) => x.sinonimi || [])).filter((s) => !vietati.has(s)).slice(0, 2);
      if (altri.length < 2) return null;
      return { tipo, id: p.id, domanda: `Quale parola ha un significato simile a «${p.parola}»?`, parlato: p.parola,
        opzioni: mescola([{ testo: giusto, giusta: true }, ...altri.map((t) => ({ testo: t }))]) };
    }
    case 'contrario': {
      if (!p.contrari?.length) return null;
      const giusto = uno(p.contrari);
      // tranello: una delle risposte sbagliate è un sinonimo (vuol dire la stessa cosa, non il contrario)
      const trappola = p.sinonimi?.length ? [uno(p.sinonimi)] : [];
      const vietati = new Set([...p.contrari, ...(p.sinonimi || [])]);
      const altri = mescola(distrattori(p, 6).flatMap((x) => [...(x.contrari || []), ...(x.sinonimi || [])])).filter((s) => !vietati.has(s));
      const opz = [...trappola, ...altri].slice(0, 2);
      if (opz.length < 2) return null;
      return { tipo, id: p.id, domanda: `Quale parola vuol dire il CONTRARIO di «${p.parola}»?`, parlato: p.parola,
        opzioni: mescola([{ testo: giusto, giusta: true }, ...opz.map((t) => ({ testo: t }))]) };
    }
    case 'usoGiusto': {
      if (!p.sbagliate?.length) return null;
      const sbagliate = mescola(p.sbagliate).slice(0, 2);
      return { tipo, id: p.id, domanda: `In quale frase «${p.parola}» è usata nel modo giusto?`, parlato: p.parola, frasi: true,
        opzioni: mescola([{ testo: riempi(uno(p.frasi)), giusta: true }, ...sbagliate.map((t) => ({ testo: t }))]) };
    }
    case 'buco': {
      const frase = uno(p.frasi);
      const forma = formaNellaFrase(frase);
      return { tipo, id: p.id, domanda: 'Quale parola va nello spazio vuoto?', citazione: conBuco(frase), fraseIntera: riempi(frase),
        nota: forma.toLowerCase() !== p.parola.toLowerCase() ? 'Le parole sono scritte nella forma base: nella frase vanno accordate o coniugate.' : '',
        opzioni: mescola([{ testo: p.parola, giusta: true }, ...distrattori(p, 3).map((x) => ({ testo: x.parola }))]) };
    }
    default: return null;
  }
}

/** Esercizio "collega le due colonne" con 4 parole. */
export function creaAbbina(ids) {
  const parole = ids.map(parola).filter(Boolean).slice(0, 4);
  if (parole.length < 3) return null;
  return { tipo: 'abbina', ids: parole.map((p) => p.id), domanda: 'Collega ogni parola al suo significato',
    sinistra: mescola(parole.map((p) => ({ id: p.id, testo: p.parola }))),
    destra: mescola(parole.map((p) => ({ id: p.id, testo: Math.random() < 0.6 ? p.definizione : p.definizione2 }))) };
}

function eserciziPer(p, { difficile = false, escludi = [] } = {}) {
  const s = st(p.id);
  const liv = Math.max(1, Math.min(5, s?.liv || 1));
  let tipi = TIPI_LIVELLO[difficile ? Math.max(4, liv) : liv];
  // varietà: prima i tipi che con questa parola sono stati fatti meno
  tipi = mescola(tipi).sort((a, b) => ((s?.tipi?.[a] || 0) - (s?.tipi?.[b] || 0)));
  for (const t of tipi) {
    if (escludi.includes(t)) continue;
    const e = creaEsercizio(p, t);
    if (e) return e;
  }
  return creaEsercizio(p, 'significato');
}

// ------------------------------------------------------------------ stato delle fasi
export function statoFase(n = dati().fase) {
  const f = DB.fasi.find((x) => x.fase === n);
  if (!f) return null;
  const parole = f.parole;
  const introdotte = parole.filter((p) => st(p.id));
  const padroneggiate = parole.filter((p) => (st(p.id)?.liv || 0) >= PADRONANZA);
  return { fase: n, titolo: f.titolo, parole, introdotte: introdotte.length, padroneggiate: padroneggiate.length,
    totale: parole.length, prontaProva: padroneggiate.length === parole.length, prova: dati().prove[n] || null };
}
export const fasiDisponibili = () => DB.fasi.map((f) => f.fase);
export const ultimaFase = () => Math.max(...fasiDisponibili());

/** Parole delle fasi passate (o padroneggiate) che oggi vanno ripassate. */
export function daRipassare() {
  const oggi = oggiISO();
  return Object.entries(dati().parole).filter(([, s]) => s.liv >= PADRONANZA && s.prossimo && s.prossimo <= oggi).map(([id]) => id).filter(parola);
}
export const conErrori = () => Object.entries(dati().parole).filter(([, s]) => s.errori > 0).sort((a, b) => b[1].errori - a[1].errori).map(([id]) => id).filter(parola);
const paroleVecchie = () => Object.entries(dati().parole).filter(([id, s]) => s.liv >= PADRONANZA && parola(id)).map(([id]) => id);

/** Ripasso obbligatorio: dopo 4 schede di parole nuove, oppure se le parole vecchie da ripassare sono 15 o più. */
export function ripassoObbligatorio() {
  const d = dati();
  if (d.fase <= 1 && !Object.values(d.parole).some((s) => s.liv >= PADRONANZA)) return null;
  const vecchie = paroleVecchie().filter((id) => parola(id).fase < d.fase);
  if (!vecchie.length) return null;
  const dovute = daRipassare().length;
  if (dovute >= 15) return `Ci sono ${dovute} parole delle fasi passate da ripassare: prima di andare avanti, ripassiamole.`;
  if (d.schedeDaRipasso >= 4) return 'Hai fatto 4 schede di parole nuove: adesso un ripasso delle fasi passate, così non le dimentichi.';
  return null;
}

// ------------------------------------------------------------------ costruzione delle schede
/**
 * Una scheda è una lista di passi: {presenta: id} (scheda della parola nuova) oppure un esercizio.
 * tipo: 'nuove' (normale) · 'ripasso' (fasi passate) · 'errori' · 'prova' (prova della fase)
 */
export function creaScheda(tipo = 'nuove') {
  const d = dati();
  const N = Math.max(6, Math.min(30, imp().palestra?.eserciziScheda || 12));
  const passi = [];
  const usate = {};
  const aggiungi = (p, opz) => {
    if (!p) return;
    const e = eserciziPer(p, { ...opz, escludi: usate[p.id] || [] });
    if (!e) return;
    (usate[p.id] = usate[p.id] || []).push(e.tipo);
    passi.push(e);
  };

  if (tipo === 'prova') {
    const f = statoFase();
    const parole = mescola(f.parole).slice(0, DOMANDE_PROVA);
    for (const p of parole) aggiungi(p, { difficile: true });
    return { tipo, passi, titolo: `🏁 Prova della fase ${f.fase}` };
  }
  if (tipo === 'errori') {
    const ids = conErrori().slice(0, N);
    for (const id of ids) aggiungi(parola(id));
    for (let k = 0; passi.length < Math.min(N, ids.length * 2) && k < ids.length; k++) aggiungi(parola(ids[k]));
    return { tipo, passi: mescola(passi), titolo: '❗ Ripasso degli errori' };
  }
  if (tipo === 'ripasso') {
    const dovute = mescola(daRipassare());
    const altre = mescola(paroleVecchie().filter((id) => !dovute.includes(id)))
      .sort((a, b) => (st(a).ultimo || '').localeCompare(st(b).ultimo || ''));
    const ids = [...dovute, ...altre].slice(0, N);
    for (const id of ids) aggiungi(parola(id), { difficile: true });
    if (ids.length >= 4) passi.splice(Math.floor(passi.length / 2), 0, creaAbbina(mescola(ids).slice(0, 4)));
    return { tipo, passi: passi.filter(Boolean), titolo: '🔁 Ripasso delle parole passate' };
  }

  // ---- scheda normale
  const f = statoFase();
  const inStudio = f.parole.filter((p) => { const s = st(p.id); return s && s.liv < PADRONANZA; })
    .sort((a, b) => (st(b.id).errori - st(a.id).errori) || (st(a.id).liv - st(b.id).liv) || (st(a.id).ultimo || '').localeCompare(st(b.id).ultimo || ''));
  const nuove = inStudio.length < 10 ? f.parole.filter((p) => !st(p.id)).slice(0, imp().palestra?.nuovePerScheda ?? 3) : [];
  const finali = Math.min(3, Math.max(1, Math.round(N / 5))); // ripassi di parole vecchie alla fine
  // 1) parole nuove: scheda di presentazione + subito un esercizio facile
  for (const p of nuove) { passi.push({ presenta: p.id }); passi.push(creaEsercizio(p, 'significato')); (usate[p.id] = ['significato']); }
  // 2) parole che sto imparando (al massimo 2 esercizi per parola)
  const pool = [...inStudio, ...nuove];
  for (let giro = 0; giro < 2 && passi.filter((x) => !x.presenta).length < N - finali; giro++) {
    for (const p of pool) {
      if (passi.filter((x) => !x.presenta).length >= N - finali) break;
      if (giro === 1 && nuove.includes(p) && Math.random() < 0.5) continue;
      aggiungi(p);
    }
  }
  // 3) un "collega le colonne" a metà scheda
  const perAbbina = mescola(pool.map((p) => p.id)).slice(0, 4);
  if (perAbbina.length >= 4) {
    const k = Math.max(nuove.length * 2, Math.floor(passi.length / 2));
    passi.splice(k, 0, creaAbbina(perAbbina));
  }
  // 4) alla fine, piccoli ripassi di parole vecchie (prima quelle da ripassare oggi)
  const vecchie = [...mescola(daRipassare()), ...mescola(paroleVecchie())].filter((id, i, a) => a.indexOf(id) === i && !pool.some((p) => p.id === id));
  for (const id of vecchie.slice(0, finali)) { const e = eserciziPer(parola(id), { difficile: true }); if (e) { e.ripasso = true; passi.push(e); } }
  // fase finita (tutte padroneggiate) e niente da studiare: ripasso della fase
  if (!passi.length) {
    for (const p of mescola(f.parole).slice(0, N)) aggiungi(p, { difficile: true });
  }
  return { tipo, passi: passi.filter(Boolean), titolo: `Fase ${f.fase} · ${f.titolo}` };
}

// ------------------------------------------------------------------ risposte, livelli, punti
/** Registra la risposta a un esercizio su una parola. primo = primo tentativo per questo esercizio nella scheda. */
export function registra(id, tipo, giusto, { primo = true, prova = false } = {}) {
  const d = dati();
  const oggi = oggiISO();
  const s = d.parole[id] = d.parole[id] || nuovoStato();
  s.tipi[tipo] = (s.tipi[tipo] || 0) + 1;
  const g = giornoOggi();
  g.esercizi += 1;
  const eraPadroneggiata = s.liv >= PADRONANZA;
  const giorniDalloScorso = s.ultimo ? Math.max(0, giorniTra(s.ultimo, oggi)) : 0;
  s.ultimo = oggi;
  if (giusto) {
    s.giusti += 1; g.giusti += 1;
    if (!s.giorni.includes(oggi)) s.giorni.push(oggi);
    if (s.giorni.length > 20) s.giorni = s.giorni.slice(-20);
    if (primo) s.errori = Math.max(0, s.errori - 1);
    if (!eraPadroneggiata && primo) {
      const peso = TIPI[tipo]?.peso || 1;
      if (s.liv < 3 || peso >= 2) s.liv += 1;
      if (s.liv >= PADRONANZA) {
        // imparata solo con almeno 6 risposte giuste date in 2 giorni diversi: deve resistere a una notte di sonno
        if ((s.giorni.length < 2 || s.giusti < 6) && !prova) s.liv = PADRONANZA - 1;
        else { s.fs = aggiornaFsrs(null, 3, 0); s.prossimo = piuGiorni(oggi, giorniPerRitenzione(s.fs.S, ritenzione())); }
      }
    } else if (eraPadroneggiata && primo) {
      s.fs = aggiornaFsrs(s.fs, 3, giorniDalloScorso);
      s.prossimo = piuGiorni(oggi, giorniPerRitenzione(s.fs.S, ritenzione()));
    }
  } else {
    s.sbagliati += 1;
    s.errori = Math.min(5, s.errori + 1);
    if (eraPadroneggiata) {
      s.fs = aggiornaFsrs(s.fs, 1, giorniDalloScorso);
      s.liv = PADRONANZA - 1; // torna "da riconfermare"
      s.prossimo = piuGiorni(oggi, 1);
    } else s.liv = Math.max(1, s.liv - 1);
  }
  const xp = giusto ? (primo ? 10 : 5) : 0;
  aggiungiXp(xp);
  salva('palestra');
  return { xp, liv: s.liv };
}
const ritenzione = () => imp().studio?.ritenzione || 0.9;

export function aggiungiXp(n) {
  if (!n) return;
  const d = dati(); d.xpTotale += n; giornoOggi().xp += n;
}

/** Fine scheda: punti bonus, contatori, prova della fase. Ritorna {bonus, faseSuperata}. */
export function fineScheda(scheda, { giusti, totale }) {
  const d = dati();
  const g = giornoOggi();
  g.schede += 1;
  let bonus = 20 + (giusti === totale && totale > 0 ? 20 : 0);
  let faseSuperata = false;
  if (scheda.tipo === 'nuove') d.schedeDaRipasso += 1;
  if (scheda.tipo === 'ripasso') d.schedeDaRipasso = 0;
  if (scheda.tipo === 'prova') {
    const perc = totale ? giusti / totale : 0;
    const prec = d.prove[d.fase] || {};
    d.prove[d.fase] = { migliore: Math.max(prec.migliore || 0, perc), superata: prec.superata || perc >= SOGLIA_PROVA, data: oggiISO() };
    if (perc >= SOGLIA_PROVA) {
      faseSuperata = true; bonus += 100;
      if (d.fase < ultimaFase()) { d.fase += 1; d.schedeDaRipasso = 0; }
    }
  }
  aggiungiXp(bonus);
  salva('palestra', true);
  return { bonus, faseSuperata };
}

/** Parola vista per la prima volta (scheda di presentazione). */
export function presenta(id) {
  const d = dati();
  if (!d.parole[id]) { d.parole[id] = nuovoStato(); salva('palestra'); }
}

// ------------------------------------------------------------------ tempo (a parte rispetto allo studio) e serie
export const secondiOggi = () => dati().tempo[oggiISO()] || 0;
export const obiettivoSecondi = () => Math.max(1, (imp().palestra?.minutiGiorno ?? 10) * 60);
export function aggiungiTempo(sec) {
  const d = dati(); const o = oggiISO();
  d.tempo[o] = (d.tempo[o] || 0) + sec;
}
/** Giorni di fila in cui sono stati fatti i minuti di palestra (oggi conta se già fatto). */
export function serie() {
  const d = dati(); const ob = obiettivoSecondi();
  let n = 0; let giorno = oggiISO();
  if ((d.tempo[giorno] || 0) < ob) giorno = piuGiorni(giorno, -1);
  while ((d.tempo[giorno] || 0) >= ob) { n += 1; giorno = piuGiorni(giorno, -1); }
  return n;
}

/** Cronometro: conta solo se la pagina è visibile e c'è stata un'azione nell'ultimo minuto. */
export function avviaCronometro(onTick) {
  let ultimaAzione = Date.now();
  let daSalvare = 0;
  const azione = () => { ultimaAzione = Date.now(); };
  const eventi = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  eventi.forEach((e) => window.addEventListener(e, azione, { passive: true }));
  const t = setInterval(() => {
    if (document.visibilityState !== 'visible' || Date.now() - ultimaAzione > 60000) return;
    aggiungiTempo(5); daSalvare += 5;
    if (daSalvare >= 20) { daSalvare = 0; salva('palestra'); }
    onTick?.();
  }, 5000);
  return () => { clearInterval(t); eventi.forEach((e) => window.removeEventListener(e, azione)); if (daSalvare) salva('palestra', true); };
}

/** Stima delle schede che servono per finire la fase attuale. */
export function stimaSchede() {
  const f = statoFase();
  if (!f) return 0;
  const esercizi = f.parole.reduce((tot, p) => tot + Math.max(0, PADRONANZA + 1 - (st(p.id)?.liv || 0)) * 1.3, 0);
  const perScheda = Math.max(6, imp().palestra?.eserciziScheda || 12) - 2;
  return Math.ceil(esercizi / perScheda);
}

// ------------------------------------------------------------------ voce
export function pronuncia(testo) {
  if (!('speechSynthesis' in window) || imp().palestra?.voce === false) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(testo);
  u.lang = 'it-IT';
  const scelta = imp().voce?.voceBrowser;
  const v = speechSynthesis.getVoices().find((x) => (scelta && x.name === scelta)) || speechSynthesis.getVoices().find((x) => x.lang?.startsWith('it'));
  if (v) u.voice = v;
  u.rate = 0.9;
  speechSynthesis.speak(u);
}
