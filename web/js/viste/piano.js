// Inizializzazione del corso: pianificazione dello studio fino all'esame.
import { h, enc, oggiISO, aggiungiGiorni, diffGiorni, daISO, dataLunga, dataConGiorno, num, oreDecimali, avviso, nomeMese } from '../util.js';
import { stato, imp, salva, progressoCorso, fattoreVelocita } from '../stato.js';
import { api } from '../api.js';
import { calcola, dataFine, fineStudio, lunedi } from '../pianificatore.js';

const SCELTE_LEZIONI = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const frazione = (x) => ({ 0.25: '¼', 0.5: '½', 0.75: '¾', 1.25: '1¼', 1.5: '1½', 2.5: '2½' }[x] || num(x, 2));

export async function mostra(vista, { cid }) {
  const corso = await api.corso(cid);
  const pc = progressoCorso(cid);
  const oggi = oggiISO();
  const vecchio = pc.piano;
  const { fattore, lezioni: lezioniMisurate } = fattoreVelocita();

  // stime del corso
  const presenti = corso.lezioni.length;
  const previste = Math.max(presenti, corso.meta.lezioni_previste || 0);
  const media = presenti ? corso.lezioni.reduce((s, l) => s + (l.minuti_stimati || 180), 0) / presenti : 180;
  const completate = corso.lezioni.filter((l) => pc.lezioni[l.id]?.completata).length;
  const minutiStimatiRestanti = corso.lezioni.filter((l) => !pc.lezioni[l.id]?.completata).reduce((s, l) => s + (l.minuti_stimati || 180), 0)
    + (previste - presenti) * media;
  const minutiNecessari = minutiStimatiRestanti * fattore;
  const lezioniRimanenti = previste - completate;
  const cuscinettoCorso = corso.meta.cuscinetto_giorni || 0;
  const cuscinettoSuggerito = Math.max(imp().studio.cuscinettoMinimoGiorni, Math.ceil(cuscinettoCorso * Math.max(1, fattore)));

  const b = {
    dataEsame: vecchio?.dataEsame || '',
    cuscinetto: vecchio?.cuscinetto ?? cuscinettoSuggerito,
    giorni: { ...(vecchio?.giorni || {}) },
    oreGiorno: vecchio?.oreGiorno || imp().studio.oreGiorno,
    lezioniAlGiorno: vecchio?.lezioniAlGiorno || null,
    aggiornaObiettivo: true,
    imprevisti: (imp().studio.imprevistiPercento ?? 20) / 100,
  };
  // tolgo i giorni passati
  for (const d of Object.keys(b.giorni)) if (d < oggi) delete b.giorni[d];

  const box = h('div.wizard');
  vista.append(h('div.titolo-pagina', h('a.indietro', { href: `#/corso/${enc(cid)}` }, h('span.freccia', '←'), 'Corso'), h('h1', `Pianifichiamo: ${corso.titolo}`)), box);
  let passo = 0;
  const N = 5;
  const vai = (n) => { passo = n; disegna(); window.scrollTo(0, 0); };
  const testa = (titolo, sotto) => [h('div.passi', Array.from({ length: N }, (_, k) => h(`span${k <= passo ? '.fatto' : ''}`))), h('h2', titolo), sotto ? h('p', { style: { fontSize: '19px' } }, sotto) : null];
  const nav = (avanti, testo = 'Avanti →', ok = () => true) => h('div.riga-bottoni', { style: { justifyContent: 'space-between', marginTop: '24px' } },
    passo > 0 ? h('button.btn.btn-chiaro', { onclick: () => vai(passo - 1) }, '← Indietro') : h('span'),
    h('button.btn.btn-grande', { onclick: () => { if (ok()) (avanti || (() => vai(passo + 1)))(); } }, testo));

  function disegna() {
    box.innerHTML = '';
    box.append(...[].concat([p1, p2, p3, p4, p5][passo]()).filter((x) => x != null && x !== false));
  }

  // 1. data esame
  function p1() {
    const inp = h('input', { type: 'date', value: b.dataEsame, min: aggiungiGiorni(oggi, 1), style: { fontSize: '22px' }, onchange: (e) => { b.dataEsame = e.target.value; } });
    return [...testa('Quando è l\'esame?'),
      h('div.scheda',
        inp,
        h('p', { style: { marginTop: '14px' } }, '💡 ', h('strong', 'Se non conosci il giorno preciso, scegli il giorno più vicino possibile.')),
        h('p.aiuto', 'Esempio: sai che l\'esame sarà a metà febbraio, ma potrebbe essere il 5, il 10 o il 20. Scegli il 5: così, se arriva prima, avrai comunque finito di studiare. Potrai cambiarlo più avanti.'),
        presenti < previste || corso.meta.in_preparazione ? h('p.aiuto', `🛠 Il corso è ancora in preparazione (${presenti} lezioni su ${previste}). Per le lezioni mancanti uso una stima.`) : null),
      h('div.riga-bottoni', { style: { justifyContent: 'space-between', marginTop: '24px' } },
        h('button.btn.btn-chiaro', { onclick: () => { pc.pianoSaltato = true; salva('progresso'); location.hash = `#/corso/${enc(cid)}`; } }, 'Salta per ora'),
        h('button.btn.btn-grande', { onclick: () => { if (!b.dataEsame || b.dataEsame <= oggi) { avviso('Scegli una data futura'); return; } vai(1); } }, 'Avanti →'))];
  }

  // 2. cuscinetto
  function p2() {
    const val = h('div.numerone', `${b.cuscinetto} giorni`);
    const fine = () => dataLunga(fineStudio(b.dataEsame, b.cuscinetto));
    const finetxt = h('p', `Quindi le lezioni nuove vanno finite entro il ${fine()} (escluso).`);
    return [...testa('Tempo per ripassare prima dell\'esame', 'Dopo l\'ultima lezione ti servono alcuni giorni per ripassare tutto con calma.'),
      h('div.scheda',
        h('p', `Il tuo minimo (dalle Impostazioni): ${imp().studio.cuscinettoMinimoGiorni} giorni.`),
        cuscinettoCorso ? h('p', `Questo corso consiglia ${cuscinettoCorso} giorni di ripasso${fattore > 1 ? `, che per la tua velocità diventano ${cuscinettoSuggerito}` : ''}.`) : null,
        val,
        h('input', { type: 'range', min: 3, max: 60, value: b.cuscinetto, oninput: (e) => { b.cuscinetto = Number(e.target.value); val.textContent = `${b.cuscinetto} giorni`; finetxt.textContent = `Quindi le lezioni nuove vanno finite entro il ${fine()} (escluso).`; } }),
        finetxt,
        h('p.aiuto', 'Nel dubbio, lascia il valore proposto.')),
      nav()];
  }

  // 3. calendario
  function p3() {
    const fine = fineStudio(b.dataEsame, b.cuscinetto);
    const contatori = h('p', { style: { fontSize: '18px' } });
    const aggConta = () => {
      const c = calcola({ ...b, minutiNecessari, lezioniRimanenti, minutiRipasso: imp().studio.minutiRipassoGiorno });
      contatori.textContent = `Giornate piene: ${c.pieni} · mezze giornate: ${c.mezzi} · in tutto circa ${num(c.giorniEq * b.oreGiorno, 0)} ore di studio`
        + (c.imprevisti ? ` (già tolto il ${Math.round(c.imprevisti * 100)}% per gli imprevisti).` : '.');
    };
    const cal = h('div.cal', ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map((g) => h('div.intest', g)));
    const celle = [];
    let d = lunedi(oggi);
    const ultima = aggiungiGiorni(lunedi(b.dataEsame), 6);
    let meseMostrato = -1;
    while (d <= ultima) {
      const giorno = d;
      const dd = daISO(giorno);
      const passato = giorno < oggi;
      const esame = giorno === b.dataEsame;
      const dopo = giorno > b.dataEsame;
      const ripasso = !esame && !dopo && giorno >= fine;
      const cella = h('div.giorno', h('div.n', dd.getDate()), h('div.mese', dd.getMonth() !== meseMostrato || dd.getDate() === 1 ? nomeMese(dd.getMonth()).slice(0, 3) : ''), h('span.pallino'));
      meseMostrato = dd.getMonth();
      if (passato || dopo) cella.classList.add(dopo ? 'vuoto' : 'passato');
      else if (esame) { cella.classList.add('esame'); cella.title = 'Esame'; cella.querySelector('.pallino').textContent = '🎓'; }
      else if (ripasso) { cella.classList.add('ripasso'); cella.title = 'Giorni di ripasso (cuscinetto)'; }
      else {
        const agg = () => { cella.classList.toggle('pieno', b.giorni[giorno] === 'pieno'); cella.classList.toggle('mezzo', b.giorni[giorno] === 'mezzo'); };
        agg();
        cella.onclick = () => {
          b.giorni[giorno] = b.giorni[giorno] === 'pieno' ? 'mezzo' : b.giorni[giorno] === 'mezzo' ? undefined : 'pieno';
          if (!b.giorni[giorno]) delete b.giorni[giorno];
          agg(); aggConta();
        };
        celle.push({ giorno, agg, dow: (dd.getDay() + 6) % 7 });
      }
      if (giorno === oggi) cella.classList.add('oggi');
      cal.append(cella);
      d = aggiungiGiorni(d, 1);
    }
    const imposta = (filtro) => { for (const c of celle) { if (filtro(c)) b.giorni[c.giorno] = 'pieno'; else delete b.giorni[c.giorno]; c.agg(); } aggConta(); };
    aggConta();
    return [...testa('In quali giorni puoi studiare?', 'Tocca un giorno per segnarlo. Un tocco = giornata piena 🟢, due tocchi = mezza giornata 🟡, tre tocchi = libero.'),
      h('div.riga-bottoni', { style: { margin: '10px 0' } },
        h('button.btn', { onclick: () => imposta((c) => c.dow < 5) }, '📅 Lunedì – venerdì'),
        h('button.btn.btn-chiaro', { onclick: () => imposta((c) => c.dow < 6) }, 'Lunedì – sabato'),
        h('button.btn.btn-chiaro', { onclick: () => imposta(() => true) }, 'Tutti i giorni'),
        h('button.btn.btn-chiaro', { onclick: () => imposta(() => false) }, 'Svuota')),
      h('div.legenda', h('span.l-pieno', 'Giornata piena: le tue ore di studio normali'), h('span.l-mezzo', 'Mezza giornata: metà delle ore di studio (non vuol dire solo mattina o pomeriggio)'),
        h('span.l-ripasso', 'Ripasso prima dell\'esame'), h('span.l-esame', 'Esame')),
      h('div.scheda', cal),
      contatori,
      h('p.aiuto', 'Togli i giorni in cui sai che non studierai (feste, viaggi, lavoro) e aggiungi sabati o domeniche se vuoi.'),
      nav(null, 'Avanti →', () => { if (!Object.keys(b.giorni).length) { avviso('Segna almeno un giorno'); return false; } return true; })];
  }

  // 4. ore
  function p4() {
    const val = h('div.numerone', oreDecimali(b.oreGiorno));
    return [...testa('Quante ore studi in una giornata piena?', 'Una mezza giornata vale la metà di queste ore.'),
      h('div.scheda', val, h('input', { type: 'range', min: 0.5, max: 10, step: 0.25, value: b.oreGiorno, oninput: (e) => { b.oreGiorno = Number(e.target.value); val.textContent = oreDecimali(b.oreGiorno); } }),
        h('p.aiuto', `Di queste, circa ${imp().studio.minutiRipassoGiorno} minuti al giorno sono per il ripasso delle lezioni passate (puoi cambiarlo nelle Impostazioni).`)),
      nav()];
  }

  // 5. risultato
  function p5() {
    const dati = () => ({ ...b, minutiNecessari, lezioniRimanenti, minutiRipasso: imp().studio.minutiRipassoGiorno });
    const c = calcola(dati());
    const out = [];
    out.push(...testa('Il tuo piano'));
    out.push(h('div.scheda',
      h('p', `Lezioni da studiare: ${num(lezioniRimanenti, 0)}. Tempo stimato: circa ${oreDecimali(minutiNecessari / 60)}`,
        fattore !== 1 ? ` (abbiamo visto che studi a velocità ${num(fattore, 2)}× rispetto alla stima, su ${lezioniMisurate} lezioni, e ne ho tenuto conto)` : ' (stima del corso; si adatterà alla tua velocità man mano che completi le lezioni)', '.'),
      h('p', `Tempo disponibile fino al ${dataLunga(c.fine)}: circa ${oreDecimali(c.disponibili)} per le lezioni (${num(c.giorniEq)} giornate di studio).`),
      c.imprevisti ? h('p.aiuto', `📉 Hai segnato ${num(c.giorniSegnati)} giornate, ma ne conto ${num(c.giorniEq)}: tolgo il ${Math.round(c.imprevisti * 100)}% (circa ${Math.round(c.giorniPersi)} giorni) per gli imprevisti della vita: un giorno che stai male o non hai energie, un impegno, una serata, internet che non va. Si cambia in Impostazioni → Studio.`) : null));

    if (c.impossibile) { out.push(h('div.scheda', h('p', '⚠️ ' + c.impossibile)), nav(() => vai(0), 'Cambia la data')); return out; }

    let lezioniScelte = b.lezioniAlGiorno;
    let oreScelte = b.oreGiorno;
    let giorniExtra = 0;
    // minimo per arrivare in tempo, e quante lezioni stanno nelle ore di una giornata piena
    const minima = () => Math.ceil((lezioniRimanenti / Math.max(0.5, c.giorniEq + giorniExtra * (1 - c.imprevisti))) * 4) / 4;
    const perOre = () => {
      const minLez = minutiNecessari / Math.max(1, lezioniRimanenti);
      const utili = Math.max(30, (oreScelte || b.oreGiorno) * 60 - imp().studio.minutiRipassoGiorno);
      return Math.floor((utili / minLez) * 4) / 4;
    };
    const consigliata = () => Math.min(Math.max(minima(), perOre()), Math.max(minima(), lezioniRimanenti));

    if (c.ok) {
      out.push(h('div.scheda', { style: { borderColor: '#9BD2AE' } }, h('h3', '✅ È tutto a posto!'),
        h('p', `Ti avanzano circa ${oreDecimali(c.margine)} di margine. Basta studiare circa ${oreDecimali(c.oreGiornoNecessarie)} nelle giornate piene.`)));
    } else if (c.nessunGiorno) {
      out.push(h('div.scheda', h('p', '⚠️ Non hai segnato giorni di studio prima del periodo di ripasso.'), h('button.btn', { onclick: () => vai(2) }, 'Torna al calendario')));
      return out;
    } else {
      const sA = c.scenarioOre, sB = c.scenarioGiorni;
      const bil = h('div');
      const aggiornaBil = (t) => {
        const r = c.bilanciato(t);
        giorniExtra = r.giorniInPiu; oreScelte = r.oreGiorno;
        bil.innerHTML = '';
        bil.append(h('p', { style: { fontSize: '19px' } },
          `Ore in una giornata piena: `, h('strong', oreDecimali(r.oreGiorno)), ` · giorni di studio: `, h('strong', `${num(r.giorni)} (+${num(r.giorniInPiu)})`),
          ` · cioè ${num(r.frequenza)} giorni a settimana (ora ${num(c.frequenza)}).`),
          r.giorni >= c.finestra - 0.01 ? h('p.aiuto', 'Hai già usato tutti i giorni disponibili: il resto va recuperato con più ore.') : null,
          r.oreGiorno > 8 ? h('p.aiuto', '⚠️ Sono tante ore al giorno: valuta di spostare la data dell\'esame.') : null);
      };
      const slider = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: 0.5, oninput: (e) => aggiornaBil(Number(e.target.value)) });
      aggiornaBil(0.5);
      out.push(h('div.scheda', h('h3', '⚠️ Con questi giorni e queste ore non si arriva in tempo'),
        h('p', `Mancano circa ${oreDecimali(-c.margine)} di studio. Hai queste possibilità:`),
        h('div.scenari',
          h('div.scenario', h('h3', 'A · Più ore al giorno'), h('div.numerone', oreDecimali(sA.oreGiorno)), h('p', `invece di ${oreDecimali(b.oreGiorno)} nelle giornate piene, con gli stessi giorni.`)),
          h('div.scenario', h('h3', 'B · Più giorni di studio'),
            sB.possibile ? [h('div.numerone', `${num(sB.frequenza)} giorni/sett.`), h('p', `invece di ${num(c.frequenza)}: aggiungi circa ${Math.ceil(sB.giorniInPiu)} giornate piene nel calendario.`)]
              : h('p', 'Non bastano i giorni rimasti: anche studiando tutti i giorni non si arriva. Serve anche aumentare le ore.')),
          h('div.scenario', h('h3', 'C · Un po\' e un po\''), h('p.aiuto', 'Sposta la barra: a sinistra solo più ore, a destra solo più giorni.'),
            h('div.riga-bottoni', h('span', '⏱ ore'), h('div', { style: { flex: 1 } }, slider), h('span', '📅 giorni')), bil)),
        h('p.aiuto', 'Per aggiungere giorni torna al calendario. Se scegli più ore, le salvo nel piano qui sotto.'),
        h('div.riga-bottoni',
          h('button.btn.btn-chiaro', { onclick: () => vai(2) }, '📅 Torna al calendario'),
          h('button.btn.btn-chiaro', { onclick: () => { b.oreGiorno = Math.ceil(sA.oreGiorno * 4) / 4; vai(4); } }, 'Usa la soluzione A'),
          h('button.btn.btn-chiaro', { onclick: () => { b.oreGiorno = Math.ceil(oreScelte * 4) / 4; avviso(`Ore impostate a ${oreDecimali(b.oreGiorno)}. Ora aggiungi ${Math.ceil(giorniExtra)} giorni nel calendario.`); vai(2); } }, 'Usa la soluzione C'))));
    }

    // scelta lezioni al giorno
    const cons = Math.max(0.25, consigliata());
    if (!lezioniScelte) lezioniScelte = cons;
    const previsione = h('div');
    const aggPrev = () => {
      const fineData = dataFine(b.giorni, lezioniRimanenti, lezioniScelte, oggi, b.imprevisti);
      previsione.innerHTML = '';
      if (!fineData) previsione.append(h('p', '⚠️ Con questo ritmo e i giorni segnati non finisci le lezioni: aumenta le lezioni al giorno o aggiungi giorni.'));
      else {
        const okData = fineData < c.fine;
        previsione.append(h('p', { style: { fontSize: '19px' } }, `Finiresti le lezioni ${dataConGiorno(fineData)}${b.imprevisti ? ', contando gli imprevisti' : ''}. `,
          okData ? h('span.badge.verde', `✓ ${diffGiorni(fineData, b.dataEsame)} giorni prima dell'esame`) : h('span.badge.rosso', 'troppo tardi: non resta abbastanza tempo per ripassare')));
      }
    };
    const bottoni = SCELTE_LEZIONI.map((x) => h(`button.btn.btn-chiaro${x === lezioniScelte ? '.attivo' : ''}`, {
      onclick: (e) => { lezioniScelte = x; b.lezioniAlGiorno = x; bottoni.forEach((bb) => bb.classList.remove('attivo')); e.currentTarget.classList.add('attivo'); manuale.value = x; aggPrev(); },
    }, `${frazione(x)}${x === cons ? ' ★' : ''}`));
    const manuale = h('input', { type: 'number', min: 0.1, max: 10, step: 0.05, value: lezioniScelte, style: { width: '90px' }, onchange: (e) => { lezioniScelte = Number(e.target.value) || cons; b.lezioniAlGiorno = lezioniScelte; aggPrev(); } });
    aggPrev();
    out.push(h('div.scheda', h('h3', 'Quante lezioni al giorno?'),
      h('p', `Ti consiglio `, h('strong', `${frazione(cons)} ${cons < 1 ? 'di lezione' : cons === 1 ? 'lezione' : 'lezioni'} per giornata piena`), ' (★): è quello che sta nelle tue ore di studio. Puoi scegliere liberamente.'),
      h('p.aiuto', `Il minimo per finire in tempo è ${frazione(Math.max(0.25, minima()))} ${minima() <= 1 ? 'lezione' : 'lezioni'} al giorno. In una mezza giornata conta la metà.`),
      h('div.riga-bottoni', bottoni, h('span', 'oppure'), manuale),
      previsione,
      h('label.riga', h('input', { type: 'checkbox', checked: b.aggiornaObiettivo, onchange: (e) => { b.aggiornaObiettivo = e.target.checked; } }),
        `Usa ${oreDecimali(b.oreGiorno)} anche come obiettivo di ore giornaliero nella Home`)));

    out.push(h('div.riga-bottoni', { style: { justifyContent: 'space-between', marginTop: '24px' } },
      h('button.btn.btn-chiaro', { onclick: () => vai(3) }, '← Indietro'),
      h('button.btn.btn-grande', { onclick: () => {
        pc.piano = {
          dataEsame: b.dataEsame, cuscinetto: b.cuscinetto, giorni: b.giorni, oreGiorno: b.oreGiorno,
          lezioniAlGiorno: lezioniScelte, creato: oggi, completateAllaCreazione: completate, imprevisti: b.imprevisti,
          minutiNecessari: Math.round(minutiNecessari), fattore,
        };
        pc.pianoSaltato = false;
        if (b.aggiornaObiettivo) { imp().studio.oreGiorno = b.oreGiorno; salva('profilo'); }
        salva('progresso', true);
        avviso('Piano salvato ✓');
        location.hash = `#/corso/${enc(cid)}`;
      } }, '💾 Salva il piano')));
    return out;
  }

  disegna();
}
