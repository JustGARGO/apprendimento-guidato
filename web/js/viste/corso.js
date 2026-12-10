import { h, enc, durata, dataLunga, num, avviso } from '../util.js';
import { stato, progressoCorso, fattoreVelocita, secondiTotali } from '../stato.js';
import { api } from '../api.js';
import { obiettivoOggi } from '../pianificatore.js';
import { statoOggi } from '../ripasso.js';

export async function mostra(vista, { cid }) {
  const corso = await api.corso(cid);
  const pc = progressoCorso(cid);
  const incompleto = corso.meta.in_preparazione || corso.lezioni.length < (corso.meta.lezioni_previste || 0);

  // prima apertura: inizializzazione del corso
  if (!pc.piano && !pc.pianoSaltato && corso.lezioni.length) {
    location.hash = `#/corso/${enc(cid)}/piano`;
    return;
  }

  const tot = Math.max(corso.lezioni.length, corso.meta.lezioni_previste || 0);
  const fatte = corso.lezioni.filter((l) => pc.lezioni[l.id]?.completata).length;
  const perc = tot ? Math.round((fatte / tot) * 100) : 0;
  const { fattore } = fattoreVelocita();
  const minutiRestanti = corso.lezioni.filter((l) => !pc.lezioni[l.id]?.completata).reduce((s, l) => s + (l.minuti_stimati || 180), 0) * fattore;

  // piano
  let boxPiano;
  const ob = pc.piano ? obiettivoOggi(corso, pc) : null;
  if (ob) {
    boxPiano = h('div.scheda',
      h('div.stato-piano', h('strong', '📅 Il tuo piano:'), h(`span.badge.${ob.classe}`, ob.stato),
        h('span.aiuto', `Esame: ${dataLunga(pc.piano.dataEsame)} (tra ${ob.giorniEsame} giorni)`)),
      h('p', { style: { fontSize: '19px', margin: '8px 0' } }, ob.testo.charAt(0).toUpperCase() + ob.testo.slice(1)),
      ob.indietroMolto ? h('p', '⚠️ Sei un po\' indietro. Nessun problema: puoi ', h('a', { href: `#/corso/${enc(cid)}/piano?rifai=1` }, 'ricalcolare il piano'), ' con i giorni che hai davanti.') : null,
      h('p.aiuto', `Tempo stimato per le lezioni che mancano: circa ${durata(minutiRestanti * 60)}${fattore !== 1 ? ` (adattato alla tua velocità: ${num(fattore, 2)}×)` : ''}.`));
  } else {
    boxPiano = h('div.scheda', h('p', '📅 Non hai ancora un piano di studio per questo corso.'),
      h('a.btn', { href: `#/corso/${enc(cid)}/piano` }, 'Crea il piano'),
      incompleto ? h('p.aiuto', 'Il corso è ancora in preparazione: puoi creare il piano anche dopo.') : null);
  }

  // prossima lezione da fare
  const prossima = corso.lezioni.find((l) => !pc.lezioni[l.id]?.completata);
  const rip = statoOggi(cid);

  const griglia = h('div.lezioni', corso.lezioni.map((l) => {
    const p = pc.lezioni[l.id] || {};
    const icona = l.icona ? api.urlCorso(cid, l.icona) : 'img/lezione.svg';
    return h(`a.carta-lezione${prossima && prossima.id === l.id ? '.oggi' : ''}`, { href: `#/corso/${enc(cid)}/lezione/${enc(l.id)}`, title: p.completata ? 'Lezione completata: puoi riaprirla per ripassare' : '' },
      h('div.icona-wrap', h('img.icona', { src: icona, alt: '' }), p.completata ? h('span.spunta', '✓') : null),
      h('div.num', l.numero != null ? `Lezione ${l.numero}` : 'Lezione'),
      h('div.tit', l.titolo),
      h('div.det', l.minuti_stimati ? `circa ${durata(l.minuti_stimati * 60)}` : '', l.pdf ? ' · slide' : '', l.audio ? ' · voce' : ''));
  }));

  // B28: rinominare il corso (cambia anche la cartella; i dati salvati vengono aggiornati dal server)
  const rinomina = async () => {
    const nuovo = prompt('Nuovo nome del corso:', corso.titolo);
    if (!nuovo || !nuovo.trim() || nuovo.trim() === corso.titolo) return;
    try {
      for (const n of ['progresso', 'risposte', 'ripasso', 'vocabolario', 'profilo']) await api.put(`/api/dati/${n}`, stato[n]);
      const r = await api.post(`/api/corsi/${enc(cid)}/rinomina`, { titolo: nuovo.trim() });
      location.hash = `#/corso/${enc(r.id)}`;
      location.reload();
    } catch (e) { avviso(`Non riesco a rinominare: ${e.message}`); }
  };
  // B29: materiali ricevuti (file delle lezioni non ancora trasformati in lezioni)
  const boxMateriali = h('div');
  api.get(`/api/corsi/${enc(cid)}/materiali`).then((m) => {
    if (!m.lezioni.length) return;
    const pronte = new Set(corso.lezioni.map((l) => l.numero));
    const daFare = m.lezioni.filter((l) => !pronte.has(l.numero));
    boxMateriali.append(h('details.scheda.materiali', daFare.length ? { open: false } : {},
      h('summary', `📥 Materiali ricevuti: ${m.lezioni.length} ${m.lezioni.length === 1 ? 'lezione' : 'lezioni'}`,
        daFare.length ? h('span.badge.giallo', { style: { marginLeft: '8px' } }, `${daFare.length} da preparare`) : h('span.badge.verde', { style: { marginLeft: '8px' } }, 'tutte preparate')),
      h('table.tabella-file', h('tr', h('th', 'Lezione'), h('th', 'File'), h('th', 'Stato')),
        m.lezioni.map((l) => h('tr', h('td', String(l.numero)), h('td', `${l.quanti} file`, h('div.aiuto', l.file.slice(0, 4).join(' · ') + (l.quanti > 4 ? ' …' : ''))),
          h('td', pronte.has(l.numero) ? '✅ pronta' : '🛠 da preparare'))))));
  }).catch(() => {});

  vista.append(h('div.pagina',
    h('div.titolo-pagina', h('a.indietro', { href: '#/corsi' }, h('span.freccia', '←'), 'Corsi'), h('h1', corso.titolo),
      h('button.btn.btn-chiaro.btn-piccolo', { title: 'Cambia il nome del corso', onclick: rinomina }, '✏️ Rinomina'),
      h('button.btn.btn-chiaro.btn-piccolo', { title: 'Apre in Esplora file la cartella dei materiali grezzi (slide, trascrizioni, audio…)', onclick: () => api.post('/api/sistema/apri-cartella', { cosa: `materiali:${cid}` }).catch((e) => avviso(e.message)) }, '📂 Materiali'),
      h('button.btn.btn-chiaro.btn-piccolo', { title: 'Crea il prompt per far scrivere le lezioni da un\'intelligenza artificiale sul computer', onclick: async () => { const { apriPromptAvvio } = await import('./stili.js'); apriPromptAvvio({ ...corso, id: cid }); } }, '🤖 Prompt per creare le lezioni'),
      h('a.btn.btn-piccolo.btn-aggiungi', { href: `#/corso/${enc(cid)}/aggiungi` }, '➕ Aggiungi lezione')),
    h('div.scheda',
      h('div.riga-bottoni', { style: { justifyContent: 'space-between', alignItems: 'center' } },
        h('p', { style: { fontSize: '20px', margin: '0 0 6px' } }, `Lezioni completate: ${fatte} su ${tot}`, h('strong', ` · ${perc}%`)),
        h('span.pillola.salvadanaio', { title: 'Tempo di studio attivo in questo corso' }, '🐷 ', h('span', 'Studiato in questo corso: '), h('strong', durata(secondiTotali(cid))))),
      h('div.barra', h('div', { style: { width: `${perc}%` } })),
      incompleto ? h('p.aiuto', `🛠 Il corso è ancora in preparazione: per ora ci sono ${corso.lezioni.length} lezioni${corso.meta.lezioni_previste ? ` su ${corso.meta.lezioni_previste}` : ''}.`) : null,
      h('div.riga-bottoni', { style: { marginTop: '14px' } },
        prossima ? h('a.btn', { href: `#/corso/${enc(cid)}/lezione/${enc(prossima.id)}` }, `▶ ${pc.lezioni[prossima.id]?.ultimoBlocco ? 'Continua' : 'Inizia'}: Lezione ${prossima.numero ?? ''}`) : null,
        h(`a.btn${rip.completato || !rip.totale ? '.btn-chiaro' : '.btn-giallo'}`, { href: `#/ripasso/${enc(cid)}` },
          rip.totale ? (rip.completato ? '✅ Ripasso fatto' : `🔁 Ripasso (${rip.totale - rip.fatte})`) : '🔁 Ripasso'),
        h('a.btn.btn-chiaro', { href: `#/corso/${enc(cid)}/domande` }, '❓ Domande del corso'),
        h('a.btn.btn-chiaro', { href: `#/corso/${enc(cid)}/statistiche` }, '📊 Statistiche'),
        h('a.btn.btn-chiaro', { href: `#/corso/${enc(cid)}/piano${pc.piano ? '?rifai=1' : ''}` }, '📅 Pianificazione'))),
    boxPiano,
    boxMateriali,
    h('h2', { style: { margin: '26px 0 12px' } }, 'Lezioni'),
    corso.lezioni.length ? null : h('p.vuoto', 'Non ci sono ancora lezioni pronte da studiare.'),
    griglia,
  ));
  griglia.append(h('a.carta-lezione.carta-aggiungi', { href: `#/corso/${enc(cid)}/aggiungi` },
    h('div.piu', '+'), h('div.tit', 'Aggiungi lezione'), h('div.det', 'trascina i file delle lezioni')));
}
