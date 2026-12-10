// B38: FSRS (Free Spaced Repetition Scheduler, versione 5) – ripasso adattivo.
//
// Ogni scheda ha due numeri:
//  - S, la STABILITÀ: quanti giorni passano prima che la probabilità di ricordarla scenda al 90%;
//  - D, la DIFFICOLTÀ: da 1 (facilissima) a 10 (difficilissima).
// Dopo ogni ripasso S cresce (molto se la ricordi bene, se è facile e se stavi per dimenticarla) oppure crolla se la sbagli.
// Il prossimo ripasso si fissa nel giorno in cui la probabilità di ricordarla scende alla "ritenzione desiderata" (di solito 90%).
// I 19 pesi sono quelli predefiniti di FSRS-5, ricavati da milioni di ripassi reali.

export const PESI = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECADIMENTO = -0.5;
const FATTORE = 19 / 81; // così che con t = S la probabilità di ricordare sia esattamente 90%
const w = PESI;

/** Voti FSRS: 1 = non la sapevo, 2 = difficile (in parte), 3 = bene, 4 = facilissimo. */
export const VOTO = { no: 1, parte: 2, bene: 3, facile: 4 };

const limita = (x, a, b) => Math.min(b, Math.max(a, x));

/** Probabilità di ricordare dopo t giorni, con stabilità S. */
export function probabilitaRicordo(t, S) { return (1 + FATTORE * t / S) ** DECADIMENTO; }

/** Giorni fino al prossimo ripasso perché la probabilità scenda a "ritenzione". */
export function giorniPerRitenzione(S, ritenzione = 0.9, massimo = 365) {
  const g = (S / FATTORE) * (ritenzione ** (1 / DECADIMENTO) - 1);
  return limita(Math.round(g), 1, massimo);
}

const difficoltaIniziale = (G) => limita(w[4] - Math.exp(w[5] * (G - 1)) + 1, 1, 10);

/**
 * Aggiorna lo stato FSRS di una scheda dopo un ripasso.
 * @param {{S?: number, D?: number}|null} fs  stato attuale (null = primo ripasso)
 * @param {number} G   voto 1–4
 * @param {number} t   giorni passati dall'ultimo ripasso
 * @returns {{S: number, D: number, R: number}}
 */
export function aggiorna(fs, G, t) {
  if (!fs || !fs.S) return { S: w[G - 1], D: difficoltaIniziale(G), R: 1 };
  const { S, D } = fs;
  const R = probabilitaRicordo(Math.max(0, t), S);
  // difficoltà: sale se sbagli, scende se va bene, e torna piano piano verso la media
  const dD = -w[6] * (G - 3);
  const D1 = D + dD * (10 - D) / 9;
  const D2 = limita(w[7] * difficoltaIniziale(4) + (1 - w[7]) * D1, 1, 10);
  let S2;
  if (G === 1) {
    S2 = Math.min(S, w[11] * D ** -w[12] * ((S + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - R)));
  } else {
    const bonus = (G === 2 ? w[15] : 1) * (G === 4 ? w[16] : 1);
    S2 = S * (Math.exp(w[8]) * (11 - D) * S ** -w[9] * (Math.exp(w[10] * (1 - R)) - 1) * bonus + 1);
  }
  return { S: Math.max(0.1, S2), D: D2, R };
}

/** Stato FSRS di partenza per una scheda che finora usava gli intervalli fissi. */
export function daIntervalliFissi(ultimoIntervallo, errori = 0, votoDifficolta = 0) {
  const D = votoDifficolta ? limita(1 + (votoDifficolta - 1) * 2, 1, 10) : limita(5 + errori, 1, 10);
  return { S: Math.max(0.5, ultimoIntervallo), D };
}
