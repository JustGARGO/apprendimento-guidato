# Parole della Palestra (B68)

Database della **Palestra delle parole**: un file per fase, `fase-NN.json`, con **50 parole** ciascuno.
Obiettivo: circa 24 fasi (~1200 parole), dalle più utili alle meno utili.

## Che parole

- Parole "da libro" e da domanda d'esame, di **livello B1–B2**: si incontrano spesso nei manuali universitari,
  nei giornali, nei documenti e negli esami, ma non si usano molto parlando.
- Stessa difficoltà di parole come *esauriente, tempestivo, ostacolare, tutelare, esiguo, palese, dirimere,
  pedissequo*; non parole rare o letterarie (niente *icastico, apodittico, sesquipedale*).
- Niente parole già presenti in un'altra fase, né quelle elencate in `da_evitare.txt` (file locale, non pubblicato).
- Le fasi più avanti possono contenere parole un po' più difficili, ma sempre di uso comune nello studio.

## Formato di una parola

```json
{"parola": "tutelare", "tipo": "verbo",
 "definizione": "proteggere, difendere",
 "definizione2": "fare in modo che qualcosa o qualcuno non subisca danni",
 "sinonimi": ["proteggere", "difendere", "salvaguardare"],
 "contrari": ["danneggiare", "minacciare"],
 "frasi": ["La legge {tutela} i diritti dei lavoratori.", "... 5 frasi in tutto ..."],
 "sbagliate": ["Ho tutelato il pane a fette per la colazione.", "... 3 frasi in tutto ..."]}
```

- `tipo`: nome, verbo, aggettivo, avverbio, congiunzione, espressione.
- `definizione`: corta e semplice (parole facili, massimo ~10 parole). `definizione2`: detta in un altro modo.
- `sinonimi`: almeno 2, parole più facili della parola stessa. `contrari`: anche vuoto `[]` se non ha senso.
- `frasi`: **5** frasi di vita quotidiana o di studio, brevi, chiare, con **una sola** parola tra `{graffe}`:
  la parola nella forma usata nella frase (accordata o coniugata). Il contesto deve far capire il significato.
- `sbagliate`: **3** frasi in cui la parola è usata in modo chiaramente assurdo (non sottilmente sbagliato:
  devono servire a capire il significato, non a fare tranelli di grammatica).
- Testi neutri rispetto al genere: niente prima o seconda persona con participio o aggettivo accordato ("mi sono seduta", "sei stanco"); meglio "ho…", la terza persona o un soggetto come "il cane". Nessun dato personale.
- Le frasi `sbagliate` sono sbagliate **per il significato** (la parola messa dove il suo senso non c'entra, o confusa con una parola che suona simile), non per la grammatica: non usare un aggettivo come se fosse un nome.

## Controllo

```
.venv\Scripts\python.exe strumenti\controlla_parole.py
```
Deve stampare `PAROLE_OK`. Gli esercizi (≈25 diversi per parola, 9 tipi) li costruisce l'app da questi dati:
vedi `web/js/palestra.js`.
