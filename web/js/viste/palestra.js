// B68 – Palestra delle parole: pagina principale (fasi, statistiche) e schede di esercizi (come Duolingo).
// Il tempo passato qui è contato a parte (dati/palestra.json), NON come tempo di studio: niente Attivita.inizia.
import { h, esc, durata, modale } from '../util.js';
import { imp, salva } from '../stato.js';
import { festeggia } from '../main.js';
import * as P from '../palestra.js';

const NOMI_LIVELLO = ['nuova', 'vista', 'la sto imparando', 'la sto imparando', 'quasi', 'imparata'];

export async function mostra(vista) {
  const contenitore = h('div.palestra');
  vista.append(contenitore);
  try {
    await P.caricaParole();
  } catch (e) {
    contenitore.append(h('div.scheda', h('h2', 'Non trovo le parole'), h('p', 'Manca la cartella "parole" del programma. Prova ad aggiornare l’app.')));
    return () => {};
  }
  P.dati();
  let fermaCronometro = null;
  let tastiera = null;
  const chiudiScheda = () => {
    if (fermaCronometro) { fermaCronometro(); fermaCronometro = null; }
    if (tastiera) { window.removeEventListener('keydown', tastiera); tastiera = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  };

  // ------------------------------------------------------------------ pagina principale
  function pagina() {
    chiudiScheda();
    contenitore.innerHTML = '';
    const d = P.dati();
    const f = P.statoFase();
    const obiettivo = P.obiettivoSecondi();
    const fatto = P.secondiOggi();
    const perc = Math.min(1, fatto / obiettivo);
    const obbligo = P.ripassoObbligatorio();
    const errori = P.conErrori().length;
    const dovute = P.daRipassare().length;
    const vecchie = Object.values(d.parole).filter((s) => s.liv >= P.PADRONANZA).length;
    const finite = f.prova?.superata && d.fase === P.ultimaFase();

    // azione principale
    let principale;
    if (obbligo) {
      principale = h('div.palestra-principale.obbligo',
        h('p', '🔁 ', obbligo),
        h('button.btn.btn-grande', { onclick: () => avvia('ripasso') }, '▶ Fai il ripasso'));
    } else if (f.prontaProva && !f.prova?.superata) {
      principale = h('div.palestra-principale',
        h('p', `🏁 Hai imparato tutte le ${f.totale} parole della fase ${f.fase}! Adesso c’è la prova: ${20} esercizi, ne servono almeno 16 giusti per aprire la fase dopo.`),
        f.prova ? h('p.aiuto', `Il tuo miglior risultato finora: ${Math.round(f.prova.migliore * 100)}%.`) : null,
        h('div.riga-bottoni',
          h('button.btn.btn-grande', { onclick: () => avvia('prova') }, '🏁 Fai la prova della fase'),
          h('button.btn.btn-chiaro', { onclick: () => avvia('nuove') }, 'Prima allenati ancora')));
    } else if (finite) {
      principale = h('div.palestra-principale',
        h('p', '🏆 Hai finito tutte le fasi disponibili! Continua con i ripassi: tengono le parole in memoria.'),
        h('button.btn.btn-grande', { onclick: () => avvia('ripasso') }, '🔁 Ripassa le parole'));
    } else {
      const nuoveRimaste = f.totale - f.introdotte;
      principale = h('div.palestra-principale',
        h('p', f.introdotte === 0 ? `Si comincia! Ogni scheda ti presenta qualche parola nuova e poi ti allena con esercizi diversi.`
          : `Fase ${f.fase}: ${f.padroneggiate} parole imparate su ${f.totale}${nuoveRimaste ? `, ${nuoveRimaste} ancora da scoprire` : ''}.`),
        h('button.btn.btn-grande', { onclick: () => avvia('nuove') }, '▶ Inizia una scheda'),
        h('p.aiuto', `Una scheda dura circa 2–3 minuti. Per finire questa fase servono ancora circa ${P.stimaSchede()} schede.`));
    }

    const altre = h('div.riga-bottoni', { style: { marginTop: '12px' } },
      h('button.btn.btn-chiaro', { disabled: !errori, onclick: () => avvia('errori'), title: 'Le parole che hai sbagliato di recente' }, `❗ Ripasso errori${errori ? ` (${errori})` : ''}`),
      h('button.btn.btn-chiaro', { disabled: !vecchie, onclick: () => avvia('ripasso') }, `🔁 Ripassa le parole imparate${dovute ? ` (${dovute} da ripassare oggi)` : ''}`));

    contenitore.append(
      h('div.titolo-pagina', h('a.indietro', { href: '#/' }, h('span.freccia', '←'), 'Home'), h('h1', '🏋️ Palestra delle parole')),
      h('div.palestra-numeri',
        h('div.scheda.numero-palestra',
          h('div.etichetta', 'Oggi'),
          h('div.barra-obiettivo', h('div', { style: { width: `${perc * 100}%` } })),
          h('div.valore', `${Math.floor(fatto / 60)} / ${Math.round(obiettivo / 60)} min`, perc >= 1 ? ' ✅' : '')),
        h('div.scheda.numero-palestra', h('div.etichetta', 'Serie'), h('div.valore', `🔥 ${P.serie()} ${P.serie() === 1 ? 'giorno' : 'giorni'}`)),
        h('div.scheda.numero-palestra', h('div.etichetta', 'Punti'), h('div.valore', `⭐ ${d.xpTotale}`)),
        h('div.scheda.numero-palestra', h('div.etichetta', 'Parole imparate'), h('div.valore', `🧠 ${vecchie}`))),
      h('div.scheda', principale, altre),
      mappaFasi(),
      paroleFase(f),
      h('details.scheda.come-funziona', h('summary', 'ℹ️ Come funziona la palestra'),
        h('ul',
          h('li', 'Le parole sono divise in fasi da 50. Sono parole che si trovano spesso nei libri e agli esami.'),
          h('li', 'Ogni scheda è una serie di esercizi diversi: cosa vuol dire, qual è la parola, la frase giusta, il testo bucato, sinonimi e contrari, ascolto, collega le colonne.'),
          h('li', 'Se sbagli, l’esercizio torna alla fine della scheda e la parola finisce nel “Ripasso errori”.'),
          h('li', 'Una parola è imparata quando la indovini in esercizi difficili e in due giorni diversi (dormirci sopra aiuta a ricordare).'),
          h('li', 'Le parole imparate tornano ogni tanto, sempre più di rado, poco prima che tu le dimentichi (ripetizione spaziata). Alla fine di ogni scheda c’è qualche parola vecchia, e ogni 4 schede c’è un ripasso delle fasi passate.'),
          h('li', 'Quando hai imparato tutte le parole di una fase, fai la prova: con almeno l’80% si apre la fase dopo.'),
          h('li', `Il tempo qui è contato a parte dallo studio. Obiettivo: ${Math.round(obiettivo / 60)} minuti al giorno (si cambia nelle Impostazioni).`),
          h('li', 'Tasti: 1, 2, 3, 4 per scegliere la risposta; Invio per continuare.')),
        h('a.btn.btn-chiaro.btn-piccolo', { href: '#/impostazioni/palestra' }, '⚙️ Impostazioni della palestra')),
    );
  }

  function mappaFasi() {
    const d = P.dati();
    return h('div.scheda',
      h('h2', '🗺️ Le fasi'),
      h('div.mappa-fasi', P.fasiDisponibili().map((n) => {
        const s = P.statoFase(n);
        const superata = s.prova?.superata;
        const chiusa = n > d.fase;
        const cl = superata ? '.superata' : chiusa ? '.chiusa' : '.attuale';
        return h(`div.fase-tondo${cl}`, { title: chiusa ? 'Si apre superando la fase prima' : `${s.padroneggiate}/${s.totale} parole imparate` },
          h('div.num', superata ? '✓' : chiusa ? '🔒' : String(n)),
          h('div.sotto', chiusa ? `Fase ${n}` : `${s.padroneggiate}/${s.totale}`));
      })),
      P.fasiDisponibili().length < 24 ? h('p.aiuto', 'Altre fasi arriveranno con i prossimi aggiornamenti dell’app.') : null);
  }

  function paroleFase(f) {
    const chip = (p) => {
      const s = P.dati().parole[p.id];
      const liv = s?.liv || 0;
      return h(`button.chip-parola.liv-${liv}`, {
        disabled: !s, title: s ? NOMI_LIVELLO[liv] : 'Non ancora vista',
        onclick: () => schedaParola(p),
      }, s ? p.parola : '• • •');
    };
    return h('div.scheda',
      h('h2', `📖 Le parole della fase ${f.fase}`),
      h('div.legenda-livelli',
        h('span.chip-parola.liv-1', 'vista'), h('span.chip-parola.liv-3', 'la sto imparando'), h('span.chip-parola.liv-5', 'imparata')),
      h('div.chips-parole', f.parole.map(chip)),
      h('p.aiuto', 'Tocca una parola per rivederne il significato e gli esempi.'));
  }

  function schedaParola(p) {
    const m = modale(h('div', presentazione(p), h('div.riga-bottoni', { style: { justifyContent: 'flex-end', marginTop: '14px' } },
      h('button.btn', { onclick: () => m.chiudi() }, 'Chiudi'))), { larghezza: 720 });
  }

  function presentazione(p) {
    return h('div.presenta-parola',
      h('div.parola-grande', p.parola, h('button.btn.btn-chiaro.btn-piccolo.btn-voce', { title: 'Ascolta', onclick: () => P.pronuncia(p.parola) }, '🔊')),
      h('div.tipo-parola', p.tipo),
      h('p.def', p.definizione),
      h('p.def2', 'Cioè: ', p.definizione2),
      h('div.esempi', P.mescola(p.frasi).slice(0, 2).map((fr) => h('p', { html: '«' + P.evidenzia(esc(fr)) + '»' }))),
      p.sinonimi?.length ? h('p.aiuto', h('strong', 'Simili: '), p.sinonimi.join(', ')) : null,
      p.contrari?.length ? h('p.aiuto', h('strong', 'Contrari: '), p.contrari.join(', ')) : null);
  }

  // ------------------------------------------------------------------ scheda di esercizi
  function avvia(tipo) {
    const scheda = P.creaScheda(tipo);
    if (!scheda.passi.length) { pagina(); return; }
    chiudiScheda();
    const coda = [...scheda.passi];
    const totaleIniziale = coda.filter((x) => !x.presenta).length;
    let fatti = 0;
    let giusti = 0;
    let xp = 0;
    let combo = 0;
    let comboMax = 0;
    const sbagliatiQui = new Set();
    const obiettivoPrima = P.secondiOggi() >= P.obiettivoSecondi();
    const prova = tipo === 'prova';

    contenitore.innerHTML = '';
    const barra = h('div.barra-scheda-progresso', h('div'));
    const tempo = h('span.tempo-palestra');
    const comboEl = h('span.combo');
    const corpo = h('div.corpo-esercizio');
    const piede = h('div.piede-esercizio');
    contenitore.append(h('div.scheda-palestra',
      h('div.testa-scheda',
        h('button.btn.btn-chiaro.btn-piccolo', { title: 'Esci dalla scheda', onclick: esci }, '✕'),
        barra, comboEl, tempo),
      h('div.titolo-scheda', scheda.titolo),
      corpo, piede));

    const aggiornaTempo = () => { tempo.textContent = `⏱ ${Math.floor(P.secondiOggi() / 60)}/${Math.round(P.obiettivoSecondi() / 60)} min`; };
    aggiornaTempo();
    fermaCronometro = P.avviaCronometro(aggiornaTempo);

    let suContinua = null;   // cosa fa Invio
    let suNumero = null;     // cosa fanno i tasti 1–4
    tastiera = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'Enter' && suContinua) { e.preventDefault(); suContinua(); }
      else if (/^[1-4]$/.test(e.key) && suNumero) { e.preventDefault(); suNumero(Number(e.key) - 1); }
    };
    window.addEventListener('keydown', tastiera);

    async function esci() {
      if (fatti > 0 && !confirm('Vuoi uscire dalla scheda? Gli esercizi fatti restano salvati.')) return;
      pagina();
    }

    function progresso() {
      const tot = fatti + coda.filter((x) => !x.presenta).length;
      barra.firstChild.style.width = `${tot ? (fatti / tot) * 100 : 0}%`;
      comboEl.textContent = combo >= 3 ? `🔥 ×${combo}` : '';
    }

    function prossimo() {
      suContinua = null; suNumero = null;
      piede.innerHTML = ''; piede.className = 'piede-esercizio';
      progresso();
      const passo = coda.shift();
      if (!passo) { fine(); return; }
      corpo.innerHTML = '';
      if (passo.presenta) {
        const p = P.parola(passo.presenta);
        P.presenta(p.id);
        corpo.append(h('div.etichetta-nuova', '✨ Parola nuova'), presentazione(p));
        if (imp().palestra?.voce !== false) setTimeout(() => P.pronuncia(p.parola), 250);
        const vai = () => prossimo();
        piede.append(h('button.btn.btn-grande', { onclick: vai }, 'Ho capito →'));
        suContinua = vai;
        return;
      }
      if (passo.tipo === 'abbina') { abbina(passo); return; }
      sceltaMultipla(passo);
    }

    function esito(giusto, primo, idParola) {
      fatti += 1;
      if (giusto) {
        if (primo) giusti += 1;
        combo += 1; comboMax = Math.max(comboMax, combo);
        if (combo >= 3) { const b = Math.min(combo, 5); P.aggiungiXp(b); xp += b; }
        suono(true);
      } else {
        combo = 0;
        sbagliatiQui.add(idParola);
        suono(false);
      }
    }

    function sceltaMultipla(e) {
      const p = P.parola(e.id);
      const primo = !e.ripetuto;
      let risposto = false;
      const bottoni = e.opzioni.map((o, k) => h(`button.opzione${e.frasi ? '.opzione-frase' : ''}`, { onclick: () => scegli(k) },
        h('span.tasto', String(k + 1)), h('span', o.testo)));
      corpo.append(...[
        h('div.tipo-esercizio', P.TIPI[e.tipo]?.nome || '', e.ripasso ? h('span.badge', { style: { marginLeft: '8px' } }, '🔁 ripasso') : null, !primo ? h('span.badge', { style: { marginLeft: '8px' } }, 'riprova') : null),
        h('h2.domanda-esercizio', e.domanda,
          e.parlato && e.tipo !== 'ascolta' && imp().palestra?.voce !== false ? h('button.btn.btn-chiaro.btn-piccolo.btn-voce', { title: 'Ascolta', onclick: () => P.pronuncia(e.parlato) }, '🔊') : null),
        e.tipo === 'ascolta' ? h('button.btn.btn-grande.btn-ascolta', { onclick: () => P.pronuncia(e.parlato) }, '🔊 Ascolta di nuovo') : null,
        e.citazione ? h('blockquote.citazione-esercizio', e.citazione) : null,
        e.nota ? h('p.aiuto', e.nota) : null,
        h('div.opzioni', bottoni)].filter(Boolean));
      if (e.parlaSubito) setTimeout(() => P.pronuncia(e.parlato), 250);
      suNumero = (k) => { if (k < bottoni.length) scegli(k); };

      function scegli(k) {
        if (risposto) return;
        risposto = true; suNumero = null;
        const giusto = !!e.opzioni[k].giusta;
        bottoni.forEach((b, i) => {
          b.disabled = true;
          if (e.opzioni[i].giusta) b.classList.add('giusta');
          else if (i === k) b.classList.add('sbagliata');
        });
        const r = P.registra(e.id, e.tipo, giusto, { primo, prova });
        xp += r.xp;
        esito(giusto, primo, e.id);
        if (!giusto && !prova && (e.ripetuto || 0) < 2) { // al massimo 2 volte in più nella stessa scheda
          // torna più avanti nella scheda (con un esercizio diverso sulla stessa parola, se si può)
          const di = P.creaEsercizio(p, e.tipo) || e;
          di.ripetuto = (e.ripetuto || 0) + 1;
          coda.splice(Math.min(coda.length, 2 + Math.floor(Math.random() * 3)), 0, di);
        }
        mostraEsito(giusto, p, e);
      }
    }

    function mostraEsito(giusto, p, e) {
      piede.className = `piede-esercizio ${giusto ? 'ok' : 'no'}`;
      const giusta = e.opzioni?.find((o) => o.giusta)?.testo;
      const spiega = [];
      if (!giusto && giusta && e.tipo !== 'veroFalso') spiega.push(h('p', h('strong', 'Risposta giusta: '), giusta));
      if (e.fraseIntera) spiega.push(h('p', { html: '«' + P.evidenzia(esc(P.parola(e.id).frasi.find((f) => P.riempi(f) === e.fraseIntera) || e.fraseIntera)) + '»' }));
      if (e.spiega && !giusto) spiega.push(h('p', e.spiega));
      spiega.push(h('p.aiuto', h('strong', p.parola), ': ', p.definizione));
      const vai = () => prossimo();
      piede.append(
        h('div.esito-testo', h('div.esito-titolo', giusto ? P.mescola(['✅ Giusto!', '✅ Esatto!', '✅ Ottima risposta!', '✅ Perfetto!'])[0] : '❌ Non è questa'), ...spiega),
        h('button.btn.btn-grande', { onclick: vai }, 'Continua →'));
      suContinua = vai;
    }

    function abbina(e) {
      let scelta = null;
      const sbagli = {};
      let accoppiate = 0;
      const sx = e.sinistra.map((x) => h('button.cella-abbina', { onclick: () => clicca('s', x, sx.find((b) => b.dataset.id === x.id)), dataset: { id: x.id } }, x.testo));
      const dx = e.destra.map((x) => h('button.cella-abbina.def', { onclick: () => clicca('d', x, dx.find((b) => b.dataset.id === x.id)), dataset: { id: x.id } }, x.testo));
      corpo.append(h('div.tipo-esercizio', P.TIPI.abbina.nome), h('h2.domanda-esercizio', e.domanda),
        h('p.aiuto', 'Tocca una parola a sinistra e poi il suo significato a destra.'),
        h('div.abbina', h('div.col', sx), h('div.col', dx)));

      function clicca(lato, x, el) {
        if (el.disabled) return;
        if (!scelta || scelta.lato === lato) {
          if (scelta) scelta.el.classList.remove('scelta');
          scelta = { lato, x, el }; el.classList.add('scelta');
          if (lato === 's' && imp().palestra?.voce !== false) P.pronuncia(x.testo);
          return;
        }
        const a = scelta; scelta = null; a.el.classList.remove('scelta');
        if (a.x.id === x.id) {
          [a.el, el].forEach((b) => { b.disabled = true; b.classList.add('giusta'); });
          accoppiate += 1; suono(true);
          if (accoppiate === e.ids.length) finito();
        } else {
          const idSx = lato === 's' ? x.id : a.x.id;
          sbagli[idSx] = true; suono(false);
          [a.el, el].forEach((b) => { b.classList.add('sbagliata'); setTimeout(() => b.classList.remove('sbagliata'), 600); });
        }
      }
      function finito() {
        let tuttoGiusto = true;
        for (const id of e.ids) {
          const ok = !sbagli[id];
          if (!ok) { tuttoGiusto = false; sbagliatiQui.add(id); }
          xp += P.registra(id, 'abbina', ok, { primo: true, prova }).xp;
        }
        esito(tuttoGiusto, true, e.ids[0]);
        if (!tuttoGiusto) combo = 0;
        piede.className = `piede-esercizio ${tuttoGiusto ? 'ok' : 'no'}`;
        const vai = () => prossimo();
        piede.append(h('div.esito-testo', h('div.esito-titolo', tuttoGiusto ? '✅ Tutte giuste!' : '👍 Fatto! Qualcuna era sbagliata: la ripasseremo.')),
          h('button.btn.btn-grande', { onclick: vai }, 'Continua →'));
        suContinua = vai;
      }
    }

    function fine() {
      if (fermaCronometro) { fermaCronometro(); fermaCronometro = null; }
      const { bonus, faseSuperata } = P.fineScheda(scheda, { giusti, totale: totaleIniziale });
      xp += bonus;
      const perc = totaleIniziale ? Math.round((giusti / totaleIniziale) * 100) : 100;
      corpo.innerHTML = ''; piede.innerHTML = ''; piede.className = 'piede-esercizio';
      barra.firstChild.style.width = '100%';
      const obiettivoOra = P.secondiOggi() >= P.obiettivoSecondi();
      const parole = [...sbagliatiQui].map(P.parola).filter(Boolean);
      corpo.append(h('div.fine-scheda',
        h('div.emoji', prova ? (faseSuperata ? '🏆' : '💪') : perc >= 90 ? '🌟' : perc >= 60 ? '👏' : '💪'),
        h('h2', prova ? (faseSuperata ? `Prova superata! Si apre la fase ${P.dati().fase}` : 'Prova non ancora superata') : 'Scheda finita!'),
        h('p.grande', `${giusti} giuste al primo colpo su ${totaleIniziale} (${perc}%)`),
        prova && !faseSuperata ? h('p', 'Ne servono almeno l’80%. Allenati ancora un po’ con le schede e riprova: le parole che hai sbagliato sono nel “Ripasso errori”.') : null,
        h('p', `⭐ +${xp} punti`, comboMax >= 3 ? ` · 🔥 serie migliore: ${comboMax} di fila` : ''),
        h('p', `⏱ Oggi: ${durata(P.secondiOggi(), true)} su ${Math.round(P.obiettivoSecondi() / 60)} min`, obiettivoOra ? ' ✅' : ''),
        parole.length ? h('div.da-rivedere', h('h3', 'Da rivedere'), h('ul', parole.map((p) => h('li', h('strong', p.parola), ': ', p.definizione)))) : null,
        h('div.riga-bottoni', { style: { justifyContent: 'center', marginTop: '18px' } },
          h('button.btn.btn-grande', { onclick: () => { const o = P.ripassoObbligatorio(); avvia(o ? 'ripasso' : 'nuove'); } }, '▶ Un’altra scheda'),
          h('button.btn.btn-chiaro', { onclick: pagina }, 'Torna alla palestra'))));
      suContinua = () => pagina();
      if (!obiettivoPrima && obiettivoOra) {
        setTimeout(() => festeggia('Obiettivo di oggi raggiunto!', `Hai fatto i tuoi ${Math.round(P.obiettivoSecondi() / 60)} minuti di palestra. Serie: 🔥 ${P.serie()} ${P.serie() === 1 ? 'giorno' : 'giorni'}.`), 400);
      } else if (faseSuperata) {
        setTimeout(() => festeggia('Fase superata!', 'Hai imparato 50 parole nuove. Le ripasseremo ogni tanto, così restano.'), 400);
      }
    }

    prossimo();
  }

  // ------------------------------------------------------------------ suoni (brevi, generati, niente file)
  let ctxAudio = null;
  function suono(giusto) {
    if (imp().palestra?.suoni === false) return;
    try {
      ctxAudio = ctxAudio || new AudioContext();
      const t = ctxAudio.currentTime;
      const note = giusto ? [660, 880] : [300, 220];
      note.forEach((fr, i) => {
        const o = ctxAudio.createOscillator(); const g = ctxAudio.createGain();
        o.frequency.value = fr; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, t + i * 0.11);
        g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.18);
        o.connect(g).connect(ctxAudio.destination); o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.2);
      });
    } catch (_) { /* niente audio */ }
  }

  pagina();
  return () => { chiudiScheda(); salva('palestra', true); };
}
