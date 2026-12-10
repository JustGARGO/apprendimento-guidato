// B40: testi del "Test del livello delle lezioni".
// Paniere di domande (se ne pesca una a caso, così il test si può rifare) e confronti A/B:
// lo stesso contenuto scritto in modi diversi, per capire come devono essere scritte le lezioni.

export const DOMANDE_SCRITTO = [
  'Qual è secondo te il modo migliore per imparare una cosa nuova? Racconta come fai tu e perché.',
  'Racconta un film, una serie o un libro che ti ha colpito: di che cosa parla e che cosa ti ha lasciato?',
  'Se potessi cambiare una cosa della città o del paese in cui vivi, che cosa cambieresti e come?',
  'Pensi che sia meglio lavorare in gruppo o da soli? Porta qualche esempio della tua esperienza.',
  'Quale invenzione, secondo te, ha cambiato di più la vita delle persone? Spiega perché.',
  'Racconta una volta in cui hai cambiato idea su qualcosa di importante. Che cosa ti ha fatto cambiare?',
  'I social network ci aiutano a stare insieme o ci allontanano? Spiega che cosa ne pensi.',
  'Descrivi una persona che ammiri (non serve dire il nome) e spiega che cosa ti piace di lei.',
  'Come convinceresti un amico a fare più attività fisica? Scrivi i tuoi argomenti migliori.',
  'Che cosa vorresti fare tra cinque anni? Racconta i tuoi progetti e che cosa ti serve per arrivarci.',
  'È giusto che i compiti a casa siano obbligatori a scuola? Spiega il tuo punto di vista.',
  'Racconta un viaggio o una gita che ricordi con piacere: dove, con chi, che cosa è successo.',
];

export const DOMANDE_PARLATO = [
  'Spiega come prepareresti il tuo piatto preferito a una persona che non ha mai cucinato.',
  'Racconta com\'è una tua giornata tipo e che cosa cambieresti se potessi.',
  'Che cosa pensi dello studio online rispetto alle lezioni in presenza? Quali sono i pro e i contro?',
  'Racconta un momento in cui hai dovuto risolvere un problema difficile. Come hai fatto?',
  'Se dovessi spiegare a un bambino perché è importante dormire bene, che cosa gli diresti?',
  'Descrivi un luogo che ti fa stare bene e spiega perché.',
  'Secondo te, che cosa rende una persona un buon insegnante? Fai degli esempi.',
  'Racconta un\'abitudine che hai cambiato, o che vorresti cambiare, e come ci stai provando.',
  'Che cosa faresti se vincessi una grossa somma di denaro? Spiega le tue scelte.',
  'Quali sono le cose più importanti da sapere per vivere da soli per la prima volta?',
  'Racconta una notizia che ti ha colpito di recente e che cosa ne pensi.',
  'Che cosa ti piace del corso che stai studiando, e che cosa invece ti preoccupa?',
];

/** Livelli fini del lessico: tre gradini per B1, B2 e C1. */
export const LIVELLI_LESSICO = [
  ['B1.1', 'B1 basso', 'parole di tutti i giorni; ogni parola meno comune viene spiegata o sostituita'],
  ['B1.2', 'B1 medio', 'parole comuni, qualche parola da giornale spiegata subito'],
  ['B1.3', 'B1 alto', 'parole comuni e alcune parole da giornale, spiegate solo se poco note'],
  ['B2.1', 'B2 basso', 'lessico da giornale, poche parole "da libro" spiegate'],
  ['B2.2', 'B2 medio', 'lessico da giornale e da divulgazione; parole astratte usate con moderazione'],
  ['B2.3', 'B2 alto', 'lessico di divulgazione scientifica; parole astratte frequenti'],
  ['C1.1', 'C1 basso', 'lessico universitario; frasi con subordinate; spiegazioni solo per i termini tecnici'],
  ['C1.2', 'C1 medio', 'lessico da manuale universitario'],
  ['C1.3', 'C1 alto', 'lessico accademico pieno, come nei libri di testo'],
];

// Ogni confronto: lo stesso contenuto in più versioni. "valore" è quello che finisce nello stile.
export const CONFRONTI = [
  {
    id: 'frasi', titolo: 'Lunghezza delle frasi',
    domanda: 'Quale versione leggi più volentieri e capisci meglio?',
    spiegazione: 'Le tre versioni dicono esattamente le stesse cose: cambia solo quanto sono lunghe le frasi.',
    varianti: [
      { valore: 10, nome: 'Frasi corte', testo: 'Il sonno aiuta la memoria. Di giorno impariamo molte cose nuove. Di notte il cervello le riordina. Sceglie quelle importanti. Poi le sposta in una memoria più stabile. Per questo, dopo una notte di sonno, ricordiamo meglio. Chi studia fino a tardi dorme poco. Così il cervello ha meno tempo per riordinare. Il giorno dopo ricorda di meno.' },
      { valore: 17, nome: 'Frasi medie', testo: 'Il sonno aiuta la memoria, perché di notte il cervello riordina quello che abbiamo imparato di giorno. Tra tutte le cose nuove sceglie quelle importanti e le sposta in una memoria più stabile. Per questo, dopo una notte di sonno, di solito ricordiamo meglio. Chi studia fino a tardi e dorme poco lascia al cervello meno tempo per riordinare, e il giorno dopo ricorda di meno.' },
      { valore: 28, nome: 'Frasi lunghe', testo: 'Il sonno aiuta la memoria perché durante la notte il cervello riordina quello che abbiamo imparato durante il giorno, sceglie tra tutte le cose nuove quelle più importanti e le sposta in una memoria più stabile, ed è per questo che dopo una notte di sonno di solito ricordiamo meglio. Chi studia fino a tardi e dorme poco, invece, lascia al cervello meno tempo per fare questo lavoro di riordino, e il giorno dopo finisce per ricordare di meno.' },
    ],
  },
  {
    id: 'lessico', titolo: 'Difficoltà delle parole',
    domanda: 'Scegli la versione PIÙ RICCA che riesci comunque a leggere senza fatica e senza dover cercare parole.',
    spiegazione: 'Le versioni vanno dalla più semplice alla più "da libro". Non c\'è una risposta giusta: serve a capire fin dove le lezioni possono arrivare.',
    varianti: [
      { valore: 'B1.1', nome: 'Versione 1', testo: 'A volte una medicina finta fa stare meglio. Per esempio, un medico dà a una persona una pastiglia di zucchero, ma le dice che è una medicina. Spesso la persona si sente davvero meglio. Questo si chiama effetto placebo. Succede perché la persona si aspetta di guarire, e questa attesa cambia quello che sente il corpo.' },
      { valore: 'B1.3', nome: 'Versione 2', testo: 'A volte una medicina finta fa stare meglio. Se un medico dà a un paziente una pastiglia di zucchero dicendo che è un farmaco, spesso il paziente sente davvero meno dolore. È il cosiddetto effetto placebo. Il motivo è che il paziente si aspetta un miglioramento, e questa aspettativa cambia il modo in cui il corpo percepisce il dolore.' },
      { valore: 'B2.2', nome: 'Versione 3', testo: 'Si parla di effetto placebo quando un trattamento privo di principi attivi, come una pastiglia di zucchero, produce comunque un miglioramento. Il paziente, convinto di assumere un farmaco, riferisce meno dolore. Il fenomeno dipende dalle aspettative: la fiducia nella cura modifica la percezione dei sintomi e, in parte, alcune reazioni dell\'organismo.' },
      { valore: 'C1.1', nome: 'Versione 4', testo: 'L\'effetto placebo consiste nel miglioramento clinico che si osserva dopo la somministrazione di un trattamento farmacologicamente inerte. Le aspettative del paziente, rafforzate dal contesto terapeutico e dalla relazione con il medico, modulano la percezione dei sintomi e attivano meccanismi fisiologici, per esempio il rilascio di sostanze analgesiche prodotte dall\'organismo stesso.' },
      { valore: 'C1.3', nome: 'Versione 5', testo: 'Con l\'espressione "effetto placebo" si designa la risposta terapeutica imputabile non alle proprietà intrinseche di un trattamento, bensì al significato che il soggetto vi attribuisce. Le aspettative, plasmate da fattori contestuali e relazionali, modulano tanto l\'elaborazione percettiva dei sintomi quanto processi neurobiologici quali la liberazione di oppioidi endogeni.' },
    ],
  },
  {
    id: 'schema', titolo: 'Discorso o schema?',
    domanda: 'Quale modo di presentare le informazioni ti aiuta di più a capire e a ricordare?',
    spiegazione: 'Tutte e quattro le versioni contengono le stesse informazioni, disposte in modo diverso.',
    varianti: [
      { valore: 'discorsiva', nome: 'Discorsiva', testo: 'Un\'abitudine nasce da un ciclo che si ripete. Tutto parte da un segnale, per esempio la notifica del telefono, che fa scattare un\'azione quasi automatica, come aprire l\'app. L\'azione porta una piccola ricompensa, come la curiosità soddisfatta. Ogni volta che il ciclo si ripete, il legame tra segnale e azione diventa più forte, finché non ci pensiamo più.' },
      { valore: 'mista', nome: 'Mista', testo: 'Un\'abitudine nasce da un ciclo che si ripete, fatto di tre passaggi: un **segnale** (la notifica del telefono), un\'**azione** quasi automatica (aprire l\'app) e una **ricompensa** (la curiosità soddisfatta). Ogni volta che il ciclo si ripete, il legame tra segnale e azione diventa più forte, finché non ci pensiamo più.' },
      { valore: 'schematica', nome: 'Prima lo schema, poi la spiegazione', testo: 'Il ciclo dell\'abitudine:\n1. segnale → 2. azione → 3. ricompensa.\n\n1. Il **segnale** fa partire tutto: per esempio la notifica del telefono.\n2. L\'**azione** è quasi automatica: apriamo l\'app.\n3. La **ricompensa** è il piccolo piacere che arriva: la curiosità soddisfatta.\nOgni volta che il ciclo si ripete, il legame diventa più forte, finché non ci pensiamo più.' },
      { valore: 'punti', nome: 'Quasi tutta a punti', testo: 'Il ciclo dell\'abitudine:\n- **Segnale**: fa partire tutto (es. la notifica del telefono).\n- **Azione**: quasi automatica (es. aprire l\'app).\n- **Ricompensa**: un piccolo piacere (es. la curiosità soddisfatta).\n- **Ripetizione**: il legame segnale–azione si rafforza.\n- **Risultato**: non ci pensiamo più, diventa automatico.' },
    ],
  },
  {
    id: 'esempi', titolo: 'Quanti esempi',
    domanda: 'Con quale versione il concetto ti è più chiaro?',
    spiegazione: 'Il concetto è lo stesso; cambia quanti esempi ci sono e di che tipo.',
    varianti: [
      { valore: { esempi: 0, tipo: 'quotidiani' }, nome: 'Senza esempi', testo: 'Il **costo opportunità** è il valore della cosa a cui rinunciamo quando facciamo una scelta. Ogni volta che scegliamo una cosa, ne lasciamo andare un\'altra: il costo vero della scelta non sono solo i soldi o il tempo che spendiamo, ma anche quello che avremmo potuto avere al posto suo.' },
      { valore: { esempi: 1, tipo: 'quotidiani' }, nome: 'Un esempio di vita quotidiana', testo: 'Il **costo opportunità** è il valore della cosa a cui rinunciamo quando facciamo una scelta. Ogni volta che scegliamo una cosa, ne lasciamo andare un\'altra.\n\nPer esempio: sabato sera puoi andare al cinema o fare un turno di lavoro pagato 50 euro. Se scegli il cinema, il costo vero della serata non è solo il biglietto: sono anche i 50 euro che non guadagni.' },
      { valore: { esempi: 2, tipo: 'quotidiani' }, nome: 'Due esempi di vita quotidiana', testo: 'Il **costo opportunità** è il valore della cosa a cui rinunciamo quando facciamo una scelta.\n\nPrimo esempio: sabato sera puoi andare al cinema o fare un turno pagato 50 euro. Se scegli il cinema, il costo vero non è solo il biglietto: sono anche i 50 euro che non guadagni.\n\nSecondo esempio: se passi un\'ora sui social, quell\'ora non la puoi usare per studiare o dormire. Il costo opportunità è l\'ora di studio o di sonno persa.' },
      { valore: { esempi: 2, tipo: 'misti' }, nome: 'Un esempio quotidiano e uno "da manuale"', testo: 'Il **costo opportunità** è il valore della cosa a cui rinunciamo quando facciamo una scelta.\n\nEsempio di tutti i giorni: sabato sera puoi andare al cinema o fare un turno pagato 50 euro. Se scegli il cinema, il costo vero non è solo il biglietto: sono anche i 50 euro che non guadagni.\n\nEsempio da manuale: uno Stato che spende un miliardo per costruire una strada rinuncia a usare quel miliardo per gli ospedali. Gli economisti chiamano questa rinuncia, appunto, costo opportunità.' },
    ],
  },
  {
    id: 'approfondimento', titolo: 'Quanto approfondire',
    domanda: 'Quanto ti piace che la spiegazione vada oltre l\'essenziale?',
    spiegazione: 'La prima versione dice solo l\'essenziale; le altre aggiungono approfondimenti e collegamenti con altri argomenti.',
    varianti: [
      { valore: 'essenziale', nome: 'Solo l\'essenziale', testo: 'In autunno le foglie cambiano colore perché la pianta smette di produrre la clorofilla, la sostanza verde che serve a usare la luce del sole. Quando la clorofilla sparisce, si vedono gli altri colori che erano già nella foglia: il giallo e l\'arancione.' },
      { valore: 'medio', nome: 'Con un approfondimento', testo: 'In autunno le foglie cambiano colore perché la pianta smette di produrre la clorofilla, la sostanza verde che serve a usare la luce del sole. Quando la clorofilla sparisce, si vedono gli altri colori che erano già nella foglia: il giallo e l\'arancione.\n\nApprofondimento: il rosso è diverso. Non era già nella foglia, ma viene prodotto in autunno, soprattutto quando le giornate sono soleggiate e le notti fredde. Per questo in alcuni anni i boschi sono più rossi che in altri.' },
      { valore: 'ampio', nome: 'Con approfondimenti e collegamenti', testo: 'In autunno le foglie cambiano colore perché la pianta smette di produrre la clorofilla, la sostanza verde che serve a usare la luce del sole. Quando la clorofilla sparisce, si vedono gli altri colori che erano già nella foglia: il giallo e l\'arancione.\n\nApprofondimento: il rosso, invece, viene prodotto in autunno, soprattutto con giornate di sole e notti fredde.\n\nCollegamento: è una strategia di risparmio. Con meno luce e più freddo, tenere le foglie costerebbe troppo alla pianta: così recupera le sostanze utili e lascia cadere il resto. È lo stesso principio che si studia in biologia come "adattamento all\'ambiente", e che ritroviamo anche negli animali che vanno in letargo.' },
    ],
  },
  {
    id: 'termini', titolo: 'Come spiegare le parole tecniche',
    domanda: 'In quale versione la parola tecnica ti resta più chiara?',
    spiegazione: 'Le parole tecniche servono all\'esame e non vanno tolte: cambia solo il modo di spiegarle.',
    varianti: [
      { valore: 'parentesi', nome: 'Spiegata tra parentesi', testo: 'Quando un virus entra nel corpo, il sistema immunitario produce gli **anticorpi** (piccole proteine che riconoscono un nemico preciso e lo segnalano per farlo distruggere). Il vaccino insegna al corpo a produrli prima di incontrare il virus vero.' },
      { valore: 'frase', nome: 'Spiegata nella frase dopo', testo: 'Quando un virus entra nel corpo, il sistema immunitario produce gli **anticorpi**. Gli anticorpi sono piccole proteine: ognuna riconosce un nemico preciso e lo segnala per farlo distruggere. Il vaccino insegna al corpo a produrli prima di incontrare il virus vero.' },
      { valore: 'prima-spiega', nome: 'Prima la spiegazione, poi il nome', testo: 'Quando un virus entra nel corpo, il sistema immunitario produce delle piccole proteine: ognuna riconosce un nemico preciso e lo segnala per farlo distruggere. Queste proteine si chiamano **anticorpi**. Il vaccino insegna al corpo a produrli prima di incontrare il virus vero.' },
    ],
  },
  {
    id: 'tono', titolo: 'Tono della spiegazione',
    domanda: 'Con quale tono ti senti più a tuo agio?',
    spiegazione: 'Il contenuto è lo stesso: cambia il modo in cui il testo si rivolge a te.',
    varianti: [
      { valore: 'formale', nome: 'Da manuale', testo: 'La procrastinazione consiste nel rimandare un compito pur sapendo che il ritardo avrà conseguenze negative. Non dipende soltanto dalla pigrizia: spesso è un modo per evitare emozioni sgradevoli legate al compito, come la noia o la paura di sbagliare. Suddividere il lavoro in parti piccole riduce questo disagio.' },
      { valore: 'amichevole', nome: 'Gentile, con il "tu"', testo: 'Procrastinare vuol dire rimandare un compito anche se sai che poi ti creerà problemi. Non è solo pigrizia: spesso rimandi per evitare un\'emozione sgradevole, come la noia o la paura di sbagliare. Un trucco che funziona: dividi il lavoro in pezzi piccoli, così fa meno paura.' },
      { valore: 'colloquiale', nome: 'Come parlerebbe un amico', testo: 'Hai presente quando devi fare una cosa, lo sai che devi farla, e invece ti ritrovi a riordinare il cassetto? Ecco, quella è la procrastinazione. E no, non sei pigra o pigro: di solito stai solo scappando da una sensazione brutta, tipo la noia o la paura di sbagliare. Il trucco? Fai a pezzetti il lavoro: un pezzetto alla volta fa molta meno paura.' },
    ],
  },
];
