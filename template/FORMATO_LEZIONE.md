# Formato di una lezione (specifica)

Questo file descrive **esattamente** come deve essere scritta una lezione perché il lettore la capisca.
Lo usano: il parser dell'app (`server/lesson_parser.py`), lo script che genera l'audio e l'LLM che scrive il corso.
Un esempio completo è in `lezione-esempio.md`.

---

## 1. Dove si trova

```
corsi/
  Psicologia generale/          ← una cartella = un corso
    corso.json                  ← metadati del corso (vedi corso-esempio.json)
    dizionario.json             ← (facoltativo) parole difficili comuni con definizione semplice
    lezione-01.md               ← una lezione = un file Markdown
    lezione-02.md
    pdf/lezione-01.pdf          ← slide della lezione
    mappe/lezione-01.pdf        ← mappa concettuale della lezione
    immagini/l01-p03-memoria.svg
    icone/lezione-01.svg        ← icona della lezione
    audio/lezione-01/…          ← audio generato (manifest.json + file)
```

- Nome del file: `lezione-NN.md` con due cifre (`lezione-01.md`, `lezione-12.md`). L'ordine vero lo dà comunque `numero:`.
- Codifica: UTF-8.

## 2. Front-matter (in cima al file)

```yaml
---
numero: 3
titolo: La memoria
icona: icone/lezione-03.svg
pdf: pdf/lezione-03.pdf
mappa: mappe/lezione-03.pdf
slide_totali: 42
minuti_stimati: 190
parole: 4100
difficolta: 3
---
```

| Campo | Obbligatorio | Significato |
|---|---|---|
| `numero` | sì | Numero della lezione (intero). |
| `titolo` | sì | Titolo breve, senza "Lezione N". |
| `icona` | no | Percorso relativo alla cartella del corso. |
| `pdf` | no | PDF delle slide (per il pannello sincronizzato). |
| `mappa` | no | PDF della mappa concettuale della lezione (pannello in basso a destra). |
| `slide_totali` | no | Numero di slide del PDF. |
| `minuti_stimati` | sì | Tempo di studio stimato (vedi PROMPT_GENERAZIONE_CORSO.md, step 3). |
| `parole` | no | Numero di parole della lezione. |
| `difficolta` | no | Da 1 (facile) a 5 (molto difficile). |

Regole: una riga per campo, `chiave: valore`, niente elenchi annidati.

## 3. Struttura

```
# Lezione 3 – La memoria                ← titolo (uno solo, livello #)

## Introduzione                          ← sezione riservata
…testo…

## La memoria a breve termine            ← ogni altro ## è un PARAGRAFO
### Domanda
### Risposta breve
### Spiegazione
### Esempio                               ← facoltativo
### Immagini                              ← facoltativo
### In breve
### Domande

## …altri paragrafi…

## Riepilogo della lezione               ← sezione riservata
## Glossario                             ← sezione riservata
## Domande d'esame                       ← sezione riservata
```

### Sezioni `##` riservate (scritte esattamente così)
- `Introduzione`: circa 1 minuto di lettura (120–200 parole). Dice di cosa parla la lezione, perché è utile e quali sono le idee principali.
- `Riepilogo della lezione`: 150–300 parole, il filo del discorso di tutta la lezione.
- `Glossario`: vedi §5.
- `Domande d'esame`: elenco numerato, vedi §6.

L'**indice** NON si scrive: lo crea il lettore dai titoli dei paragrafi.

### Parti `###` di un paragrafo (scritte esattamente così)
| Parte | Obbligatoria | Contenuto |
|---|---|---|
| `Domanda` | sì | La domanda a cui il paragrafo risponde (una frase). |
| `Risposta breve` | sì | La risposta in 1–2 frasi. |
| `Spiegazione` | sì | La parte principale: discorsiva, semplice, con elenchi e schemi quando aiutano. 150–400 parole. Può contenere sotto-titoli `####`. |
| `Esempio` | no | Uno o più esempi concreti, dalla vita di tutti i giorni quando possibile. |
| `Immagini` | no | Una immagine per riga: `![descrizione per chi non vede](immagini/file.svg "didascalia")`. Vengono mostrate a destra del testo. |
| `In breve` | sì | Una riga (massimo due) da ricordare. |
| `Domande` | sì | Elenco numerato, di solito 2–5 domande: **tante quante servono per toccare tutti i concetti del paragrafo** (vedi §6). |

Un `###` con un nome diverso viene trattato come sotto-titolo della spiegazione.

Il titolo del paragrafo (`##`) è un **titolo**, non una domanda. Non si scrive il numero: lo aggiunge il lettore.

## 4. Marcatori dentro il testo

| Scrivi | Significato | Come appare |
|---|---|---|
| `**memoria**` | **Parola chiave**: leggendo solo le parole chiave si ricorda il paragrafo. 3–8 per paragrafo. | Grassetto sottolineato |
| `[[eterogeneo]]` | **Termine tecnico** o parola difficile, deve stare nel glossario. | Sottolineato a puntini, clic = definizione |
| `[[eterogeneo\|fatto di parti diverse]]` | Termine tecnico con definizione breve sul posto. | Come sopra |
| `^[8]` | Riferimento alla **slide 8** del PDF della lezione. | Apice "3.8" |
| `^[8-10]` | Riferimento alle slide da 8 a 10. | Apice "3.8–10" |
| `^[M3]` | Riferimento alla **pagina 3 della mappa concettuale**. Si mette dove inizia l'argomento di quella pagina. | Apice "🗺3" |
| `==testo==` | Evidenziato (usare poco). | Sfondo giallo |
| `*testo*` | Corsivo: solo per titoli di libri o parole straniere. | Corsivo |

Regole sugli apici: almeno un `^[n]` per paragrafo, messo alla fine della frase che riprende la slide (prima del punto: `…a breve termine^[8].`). Servono per sincronizzare il PDF.

Elementi Markdown supportati: paragrafi, elenchi puntati e numerati (anche annidati con 2 o 4 spazi), tabelle, citazioni `>`, titoli `####`, link, immagini, righe `---`.

## 5. Glossario

```
## Glossario

### Memoria a breve termine            ← un ### = un argomento
- **Memoria a breve termine**: tiene poche informazioni per pochi secondi.
- **Span di memoria**: quante cose riusciamo a ricordare subito (circa 7).

### Parole difficili                   ← gruppo finale per le parole non tecniche ma difficili
- **Eterogeneo**: fatto di parti diverse tra loro.
```

Ogni voce: `- **Termine**: spiegazione in mezza frase (massimo ~20 parole).`
I termini `[[…]]` usati nella lezione devono comparire qui.

## 6. Domande

Nei paragrafi (`### Domande`) e in `## Domande d'esame`:

```
1. Che differenza c'è tra memoria a breve e a lungo termine?
2. Fai un esempio di memoria procedurale nella tua vita.
```

Domande d'esame: 3–6 per lezione, aperte, più ampie (collegano più paragrafi), come quelle di un esame scritto di 2 ore con 3–4 domande.

**Le domande d'esame sono l'unica parte scritta "come all'esame vero" (B67).** Tutta la lezione usa parole semplici; le domande d'esame invece usano
il linguaggio dei docenti: i termini tecnici della lezione (quelli marcati `[[…]]` e spiegati nel testo) e i verbi e le formule tipiche delle tracce
d'esame (*illustri, descriva, analizzi, confronti, argomenti, si soffermi su, quali sono le principali differenze tra…, in che misura…*).
Così, all'esame, chi studia riconosce le domande e sa già che cosa le si chiede. Le domande dei paragrafi restano semplici.

Sotto ogni domanda d'esame si scrive una riga **`Aiuto:`** con la stessa domanda detta in parole semplici (non la risposta!). L'app la nasconde e la
mostra con il tasto "💡 Che cosa mi chiede?"; la voce non la legge.

```
1. Si illustrino le principali differenze epistemologiche tra strutturalismo e funzionalismo, soffermandosi sul metodo d'indagine adottato.
   Aiuto: Spiega in che cosa sono diversi strutturalismo e funzionalismo: che cosa volevano scoprire sulla mente e come la studiavano.
```
Le parole difficili non tecniche usate in queste domande (*epistemologico, indagine, soffermarsi…*) vanno nel glossario, gruppo "Parole difficili".

**Domande vere d'esame (B70).** Le domande uscite davvero agli esami si mettono **in cima** a `## Domande d'esame`, con il segno
`[esame vero]` subito dopo il numero e il **testo esatto** della traccia; anche loro hanno la riga `Aiuto:`. L'app le evidenzia con
l'etichetta "🎓 Domanda vera d'esame"; la voce non legge il segno. Non contano nel numero 3–6 delle domande scritte dall'autore.
Nelle lezioni già pubblicate si aggiungono **in fondo** all'elenco (l'id della domanda dipende dalla posizione).

```
1. [esame vero] Parla dell'evoluzione storica del comportamentismo
   Aiuto: Racconta come è nato il comportamentismo e come è cambiato nel tempo, dai primi autori fino al neo-comportamentismo.
2. Si confrontino il condizionamento classico e il condizionamento operante, illustrandone i meccanismi.
   Aiuto: …
```

**Controllo obbligatorio quando si prepara una lezione (B22):** per ogni paragrafo si fa l'elenco dei concetti
(persone, date, definizioni, idee, esperimenti, cause e conseguenze) e si verifica che **ognuno** sia toccato da almeno una
domanda del paragrafo. Se un concetto non è coperto si aggiunge una domanda; le domande nuove vanno **in fondo all'elenco**,
così le risposte già date non si spostano (l'id della domanda dipende dalla posizione). Le domande devono essere attinenti:
niente domande su dettagli che il paragrafo non spiega.

## 7. Come il lettore divide il testo in frasi

- Una frase finisce con `.`, `!`, `?` o `…` seguiti da spazio e da maiuscola, numero, virgolette o parentesi.
- Non si divide dopo abbreviazioni comuni (`es.`, `ecc.`, `pag.`, `cap.`, `fig.`, `dott.`, `prof.`, `cfr.`, `n.`, `vol.`, `art.`) né dentro i numeri (`3.8`).
- Ogni voce di elenco, ogni titolo e ogni cella di tabella è almeno una frase.
- Consiglio di scrittura: frasi brevi (in media 12–18 parole, massimo ~25).

## 8. File semplici

Un file `.md` senza questa struttura (o un `.txt`) viene mostrato lo stesso: ogni `##` diventa un blocco leggibile, con voce e selezione. Mancano solo domande, glossario e indice ragionato.


## Fonti di ogni paragrafo (B39, obbligatorio nelle lezioni nuove)

Subito sotto il titolo `##` di ogni paragrafo si scrive **da dove viene** il contenuto, in un commento (non si vede e non viene letto):

```
## Wundt e il primo laboratorio di psicologia
<!-- fonti: trascrizione 18:40-27:15; slide 11-13; libro pp. 12-14 -->
```

- `trascrizione mm:ss-mm:ss` (o `h:mm:ss`): **inizio e fine** della parte di videolezione che il paragrafo spiega. Si prendono dalla
  trascrizione con i tempi (`strumenti/trascrivi_con_tempi.py`). **Non si vedono mai** nell'app: sono solo dati per i prompt.
- `slide a-b`: prima e ultima slide del paragrafo. Queste **si vedono**, accanto al titolo del paragrafo (es. "🖼 slide 4–9").
- altro (libro, dispense…) facoltativo, scritto in modo libero.

Servono al tasto **"🔎 Verifica con NotebookLM"** del lettore: il prompt dice a NotebookLM esattamente quale pezzo di
trascrizione e quali slide confrontare con il paragrafo, così il controllo "manca qualcosa?" è preciso. Per libri e altre
risorse senza coordinate NotebookLM cerca da solo l'argomento.
