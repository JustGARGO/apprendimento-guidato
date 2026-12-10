// Procedura guidata di inizializzazione (primo avvio o da Impostazioni).
import { bloccoRequisiti } from '../requisiti.js';
import { h, dataLunga, oggiISO, avviso, clamp, num, conferma } from '../util.js';
import { stato, salva, completa, nuovoId, GENERI, testoSaluto } from '../stato.js';
import { FONT, TEMI, fontCss, applicaStile, applicaAspetto, TESTO_CAMPIONE } from '../aspetto.js';
import { Lettore, vociItaliane } from '../voce.js';
import { avviaRegistrazione } from '../registratore.js';

const copia = (o) => JSON.parse(JSON.stringify(o));

/** Test a scala adattiva su un valore numerico.
 *  passoMin = la differenza più piccola che si vede davvero (B2: con 1 px i due testi sembravano uguali). */
const SCALE = [
  { chiave: 'dimensione', titolo: 'Grandezza del testo', domanda: 'Quale testo leggi meglio?', min: 14, max: 40, passo: 4, passoMin: 2, fmt: (v) => `${Math.round(v)} px`, arrot: (v) => Math.round(v) },
  { chiave: 'spazioLettere', titolo: 'Spazio tra le lettere', domanda: 'In quale testo le lettere si distinguono meglio?', min: 0, max: 0.25, passo: 0.05, passoMin: 0.025, fmt: (v) => `${num(v, 2)} em`, arrot: (v) => Math.round(v * 100) / 100 },
  { chiave: 'spazioParole', titolo: 'Spazio tra le parole', domanda: 'In quale testo le parole si separano meglio?', min: 0, max: 0.6, passo: 0.15, passoMin: 0.06, fmt: (v) => `${num(v, 2)} em`, arrot: (v) => Math.round(v * 100) / 100 },
  { chiave: 'interlinea', titolo: 'Spazio tra le righe', domanda: 'In quale testo segui meglio le righe senza perderti?', min: 1.2, max: 2.8, passo: 0.35, passoMin: 0.15, fmt: (v) => num(v, 2), arrot: (v) => Math.round(v * 100) / 100 },
  { chiave: 'larghezzaRiga', titolo: 'Lunghezza delle righe', domanda: 'Con quale lunghezza di riga leggi meglio?', min: 30, max: 100, passo: 16, passoMin: 8, fmt: (v) => `circa ${Math.round(v / 7)} parole per riga`, arrot: (v) => Math.round(v) },
];

export async function mostra(vista, params, query) {
  const daImpostazioni = stato.profilo.inizializzato;
  const precedenti = copia(stato.profilo.impostazioni);
  const b = { // bozza
    nome: stato.profilo.nome || '',
    saluto: stato.profilo.saluto || 'benvenuto',
    genere: stato.profilo.genere || '',
    imp: completa(stato.profilo.impostazioni),
    nomePreset: '',
  };
  let lettoreTest = null;
  let registrazione = null;

  const passi = [
    passoBenvenuto, passoNome, passoOre, passoPalestra, passoFont,
    ...SCALE.map((s) => (ctx) => passoScala(ctx, s)),
    passoColori, passoRequisiti, passoStile, passoVoce, passoLettura, passoPomodoro, passoRipasso, passoTestLivello, passoCuscinetto, passoImprevisti, passoMicrofono, passoFine,
  ];
  let i = 0;
  const contenitore = h('div.wizard');
  vista.append(contenitore);

  function vai(n) {
    if (lettoreTest) lettoreTest.stop();
    i = clamp(n, 0, passi.length - 1);
    render();
  }
  async function annulla() {
    if (await conferma('Vuoi annullare? Le impostazioni tornano come prima.', { si: 'Sì, annulla', no: 'Continua' })) {
      stato.profilo.impostazioni = { ...precedenti, interfaccia: stato.profilo.impostazioni.interfaccia }; applicaAspetto(precedenti.lettura);
      location.hash = '#/impostazioni';
    }
  }

  function intestazione(titolo, sotto) {
    return [
      h('div.passi', passi.map((_, k) => h(`span${k <= i ? '.fatto' : ''}`))),
      h('div.riga-bottoni', { style: { justifyContent: 'space-between' } },
        h('span.aiuto', `Passo ${i + 1} di ${passi.length}`),
        daImpostazioni ? h('button.btn.btn-chiaro.btn-piccolo', { onclick: annulla }, '✕ Annulla') : null),
      h('h1', titolo), sotto ? h('p', { style: { fontSize: '19px' } }, sotto) : null,
    ];
  }
  function navigazione(avanti, { testoAvanti = 'Avanti →', nascondiAvanti = false } = {}) {
    return h('div.riga-bottoni', { style: { marginTop: '26px', justifyContent: 'space-between' } },
      i > 0 ? h('button.btn.btn-chiaro', { onclick: () => vai(i - 1) }, '← Indietro') : h('span'),
      nascondiAvanti ? null : h('button.btn.btn-grande', { onclick: avanti || (() => vai(i + 1)) }, testoAvanti));
  }
  function render() {
    contenitore.innerHTML = '';
    contenitore.append(...[].concat(passi[i]({ intestazione, navigazione, vai, avanti: () => vai(i + 1) })).filter((x) => x != null && x !== false));
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------ passi
  function passoBenvenuto({ intestazione, navigazione }) {
    return [
      ...intestazione('Ciao! Prepariamo l\'app per te', 'Ti farò alcune domande e qualche piccolo test per capire come leggi meglio.'),
      h('div.scheda', h('ul', { style: { fontSize: '19px', lineHeight: 1.7 } },
        h('li', 'Ci vogliono circa 10–15 minuti.'),
        h('li', 'Non ci sono risposte giuste o sbagliate: scegli solo quello che ti sembra più comodo.'),
        h('li', 'Se non vedi differenze, va bene: premi "Non vedo differenza".'),
        h('li', 'Potrai cambiare tutto quando vuoi dalle Impostazioni, o rifare questa procedura.'))),
      navigazione(null, { testoAvanti: 'Iniziamo →' }),
    ];
  }

  function passoNome({ intestazione, navigazione, avanti }) {
    const inp = h('input', { type: 'text', value: b.nome, placeholder: 'Il tuo nome', style: { fontSize: '22px', width: '100%' },
      oninput: (e) => { b.nome = e.target.value.trim(); } });
    // B9: il genere serve solo per accordare saluto e complimenti ("Bravissima" / "Bravissimo")
    const generi = GENERI.map(([v, t]) => h(`button.btn.btn-chiaro${b.genere === v ? '.attivo' : ''}`, {
      onclick: () => { b.genere = v; render(); },
    }, t));
    const scelte = ['benvenuto', 'ciao'].map((s) => h(`button.btn.btn-chiaro${b.saluto === s ? '.attivo' : ''}`, {
      onclick: (e) => { b.saluto = s; scelte.forEach((x) => x.classList.remove('attivo')); e.currentTarget.classList.add('attivo'); },
    }, `${testoSaluto(s, b.genere)}${b.nome ? ', ' + b.nome : ''}!`));
    return [
      ...intestazione('Come ti chiami?'),
      h('div.campo', inp),
      h('div.campo', h('label', 'Come devo rivolgermi a te?'), h('div.riga-bottoni', generi),
        h('p.aiuto', 'Serve solo per scrivere bene i complimenti, per esempio "Bravissima" o "Bravissimo".')),
      h('div.campo', h('label', 'Come vuoi che ti saluti?'), h('div.riga-bottoni', scelte)),
      h('p.aiuto', '🔒 Il nome resta solo su questo computer. Serve per il saluto e per i complimenti. Non viene mai inserito nei messaggi per le intelligenze artificiali.'),
      navigazione(() => { b.nome = inp.value.trim(); avanti(); }),
    ];
  }

  function passoOre({ intestazione, navigazione }) {
    const val = h('div.numerone', `${num(b.imp.studio.oreGiorno)} ore`);
    const r = h('input', { type: 'range', min: 0.5, max: 10, step: 0.5, value: b.imp.studio.oreGiorno,
      oninput: (e) => { b.imp.studio.oreGiorno = Number(e.target.value); val.textContent = `${num(b.imp.studio.oreGiorno)} ore`; } });
    return [
      ...intestazione('Quante ore al giorno vuoi studiare?', 'È il tuo obiettivo giornaliero. Conta solo il tempo in cui studi davvero.'),
      h('div.scheda', val, r, h('p.aiuto', 'Consiglio: meglio un obiettivo realistico che riesci a rispettare quasi tutti i giorni.')),
      navigazione(),
    ];
  }

  function campione(l, testo = TESTO_CAMPIONE) {
    const el = h('div.campione.testo-lettura', h('p', testo));
    applicaStile(el, l);
    el.style.background = l.sfondo; el.style.color = l.testo; el.style.padding = '12px'; el.style.borderRadius = '10px';
    return el;
  }

  function schermataOk({ intestazione, navigazione, avanti }, titolo, rifai) {
    return [
      ...intestazione(titolo, 'Ecco come appare il testo adesso. Ti va bene così?'),
      h('div.anteprima-lettura', campione(b.imp.lettura)),
      h('div.riga-bottoni', { style: { marginTop: '20px' } },
        h('button.btn.btn-grande', { onclick: avanti }, '👍 Sì, va bene'),
        h('button.btn.btn-chiaro.btn-grande', { onclick: rifai }, '🔄 Rifai il test partendo da qui')),
      navigazione(null, { nascondiAvanti: true }),
    ];
  }

  // ---- torneo dei font
  // B68: minuti al giorno per la Palestra delle parole (contati a parte rispetto allo studio)
  function passoPalestra({ intestazione, navigazione }) {
    const g = b.imp.palestra = b.imp.palestra || { minutiGiorno: 10, eserciziScheda: 12, nuovePerScheda: 3, voce: true, suoni: true };
    const val = h('div.numerone', `${g.minutiGiorno} minuti`);
    const r = h('input', { type: 'range', min: 5, max: 60, step: 5, value: g.minutiGiorno,
      oninput: (e) => { g.minutiGiorno = Number(e.target.value); val.textContent = `${g.minutiGiorno} minuti`; } });
    return [
      ...intestazione('🏋️ Quanti minuti al giorno per le parole?', 'Nella “Palestra delle parole” impari, con esercizi brevi come un gioco, le parole difficili che si trovano nei libri e alle domande d’esame. Questo tempo è contato a parte, non entra nelle ore di studio.'),
      val, r,
      h('p.aiuto', 'Consiglio: 10 minuti al giorno. Pochi minuti ogni giorno funzionano meglio di un’ora una volta alla settimana. Si può cambiare quando vuoi nelle Impostazioni.'),
      navigazione(),
    ];
  }

  function passoFont(ctx) {
    const gruppi = [FONT.slice(0, 3), FONT.slice(3, 6), FONT.slice(6, 9)];
    const vincitori = [];
    let g = 0;
    let finito = false;
    const box = h('div');
    const disegna = () => {
      box.innerHTML = '';
      if (finito) { box.append(...schermataOk(ctx, 'Tipo di carattere', () => { vincitori.length = 0; g = 0; finito = false; disegna(); })); return; }
      const gruppo = g < 3 ? gruppi[g] : vincitori;
      const scegli = (f) => {
        if (g < 3) { vincitori.push(f); g += 1; } else { b.imp.lettura.font = f.nome; finito = true; }
        disegna();
      };
      box.append(
        ...ctx.intestazione('Quale carattere leggi meglio?', g < 3 ? `Turno ${g + 1} di 4: guarda i tre testi e scegli quello più facile da leggere.` : 'Finale! Ora scegli tra i tre vincitori.'),
        h('div.confronto', gruppo.map((f) => {
          const l = { ...b.imp.lettura, font: f.nome };
          return h('div.opzione', { onclick: () => scegli(f) }, h('div.nome', `${f.nome} – ${f.nota}`), campione(l, TESTO_CAMPIONE.split('. ').slice(0, 2).join('. ') + '.'),
            h('button.btn', 'Leggo meglio questo'));
        })),
        h('button.btn.btn-chiaro', { onclick: () => scegli(gruppo[0]) }, 'Non vedo differenza'),
        ctx.navigazione(null, { nascondiAvanti: true }));
    };
    disegna();
    return box;
  }

  // ---- scala adattiva
  function passoScala(ctx, s) {
    const box = h('div');
    let st;
    const nuovo = () => { st = { cur: b.imp.lettura[s.chiave], passo: s.passo, dir: 1, inversioni: 0, prove: 0, finito: false }; };
    nuovo();
    const candidato = () => {
      for (let k = 0; k < 2; k++) {
        const c = s.arrot(clamp(st.cur + st.dir * st.passo, s.min, s.max));
        if (c !== st.cur) return c;
        st.dir = -st.dir; st.inversioni += 1;
      }
      return null;
    };
    const fine = () => { st.finito = true; b.imp.lettura[s.chiave] = st.cur; disegna(); };
    const disegna = () => {
      box.innerHTML = '';
      if (st.finito) { box.append(...schermataOk(ctx, s.titolo, () => { nuovo(); disegna(); })); return; }
      const cand = candidato();
      if (cand === null || st.inversioni >= 3 || st.prove >= 10) { fine(); return; }
      const opzioni = [{ v: st.cur, attuale: true }, { v: cand, attuale: false }];
      if (Math.random() < 0.5) opzioni.reverse();
      const scegli = (o) => {
        st.prove += 1;
        if (o.attuale) { st.dir = -st.dir; st.inversioni += 1; st.passo = Math.max(s.passoMin, st.passo / 2); }
        else st.cur = o.v;
        b.imp.lettura[s.chiave] = st.cur;
        disegna();
      };
      box.append(
        ...ctx.intestazione(s.titolo, s.domanda),
        h('div.confronto', opzioni.map((o, k) => h('div.opzione', { onclick: () => scegli(o) },
          h('div.nome', `Testo ${k + 1}`), campione({ ...b.imp.lettura, [s.chiave]: o.v }), h('button.btn', `Leggo meglio il testo ${k + 1}`)))),
        h('div.riga-bottoni',
          h('button.btn.btn-chiaro', { onclick: fine }, 'Non vedo differenza'),
          h('span.aiuto', `Confronto ${st.prove + 1} · il test finisce da solo quando non trovi più miglioramenti`)),
        ctx.navigazione(null, { nascondiAvanti: true }));
    };
    disegna();
    return box;
  }

  // ---- colori
  function passoColori(ctx) {
    const box = h('div');
    const gruppi = [TEMI.slice(0, 4), TEMI.slice(4, 8)];
    const vincitori = [];
    let g = 0; let finito = false;
    const disegna = () => {
      box.innerHTML = '';
      if (finito) { box.append(...schermataOk(ctx, 'Colori', () => { vincitori.length = 0; g = 0; finito = false; disegna(); })); return; }
      const gruppo = g < 2 ? gruppi[g] : vincitori;
      const scegli = (t) => {
        if (g < 2) { vincitori.push(t); g += 1; } else { Object.assign(b.imp.lettura, { sfondo: t.sfondo, testo: t.testo, evidenziazione: t.evidenziazione, paroleChiave: t.paroleChiave, termini: t.termini }); finito = true; }
        disegna();
      };
      box.append(...ctx.intestazione('Quali colori sono più riposanti?', g < 2 ? `Turno ${g + 1} di 3.` : 'Finale!'),
        h('div.confronto', gruppo.map((t) => h('div.opzione', { onclick: () => scegli(t) }, h('div.nome', t.nome),
          campione({ ...b.imp.lettura, sfondo: t.sfondo, testo: t.testo }, TESTO_CAMPIONE.split('. ')[0] + '.'), h('button.btn', 'Scelgo questo')))),
        h('button.btn.btn-chiaro', { onclick: () => scegli(gruppo[0]) }, 'Non vedo differenza'),
        ctx.navigazione(null, { nascondiAvanti: true }));
    };
    disegna();
    return box;
  }

  // ---- voce
  function passoVoce({ intestazione, navigazione }) {
    const v = b.imp.voce;
    const testo = h('div.anteprima-lettura.testo-lettura',
      h('p', { 'data-blocco': 'prova-1' },
        h('span.seg', 'Questa è la voce che leggerà le lezioni, frase per frase.'), ' ',
        h('span.seg', 'Se vuoi, dopo una virgola può fare una piccola pausa, poi continua.'), ' ',
        h('span.seg', 'Dopo il punto, la pausa è più lunga.')),
      h('p', { 'data-blocco': 'prova-2' },
        h('span.seg', 'Questo è un secondo paragrafo.'), ' ',
        h('span.seg', 'Prima di cominciarlo, la voce si è fermata un po\' di più: è la pausa tra un paragrafo e l\'altro.')));
    applicaStile(testo, b.imp.lettura);
    const cursore = (etich, chiave, min, max, step, fmt) => {
      const val = h('strong', fmt(v[chiave]));
      const numero = h('input', { type: 'number', min, max, step, value: v[chiave], style: { width: '100px' } });
      const r = h('input', { type: 'range', min, max, step, value: v[chiave] });
      const imposta = (x) => {
        x = Number(x); if (Number.isNaN(x)) return;
        v[chiave] = x; val.textContent = fmt(x); r.value = x; numero.value = x;
        if (lettoreTest) lettoreTest.impostazioni = v;
      };
      r.oninput = (e) => imposta(e.target.value);
      numero.onchange = (e) => imposta(e.target.value);
      return h('div.campo', h('label', etich, ': ', val), h('div.riga-bottoni', h('div', { style: { flex: 1 } }, r), numero));
    };
    const voci = vociItaliane();
    const selVoce = voci.length ? h('select', { onchange: (e) => { v.voceBrowser = e.target.value; } },
      voci.map((x) => h('option', { value: x.name, selected: x.name === v.voceBrowser }, x.name))) : h('span.aiuto', 'Voci del browser non ancora disponibili.');
    lettoreTest = new Lettore(() => v);
    return [
      ...intestazione('La voce che legge', 'Scegli la velocità e le pause. Premi "Ascolta" per provare.'),
      testo,
      h('div.riga-bottoni', { style: { margin: '12px 0' } },
        h('button.btn', { onclick: () => { lettoreTest.carica(testo, {}); lettoreTest.play(0); } }, '▶ Ascolta'),
        h('button.btn.btn-chiaro', { onclick: () => lettoreTest.stop() }, '⏹ Ferma'),
        [0.8, 0.9, 1, 1.1, 1.2].map((x) => h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { v.velocita = x; render(); } }, `${num(x)}×`))),
      cursore('Velocità', 'velocita', 0.5, 2, 0.05, (x) => `${num(x, 2)}×`),
      h('label.riga', h('input', { type: 'checkbox', checked: !!v.pausaVirgolaAttiva, onchange: (e) => { v.pausaVirgolaAttiva = e.target.checked; render(); } }),
        h('span', 'Pausa dopo la virgola', h('div.aiuto', 'Se è spenta, la voce non si ferma alle virgole: si fermano solo il punto e la fine del paragrafo.'))),
      v.pausaVirgolaAttiva ? cursore('Durata della pausa dopo la virgola', 'pausaVirgola', 0, 1000, 10, (x) => `${x} ms`) : null,
      cursore('Pausa dopo il punto', 'pausaPunto', 0, 2000, 10, (x) => `${x} ms`),
      cursore('Pausa tra un paragrafo e l\'altro', 'pausaParagrafo', 0, 3000, 10, (x) => `${x} ms`),
      h('div.campo', h('label', 'Voce di riserva del computer'), selVoce,
        h('p.aiuto', 'Le lezioni useranno la voce registrata apposta (quando sarà pronta). Questa voce serve quando l\'audio di una frase non c\'è.')),
      navigazione(),
    ];
  }

  function passoLettura({ intestazione, navigazione }) {
    const s = b.imp.studio, l = b.imp.lettura;
    if (l.posizioneTesto == null) l.posizioneTesto = 0.4;
    const sceltePosizione = () => {
      const opzioni = [[0, 'Tutto a sinistra'], [0.2, 'Un po\' spostato'], [0.4, 'Quasi al centro ★'], [0.6, 'Verso le slide']];
      const bottoni = opzioni.map(([v, nome]) => h(`button.btn.btn-chiaro.scelta-posizione${Math.abs(l.posizioneTesto - v) < 0.01 ? '.attivo' : ''}`, {
        onclick: (e) => { l.posizioneTesto = v; bottoni.forEach((x) => x.classList.remove('attivo')); e.currentTarget.classList.add('attivo'); },
      }, h('div.schema-posizione', h('i', { style: { marginLeft: `${Math.max(v > 0 ? 4 : 0, v * 38)}%` } }), h('b')), nome));
      return h('div.riga-bottoni', bottoni);
    };
    const casella = (etich, oggetto, chiave, aiuto) => h('label.riga', h('input', { type: 'checkbox', checked: oggetto[chiave], onchange: (e) => { oggetto[chiave] = e.target.checked; } }),
      h('span', etich, aiuto ? h('div.aiuto', aiuto) : null));
    const prova = h('div.anteprima-lettura.testo-lettura', h('p', h('span.seg', 'Una frase normale con una '), h('strong.kw', 'parola chiave'), h('span.seg', ' e una parola del glossario: '), h('span.term', 'percezione'), '. ',
      h('span.seg.in-lettura', 'Questa è la frase che la voce sta leggendo.'), ' ', h('span.seg', 'Un\'altra frase normale.')));
    applicaStile(prova, l);
    const col = (etich, chiave) => h('label', etich, h('input', { type: 'color', value: l[chiave] || '#000000', oninput: (e) => { l[chiave] = e.target.value; applicaStile(prova, l); } }));
    return [
      ...intestazione('Come vuoi leggere le lezioni?'),
      h('p.aiuto', 'I colori della frase letta, delle parole chiave e delle parole del glossario sono già scelti in base ai colori che hai preferito prima.'), prova,
      h('details.avanzate', h('summary', '🎨 Avanzate: cambia i colori a mano (sconsigliato)'),
        h('p.aiuto', 'Se un colore si legge male, l\'app lo corregge da sola quanto basta.'),
        h('div.colori', col('Testo', 'testo'), col('Frase letta dalla voce', 'evidenziazione'), col('Parole chiave', 'paroleChiave'), col('Parole del glossario', 'termini'))),
      h('div.campo', h('label', 'Dove vuoi il testo della lezione?'), sceltePosizione(),
        h('p.aiuto', 'Le slide e la mappa stanno a destra. Il testo può stare tutto a sinistra o più verso il centro dello schermo, con una fascia vuota a sinistra. Nel dubbio, lascia quella consigliata (★).')),
      casella('La pagina segue la voce mentre legge', s, 'seguiLettura'),
      casella('Clic su una frase = la voce legge da lì', s, 'clicFraseLegge'),
      casella('Mostra le slide (PDF) accanto alla lezione', s, 'pdfSincronizzato', 'La slide cambia da sola mentre leggi.'),
      casella('Mostra la mappa concettuale accanto alla lezione', s, 'mappaSincronizzata'),
      h('div.campo', h('label', 'Tempo massimo per una risposta a voce'),
        h('select', { onchange: (e) => { s.limiteRispostaMin = Number(e.target.value); } },
          [1, 2, 3, 5, 8, 10].map((m) => h('option', { value: m, selected: s.limiteRispostaMin === m }, `${m} minuti`)))),
      h('div.campo', h('label', 'Dopo quanto tempo senza fare niente il conteggio si ferma'),
        h('select', { onchange: (e) => { s.sogliaAfkMin = Number(e.target.value); } },
          [1, 2, 3, 5, 10].map((m) => h('option', { value: m, selected: s.sogliaAfkMin === m }, `${m} minuti`)))),
      navigazione(),
    ];
  }

  function passoPomodoro({ intestazione, navigazione }) {
    const p = b.imp.pomodoro;
    const opzioni = [
      { n: '🌊 Flowtime', flow: true, nota: 'Consigliato se sei già abbastanza avanti con lo studio. Non c\'è un tempo fisso: studi finché sei concentrata/o, poi clicchi il timer e fai una pausa lunga 1/5 del tempo studiato (50 minuti di studio → 10 di pausa). Se studi più di un\'ora e mezza di fila, l\'app ti ricorda di fermarti.' },
      { n: '45 + 5 (pausa lunga di 20 ogni 2)', s: 45, b: 5, l: 20, c: 2, nota: 'Consigliato per sessioni lunghe.' },
      { n: '25 + 5 (classico)', s: 25, b: 5, l: 20, c: 4, nota: 'Il pomodoro originale: blocchi corti, buono quando la concentrazione cala presto.' },
      { n: '30 + 5', s: 30, b: 5, l: 15, c: 3, nota: 'Una via di mezzo.' },
    ];
    const campi = h('div');
    const numero = (etich, chiave, min, max) => h('label.riga', h('input', { type: 'number', min, max, value: p[chiave], style: { width: '90px' }, onchange: (e) => { p[chiave] = Number(e.target.value); } }), etich);
    const disegnaCampi = () => {
      campi.innerHTML = '';
      if (p.modalita === 'flowtime') {
        campi.append(h('p', '🌊 Flowtime scelto.'), numero('pausa = tempo studiato diviso (5 = un quinto)', 'flowFrazione', 3, 8),
          numero('minuti di studio di fila prima del promemoria', 'flowPromemoria', 30, 180));
        return;
      }
      campi.append(numero('minuti di studio', 'studio', 5, 120), numero('minuti di pausa breve', 'pausaBreve', 1, 30),
        numero('minuti di pausa lunga', 'pausaLunga', 5, 60), numero('cicli di studio prima della pausa lunga', 'cicliPrimaDellaLunga', 1, 8));
    };
    disegnaCampi();
    return [
      ...intestazione('Timer pomodoro', 'Si studia per un po\', poi si fa una pausa. Le pause programmate aiutano a stancarsi meno e a restare motivati.'),
      h('label.riga', h('input', { type: 'checkbox', checked: p.attivo, onchange: (e) => { p.attivo = e.target.checked; } }), 'Usa il timer pomodoro'),
      h('div.scenari', opzioni.map((o) => h('div.scenario', h('h3', o.n), h('p.aiuto', o.nota),
        h('button.btn.btn-chiaro', { onclick: () => {
          if (o.flow) p.modalita = 'flowtime';
          else Object.assign(p, { modalita: 'classico', studio: o.s, pausaBreve: o.b, pausaLunga: o.l, cicliPrimaDellaLunga: o.c });
          disegnaCampi(); avviso('Scelto: ' + o.n);
        } }, 'Scegli')))),
      h('div.scheda', { style: { marginTop: '14px' } }, h('strong', 'Personalizza'), campi,
        h('p.aiuto', 'Il tempo di studio del pomodoro avanza solo quando stai studiando davvero.')),
      navigazione(),
    ];
  }

  function passoRequisiti({ intestazione, navigazione }) {
    return [
      ...intestazione('Scarichiamo quello che serve', 'Alcune parti dell\'app (il riconoscimento della voce, il dizionario senza internet) hanno bisogno di file da scaricare. Il download va avanti da solo mentre continui l\'inizializzazione: lo vedi in basso a sinistra.'),
      bloccoRequisiti(),
      navigazione(),
    ];
  }

  function passoRipasso({ intestazione, navigazione }) {
    const s = b.imp.studio;
    if (!s.algoritmoRipasso) s.algoritmoRipasso = 'fsrs';
    const opz = [
      ['fsrs', '🧠 Adattivo (FSRS)', 'Consigliato. Ogni domanda ha il suo ritmo: l\'app si ricorda quanto è difficile per te e quanto bene la sai, e la ripropone poco prima che tu la dimentichi. Quelle che sai bene tornano sempre più di rado (dopo settimane, poi mesi), quelle che sbagli tornano presto. Risultato: meno schede ogni giorno, ricordando lo stesso.'],
      ['fissi', '📅 Intervalli fissi', 'Ogni domanda torna dopo 1, 3, 7, 15, 30 e 60 giorni; se la sbagli ricomincia da 1. Semplice e prevedibile, ma dopo qualche settimana le schede da ripassare diventano tante.'],
    ];
    const carte = opz.map(([v, nome, nota]) => h(`div.scenario${s.algoritmoRipasso === v ? '.scelto' : ''}`, { style: { cursor: 'pointer' }, onclick: (e) => {
      s.algoritmoRipasso = v; carte.forEach((c) => c.classList.remove('scelto')); e.currentTarget.classList.add('scelto');
    } }, h('h3', nome), h('p', nota)));
    return [
      ...intestazione('Come vuoi ripassare?', 'Ogni giorno l\'app ti propone alcune domande delle lezioni già studiate. Si può cambiare quando vuoi nelle Impostazioni.'),
      h('div.scenari', carte),
      navigazione(),
    ];
  }

  function passoTestLivello({ intestazione, navigazione }) {
    const carte = [
      ['adesso', '🧪 Lo faccio alla fine dell\'inizializzazione', 'Circa 15 minuti: un breve testo scritto, uno a voce e qualche confronto tra versioni della stessa spiegazione.'],
      ['dopo', '⏰ Più tardi', 'Lo trovi nella home, in "Stili delle lezioni".'],
    ].map(([v, nome, nota]) => h(`div.scenario${(b.testLivello || 'adesso') === v ? '.scelto' : ''}`, { style: { cursor: 'pointer' }, onclick: (e) => {
      b.testLivello = v; carte.forEach((c) => c.classList.remove('scelto')); e.currentTarget.classList.add('scelto');
    } }, h('h3', nome), h('p.aiuto', nota)));
    if (!b.testLivello) b.testLivello = 'adesso';
    return [
      ...intestazione('Test del livello delle lezioni', 'Le lezioni vengono scritte apposta per te. Con questo test capiamo come: frasi più corte o più lunghe, parole più semplici o più ricche, discorso o schema, quanti esempi. Il risultato diventa uno "stile" che si usa per creare i corsi.'),
      h('div.scenari', carte),
      navigazione(),
    ];
  }

  function passoCuscinetto({ intestazione, navigazione }) {
    const s = b.imp.studio;
    const val = h('div.numerone', `${s.cuscinettoMinimoGiorni} giorni`);
    return [
      ...intestazione('Tempo per ripassare prima dell\'esame'),
      h('div.scheda',
        h('p', { style: { fontSize: '19px' } }, 'È il tempo **minimo** tra la fine del corso e l\'esame, per ripassare tutto con calma.'.replace(/\*\*/g, '')),
        val,
        h('input', { type: 'range', min: 7, max: 42, step: 1, value: s.cuscinettoMinimoGiorni, oninput: (e) => { s.cuscinettoMinimoGiorni = Number(e.target.value); val.textContent = `${s.cuscinettoMinimoGiorni} giorni`; } }),
        h('p', '👉 ', h('strong', 'Nel dubbio, non cambiarlo.')),
        h('p.aiuto', 'Se lo aumenti avrai più tempo per ripassare, ma dovrai finire le lezioni prima. Alcuni corsi difficili consigliano un tempo più lungo: te lo dirà l\'app quando apri il corso.')),
      navigazione(),
    ];
  }

  function passoStile({ intestazione, navigazione }) {
    // lo stile della pagina iniziale fa parte dell'interfaccia (come il modo scuro): si salva subito
    const ui = stato.profilo.impostazioni.interfaccia = stato.profilo.impostazioni.interfaccia || {};
    if (!ui.stileHome) ui.stileHome = 'bello';
    const opz = [
      ['bello', 'Bello ★', 'Colori morbidi, icone grandi, benvenuto in grande.', h('div.anteprima-stile.bella', h('b', 'Benvenuto! 🌸'), h('span', '🎓🔁📖'))],
      ['semplice', 'Semplice', 'Essenziale, senza decorazioni.', h('div.anteprima-stile.semplice', h('i'), h('i'), h('i'))],
    ];
    const carte = opz.map(([v, nome, nota, anteprima]) => h(`div.opzione${ui.stileHome === v ? '.attivo' : ''}`, {
      onclick: (e) => { ui.stileHome = v; salva('profilo'); carte.forEach((c) => c.classList.remove('attivo')); e.currentTarget.classList.add('attivo'); },
    }, anteprima, h('h3', { style: { margin: '4px 0' } }, nome), h('p.aiuto', nota)));
    return [
      ...intestazione('Che stile preferisci per la pagina iniziale?', 'Puoi cambiarlo quando vuoi nelle Impostazioni → Profilo.'),
      h('div.scelta-stile', carte),
      navigazione(),
    ];
  }

  function passoImprevisti({ intestazione, navigazione }) {
    const s = b.imp.studio;
    if (s.imprevistiPercento == null) s.imprevistiPercento = 20;
    const val = h('div.numerone', `${s.imprevistiPercento}%`);
    const esempio = h('p', { style: { fontSize: '19px' } });
    const agg = () => {
      val.textContent = `${s.imprevistiPercento}%`;
      const persi = Math.round(30 * s.imprevistiPercento / 100);
      esempio.textContent = `Esempio: se nel calendario segni 30 giorni di studio, il piano ne conta ${30 - persi}: circa ${persi} giorni se ne andranno per imprevisti.`;
    };
    agg();
    return [
      ...intestazione('Giorni persi per imprevisti', 'Nella vita vera, non tutti i giorni che segni per studiare li userai davvero.'),
      h('div.scheda',
        h('p', { style: { fontSize: '19px' } }, 'Un giorno non stai bene o non hai energie, arriva un impegno, un compleanno, una serata fuori, internet che non va… Di solito si perde circa il 15–20% dei giorni. Il piano ne tiene conto: distribuisce le lezioni sui giorni che restano, così un imprevisto non ti manda in ritardo.'),
        val,
        h('input', { type: 'range', min: 0, max: 40, step: 5, value: s.imprevistiPercento, oninput: (e) => { s.imprevistiPercento = Number(e.target.value); agg(); } }),
        esempio,
        h('p', '👉 ', h('strong', 'Nel dubbio, lascia 20%.')),
        h('p.aiuto', 'Cambialo solo se sai bene quanti giorni perdi di solito. Si può modificare in ogni momento dalle Impostazioni → Studio.')),
      navigazione(),
    ];
  }

  function passoMicrofono({ intestazione, navigazione }) {
    const stato_ = h('p.aiuto', 'Premi il pulsante, di\' una frase (per esempio "Oggi studio psicologia") e poi premi Stop.');
    const out = h('div.scheda', { style: { minHeight: '80px', fontSize: '20px' } });
    const btn = h('button.btn.btn-grande', '🎤 Prova il microfono');
    btn.onclick = async () => {
      if (registrazione) { btn.disabled = true; stato_.textContent = 'Sto finendo di trascrivere…'; const t = await registrazione.ferma(); registrazione = null; btn.disabled = false; btn.textContent = '🎤 Prova di nuovo'; btn.classList.remove('reg-attiva'); out.textContent = t || '(non ho sentito parole)'; stato_.textContent = t ? '✅ Funziona!' : 'Non ho capito niente: prova a parlare più vicino al microfono.'; return; }
      try {
        registrazione = await avviaRegistrazione({ limiteSec: 30, onTesto: (t) => { out.textContent = t; }, onStato: (s) => { stato_.textContent = s; } });
        btn.textContent = '⏹ Stop'; btn.classList.add('reg-attiva');
      } catch (e) { stato_.textContent = '⚠️ ' + e.message; registrazione = null; }
    };
    return [
      ...intestazione('Proviamo il microfono', 'Le risposte alle domande si danno a voce: il computer trascrive quello che dici.'),
      btn, stato_, out,
      h('p.aiuto', 'La prima volta può servire qualche minuto per preparare il programma di trascrizione. Puoi anche saltare questo passo.'),
      navigazione(() => { if (registrazione) { registrazione.annulla(); registrazione = null; } vai(i + 1); }),
    ];
  }

  function passoFine({ intestazione, navigazione }) {
    const n = stato.preset.filter((p) => /Inizializzazione/i.test(p.nome)).length + 1;
    b.nomePreset = b.nomePreset || `${dataLunga(oggiISO())} – Inizializzazione ${n}`;
    const inp = h('input', { type: 'text', value: b.nomePreset, style: { width: '100%', fontSize: '19px' } });
    const l = b.imp.lettura;
    return [
      ...intestazione('Fatto! Diamo un nome a queste impostazioni', 'Le salvo come "preset": potrai ritrovarle sempre nelle Impostazioni.'),
      h('div.anteprima-lettura', campione(l)),
      h('table.tabella', { style: { margin: '14px 0' } }, h('tbody',
        [['Carattere', l.font], ['Grandezza', `${l.dimensione} px`], ['Spazio lettere', `${l.spazioLettere} em`], ['Spazio parole', `${l.spazioParole} em`],
          ['Interlinea', l.interlinea], ['Parole per riga', `circa ${Math.round(l.larghezzaRiga / 7)}`], ['Velocità voce', `${b.imp.voce.velocita}×`],
          ['Ore al giorno', b.imp.studio.oreGiorno], ['Palestra delle parole', `${b.imp.palestra?.minutiGiorno ?? 10} min al giorno`], ['Pomodoro', !b.imp.pomodoro.attivo ? 'no' : b.imp.pomodoro.modalita === 'flowtime' ? `Flowtime (pausa 1/${b.imp.pomodoro.flowFrazione})` : `${b.imp.pomodoro.studio} + ${b.imp.pomodoro.pausaBreve} min`],
          ['Cuscinetto esame', `${b.imp.studio.cuscinettoMinimoGiorni} giorni`], ['Giorni persi per imprevisti', `${b.imp.studio.imprevistiPercento ?? 20}%`]].map(([k, v]) => h('tr', h('td', k), h('td', h('strong', String(v))))))),
      h('div.campo', h('label', 'Nome del preset'), inp),
      navigazione(() => {
        b.nomePreset = inp.value.trim() || b.nomePreset;
        const id = nuovoId();
        stato.preset.push({ id, nome: b.nomePreset, creato: new Date().toISOString(), valori: copia(b.imp) });
        Object.assign(stato.profilo, { nome: b.nome, saluto: b.saluto, genere: b.genere, impostazioni: { ...copia(b.imp), interfaccia: stato.profilo.impostazioni.interfaccia }, inizializzato: true, presetPredefinito: id, presetAttivo: id });
        salva('preset', true); salva('profilo', true);
        applicaAspetto(b.imp.lettura);
        avviso('Impostazioni salvate ✓');
        location.hash = b.testLivello === 'adesso' && !daImpostazioni ? '#/stili/test' : '#/';
      }, { testoAvanti: '💾 Salva e inizia' }),
    ];
  }

  render();
  return () => { if (lettoreTest) lettoreTest.stop(); if (registrazione) registrazione.annulla(); };
}
