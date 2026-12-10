// Tutte le domande del corso, ordinate per lezione.
import { h, enc } from '../util.js';
import { stato, rispostaDi } from '../stato.js';
import { api } from '../api.js';
import { Attivita } from '../attivita.js';

export async function mostra(vista, { cid }) {
  const [corso, lezioni] = await Promise.all([api.corso(cid), api.domande(cid)]);
  Attivita.inizia({ corso: cid, lezione: null });
  let mostraParagrafi = stato.profilo.mostraDomandeParagrafi !== false;
  let soloSenzaRisposta = false;
  const lista = h('div.lista-domande');

  const disegna = () => {
    lista.innerHTML = '';
    let n = 0;
    for (const l of lezioni) {
      const dom = l.domande.filter((q) => (mostraParagrafi || q.tipo === 'esame') && (!soloSenzaRisposta || !rispostaDi(cid, l.id, q.id)?.testo?.trim()));
      if (!dom.length) continue;
      lista.append(h('h2.lez', `Lezione ${l.numero ?? ''} – ${l.titolo}`));
      for (const q of dom) {
        n += 1;
        const r = rispostaDi(cid, l.id, q.id)?.testo?.trim();
        lista.append(h('a.q-riga', { href: `#/corso/${enc(cid)}/lezione/${enc(l.id)}?q=${enc(q.id)}` },
          q.tipo === 'esame' ? h('span.badge.giallo', '🎓 Esame') : h('span.badge.blu', `§ ${q.paragrafo}`),
          h('span', q.testo, q.tipo === 'paragrafo' ? h('div.aiuto', q.paragrafo_titolo) : null),
          h('span.stato', r ? h('span.badge.verde', '✓ risposta') : h('span.badge', 'da fare'))));
      }
    }
    if (!n) lista.append(h('p.vuoto', 'Nessuna domanda da mostrare.'));
  };

  const tot = lezioni.reduce((s, l) => s + l.domande.length, 0);
  const risposte = lezioni.reduce((s, l) => s + l.domande.filter((q) => rispostaDi(cid, l.id, q.id)?.testo?.trim()).length, 0);
  vista.append(h('div.pagina-stretta',
    h('div.titolo-pagina', h('a.indietro', { href: `#/corso/${enc(cid)}` }, h('span.freccia', '←'), 'Corso'), h('h1', `Domande · ${corso.titolo}`)),
    h('div.scheda',
      h('p', `Hai risposto a ${risposte} domande su ${tot}.`),
      h('label.riga', h('input', { type: 'checkbox', checked: mostraParagrafi, onchange: (e) => { mostraParagrafi = e.target.checked; stato.profilo.mostraDomandeParagrafi = mostraParagrafi; disegna(); } }),
        'Mostra anche le domande dei paragrafi (togli la spunta per vedere solo quelle d\'esame)'),
      h('label.riga', h('input', { type: 'checkbox', onchange: (e) => { soloSenzaRisposta = e.target.checked; disegna(); } }), 'Solo quelle senza risposta'),
      h('p.aiuto', h('span.badge.blu', '§ 1.2'), ' = domanda del paragrafo 1.2 · ', h('span.badge.giallo', '🎓 Esame'), ' = domanda generale di fine lezione. Tocca una domanda per rispondere.')),
    lista));
  disegna();
}
