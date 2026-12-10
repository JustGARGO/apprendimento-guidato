// Ripasso quotidiano con ripetizione spaziata (1, 3, 7, 15, 30 giorni).
import { h, enc, dataLunga, avviso } from '../util.js';
import { stato, rispostaDi, complimento } from '../stato.js';
import { api } from '../api.js';
import { Attivita } from '../attivita.js';
import { Pomodoro } from '../pomodoro.js';
import { registrazioneInCorso } from '../registratore.js';
import { statoOggi, registraEsito, NOMI_PASSI, INTERVALLI, serie, intervallo } from '../ripasso.js';
import { selettoreDifficolta } from '../difficolta.js';
import { creaRisposta } from '../risposta.js';
import { generaPrompt, mostraPrompt, contestoLezione } from '../prompt.js';
import { festeggia } from '../main.js';

const cacheLezioni = {};
const lezioneDi = (cid, lid) => (cacheLezioni[`${cid}|${lid}`] ||= api.lezione(cid, lid));
const cacheCorsi = {};
const corsoDi = (cid) => (cacheCorsi[cid] ||= api.corso(cid));

/** Testo di riferimento per una scheda: risposta breve + in breve del paragrafo, oppure riepilogo. */
function riferimento(lez, s) {
  const div = document.createElement('div');
  if (s.tipo === 'paragrafo') {
    const b = lez.blocchi.find((x) => x.id === s.blocco) || lez.blocchi.find((x) => (x.domande || []).some((q) => q.id === s.domanda));
    if (!b) return null;
    const parti = [];
    if (b.parti.risposta_breve) parti.push(['💡 Risposta breve', b.parti.risposta_breve]);
    if (b.parti.in_breve) parti.push(['📌 In breve', b.parti.in_breve]);
    if (!parti.length && b.parti.spiegazione) parti.push(['📖 Dal testo', b.parti.spiegazione]);
    return { titolo: `${lez.numero != null ? lez.numero + '.' : ''}${b.numero} ${b.titolo}`, parti, blocco: b, completo: parti.length && b.parti.spiegazione ? b.parti.spiegazione : null };
  }
  const r = lez.blocchi.find((x) => x.tipo === 'riepilogo');
  return { titolo: 'Riepilogo della lezione', parti: r ? [['🧩 Riepilogo', r.html]] : [], blocco: r };
}

export async function mostra(vista, { cid }) {
  Attivita.inizia({ corso: cid || null, lezione: null });
  Pomodoro.avviaSeServe();
  const pulizie = [Attivita.aggiungiFonte(registrazioneInCorso)];
  const titoloCorso = cid ? (await corsoDi(cid)).titolo : null;
  const contenitore = h('div');
  vista.append(h('div.pagina-stretta',
    h('div.titolo-pagina', h('a.indietro', { href: cid ? `#/corso/${enc(cid)}` : '#/' }, h('span.freccia', '←'), cid ? 'Corso' : 'Home'),
      h('h1', `Ripasso di oggi${titoloCorso ? ' · ' + titoloCorso : ''}`)),
    contenitore));

  let widget = null;
  const disegna = async () => {
    widget?.annulla(); widget = null;
    contenitore.innerHTML = '';
    const st = statoOggi(cid || null);
    if (!st.totale) {
      contenitore.append(h('div.scheda.vuoto', h('div', { style: { fontSize: '48px' } }, '🌱'),
        h('p', { style: { fontSize: '20px' } }, 'Oggi non c\'è niente da ripassare.'),
        h('p.aiuto', 'Le domande a cui rispondi nelle lezioni tornano qui dopo 1 giorno, poi dopo 3, 7, 15 e 30 giorni. Così restano in memoria a lungo.')));
      return;
    }
    if (!st.daFare.length) {
      contenitore.append(h('div.scheda.vuoto', h('div', { style: { fontSize: '48px' } }, '✅'),
        h('p', { style: { fontSize: '20px' } }, `Ripasso di oggi completato: ${st.totale} ${st.totale === 1 ? 'domanda' : 'domande'}.`),
        h('p', `🔥 Giorni di fila con il ripasso fatto: ${serie()}`),
        h('div.riga-bottoni', { style: { justifyContent: 'center' } },
          cid ? h('a.btn.btn-chiaro', { href: `#/corso/${enc(cid)}/statistiche` }, '📊 Statistiche') : null,
          h('a.btn', { href: cid ? `#/corso/${enc(cid)}` : '#/' }, 'Continua a studiare'))));
      return;
    }
    const k = st.daFare[0];
    const s = stato.ripasso.schede[k];
    const [lez, corso] = await Promise.all([lezioneDi(s.corso, s.lezione).catch(() => null), corsoDi(s.corso).catch(() => null)]);
    if (!lez) {
      // la lezione non esiste più: considero la scheda fatta
      registraEsito(k, 'parte', '', 0); disegna(); return;
    }
    const inizio = Date.now();
    const rif = riferimento(lez, s);
    const precedente = rispostaDi(s.corso, s.lezione, s.domanda)?.testo;
    const passo = NOMI_PASSI[s.passo];
    const corpoRisposta = h('div.nascosto');
    const esiti = h('div.esiti.nascosto');
    widget = creaRisposta({ placeholder: 'Rispondi a voce (🎤) o scrivendo, senza guardare. Poi premi "Mostra la risposta".' });

    const mostraRisposta = () => {
      corpoRisposta.classList.remove('nascosto'); esiti.classList.remove('nascosto'); btnMostra.remove();
      corpoRisposta.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const btnMostra = h('button.btn.btn-grande', { onclick: mostraRisposta }, '👁 Mostra la risposta');

    if (rif) {
      corpoRisposta.append(h('h3', `Dal testo: ${rif.titolo}`),
        ...rif.parti.map(([t, html]) => h('div.parte', h('div.etichetta', t), h('div', { html }))),
        rif.completo ? h('details', h('summary', 'Leggi tutta la spiegazione del paragrafo'), h('div', { html: rif.completo })) : null,
        precedente ? h('details', h('summary', 'La tua risposta durante la lezione'), h('p', precedente)) : null,
        h('div.riga-bottoni', { style: { marginTop: '10px' } },
          h('a.btn.btn-chiaro.btn-piccolo', { href: `#/corso/${enc(s.corso)}/lezione/${enc(s.lezione)}?${s.tipo === 'esame' ? 'q=' + enc(s.domanda) : 'blocco=' + enc(rif.blocco?.id || '')}`, target: '_blank' }, '📖 Apri nella lezione'),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: async () => {
            const testo = await generaPrompt('controllo-risposte', {
              ...contestoLezione(corso || { titolo: s.corso, meta: {} }, lez),
              paragrafo_numero: s.tipo === 'esame' ? '' : rif.titolo.split(' ')[0],
              paragrafo_titolo: s.tipo === 'esame' ? 'Domanda d\'esame (ripasso)' : rif.titolo,
              paragrafo_testo: rif.parti.map(([t, html]) => { const d = document.createElement('div'); d.innerHTML = html; return `${t}: ${d.textContent}`; }).join('\n'),
              slide: 'non indicate',
              domande_risposte: `### Domanda\n${s.testo}\n\n**Risposta data:**\n${widget?.valore?.trim() || '(nessuna risposta)'}`,
            });
            mostraPrompt('Controlla la mia risposta', testo);
          } }, '📋 Controlla con l\'IA (copia prompt)')));
    } else corpoRisposta.append(h('p.aiuto', 'Non trovo più il testo di riferimento in questa lezione.'));

    const esito = (e) => {
      registraEsito(k, e, widget?.valore || '', (Date.now() - inizio) / 1000);
      const nuovo = stato.ripasso.schede[k];
      const gg = intervallo(nuovo);
      avviso(e === 'no' ? 'Nessun problema: la rivedi domani.' : `Prossima volta: tra ${gg} ${gg === 1 ? 'giorno' : 'giorni'}`);
      const st2 = statoOggi(cid || null);
      if (!st2.daFare.length && statoOggi().completato) {
        const p = stato.profilo;
        festeggia(complimento(p.nome), 'Hai finito il ripasso di oggi. Ripassare un poco ogni giorno è il modo migliore per ricordare a lungo.');
      }
      disegna();
    };
    esiti.append(h('p', { style: { width: '100%', margin: '0 0 6px' } }, 'Com\'è andata? Rispondi con sincerità: serve a decidere quando rivederla.'),
      h('div', { style: { width: '100%', margin: '0 0 8px' } }, selettoreDifficolta(s.corso, s.lezione, s.domanda)),
      h('button.btn.btn-verde', { onclick: () => esito('bene') }, '😀 La sapevo'),
      h('button.btn.btn-giallo', { onclick: () => esito('parte') }, '🙂 In parte'),
      h('button.btn.btn-rosso', { onclick: () => esito('no') }, '😕 Non la sapevo'));

    contenitore.append(
      h('div.scheda', h('div.riga-bottoni', { style: { justifyContent: 'space-between' } },
        h('span', `Domanda ${st.fatte + 1} di ${st.totale}`), h('span.aiuto', `circa ${st.minuti} minuti rimasti`)),
        h('div.barra', h('div', { style: { width: `${Math.round((st.fatte / st.totale) * 100)}%` } }))),
      h('div.scheda.carta-ripasso',
        h('div.riga-bottoni', { style: { gap: '6px' } },
          s.tipo === 'esame' ? h('span.badge.giallo', '🎓 Domanda d\'esame') : h('span.badge.blu', '§ Domanda del paragrafo'),
          h('span.badge', `Lezione ${lez.numero ?? ''} – ${lez.titolo}`),
          h('span.badge', `ripasso: ${passo}`),
          s.errori ? h('span.badge.rosso', `sbagliata ${s.errori} ${s.errori === 1 ? 'volta' : 'volte'}`) : null),
        h('h2.q-ripasso', s.testo),
        widget.el,
        h('div.riga-bottoni', { style: { marginTop: '12px' } }, btnMostra),
        corpoRisposta, esiti),
      h('p.aiuto', `Questa domanda era in programma per il ${dataLunga(s.prossimo)}.`));
  };
  await disegna();
  return () => { widget?.annulla(); pulizie.forEach((f) => f()); };
}
