// Statistiche del corso: tempo, velocità, ripasso.
import { h, enc, durata, num, dataConGiorno, aggiungiGiorni, oggiISO } from '../util.js';
import { stato, progressoCorso, fattoreVelocita } from '../stato.js';
import { api } from '../api.js';
import { statistiche, NOMI_PASSI } from '../ripasso.js';

export async function mostra(vista, { cid }) {
  const corso = await api.corso(cid);
  const pc = progressoCorso(cid);
  const st = statistiche(cid);
  const { fattore, lezioni: nMisurate } = fattoreVelocita();

  // tempo per giorno (ultimi 14)
  const giorni = [];
  for (let i = 13; i >= 0; i--) {
    const d = aggiungiGiorni(oggiISO(), -i);
    giorni.push({ d, s: stato.tempo[d]?.corsi?.[cid]?.totale || 0 });
  }
  const maxG = Math.max(3600, ...giorni.map((g) => g.s));
  const totCorso = Object.values(stato.tempo).reduce((s, g) => s + (g?.corsi?.[cid]?.totale || 0), 0);

  const lezioni = corso.lezioni.map((l) => {
    const p = pc.lezioni[l.id] || {};
    const reale = Object.values(stato.tempo).reduce((s, g) => s + (g?.corsi?.[cid]?.lezioni?.[l.id] || 0), 0);
    return { l, p, reale };
  }).filter((x) => x.reale > 0 || x.p.completata);

  const maxP = Math.max(1, ...st.perPasso);
  const titoloBlocco = async (d) => {
    try {
      const lez = await api.lezione(d.corso, d.lezione);
      const b = lez.blocchi.find((x) => x.id === d.blocco);
      return `Lezione ${lez.numero ?? ''}${b?.numero ? ' · ' + (lez.numero != null ? lez.numero + '.' : '') + b.numero + ' ' + b.titolo : ' · domande d\'esame'}`;
    } catch (_) { return d.lezione; }
  };
  const difficili = h('ul');
  for (const d of st.difficili) {
    const li = h('li', h('a', { href: `#/corso/${enc(d.corso)}/lezione/${enc(d.lezione)}${d.blocco ? '?blocco=' + enc(d.blocco) : ''}` }, '…'), ` – ${d.errori} ${d.errori === 1 ? 'errore' : 'errori'}`,
      h('div.aiuto', d.esempi.join(' · ')));
    difficili.append(li);
    titoloBlocco(d).then((t) => { li.firstChild.textContent = t; });
  }

  vista.append(h('div.pagina',
    h('div.titolo-pagina', h('a.indietro', { href: `#/corso/${enc(cid)}` }, h('span.freccia', '←'), 'Corso'), h('h1', `Statistiche · ${corso.titolo}`)),
    h('div.statistiche',
      h('div.stat', h('div.v', durata(totCorso, true)), h('div.e', 'studio attivo su questo corso')),
      h('div.stat', h('div.v', `${corso.lezioni.filter((l) => pc.lezioni[l.id]?.completata).length}/${corso.lezioni.length}`), h('div.e', 'lezioni completate')),
      h('div.stat', h('div.v', nMisurate >= 2 ? `${num(fattore, 2)}×` : '—'), h('div.e', nMisurate >= 2 ? 'tempo reale rispetto alla stima' : 'velocità: servono almeno 2 lezioni finite')),
      h('div.stat', h('div.v', `🔥 ${st.serie}`), h('div.e', 'giorni di fila con il ripasso')),
      h('div.stat', h('div.v', st.percentualeBene != null ? `${st.percentualeBene}%` : '—'), h('div.e', `risposte "la sapevo" (ultimi 30 giorni, ${st.risposte30} risposte)`)),
      h('div.stat', h('div.v', st.totale), h('div.e', 'domande nel ripasso'))),
    h('div.scheda', h('h2', 'Studio negli ultimi 14 giorni'),
      h('div.grafico-giorni', giorni.map((g) => h('div.colonna', { title: `${dataConGiorno(g.d)}: ${durata(g.s)}` },
        h('div.barretta', { style: { height: `${Math.round((g.s / maxG) * 100)}%` } }), h('div.etich', g.d.slice(8)))))),
    h('div.scheda', h('h2', 'A che punto è la memoria'),
      h('p.aiuto', 'Ogni domanda sale di un gradino quando la sai. Più è in alto, più a lungo la ricordi.'),
      h('div.barre-passi', st.perPasso.map((n, i) => h('div.riga-passo', h('span.nome', NOMI_PASSI[i]),
        h('div.barra', h('div', { style: { width: `${Math.round((n / maxP) * 100)}%` } })), h('strong', n)))),
      h('p', 'Prossimi 7 giorni: ', st.prossimi.map((p) => `${dataConGiorno(p.data).split(' ')[0]} ${p.n}`).join(' · '))),
    st.difficili.length ? h('div.scheda', h('h2', 'Le parti più difficili'), h('p.aiuto', 'Qui ci sono i paragrafi le cui domande sono state sbagliate più spesso: vale la pena rileggerli.'), difficili) : null,
    lezioni.length ? h('div.scheda', h('h2', 'Tempo per lezione'), h('table.tabella', h('tbody',
      h('tr', h('th', 'Lezione'), h('th', 'Tempo reale'), h('th', 'Stima'), h('th', 'Stato')),
      lezioni.map(({ l, p, reale }) => h('tr', h('td', `${l.numero ?? ''} ${l.titolo}`), h('td', durata(reale)),
        h('td', l.minuti_stimati ? durata(l.minuti_stimati * 60) : '—'), h('td', p.completata ? '✅' : 'in corso')))))) : null));
}
