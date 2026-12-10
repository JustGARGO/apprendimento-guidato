// B40–B42: test del livello delle lezioni, stili delle lezioni (preset) e prompt per creare i corsi.
import { h, avviso, conferma, modale, esc, dataLunga, oggiISO } from '../util.js';
import { stato, salva, nuovoId } from '../stato.js';
import { api } from '../api.js';
import { creaRisposta } from '../risposta.js';
import { mostraPrompt } from '../prompt.js';
import { DOMANDE_SCRITTO, DOMANDE_PARLATO, CONFRONTI, LIVELLI_LESSICO } from '../livello-testi.js';

const S = () => stato.stili;
const conta = (t) => ((t || '').trim().match(/\S+/g) || []).length;
const pesca = (arr, evita) => { const ok = arr.filter((x) => x !== evita); return ok[Math.floor(Math.random() * ok.length)]; };
const mescola = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
/** Mini-markdown per i testi dei confronti: **grassetto**, righe a punti, a capo. */
const mini = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/^- (.*)$/gm, '• $1').replace(/\n/g, '<br>');

export const NOMI = {
  schema: { discorsiva: 'discorsiva', mista: 'mista (discorso con parole chiave e piccoli elenchi)', schematica: 'prima lo schema, poi la spiegazione punto per punto', punti: 'quasi tutta a punti' },
  approfondimento: { essenziale: 'solo l\'essenziale', medio: 'un approfondimento quando serve', ampio: 'approfondimenti e collegamenti con altri argomenti' },
  termini: { parentesi: 'spiegati subito tra parentesi', frase: 'spiegati nella frase subito dopo', 'prima-spiega': 'prima la spiegazione con parole semplici, poi il nome tecnico' },
  tono: { formale: 'da manuale (impersonale)', amichevole: 'gentile, con il "tu"', colloquiale: 'colloquiale, come parlerebbe un amico' },
  tipoEsempi: { quotidiani: 'della vita di tutti i giorni', misti: 'uno della vita di tutti i giorni e uno "da manuale"' },
};
const PREDEFINITO = { frasiParole: 15, lessico: 'B1.3', schema: 'mista', esempi: 1, tipoEsempi: 'quotidiani', approfondimento: 'medio', termini: 'parentesi', tono: 'amichevole', paroleSpiegazione: 250, note: '' };

/** Stile ricavato dalle scelte di un test. */
export function stileDaTest(t) {
  const sc = t?.scelte || {};
  const val = (id) => { const c = CONFRONTI.find((x) => x.id === id); return sc[id] != null ? c.varianti[sc[id]].valore : undefined; };
  const es = val('esempi');
  return {
    ...PREDEFINITO, id: nuovoId(), nome: `Stile del ${dataLunga(oggiISO())}`, creato: new Date().toISOString(), testId: t?.id || null,
    ...(val('frasi') != null ? { frasiParole: val('frasi') } : {}),
    ...(val('lessico') ? { lessico: val('lessico') } : {}),
    ...(val('schema') ? { schema: val('schema') } : {}),
    ...(es ? { esempi: es.esempi, tipoEsempi: es.tipo } : {}),
    ...(val('approfondimento') ? { approfondimento: val('approfondimento') } : {}),
    ...(val('termini') ? { termini: val('termini') } : {}),
    ...(val('tono') ? { tono: val('tono') } : {}),
  };
}

// ---------------------------------------------------------------- prompt dello stile
/** Il prompt (Markdown) che spiega a un LLM come scrivere le lezioni con questo stile. Mai il nome di chi studia. */
export function promptStile(st) {
  const t = S().test.find((x) => x.id === st.testId);
  const liv = LIVELLI_LESSICO.find((l) => l[0] === st.lessico) || LIVELLI_LESSICO[2];
  const max = Math.round(st.frasiParole * 1.6);
  const campioni = [];
  if (t?.scritto?.testo && conta(t.scritto.testo) > 20) campioni.push(`### Testo scritto da chi studia (${conta(t.scritto.testo)} parole)\nDomanda: ${t.scritto.domanda}\n"""\n${t.scritto.testo.trim()}\n"""`);
  if (t?.parlato?.testo && conta(t.parlato.testo) > 20) campioni.push(`### Testo detto a voce da chi studia (trascritto, ${conta(t.parlato.testo)} parole)\nDomanda: ${t.parlato.domanda}\n"""\n${t.parlato.testo.trim()}\n"""`);
  const scelte = t ? CONFRONTI.filter((c) => t.scelte?.[c.id] != null).map((c) => {
    const v = c.varianti[t.scelte[c.id]];
    return `### ${c.titolo}: scelta "${v.nome}"\n"""\n${v.testo}\n"""`;
  }) : [];
  const esempiTesto = st.esempi === 0 ? 'Gli esempi non sono indispensabili: mettili solo quando un concetto è astratto e senza esempio non si capisce.'
    : `Metti ${st.esempi === 1 ? 'un esempio' : `${st.esempi} esempi`} per ogni concetto importante, ${NOMI.tipoEsempi[st.tipoEsempi] || NOMI.tipoEsempi.quotidiani}. Gli esempi devono essere concreti, brevi e mai infantili.`;
  return `# Stile delle lezioni: «${st.nome}»

> File generato dall'app Apprendimento Guidato il ${dataLunga(oggiISO())} (sezione "Stili delle lezioni"). Si rigenera da lì: non modificarlo a mano.
> Queste regole **personalizzano** la sezione "Regole di scrittura" di \`PROMPT_GENERAZIONE_CORSO.md\`: dove sono diverse, valgono queste. Il formato dei file (\`template/FORMATO_LEZIONE.md\`) resta obbligatorio.

## Per chi sono scritte le lezioni
Una persona che studia all'università e che ha fatto il "Test del livello delle lezioni" dell'app${t ? ` (il ${dataLunga(t.data)})` : ''}. Le regole qui sotto vengono dalle sue scelte: rispettale anche quando ti sembrano troppo semplici, perché sono quelle con cui capisce e ricorda meglio.
${campioni.length ? `
Qui sotto ci sono dei testi scritti e detti a voce da questa persona. Usali per capire **quali parole usa con sicurezza** (lessico attivo), quanto sono lunghe le sue frasi e come collega le idee. Il lessico delle lezioni può stare al massimo **un gradino sopra** il suo lessico attivo. Non citare mai questi testi nelle lezioni.

${campioni.join('\n\n')}
` : ''}
## Regole di scrittura
1. **Frasi**: in media **${st.frasiParole} parole**, al massimo circa ${max}. Una idea per frase${st.frasiParole <= 12 ? '; meglio due frasi corte che una con "che… che…"' : ''}.
2. **Parole – livello ${liv[0]} (${liv[1]})**: ${liv[2]}. Scala usata: 9 gradini, da B1.1 a C1.3. Ogni parola non tecnica sopra questo livello va sostituita con una più semplice o spiegata subito. Controlla anche \`template/PROFILO_LINGUISTICO.md\` (se esiste) e le parole in \`dati/vocabolario.json\` (parole che ha dovuto cercare mentre studiava: evitale o spiegale).
3. **Termini tecnici**: non si eliminano mai, servono all'esame. Si scrivono come \`[[termine|spiegazione]]\` e si spiegano la prima volta: **${NOMI.termini[st.termini]}**. Poi si usano sempre uguali (niente sinonimi) e finiscono nel glossario.
4. **Come presentare le informazioni**: ${NOMI.schema[st.schema]}. ${st.schema === 'punti' ? 'Anche a punti, ogni punto deve essere una frase completa e chiara: nessuna informazione va persa rispetto a una spiegazione discorsiva.' : st.schema === 'schematica' ? 'Apri la spiegazione con uno schema breve (elenco numerato o frecce), poi spiega ogni punto in un paragrafetto.' : st.schema === 'discorsiva' ? 'Usa elenchi solo quando ci sono più di tre elementi da tenere a mente.' : 'Discorso scorrevole, con le parole chiave in grassetto e piccoli elenchi quando ci sono passaggi o elementi da ricordare.'}
5. **Esempi**: ${esempiTesto}
6. **Approfondimenti**: ${NOMI.approfondimento[st.approfondimento]}. ${st.approfondimento === 'essenziale' ? 'Niente digressioni: tutto quello che non serve per capire o per l\'esame resta fuori.' : st.approfondimento === 'ampio' ? 'Quando aiuta a capire, aggiungi un breve "Approfondimento" o un "Collegamento" con altri argomenti del corso, segnalato come tale, senza perdere il filo.' : 'Al massimo un breve approfondimento per paragrafo, solo se aiuta davvero a capire o se il docente lo sottolinea.'}
7. **Tono**: ${NOMI.tono[st.tono]}. Sempre da adulti, gentile, mai infantile.
8. **Lunghezza**: la parte \`### Spiegazione\` di ogni paragrafo è di circa **${st.paroleSpiegazione} parole** (tra ${Math.round(st.paroleSpiegazione * 0.6)} e ${Math.round(st.paroleSpiegazione * 1.5)}): la chiarezza viene prima del numero di parole.
9. **Sempre valide**: 3–8 parole chiave in **grassetto** per paragrafo; apici delle slide \`^[n]\`; sotto ogni titolo \`##\` il commento \`<!-- fonti: trascrizione mm:ss-mm:ss; slide a-b -->\`; le \`### Domande\` di ogni paragrafo devono toccare **tutti** i concetti del paragrafo; testo sempre corretto (semplice non vuol dire impreciso); testi neutri rispetto al genere di chi legge; mai nomi o dati personali di chi studia.
${st.note?.trim() ? `10. **Note in più**: ${st.note.trim()}\n` : ''}${scelte.length ? `
## Esempi dello stile giusto
Nel test, tra versioni diverse dello stesso contenuto, queste sono quelle scelte. Imita il modo di scrivere (lunghezza delle frasi, parole, struttura, tono), non gli argomenti.

${scelte.join('\n\n')}
` : ''}`;
}

/** Salva il prompt dello stile in stili/<id>.md e restituisce il percorso. */
export async function salvaPromptStile(st) {
  const r = await fetch(`/api/stili/${st.id}/prompt`, { method: 'PUT', headers: { 'Content-Type': 'text/markdown; charset=utf-8' }, body: promptStile(st) });
  if (!r.ok) throw new Error(`Errore ${r.status}`);
  return r.json();
}

// ---------------------------------------------------------------- prompt di avvio di un corso (B42)
export function promptAvvio(corso, st, perc, fileStile, materiali) {
  const lez = (materiali?.lezioni || []).map((l) => `  - lezione ${l.numero}: ${l.quanti} file (${l.file.slice(0, 6).join(', ')}${l.quanti > 6 ? ', …' : ''})`).join('\n');
  return `# Prompt di avvio – creare le lezioni del corso «${corso.titolo}»

Stai lavorando sul computer di chi studia, dentro l'app **Apprendimento Guidato** (cartella dell'app: \`${perc.app}\`).
Apprendimento Guidato è un'app locale per studiare: mostra le lezioni (file Markdown in un formato preciso) con voce che legge, domande dopo ogni paragrafo, ripasso quotidiano, slide e mappe sincronizzate.
Il tuo compito è trasformare i **materiali grezzi** di questo corso in lezioni nel formato dell'app, scritte con lo **stile** scelto per chi studia.

## Dove trovi tutto
- **Procedura completa, in step** (seguila): \`${perc.generale}\` – la sua sezione "Dati del corso" è sostituita da quella qui sotto, e le sue "Regole di scrittura" sono personalizzate dal file dello stile.
- **Stile delle lezioni** «${st.nome}»: \`${fileStile}\`
- **Formato obbligatorio** dei file: \`${perc.formato}\` – lezione di esempio: \`${perc.esempio}\`
- Profilo linguistico (se esiste): \`${perc.profilo_linguistico}\` – parole che ha cercato studiando: \`${perc.vocabolario}\`
- **Cartella del corso** (dove scrivere le lezioni): \`${perc.corso}\`
- **Materiali grezzi**: \`${perc.materiali}\` – una sottocartella per lezione (\`lezione-01\`, \`lezione-02\`, …):
${lez || '  - (nessun materiale caricato finora: chiedi dove sono)'}

## Dati del corso
- Nome: ${corso.titolo}
- Università / corso di laurea: ${corso.meta?.universita || 'da chiedere'} / ${corso.meta?.corso_di_laurea || 'da chiedere'}
- Lezioni previste: ${corso.meta?.lezioni_previste || (materiali?.lezioni || []).length || 'da contare dai materiali'}
- Tipo di esame: ${corso.meta?.esame || 'da chiedere (se non lo sai, ipotizza uno scritto con domande aperte)'}

## Come procedere
1. Leggi la procedura, il file dello stile e il formato. Poi controlla i materiali (STEP 0 della procedura, usando la cartella dei materiali grezzi indicata sopra).
2. Prima di scrivere la prima lezione fai un **breve riepilogo**: lezioni trovate, file mancanti o strani, domande che hai.
3. Scrivi le lezioni una alla volta in \`${perc.corso}\` (\`lezione-01.md\`, \`lezione-02.md\`, …), seguendo gli step della procedura (scrittura, verifica, metadati). Sotto ogni titolo di paragrafo metti il commento con le fonti \`<!-- fonti: trascrizione mm:ss-mm:ss; slide a-b -->\`: inizio e fine dell'argomento nella videolezione (prima crea la trascrizione con i tempi: \`strumenti/trascrivi_con_tempi.py <audio> <uscita.txt>\`) e prima e ultima slide. I minuti restano nascosti a chi studia; le slide si vedono.
4. Audio (se sul computer è installato Chatterbox): \`${perc.genera_audio}\`.
5. Tieni aggiornato \`_LAVORO.md\` nella cartella del corso, così il lavoro si può riprendere se si interrompe. Alla fine metti \`"in_preparazione": false\` in \`corso.json\`.
`;
}

/** Sceglie lo stile, crea il prompt di avvio, lo salva nella cartella del corso e lo mostra. */
export async function apriPromptAvvio(corso) {
  if (!S().stili.length) {
    const m = modale(h('div', h('h2', '🎨 Prima serve uno stile delle lezioni'),
      h('p', 'Il prompt spiega all\'intelligenza artificiale come scrivere le lezioni: per farlo serve uno stile. Lo crei con il "Test del livello delle lezioni" (circa 15 minuti) o a mano.'),
      h('div.riga-bottoni', h('a.btn', { href: '#/stili/test', onclick: () => m.chiudi?.() }, '🧪 Fai il test'), h('a.btn.btn-chiaro', { href: '#/stili', onclick: () => m.chiudi?.() }, 'Vai agli stili'))));
    return;
  }
  const sel = h('select', S().stili.map((st) => h('option', { value: st.id, selected: st.id === (corso.meta?.stile || S().predefinito) }, st.nome)));
  const m = modale(h('div', h('h2', '🤖 Prompt per creare le lezioni'),
    h('p', 'Con quale stile vanno scritte le lezioni di questo corso?'), sel,
    h('div.riga-bottoni', { style: { marginTop: '14px' } }, h('button.btn', { onclick: async () => {
      try {
        const st = S().stili.find((x) => x.id === sel.value);
        const [perc, mat, salv] = await Promise.all([api.get(`/api/percorsi?corso=${encodeURIComponent(corso.id)}`),
          api.get(`/api/corsi/${encodeURIComponent(corso.id)}/materiali`).catch(() => null), salvaPromptStile(st)]);
        const testo = promptAvvio(corso, st, perc, salv.percorso, mat);
        await fetch(`/api/corsi/${encodeURIComponent(corso.id)}/prompt-avvio`, { method: 'PUT', body: testo });
        m.chiudi();
        mostraPrompt('🤖 Prompt per creare le lezioni', testo,
          `Copia questo testo e incollalo nella chat di un'intelligenza artificiale che lavora sul tuo computer (per esempio Claude Code aperto nella cartella dell'app): leggerà da sola materiali, stile e formato. Il prompt è salvato anche in "${perc.corso}\\PROMPT_AVVIO.md".`);
      } catch (e) { avviso(`Non riesco a creare il prompt: ${e.message}`); }
    } }, 'Crea il prompt'))));
}

// ---------------------------------------------------------------- vista
export async function mostra(vista, params) {
  if (params.parte === 'test') return mostraTest(vista);
  mostraElenco(vista, params.parte);
}

function riassunto(st) {
  const liv = LIVELLI_LESSICO.find((l) => l[0] === st.lessico);
  return `Frasi di ~${st.frasiParole} parole · parole ${liv ? liv[0] : st.lessico} · ${NOMI.schema[st.schema]?.split(' (')[0]} · ${st.esempi} ${st.esempi === 1 ? 'esempio' : 'esempi'} · ${NOMI.approfondimento[st.approfondimento]} · tono ${st.tono}`;
}

function mostraElenco(vista, apri) {
  const pagina = h('div.pagina');
  vista.append(pagina);
  const disegna = () => {
    pagina.innerHTML = '';
    const ultimo = S().test[S().test.length - 1];
    pagina.append(
      h('div.titolo-pagina', h('a.indietro', { href: '#/' }, h('span.freccia', '←'), 'Home'), h('h1', '🎨 Stili delle lezioni')),
      h('div.scheda',
        h('p', 'Uno stile dice all\'intelligenza artificiale **come scrivere le lezioni** per te: quanto lunghe le frasi, quanto difficili le parole, quanti esempi, se a punti o discorsive. Puoi averne più di uno (per esempio uno più semplice e uno più avanzato per migliorare il linguaggio) e sceglierlo corso per corso.'.replace(/\*\*/g, '')),
        h('div.riga-bottoni',
          h('a.btn', { href: '#/stili/test' }, ultimo ? '🧪 Rifai il test del livello' : '🧪 Fai il test del livello delle lezioni'),
          h('button.btn.btn-chiaro', { onclick: () => { const st = ultimo ? stileDaTest(ultimo) : { ...PREDEFINITO, id: nuovoId(), nome: 'Nuovo stile', creato: new Date().toISOString(), testId: null }; S().stili.push(st); if (!S().predefinito) S().predefinito = st.id; salva('stili'); apri = st.id; disegna(); } }, '➕ Nuovo stile')),
        ultimo ? h('p.aiuto', `Ultimo test: ${dataLunga(ultimo.data)}.`) : h('p.aiuto', 'Il test dura circa 15 minuti: due brevi testi tuoi (uno scritto e uno a voce) e 7 confronti tra versioni diverse della stessa spiegazione.')),
      ...(S().stili.length ? S().stili.map((st) => cartaStile(st, st.id === apri)) : [h('p.vuoto', 'Ancora nessuno stile. Comincia dal test!')]));
  };
  const cartaStile = (st, aperto) => {
    const corpo = h('div');
    const campo = (etich, el) => h('div.campo', h('label', etich), el);
    const set = (k, conv = (x) => x) => (e) => { st[k] = conv(e.target.value); salva('stili'); info.textContent = riassunto(st); };
    const scegli = (k, mappa) => h('select', { onchange: set(k) }, Object.entries(mappa).map(([v, t]) => h('option', { value: v, selected: st[k] === v }, t)));
    const info = h('p.aiuto', riassunto(st));
    const valF = h('span'), valS = h('span');
    const editor = h('div.editor-stile', { hidden: !aperto },
      campo('Nome', h('input', { type: 'text', value: st.nome, oninput: (e) => { st.nome = e.target.value; salva('stili'); } })),
      campo(h('span', 'Lunghezza media delle frasi: ', valF), h('input', { type: 'range', min: 8, max: 35, step: 1, value: st.frasiParole, oninput: (e) => { st.frasiParole = Number(e.target.value); valF.textContent = `${st.frasiParole} parole`; salva('stili'); info.textContent = riassunto(st); } })),
      campo('Difficoltà delle parole', h('select', { onchange: set('lessico') }, LIVELLI_LESSICO.map(([v, n, d]) => h('option', { value: v, selected: st.lessico === v }, `${v} – ${n}: ${d}`)))),
      campo('Come presentare le informazioni', scegli('schema', NOMI.schema)),
      campo('Esempi per concetto', h('select', { onchange: set('esempi', Number) }, [0, 1, 2, 3].map((n) => h('option', { value: n, selected: st.esempi === n }, n === 0 ? 'solo quando servono' : `${n}`)))),
      campo('Tipo di esempi', scegli('tipoEsempi', NOMI.tipoEsempi)),
      campo('Approfondimenti', scegli('approfondimento', NOMI.approfondimento)),
      campo('Parole tecniche', scegli('termini', NOMI.termini)),
      campo('Tono', scegli('tono', NOMI.tono)),
      campo(h('span', 'Lunghezza della spiegazione di ogni paragrafo: ', valS), h('input', { type: 'range', min: 120, max: 500, step: 10, value: st.paroleSpiegazione, oninput: (e) => { st.paroleSpiegazione = Number(e.target.value); valS.textContent = `~${st.paroleSpiegazione} parole`; salva('stili'); } })),
      campo('Note in più per chi scrive le lezioni (facoltativo)', h('textarea', { rows: 3, placeholder: 'Per esempio: metti una piccola tabella di confronto quando si parla di due teorie.', oninput: (e) => { st.note = e.target.value; salva('stili'); } }, st.note || '')));
    valF.textContent = `${st.frasiParole} parole`; valS.textContent = `~${st.paroleSpiegazione} parole`;
    corpo.append(
      h('div.riga-bottoni', { style: { justifyContent: 'space-between' } },
        h('h2', { style: { margin: 0 } }, st.nome, st.id === S().predefinito ? h('span.badge.verde', { style: { marginLeft: '8px', fontSize: '14px' } }, 'predefinito') : null),
        h('div.riga-bottoni',
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { editor.hidden = !editor.hidden; } }, '✏️ Modifica'),
          h('button.btn.btn-piccolo', { onclick: async () => {
            try { const r = await salvaPromptStile(st); mostraPrompt(`📋 Prompt dello stile «${st.nome}»`, promptStile(st), `Il prompt è salvato anche nel file "${r.percorso}". Un'intelligenza artificiale sul computer lo può leggere da lì; oppure copialo e incollalo dove ti serve.`); }
            catch (e) { avviso(e.message); }
          } }, '📋 Genera il prompt'),
          st.id !== S().predefinito ? h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { S().predefinito = st.id; salva('stili'); disegna(); } }, 'Rendi predefinito') : null,
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { const c = { ...JSON.parse(JSON.stringify(st)), id: nuovoId(), nome: `${st.nome} (copia)` }; S().stili.push(c); salva('stili'); apri = c.id; disegna(); } }, 'Duplica'),
          h('button.btn.btn-chiaro.btn-piccolo', { onclick: async () => {
            if (!await conferma(`Eliminare lo stile "${st.nome}"?`, { si: 'Elimina', pericolo: true })) return;
            S().stili = S().stili.filter((x) => x !== st); if (S().predefinito === st.id) S().predefinito = S().stili[0]?.id || null; salva('stili'); disegna();
          } }, '🗑'))),
      info, editor);
    return h('div.scheda.carta-stile', corpo);
  };
  disegna();
}

// ---------------------------------------------------------------- il test (B40)
function mostraTest(vista) {
  const prec = S().test[S().test.length - 1];
  const t = {
    id: nuovoId(), data: oggiISO(),
    scritto: { domanda: pesca(DOMANDE_SCRITTO, prec?.scritto?.domanda), testo: '' },
    parlato: { domanda: pesca(DOMANDE_PARLATO, prec?.parlato?.domanda), testo: '' },
    scelte: {},
  };
  const ordini = Object.fromEntries(CONFRONTI.map((c) => [c.id, c.id === 'lessico' ? c.varianti.map((_, i) => i) : mescola(c.varianti.map((_, i) => i))]));
  const passi = ['intro', 'scritto', 'parlato', ...CONFRONTI.map((c) => c.id), 'fine'];
  let i = 0;
  const pagina = h('div.pagina.test-livello');
  vista.append(pagina);
  const barra = () => h('div.progresso-test', h('div', { style: { width: `${Math.round((i / (passi.length - 1)) * 100)}%` } }));
  const avanti = () => { i = Math.min(passi.length - 1, i + 1); disegna(); window.scrollTo(0, 0); };
  const indietro = () => { i = Math.max(0, i - 1); disegna(); window.scrollTo(0, 0); };

  function disegna() {
    pagina.innerHTML = '';
    const p = passi[i];
    pagina.append(h('div.titolo-pagina', h('a.indietro', { href: '#/stili' }, h('span.freccia', '←'), 'Stili'), h('h1', '🧪 Test del livello delle lezioni')), barra());
    if (p === 'intro') {
      pagina.append(h('div.scheda',
        h('h2', 'A che cosa serve'),
        h('p', 'Le lezioni dell\'app vengono scritte apposta per te. Questo test serve a capire come: quanto lunghe le frasi, quanto difficili le parole, se preferisci un discorso o uno schema, quanti esempi, quanti approfondimenti.'),
        h('ol', h('li', 'Scrivi un breve testo su una domanda (circa 200 parole).'), h('li', 'Rispondi a voce a un\'altra domanda (circa 300–400 parole, 2–3 minuti).'),
          h('li', `${CONFRONTI.length} confronti: leggi più versioni della stessa spiegazione e scegli quella che ti va meglio.`)),
        h('p.aiuto', 'Non è un esame e non c\'è un voto: rispondi come ti viene. Non serve scrivere nomi di persone. Dura circa 15 minuti; puoi rifarlo quando vuoi (le domande cambiano).'),
        h('div.riga-bottoni', h('button.btn.btn-grande', { onclick: avanti }, 'Cominciamo →'))));
    } else if (p === 'scritto' || p === 'parlato') {
      const dati = t[p];
      const obiettivo = p === 'scritto' ? 200 : 350;
      const cnt = h('strong');
      const aggiornaConta = () => { const n = conta(dati.testo); cnt.textContent = `${n} parole`; cnt.style.color = n >= obiettivo * 0.8 ? 'var(--verde)' : ''; };
      let campo;
      if (p === 'scritto') {
        campo = h('textarea.test-testo', { rows: 12, placeholder: 'Scrivi qui…', oninput: (e) => { dati.testo = e.target.value; aggiornaConta(); } });
        campo.value = dati.testo;
      } else {
        const w = creaRisposta({ valore: dati.testo, onSalva: (v) => { dati.testo = v; aggiornaConta(); }, placeholder: 'Premi 🎤 e parla: il testo compare qui. Se il tempo finisce, premi di nuovo per continuare.' });
        campo = w.el || w;
      }
      aggiornaConta();
      pagina.append(h('div.scheda',
        h('h2', p === 'scritto' ? '✍️ Un testo scritto' : '🎤 Un testo a voce'),
        h('p', p === 'scritto' ? 'Scrivi come scriveresti un messaggio lungo o un tema: non pensare agli errori.' : 'Parla come parleresti con un\'amica o un amico. Si può correggere il testo dopo, se qualche parola è stata capita male.'),
        h('div.domanda-test', h('strong', 'Domanda: '), dati.domanda,
          h('button.btn.btn-chiaro.btn-piccolo', { style: { marginLeft: '10px' }, onclick: () => { dati.domanda = pesca(p === 'scritto' ? DOMANDE_SCRITTO : DOMANDE_PARLATO, dati.domanda); disegna(); } }, '🔄 Un\'altra domanda')),
        campo,
        h('p', cnt, h('span.aiuto', ` · obiettivo: circa ${p === 'scritto' ? '200' : '300–400'}`)),
        h('div.riga-bottoni', { style: { justifyContent: 'space-between' } },
          h('button.btn.btn-chiaro', { onclick: indietro }, '← Indietro'),
          h('div.riga-bottoni',
            h('button.btn.btn-chiaro', { onclick: async () => {
              if (await conferma('Saltare questa parte? È vivamente consigliato farla: è il modo migliore per capire il livello giusto delle lezioni.', { si: 'Salta lo stesso', no: 'La faccio' })) { dati.testo = ''; avanti(); }
            } }, 'Salta (sconsigliato)'),
            h('button.btn', { onclick: async () => {
              if (conta(dati.testo) < obiettivo * 0.5 && !await conferma(`Hai ${conta(dati.testo)} parole: con un testo più lungo il risultato è più preciso. Vuoi andare avanti lo stesso?`, { si: 'Avanti lo stesso', no: 'Continuo a scrivere' })) return;
              avanti();
            } }, 'Avanti →')))));
    } else if (p === 'fine') {
      S().test.push(t);
      salva('stili');
      const st = stileDaTest(t);
      pagina.append(h('div.scheda',
        h('h2', '🎉 Fatto!'),
        h('p', 'Ecco come dovrebbero essere scritte le tue lezioni, secondo le tue scelte:'),
        h('p', h('strong', riassunto(st))),
        (t.scritto.testo || t.parlato.testo)
          ? h('p.aiuto', 'I testi che hai scritto e detto servono all\'intelligenza artificiale per stimare con più precisione il livello giusto delle parole. Restano solo su questo computer, finché non copi il prompt.')
          : h('p.aiuto', 'Hai saltato i testi scritto e a voce: il livello delle parole viene solo dalle tue scelte. Puoi rifare il test quando vuoi, anche solo per scrivere i testi.'),
        h('div.riga-bottoni',
          h('button.btn.btn-grande', { onclick: () => { st.nome = `Il mio stile (${dataLunga(t.data)})`; S().stili.push(st); if (!S().predefinito) S().predefinito = st.id; salva('stili'); location.hash = `#/stili/${st.id}`; } }, '🎨 Crea lo stile'),
          h('a.btn.btn-chiaro', { href: '#/stili' }, 'Non adesso'))));
    } else {
      const c = CONFRONTI.find((x) => x.id === p);
      const sceltaAttuale = t.scelte[c.id];
      pagina.append(h('div.scheda',
        h('h2', `${CONFRONTI.indexOf(c) + 1}/${CONFRONTI.length} · ${c.titolo}`),
        h('p', h('strong', c.domanda)), h('p.aiuto', c.spiegazione),
        h('div.confronti', ordini[c.id].map((k, n) => {
          const v = c.varianti[k];
          return h(`div.variante${sceltaAttuale === k ? '.scelta' : ''}`,
            h('div.etichetta-variante', c.id === 'lessico' ? v.nome : `Versione ${String.fromCharCode(65 + n)}`),
            h('div.testo-variante', { html: mini(v.testo) }),
            h('button.btn', { onclick: () => { t.scelte[c.id] = k; avanti(); } }, 'Scelgo questa'));
        })),
        h('div.riga-bottoni', { style: { justifyContent: 'space-between' } },
          h('button.btn.btn-chiaro', { onclick: indietro }, '← Indietro'),
          h('button.btn.btn-chiaro', { onclick: () => { delete t.scelte[c.id]; avanti(); } }, 'Non so, salta'))));
    }
  }
  disegna();
}
