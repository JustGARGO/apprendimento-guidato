import { bloccoRequisiti } from '../requisiti.js';
import { h, avviso, conferma, modale, num, dataLunga, oggiISO, enc } from '../util.js';
import { stato, salva, imp, completa, nuovoId, PREDEFINITE, GENERI, testoSaluto } from '../stato.js';
import { FONT, TEMI, applicaAspetto, applicaStile, TESTO_CAMPIONE, impostaModoScuro, descriviPosizione, COLORI_SCURI } from '../aspetto.js';
import { vociItaliane } from '../voce.js';
import { api } from '../api.js';
import { applicaScala, zoomBrowser } from '../schermo.js';

const copia = (o) => JSON.parse(JSON.stringify(o));
const SEZIONI = [
  ['profilo', '👤 Profilo'], ['lettura', '🔤 Lettura'], ['schermo', '🖥️ Schermo e zoom'], ['voce', '🔊 Voce'], ['studio', '📅 Studio e ripasso'], ['palestra', '🏋️ Palestra delle parole'],
  ['pomodoro', '🍅 Pomodoro'], ['preset', '💾 Preset'], ['corsi', '🎓 Inizializzazioni dei corsi'],
  ['trascrizione', '🎤 Trascrizione'], ['componenti', '📦 Componenti'], ['aggiornamenti', '🔄 Aggiornamenti'], ['backup', '🗄️ Backup'], ['dispositivi', '📱 Altri dispositivi'], ['inizializzazione', '🔄 Rifai inizializzazione'],
];

export async function mostra(vista, { sezione = 'profilo' }) {
  const presetAttivo = () => stato.preset.find((p) => p.id === stato.profilo.presetAttivo);
  const senzaUi = (o) => { const c = { ...o }; delete c.interfaccia; return JSON.stringify(c); }; // il modo scuro non fa parte del preset
  const modificato = () => { const p = presetAttivo(); return !p || senzaUi(completa(p.valori)) !== senzaUi(imp()); };
  const banner = h('div');
  const aggiornaBanner = () => {
    banner.innerHTML = '';
    if (modificato()) {
      banner.append(h('div.avviso-modifiche', h('span', '✏️ Le impostazioni attuali non sono salvate in un preset', presetAttivo() ? ` (diverse da "${presetAttivo().nome}")` : '', '.'),
        h('button.btn.btn-piccolo', { onclick: salvaComePreset }, '💾 Salva come nuovo preset'),
        presetAttivo() ? h('button.btn.btn-chiaro.btn-piccolo', { onclick: aggiornaPreset }, `Aggiorna "${presetAttivo().nome}"`) : null));
    }
  };
  const cambia = () => { salva('profilo'); applicaAspetto(imp().lettura); aggiornaBanner(); };

  async function salvaComePreset() {
    const inp = h('input', { type: 'text', value: `${dataLunga(oggiISO())} – Preset ${stato.preset.length + 1}`, style: { width: '100%' } });
    const m = modale([h('h2', 'Nuovo preset'), h('div.campo', h('label', 'Nome'), inp),
      h('button.btn', { onclick: () => {
        const id = nuovoId();
        stato.preset.push({ id, nome: inp.value.trim() || 'Preset', creato: new Date().toISOString(), valori: copia(imp()) });
        stato.profilo.presetAttivo = id; salva('preset'); salva('profilo'); m.chiudi(); avviso('Preset salvato ✓'); ridisegna();
      } }, 'Salva')]);
  }
  function aggiornaPreset() {
    const p = presetAttivo(); if (!p) return;
    p.valori = copia(imp()); salva('preset'); avviso(`"${p.nome}" aggiornato ✓`); aggiornaBanner();
  }

  const corpo = h('div');
  const menu = h('nav.imp-menu', SEZIONI.map(([k, t]) => h(`a${k === sezione ? '.attivo' : ''}`, { href: `#/impostazioni/${k}` }, t)));
  vista.append(h('div.pagina', h('div.titolo-pagina', h('a.indietro', { href: '#/' }, h('span.freccia', '←'), 'Home'), h('h1', 'Impostazioni')),
    h('div.imp-layout', menu, h('div', banner, corpo))));

  // ------------------------------------------------------------ controlli
  const cursore = (etich, ogg, chiave, min, max, step, fmt = (x) => x, dopo) => {
    const val = h('strong', fmt(ogg[chiave]));
    const num_ = h('input', { type: 'number', min, max, step, value: ogg[chiave], style: { width: '100px' } });
    const r = h('input', { type: 'range', min, max, step, value: ogg[chiave] });
    const imposta = (v) => { v = Number(v); if (Number.isNaN(v)) return; ogg[chiave] = v; val.textContent = fmt(v); r.value = v; num_.value = v; cambia(); dopo && dopo(); };
    r.oninput = (e) => imposta(e.target.value); num_.onchange = (e) => imposta(e.target.value);
    return h('div.campo', h('label', etich, ': ', val), h('div.riga-bottoni', h('div', { style: { flex: 1 } }, r), num_));
  };
  const casella = (etich, ogg, chiave, aiuto) => h('label.riga', h('input', { type: 'checkbox', checked: !!ogg[chiave], onchange: (e) => { ogg[chiave] = e.target.checked; cambia(); } }),
    h('span', etich, aiuto ? h('div.aiuto', aiuto) : null));
  const scelta = (etich, ogg, chiave, opzioni) => h('div.campo', h('label', etich),
    h('select', { onchange: (e) => { const v = e.target.value; ogg[chiave] = Number.isNaN(Number(v)) || v === '' ? v : Number(v); cambia(); } },
      opzioni.map(([v, t]) => h('option', { value: v, selected: String(ogg[chiave]) === String(v) }, t))));

  function ridisegna() {
    corpo.innerHTML = '';
    aggiornaBanner();
    const f = SEZ[sezione] || SEZ.profilo;
    corpo.append(...[].concat(f()).filter((x) => x != null && x !== false));
  }

  const SEZ = {
    profilo() {
      const p = stato.profilo;
      const inp = h('input', { type: 'text', value: p.nome || '', onchange: (e) => { p.nome = e.target.value.trim(); salva('profilo'); avviso('Salvato ✓'); } });
      return h('div.scheda', h('h2', 'Profilo'),
        h('div.campo', h('label', 'Nome'), inp, h('p.aiuto', '🔒 Usato solo per il saluto e i complimenti. Non viene mai messo nei prompt.')),
        h('div.campo', h('label', 'Stile della pagina iniziale'), h('select', { onchange: (e) => { imp().interfaccia.stileHome = e.target.value; salva('profilo'); } },
          [['bello', 'Bello (colori morbidi, icone grandi)'], ['semplice', 'Semplice']].map(([v, t]) => h('option', { value: v, selected: (imp().interfaccia?.stileHome || 'bello') === v }, t)))),
        h('div.campo', h('label', 'Come devo rivolgermi a te?'), h('select', { onchange: (e) => { p.genere = e.target.value; salva('profilo'); ridisegna(); } },
          GENERI.map(([v, t]) => h('option', { value: v, selected: (p.genere || '') === v }, t))),
          h('p.aiuto', 'Serve solo per scrivere bene il saluto e i complimenti ("Bravissima" / "Bravissimo").')),
        h('div.campo', h('label', 'Saluto'), h('select', { onchange: (e) => { p.saluto = e.target.value; salva('profilo'); } },
          ['benvenuto', 'ciao'].map((s) => h('option', { value: s, selected: (p.saluto || 'benvenuto').toLowerCase() === s }, testoSaluto(s, p.genere))))),
        cursore('Ore di studio al giorno (obiettivo)', imp().studio, 'oreGiorno', 0.5, 12, 0.5, (x) => `${num(x)} ore`));
    },
    lettura() {
      const l = imp().lettura;
      const anteprima = h('div.anteprima-lettura.testo-lettura', h('p', TESTO_CAMPIONE));
      const agg = () => applicaStile(anteprima, l);
      agg();
      const temi = h('div.riga-bottoni', TEMI.map((t) => h('button.btn.btn-chiaro.btn-piccolo', { style: { background: t.sfondo, color: t.testo }, onclick: () => {
        Object.assign(l, { sfondo: t.sfondo, testo: t.testo, evidenziazione: t.evidenziazione, paroleChiave: t.paroleChiave, termini: t.termini }); cambia(); ridisegna();
      } }, t.nome)));
      // B45: con il modo scuro attivo si modificano i colori scuri (salvati a parte, così i colori chiari non si perdono)
      const inScuro = !!imp().interfaccia.scuro;
      const dest = inScuro ? (l.coloriScuri = l.coloriScuri || { ...COLORI_SCURI }) : l;
      const colore = (etich, chiave) => h('label', etich, h('input', { type: 'color', value: dest[chiave] || (inScuro ? COLORI_SCURI : TEMI[0])[chiave], oninput: (e) => { dest[chiave] = e.target.value; cambia(); agg(); } }));
      const scuroBox = h('div.scheda', h('h2', 'Modo scuro'),
        h('label.riga', h('input', { type: 'checkbox', checked: !!imp().interfaccia.scuro, onchange: (e) => {
          imp().interfaccia.scuro = e.target.checked; impostaModoScuro(e.target.checked); cambia();
        } }), h('span', 'Usa il modo scuro in tutta l\'app', h('div.aiuto', 'Sfondo scuro e testo chiaro ovunque. Togli la spunta per tornare ai colori di lettura scelti qui sotto. Si cambia anche con il pulsante 🌙 in alto.'))));
      return [scuroBox, h('div.scheda', h('h2', 'Aspetto del testo'), anteprima,
        h('div.campo', h('label', 'Carattere'), h('select', { onchange: (e) => { l.font = e.target.value; cambia(); agg(); } },
          FONT.map((f) => h('option', { value: f.nome, selected: l.font === f.nome }, `${f.nome} – ${f.nota}`)))),
        cursore('Grandezza', l, 'dimensione', 12, 44, 1, (x) => `${x} px`, agg),
        cursore('Spazio tra le lettere', l, 'spazioLettere', 0, 0.3, 0.01, (x) => `${num(x, 2)} em`, agg),
        cursore('Spazio tra le parole', l, 'spazioParole', 0, 0.8, 0.01, (x) => `${num(x, 2)} em`, agg),
        cursore('Spazio tra le righe (interlinea)', l, 'interlinea', 1, 3, 0.05, (x) => num(x, 2), agg),
        cursore('Lunghezza della riga', l, 'larghezzaRiga', 25, 120, 1, (x) => `${x} caratteri (circa ${Math.round(x / 7)} parole)`, agg),
        cursore('Posizione del testo nella lezione', l, 'posizioneTesto', 0, 1, 0.05, descriviPosizione, agg),
        h('p.aiuto', 'Sposta il testo della lezione verso il centro dello schermo, lasciando una fascia vuota a sinistra. Conta solo quando lo schermo è abbastanza largo. Consigliato: 40%. Nella lezione puoi anche trascinare i bordi del testo e delle slide.'),
        imp().studio.colonne ? h('p', h('span.aiuto', 'Hai regolato a mano i bordi nella lezione, quindi la posizione qui sopra non conta. '),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { delete imp().studio.colonne; cambia(); ridisegna(); } }, 'Rimetti i bordi come all\'inizio')) : null,
        h('div.campo', h('label', 'Colori già pronti'), temi),
        h('details.avanzate', h('summary', `🎨 Avanzate: colori personalizzati${inScuro ? ' del modo scuro' : ''} (sconsigliato)`),
          h('p.aiuto', 'Di solito basta scegliere uno dei colori già pronti qui sopra. Se un colore che scegli si legge male, l\'app lo corregge da sola (lo schiarisce o lo scurisce quanto basta).'),
          h('div.colori', colore('Sfondo', 'sfondo'), colore('Testo', 'testo'), colore('Frase letta dalla voce', 'evidenziazione'), colore('Parole chiave', 'paroleChiave'), colore('Parole del glossario', 'termini')),
          inScuro ? h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { delete l.coloriScuri; cambia(); ridisegna(); } }, 'Rimetti i colori scuri dell\'app') : null),
        h('button.btn.btn-chiaro', { onclick: async () => { if (await conferma('Rimettere i valori di lettura predefiniti dell\'app?')) { Object.assign(l, copia(PREDEFINITE.lettura)); cambia(); ridisegna(); } } }, 'Valori predefiniti dell\'app'))];
    },
    schermo() {
      const i = imp().interfaccia;
      const zb = zoomBrowser();
      const spunta = (chiave, testo, aiuto) => h('label.riga', h('input', { type: 'checkbox', checked: i[chiave] !== false, onchange: (e) => { i[chiave] = e.target.checked; salva('profilo'); applicaScala(); ridisegna(); } }),
        h('span', testo, h('div.aiuto', aiuto)));
      return h('div.scheda', h('h2', 'Schermo e zoom'),
        h('p', '⌨️ Dentro l’app ', h('strong', 'Ctrl +'), ' e ', h('strong', 'Ctrl −'), ' (o Ctrl + rotellina) ingrandiscono ', h('strong', 'solo il testo da leggere'),
          ', non i bottoni. ', h('strong', 'Ctrl 0'), ' lo rimette come all’inizio.'),
        cursore('Grandezza di bottoni e menu (tutta l’app)', i, 'grandezza', 0.6, 1.6, 0.05, (x) => `${Math.round(x * 100)}%${Math.abs(x - 1) < 0.01 ? ' (normale)' : ''}`, () => applicaScala()),
        h('div.riga-bottoni', h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { i.grandezza = 1; salva('profilo'); applicaScala(); ridisegna(); } }, '↺ Torna al 100%')),
        spunta('compensaZoom', 'Annulla lo zoom di Chrome',
          `Se Chrome è ingrandito o rimpicciolito (Ctrl + / Ctrl − premuti su altri siti), l'app si vede comunque alla grandezza scelta qui sopra. Zoom di Chrome adesso: ${Math.round(zb * 100)}%.`),
        spunta('schermoIntero', 'Apri l’app a schermo intero',
          'Al primo clic l’app occupa tutto lo schermo, senza le barre di Chrome. Per uscire: Esc (o F11).'));
    },
    voce() {
      const v = imp().voce;
      const voci = vociItaliane();
      return h('div.scheda', h('h2', 'Voce'),
        cursore('Velocità', v, 'velocita', 0.5, 2.5, 0.05, (x) => `${num(x, 2)}×`),
        h('label.riga', h('input', { type: 'checkbox', checked: !!v.pausaVirgolaAttiva, onchange: (e) => { v.pausaVirgolaAttiva = e.target.checked; cambia(); ridisegna(); } }),
          h('span', 'Pausa dopo la virgola', h('div.aiuto', 'Se è spenta, la voce non si ferma alle virgole: si fermano solo il punto e la fine del paragrafo.'))),
        v.pausaVirgolaAttiva ? cursore('Durata della pausa dopo la virgola', v, 'pausaVirgola', 0, 1500, 10, (x) => `${x} ms`) : null,
        cursore('Pausa dopo il punto', v, 'pausaPunto', 0, 3000, 10, (x) => `${x} ms`),
        cursore('Pausa tra i paragrafi', v, 'pausaParagrafo', 0, 4000, 10, (x) => `${x} ms`),
        casella('Fermati dopo le domande del paragrafo', v, 'fermaDopoDomande', 'Dopo aver letto le domande di fine paragrafo la voce si ferma, così puoi rispondere. Premi ▶ per continuare.'),
        scelta('Quale voce usare', v, 'motore', [['auto', 'Voce registrata se c\'è, altrimenti voce del computer'], ['browser', 'Sempre la voce del computer']]),
        voci.length ? scelta('Voce del computer (riserva)', v, 'voceBrowser', [['', 'Automatica'], ...voci.map((x) => [x.name, x.name])]) : h('p.aiuto', 'Nessuna voce italiana trovata nel browser.'));
    },
    studio() {
      const s = imp().studio;
      return h('div.scheda', h('h2', 'Studio'),
        cursore('Cuscinetto minimo prima dell\'esame', s, 'cuscinettoMinimoGiorni', 7, 60, 1, (x) => `${x} giorni`),
        cursore('Giorni persi per imprevisti', s, 'imprevistiPercento', 0, 40, 5, (x) => `${x}%`),
        h('p.aiuto', 'Una parte dei giorni segnati nel calendario andrà persa (malattia, stanchezza, impegni, serate, imprevisti). Il piano ne tiene conto e distribuisce le lezioni sui giorni rimasti. Consigliato 15–20%: cambialo solo se sai bene quanti giorni perdi di solito.'),
        h('p.aiuto', 'Tempo minimo per ripassare tra la fine del corso e l\'esame. Nel dubbio, lascia 14 giorni.'),
        scelta('Dopo quanto tempo senza fare niente il conteggio si ferma', s, 'sogliaAfkMin', [[1, '1 minuto'], [2, '2 minuti'], [3, '3 minuti'], [5, '5 minuti'], [10, '10 minuti']]),
        scelta('Tempo massimo per una risposta a voce', s, 'limiteRispostaMin', [[1, '1 minuto'], [2, '2 minuti'], [3, '3 minuti'], [5, '5 minuti'], [8, '8 minuti'], [10, '10 minuti']]),
        casella('Slide (PDF) accanto alla lezione', s, 'pdfSincronizzato'),
        casella('Mappa concettuale accanto alla lezione', s, 'mappaSincronizzata'),
        casella('Clic su una frase = la voce legge da lì', s, 'clicFraseLegge'),
        casella('La pagina segue la voce mentre legge', s, 'seguiLettura'),
        h('h3', 'Ripasso'),
        cursore('Massimo di schede di ripasso al giorno', s, 'maxSchedeRipasso', 5, 80, 1, (x) => `${x} schede`),
        h('div.campo', h('label', 'Come si decide quando ripassare'), h('select', { onchange: (e) => { s.algoritmoRipasso = e.target.value; cambia(); ridisegna(); } },
          [['fsrs', '🧠 Adattivo (FSRS) – consigliato'], ['fissi', '📅 Intervalli fissi: 1, 3, 7, 15, 30, 60 giorni']]
            .map(([v, t]) => h('option', { value: v, selected: (s.algoritmoRipasso || 'fsrs') === v }, t))),
          h('p.aiuto', 'Adattivo: ogni domanda ha il suo ritmo. Quelle che sai bene tornano sempre più di rado, quelle difficili più spesso. Così le schede di ogni giorno sono meno, a parità di ricordo.')),
        (s.algoritmoRipasso || 'fsrs') === 'fsrs' ? cursore('Quanto vuoi ricordare (ritenzione)', s, 'ritenzione', 0.8, 0.95, 0.01,
          (x) => `${Math.round(x * 100)}% – ${x >= 0.93 ? 'più ripassi ogni giorno' : x <= 0.85 ? 'meno ripassi, si dimentica un po\' di più' : 'equilibrato (consigliato 90%)'}`) : null,
        cursore('Tempo riservato al ripasso ogni giorno (per il piano)', s, 'minutiRipassoGiorno', 0, 90, 5, (x) => `${x} minuti`));
    },
    palestra() {
      const g = imp().palestra = imp().palestra || { ...PREDEFINITE.palestra };
      return h('div.scheda', h('h2', '🏋️ Palestra delle parole'),
        h('p.aiuto', 'Il tempo passato nella palestra è contato a parte: non entra nelle ore di studio dei corsi.'),
        cursore('Minuti al giorno', g, 'minutiGiorno', 5, 60, 5, (x) => `${x} min`),
        cursore('Esercizi per scheda', g, 'eserciziScheda', 6, 24, 1, (x) => `${x} esercizi`),
        cursore('Parole nuove per scheda (al massimo)', g, 'nuovePerScheda', 1, 6, 1, (x) => `${x}`),
        casella('Leggi ad alta voce le parole', g, 'voce', 'Usa la voce del computer. Serve anche per l’esercizio di ascolto.'),
        casella('Suoni per risposta giusta e sbagliata', g, 'suoni'),
        h('a.btn.btn-chiaro', { href: '#/palestra', style: { marginTop: '10px' } }, 'Vai alla palestra →'));
    },
    pomodoro() {
      const p = imp().pomodoro;
      const flow = p.modalita === 'flowtime';
      return h('div.scheda', h('h2', 'Timer pomodoro'),
        casella('Usa il timer pomodoro', p, 'attivo'),
        h('div.campo', h('label', 'Tipo di timer'), h('select', { onchange: (e) => { p.modalita = e.target.value; cambia(); ridisegna(); } },
          [['classico', '🍅 Classico: blocchi fissi di studio e pausa'], ['flowtime', '🌊 Flowtime: studi finché sei concentrata/o, la pausa è proporzionale']]
            .map(([v, t]) => h('option', { value: v, selected: (p.modalita || 'classico') === v }, t)))),
        casella('Avvialo da solo quando apro una lezione', p, 'avviaInLezione'),
        casella('Suono a inizio e fine pausa', p, 'suono'),
        ...(flow ? [
          h('p.aiuto', 'Flowtime: il timer conta in avanti il tempo di studio. Quando senti che la concentrazione cala, clicca il timer in alto e fai la pausa: dura una parte del tempo studiato.'),
          cursore('Pausa = tempo studiato diviso…', p, 'flowFrazione', 3, 8, 1, (x) => `${x} (50 min di studio → ${Math.round(50 / x)} min di pausa)`),
          cursore('Pausa minima', p, 'flowPausaMin', 1, 10, 1, (x) => `${x} min`),
          cursore('Pausa massima', p, 'flowPausaMax', 10, 60, 5, (x) => `${x} min`),
          cursore('Promemoria se studi di fila per più di', p, 'flowPromemoria', 30, 180, 15, (x) => `${x} min`),
        ] : [
          cursore('Minuti di studio', p, 'studio', 5, 120, 5, (x) => `${x} min`),
          cursore('Pausa breve', p, 'pausaBreve', 1, 30, 1, (x) => `${x} min`),
          cursore('Pausa lunga', p, 'pausaLunga', 5, 60, 5, (x) => `${x} min`),
          cursore('Cicli prima della pausa lunga', p, 'cicliPrimaDellaLunga', 1, 8, 1, (x) => `${x}`),
        ]),
        h('p.aiuto', 'Il tempo di studio del pomodoro avanza solo quando stai studiando davvero; le pause non contano come studio.'));
    },
    preset() {
      const righe = stato.preset.map((p) => h('tr',
        h('td', h('strong', p.nome), p.id === stato.profilo.presetPredefinito ? h('span.badge.verde', { style: { marginLeft: '8px' } }, 'predefinito') : null,
          p.id === stato.profilo.presetAttivo ? h('span.badge.blu', { style: { marginLeft: '6px' } }, 'in uso') : null,
          h('div.aiuto', new Date(p.creato).toLocaleString('it-IT'))),
        h('td', h('div.riga-bottoni',
          h('button.btn.btn-piccolo', { onclick: () => { stato.profilo.impostazioni = { ...completa(copia(p.valori)), interfaccia: imp().interfaccia }; stato.profilo.presetAttivo = p.id; cambia(); ridisegna(); avviso(`Applicato "${p.nome}"`); } }, 'Applica'),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { stato.profilo.presetPredefinito = p.id; salva('profilo'); ridisegna(); } }, 'Rendi predefinito'),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { const n = prompt('Nuovo nome', p.nome); if (n) { p.nome = n; salva('preset'); ridisegna(); } } }, 'Rinomina'),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => esporta(p) }, 'Esporta'),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: async () => {
            if (await conferma(`Eliminare il preset "${p.nome}"?`, { si: 'Elimina', pericolo: true })) {
              stato.preset = stato.preset.filter((x) => x !== p);
              if (stato.profilo.presetPredefinito === p.id) stato.profilo.presetPredefinito = stato.preset[0]?.id || null;
              if (stato.profilo.presetAttivo === p.id) stato.profilo.presetAttivo = null;
              salva('preset'); salva('profilo'); ridisegna();
            }
          } }, '🗑')))));
      const fileInp = h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onchange: async (e) => {
        try {
          const dati = JSON.parse(await e.target.files[0].text());
          const lista = Array.isArray(dati) ? dati : [dati];
          for (const p of lista) { if (p.valori) stato.preset.push({ ...p, id: nuovoId(), nome: p.nome + ' (importato)' }); }
          salva('preset'); ridisegna(); avviso('Preset importato ✓');
        } catch (err) { avviso('File non valido'); }
      } });
      const pred = stato.preset.find((p) => p.id === stato.profilo.presetPredefinito);
      return h('div.scheda', h('h2', 'Preset'),
        h('p.aiuto', 'Un preset è un insieme di impostazioni salvato (aspetto del testo, voce, studio, pomodoro). Quello "predefinito" è quello a cui puoi sempre tornare.'),
        h('div.riga-bottoni', { style: { margin: '10px 0' } },
          pred ? h('button.btn', { onclick: () => { stato.profilo.impostazioni = { ...completa(copia(pred.valori)), interfaccia: imp().interfaccia }; stato.profilo.presetAttivo = pred.id; cambia(); ridisegna(); avviso('Tornata al predefinito'); } }, `↩ Torna al predefinito ("${pred.nome}")`) : null,
          h('button.btn.btn-chiaro', { onclick: salvaComePreset }, '💾 Salva le impostazioni attuali come nuovo preset'),
          h('button.btn.btn-chiaro', { onclick: () => esporta(stato.preset) }, '⬇ Esporta tutti'),
          h('button.btn.btn-chiaro', { onclick: () => fileInp.click() }, '⬆ Importa'), fileInp),
        stato.preset.length ? h('table.tabella', h('tbody', righe)) : h('p.vuoto', 'Nessun preset salvato.'));
    },
    corsi() {
      const box = h('div', h('p', 'Caricamento…'));
      api.corsi().then((corsi) => {
        box.innerHTML = '';
        if (!corsi.length) { box.append(h('p.vuoto', 'Nessun corso trovato nella cartella "corsi".')); return; }
        box.append(h('table.tabella', h('tbody', corsi.map((c) => {
          const pc = stato.progresso.corsi[c.id];
          const info = pc?.piano ? `Esame: ${dataLunga(pc.piano.dataEsame)}` : pc?.pianoSaltato ? 'Pianificazione saltata' : 'Non ancora pianificato';
          return h('tr', h('td', h('strong', c.titolo), h('div.aiuto', info)),
            h('td', h('button.btn.btn-piccolo', { onclick: async () => {
              if (pc?.piano && !(await conferma(`Rifare la pianificazione di "${c.titolo}"? Il piano attuale verrà sostituito (le lezioni completate restano).`))) return;
              location.hash = `#/corso/${enc(c.id)}/piano?rifai=1`;
            } }, '🔄 Reimposta e rifai')));
        }))));
      });
      return h('div.scheda', h('h2', 'Gestisci le inizializzazioni dei corsi'), h('p.aiuto', 'Scegli il corso di cui vuoi reimpostare i dati di pianificazione (data esame, giorni di studio, lezioni al giorno).'), box);
    },
    trascrizione() {
      const info = h('div', 'Caricamento…');
      const agg = async () => {
        const s = await api.sistema();
        info.innerHTML = '';
        const w = s.whisper;
        info.append(h('p', 'Stato: ', h('strong', w.stato), w.dettagli ? h('div.aiuto', w.dettagli) : null),
          h('div.riga-bottoni', h('button.btn.btn-chiaro', { onclick: async () => { await api.post('/api/stt/carica'); setTimeout(agg, 1500); } }, 'Prepara / ricarica il modello'),
            h('button.btn.btn-chiaro', { onclick: agg }, 'Aggiorna stato')),
          h('div.campo', h('label', 'Modello con scheda video'), h('select', { onchange: async (e) => { await api.put('/api/config', { whisper_modello: e.target.value }); avviso('Salvato: verrà usato al prossimo avvio dell\'app'); } },
            [['large-v3-turbo', 'large-v3-turbo (consigliato, ~1,5 GB)'], ['medium', 'medium'], ['small', 'small (più leggero)'], ['base', 'base (molto leggero)']]
              .map(([v, t]) => h('option', { value: v, selected: s.config.whisper_modello === v }, t)))),
          h('div.campo', h('label', 'Dove eseguirlo'), h('select', { onchange: async (e) => { await api.put('/api/config', { whisper_dispositivo: e.target.value }); avviso('Salvato: verrà usato al prossimo avvio dell\'app'); } },
            [['auto', 'Automatico'], ['cuda', 'Scheda video (GPU)'], ['cpu', 'Processore (CPU)']].map(([v, t]) => h('option', { value: v, selected: s.config.whisper_dispositivo === v }, t)))));
      };
      agg();
      return h('div.scheda', h('h2', 'Trascrizione della voce (Whisper)'), h('p.aiuto', 'Tutto avviene su questo computer: l\'audio non viene mandato su internet. La prima volta il modello viene scaricato (serve internet).'), info);
    },
    aggiornamenti() {
      const box = h('div', 'Controllo…');
      const disegna = (r) => {
        box.innerHTML = '';
        const campoRepo = h('input', { type: 'text', value: r.repo || '', placeholder: 'utente/nome-repository', style: { width: '320px' } });
        box.append(
          h('p', { style: { fontSize: '19px' } }, `Versione dell'app installata: `, h('strong', r.versione)),
          r.configurato ? h('p', r.nuova ? h('strong', `🎉 ${r.messaggio}`) : r.messaggio) : h('p.aiuto', 'Gli aggiornamenti non sono ancora collegati a GitHub.'),
          r.nuova && r.note ? h('div.scheda', h('strong', `Novità della versione ${r.ultima}${r.data ? ` (${r.data})` : ''}`), h('div', { style: { whiteSpace: 'pre-wrap', marginTop: '6px' } }, r.note)) : null,
          h('div.riga-bottoni',
            r.nuova ? h('button.btn.btn-grande', { onclick: async (e) => {
              if (!await conferma(`Installare la versione ${r.ultima}? Prima faccio un backup dei tuoi dati e della versione attuale. I tuoi dati, i corsi e i modelli non vengono toccati.`, { si: 'Aggiorna' })) return;
              e.currentTarget.disabled = true; e.currentTarget.textContent = '⏳ Aggiorno…';
              try { const x = await api.post('/api/aggiornamenti/installa', {}); await conferma(x.messaggio, { si: 'Ho capito', no: null }); } catch (err) { avviso(err.message); }
              api.get('/api/aggiornamenti').then(disegna);
            } }, `⬇️ Aggiorna alla versione ${r.ultima}`) : null,
            h('button.btn.btn-chiaro', { onclick: async () => { box.textContent = 'Controllo…'; disegna(await api.get('/api/aggiornamenti?forza=1')); } }, '🔍 Controlla adesso')),
          h('details.avanzate', h('summary', '⚙️ Collegamento a GitHub (per chi sviluppa l\'app)'),
            h('p.aiuto', 'Il repository GitHub da cui arrivano gli aggiornamenti, nella forma utente/nome-repository. Chi riceve l\'app lo trova già scritto.'),
            h('div.riga-bottoni', campoRepo, h('button.btn.btn-chiaro', { onclick: async () => {
              try { disegna(await api.put('/api/aggiornamenti/repo', { repo: campoRepo.value })); avviso('Salvato'); } catch (err) { avviso(err.message); }
            } }, 'Salva'))));
      };
      api.get('/api/aggiornamenti').then(disegna).catch((e) => { box.textContent = e.message; });
      return h('div.scheda', h('h2', '🔄 Aggiornamenti'),
        h('p.aiuto', 'Quando esce una versione nuova dell’app, la installi da qui con un clic. Prima dell\'aggiornamento viene fatto un backup; i tuoi dati non si toccano.'), box);
    },
    componenti() {
      return h('div.scheda', h('h2', '📦 Componenti da scaricare'),
        h('p.aiuto', 'Modelli e librerie che l\'app usa. Stanno nella cartella "modelli" dell\'app: copiando la cartella su un altro computer vengono copiati anche loro.'),
        bloccoRequisiti(),
        h('button.btn.btn-chiaro.btn-piccolo', { style: { marginTop: '10px' }, onclick: () => api.post('/api/sistema/apri-cartella', { cosa: 'modelli' }).catch((e) => avviso(e.message)) }, '📂 Apri la cartella dei modelli'));
    },
    backup() {
      const box = h('div', 'Caricamento…');
      const agg = async () => {
        const b = await api.get('/api/backup');
        const s = await api.sistema();
        box.innerHTML = '';
        const inp = h('input', { type: 'text', value: b.cartella, style: { flex: '1', minWidth: '260px' } });
        const salvaCartella = async (v) => { try { await api.put('/api/config', { cartella_backup: v }); avviso('Cartella salvata ✓'); agg(); } catch (e) { avviso(e.message); } };
        const scegli = async () => {
          avviso('Si apre la finestra di Windows per scegliere la cartella (guarda anche dietro al browser).');
          try { const r = await api.post('/api/sistema/scegli-cartella', { iniziale: inp.value, titolo: 'Dove salvo i backup?' }); if (r.cartella) { inp.value = r.cartella; salvaCartella(r.cartella); } }
          catch (e) { avviso(e.message); }
        };
        const rinomina = async (x) => {
          const nuovo = prompt('Nuovo nome del backup (la data resta davanti):', x.etichetta);
          if (!nuovo || !nuovo.trim() || nuovo.trim() === x.etichetta) return;
          try { await api.post('/api/backup/rinomina', { tipo: x.tipo, nome: x.nome, etichetta: nuovo.trim() }); avviso('Nome cambiato ✓'); agg(); } catch (e) { avviso(e.message); }
        };
        const tabella = (tipo) => {
          const el = b.backup.filter((x) => x.tipo === tipo);
          return el.length ? h('table.tabella', h('tbody', el.map((x) => h('tr',
            h('td', h('strong', x.etichetta), h('div.aiuto', new Date(x.data).toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' }))),
            h('td', `${Math.ceil(x.dimensione / 1024)} KB`),
            h('td', { style: { whiteSpace: 'nowrap' } },
              h('button.btn.btn-chiaro.btn-piccolo', { title: 'Cambia il nome', onclick: () => rinomina(x) }, '✏️'), ' ',
              h('button.btn.btn-chiaro.btn-piccolo', { onclick: async () => {
                if (await conferma(`Ripristinare il backup "${x.etichetta}"? I dati attuali (progressi, risposte, preset) verranno sostituiti. Prima viene fatto comunque un backup della situazione attuale.`, { si: 'Ripristina', pericolo: true })) {
                  await api.post('/api/backup/ripristina', { tipo: x.tipo, nome: x.nome }); avviso('Ripristinato. Ricarico…'); setTimeout(() => location.reload(), 1200);
                }
              } }, 'Ripristina')))))) : h('p.aiuto', 'Nessuno.');
        };
        box.append(
          h('div.campo', h('label', 'Cartella dei backup'),
            h('div.riga-bottoni', inp,
              h('button.btn.btn-piccolo', { onclick: scegli, title: 'Apre Esplora risorse per scegliere la cartella' }, '📂 Scegli…'),
              h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => salvaCartella(inp.value) }, 'Salva'),
              h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => api.post('/api/sistema/apri-cartella', { cosa: 'backup' }).catch((e) => avviso(e.message)) }, 'Apri cartella')),
            h('p.aiuto', 'Dentro ci sono due cartelle: "manuali" (i backup fatti da te, non vengono mai cancellati da soli) e "automatici" (uno al giorno; si tengono gli ultimi 30).'),
            h('p.aiuto', '💡 Consiglio: scegli una cartella su un altro disco o su una chiavetta (per esempio D:\\Backup Studio). Così, se qualcosa si rompe o cancelli per errore, non perdi niente.')),
          h('label.riga', h('input', { type: 'checkbox', checked: s.config.backup_automatico, onchange: (e) => api.put('/api/config', { backup_automatico: e.target.checked }) }), 'Backup automatico ogni giorno (al primo avvio)'),
          h('label.riga', h('input', { type: 'checkbox', checked: s.config.backup_registrazioni, onchange: (e) => api.put('/api/config', { backup_registrazioni: e.target.checked }) }), 'Includi le registrazioni della voce (occupano più spazio)'),
          h('button.btn', { onclick: async () => {
            const nome = prompt('Vuoi dare un nome a questo backup? (puoi lasciarlo vuoto)', '');
            if (nome === null) return;
            await api.post('/api/backup', { etichetta: nome.trim() }); avviso('Backup creato ✓'); agg();
          } }, '🗄️ Fai un backup adesso'),
          h('h3', '✋ Backup fatti a mano'), tabella('manuali'),
          h('h3', '🤖 Backup automatici'), tabella('automatici'));
      };
      agg();
      return h('div.scheda', h('h2', 'Backup'), h('p.aiuto', 'Il backup salva: profilo, preset, risposte, progressi, tempo di studio, ripasso, vocabolario.'), box);
    },
    dispositivi() {
      const box = h('div', 'Caricamento…');
      const copiabile = (url) => h('button.link-copia', { title: 'Clicca per copiare', onclick: async (e) => {
        const b = e.currentTarget;
        try { await navigator.clipboard.writeText(url); } catch {
          const t = h('textarea', url); document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
        }
        b.classList.add('copiato'); b.dataset.msg = 'Copiato ✓'; setTimeout(() => b.classList.remove('copiato'), 1600);
      } }, h('strong', url), h('span.icona-copia', '📋'));
      api.sistema().then((s) => {
        box.innerHTML = '';
        // l'indirizzo consigliato è quello della scheda di rete che il computer usa davvero (cambia da solo su ogni computer)
        const ips = [...s.ips].sort((a, b) => (b === s.ip_consigliato) - (a === s.ip_consigliato));
        box.append(h('p', 'Con l\'app aperta su questo computer, puoi usarla anche da tablet, telefono o un altro computer collegati alla stessa rete Wi-Fi. Clicca un indirizzo per copiarlo.'),
          ips.length ? h('table.tabella', h('tbody', ips.map((ip) => h(`tr${ip === s.ip_consigliato ? '.consigliato' : ''}`,
            h('td', ip === s.ip_consigliato ? h('span.badge.verde', '⭐ consigliato') : h('span.aiuto', 'altra rete')),
            h('td', s.https_attivo ? h('div', '🎤 Con microfono (consigliato): ', copiabile(`https://${ip}:${s.porta_https}`)) : null,
              h('div', s.https_attivo ? 'Senza microfono: ' : 'Indirizzo: ', copiabile(`http://${ip}:${s.porta}`))))))) : h('p', 'Non trovo l\'indirizzo di rete di questo computer.'),
          ips.length > 1 ? h('p.aiuto', 'Gli altri indirizzi di solito sono reti virtuali (VPN, macchine virtuali): usali solo se quello consigliato non funziona.') : null,
          h('ol', h('li', 'Scrivi (o incolla) l\'indirizzo nella barra di Chrome dell\'altro dispositivo.'),
            h('li', 'Con l\'indirizzo https la prima volta compare un avviso di sicurezza: premi "Avanzate" e poi "Procedi". È normale: il certificato è creato da questo computer.'),
            h('li', 'La prima volta Windows può chiedere il permesso del firewall: scegli "Reti private".'),
            h('li', 'Progressi e risposte sono gli stessi su tutti i dispositivi (sono salvati su questo computer).')));
      });
      return h('div.scheda', h('h2', 'Usa l\'app da altri dispositivi'), box);
    },
    inizializzazione() {
      return h('div.scheda', h('h2', 'Rifai l\'inizializzazione'),
        h('p', 'Ripeti la procedura iniziale (nome, ore, test di lettura, voce, pomodoro…). Alla fine verrà creato un nuovo preset. Puoi annullare in qualsiasi momento e tornare alle impostazioni di prima.'),
        h('a.btn.btn-grande', { href: '#/inizializzazione' }, '🔄 Rifai l\'inizializzazione'));
    },
  };

  function esporta(dati) {
    const blob = new Blob([JSON.stringify(dati, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: Array.isArray(dati) ? 'preset.json' : `preset-${dati.nome.replace(/[^\w-]+/g, '_')}.json` });
    document.body.append(a); a.click(); a.remove();
  }

  ridisegna();
}
