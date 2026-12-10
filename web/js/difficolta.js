// B21: voto di difficoltà (1–5) delle domande. Le domande più difficili tornano un po' più spesso nel ripasso.
import { stato, salva } from './stato.js';
import { h } from './util.js';

export const NOMI_DIFFICOLTA = ['', 'facilissima', 'facile', 'media', 'difficile', 'difficilissima'];
/** Quanto si allunga (o accorcia) l'intervallo del ripasso: 1 = +30%, 3 = uguale, 5 = −35%. */
export const FATTORE_INTERVALLO = [1, 1.3, 1.15, 1, 0.8, 0.65];

const chiave = (cid, lid, qid) => `${cid}|${lid}|${qid}`;
const mappa = () => { stato.ripasso.difficolta = stato.ripasso.difficolta || {}; return stato.ripasso.difficolta; };

export const difficolta = (cid, lid, qid) => mappa()[chiave(cid, lid, qid)] || 0;

export function impostaDifficolta(cid, lid, qid, n) {
  const k = chiave(cid, lid, qid);
  if (n) mappa()[k] = n; else delete mappa()[k];
  const s = stato.ripasso.schede[k];
  if (s) s.difficolta = n || 0;
  salva('ripasso');
}

/** Cinque pallini cliccabili "Quanto è difficile?"; un secondo clic sullo stesso voto lo toglie. */
export function selettoreDifficolta(cid, lid, qid, { compatto = false } = {}) {
  const nome = h('span.diff-nome');
  const bottoni = [1, 2, 3, 4, 5].map((n) => h('button.diff-pallino', {
    type: 'button', title: `${n} – ${NOMI_DIFFICOLTA[n]}`,
    onclick: (e) => { e.stopPropagation(); impostaDifficolta(cid, lid, qid, difficolta(cid, lid, qid) === n ? 0 : n); agg(); },
  }, String(n)));
  const agg = () => {
    const v = difficolta(cid, lid, qid);
    bottoni.forEach((b, i) => { b.classList.toggle('pieno', i < v); b.classList.toggle('scelto', i + 1 === v); });
    nome.textContent = v ? NOMI_DIFFICOLTA[v] : (compatto ? '' : 'non votata');
  };
  agg();
  return h('div.difficolta.non-leggere', { title: 'Le domande più difficili tornano un po\' più spesso nel ripasso' },
    h('span.diff-etich', 'Difficoltà:'), bottoni, nome);
}
