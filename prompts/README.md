# Prompt usati dall'app

Ogni file `.md` di questa cartella (tranne questo) è un **modello di prompt**.
L'app sostituisce i segnaposto `{{nome}}` con i dati della lezione e mostra il risultato con il pulsante **Copia**.
Si possono modificare liberamente: l'app li rilegge ogni volta.

Le righe che iniziano con `%%` sono note per chi modifica il file e non finiscono nel prompt.

| File | Quando si usa |
|---|---|
| `spiegazione.md` | Testo selezionato → "Chiedi spiegazione" |
| `controllo-risposte.md` | Dopo aver risposto alle domande di un paragrafo o d'esame → "Controlla le mie risposte" |
| `controllo-tutte-risposte.md` | Tutte le risposte della lezione in un solo prompt → "✅ Risposte" (barra in alto) o "Controlla tutte le risposte" (fine lezione). Segnaposto in più: `{{parti}}` |
| `definizione-parola.md` | Finestra della definizione → "Non è chiara? Copia prompt" |

## Segnaposto disponibili

| Segnaposto | Contenuto |
|---|---|
| `{{corso}}` | Nome del corso |
| `{{universita}}` | Università / tipo di università |
| `{{corso_di_laurea}}` | Corso di laurea |
| `{{lezione_numero}}`, `{{lezione_titolo}}` | Lezione |
| `{{indice}}` | Elenco numerato di tutti i paragrafi della lezione |
| `{{paragrafo_numero}}`, `{{paragrafo_titolo}}` | Paragrafo corrente |
| `{{paragrafo_testo}}` | Testo completo del paragrafo (sempre, anche se è stata selezionata solo una parte) |
| `{{slide}}` | Slide del PDF collegate al paragrafo |
| `{{selezione}}` | Testo selezionato |
| `{{domande_risposte}}` | Domande con le risposte date |
| `{{parola}}`, `{{frase_contesto}}`, `{{definizione_trovata}}` | Per la definizione di una parola |

Privacy: nessun modello deve contenere il nome di chi studia o dati personali; i testi sono neutri ("la persona che studia").
