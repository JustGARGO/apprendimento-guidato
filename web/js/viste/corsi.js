import { h, enc } from '../util.js';
import { stato } from '../stato.js';
import { api } from '../api.js';
import { statoOggi } from '../ripasso.js';

export function contaCompletate(cid, lezioni) {
  const pc = stato.progresso.corsi[cid];
  return lezioni.filter((l) => pc?.lezioni?.[l.id]?.completata).length;
}

export async function mostra(vista) {
  const corsi = await api.corsi();
  vista.append(h('div.pagina',
    h('div.titolo-pagina', h('a.indietro', { href: '#/' }, h('span.freccia', '←'), 'Home'), h('h1', 'I tuoi corsi'),
      h('a.btn.btn-piccolo.btn-aggiungi', { href: '#/corsi/nuovo' }, '➕ Aggiungi corso')),
    h('div.griglia', ...corsi.map((c) => {
      const tot = Math.max(c.lezioni.length, c.meta.lezioni_previste || 0);
      const fatte = contaCompletate(c.id, c.lezioni);
      const perc = tot ? Math.round((fatte / tot) * 100) : 0;
      const rip = statoOggi(c.id);
      return h('a.scheda.carta-corso', { href: `#/corso/${enc(c.id)}` },
        h('div', { style: { fontSize: '40px' } }, '🎓'),
        h('h2', c.titolo),
        c.meta.universita ? h('div.aiuto', c.meta.universita) : null,
        h('p', { style: { margin: '10px 0 4px', fontSize: '18px' } }, `Lezioni completate: ${fatte} su ${tot}`, h('strong', ` · ${perc}%`)),
        h('div.barra', h('div', { style: { width: `${perc}%` } })),
        c.meta.in_preparazione || c.lezioni.length < (c.meta.lezioni_previste || 0) ? h('p.aiuto', `🛠 In preparazione: pronte ${c.lezioni.length} lezioni`) : null,
        rip.totale ? h('p.aiuto', rip.completato ? '✅ Ripasso di oggi fatto' : `🔁 ${rip.totale - rip.fatte} schede da ripassare oggi`) : null);
    }), h('a.scheda.carta-aggiungi', { href: '#/corsi/nuovo' },
      h('div.piu', '+'), h('h2', 'Aggiungi un corso'),
      h('p.aiuto', corsi.length ? 'Nome del corso e file delle lezioni: ti guido io.' : 'Non ci sono ancora corsi: cominciamo da qui.'))),
  ));
}
