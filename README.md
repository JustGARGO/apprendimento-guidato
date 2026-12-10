# App Apprendimento Guidato

Lettore di lezioni universitarie pensato per studiare in modo semplice: testo spiegato a paragrafi, voce che legge, slide e mappe accanto al testo, parole difficili spiegate al volo, domande a voce, ripasso quotidiano.

## Avvio
1. Doppio clic su **`AVVIA.bat`**.
   - La prima volta crea l'ambiente Python e installa tutto (qualche minuto, serve internet).
   - Poi si apre Chrome da solo su `http://localhost:47341`.
2. Per chiudere l'app chiudi la finestra nera.

Requisiti: Windows con Python 3.10+ installato (python.org, spunta "Add to PATH"). Se c'è una scheda video NVIDIA viene usata per la trascrizione della voce (circa 1,5 GB di memoria video).

## Da tablet, telefono o un altro computer
Con l'app aperta, gli indirizzi sono nella finestra nera e in **Impostazioni → Altri dispositivi**.
- Usa l'indirizzo **https://…:47342** se vuoi usare il microfono. La prima volta Chrome mostra un avviso: premi *Avanzate → Procedi*. È normale, il certificato è creato da questo computer.
- La prima volta Windows può chiedere il permesso del firewall: scegli **Reti private**.

## Cartelle
| Cartella | Cosa contiene |
|---|---|
| `corsi/` | Un corso per cartella: `corso.json`, lezioni `.md` (anche `.txt`), `pdf/`, `mappe/`, `immagini/`, `audio/` |
| `dati/` | Profilo, preset, progressi, risposte, ripasso, vocabolario, tempo di studio, registrazioni |
| `backup/` | Backup automatici giornalieri (cartella modificabile da Impostazioni → Backup: meglio un altro disco) |
| `prompts/` | Testi dei prompt da copiare nelle intelligenze artificiali (modificabili) |
| `template/` | Formato delle lezioni, esempio, profilo linguistico della studentessa |
| `strumenti/` | Script di supporto |
| `server/` | Il programma (Python, FastAPI) |
| `web/` | L'interfaccia (HTML, CSS, JavaScript) |

## Scrivere un corso
Vedi `template/FORMATO_LEZIONE.md`, `template/lezione-esempio.md` e `PROMPT_GENERAZIONE_CORSO.md`.
Controllo veloce di una lezione: `.venv\Scripts\python.exe server\lesson_parser.py "corsi\<corso>\lezione-01.md"`.

Il **Corso di prova** in `corsi/00 Corso di prova` mostra tutte le funzioni; si può cancellare quando non serve più.

## Elenco delle cose da fare
`TODO.md`.

## Dare l'app ad altre persone e aggiornarla

**Pacchetto nuovo di zecca** – doppio clic su `CREA_PACCHETTO.bat`: crea, nella cartella sopra l'app, uno zip con
programma, corsi (solo l'audio ufficiale), dizionario offline e modelli di Whisper, **senza** dati personali
(profilo, progressi, risposte, registrazioni, stili, backup, profilo linguistico). Chi lo riceve lo estrae, fa doppio
clic su `AVVIA.bat` e segue l'inizializzazione. Opzioni: `--senza-modelli`, `--senza-corsi`, `--con-preset`, `--cartella`.

**Aggiornamenti da GitHub** – il codice sta in un repository GitHub (il file `.gitignore` tiene fuori dati personali,
materiali dei corsi, modelli e ambienti Python). Per pubblicare una versione nuova:
1. cambia il numero in `VERSIONE.txt` (es. `1.1.0`) e fai commit + push;
2. su GitHub crea una *release* con il tag `v1.1.0` e scrivi le novità (oppure: `gh release create v1.1.0 --notes "…"`).

Ogni copia dell'app controlla GitHub (al massimo ogni 6 ore): nella home compare "È uscita una nuova versione" e in
Impostazioni → 🔄 Aggiornamenti c'è il tasto per installarla. Prima fa un backup dei dati e della versione attuale
(`backup/versioni/`), poi sostituisce solo i file del programma. Al riavvio `AVVIA.bat` installa le nuove librerie.
Il repository si imposta in Impostazioni → 🔄 Aggiornamenti → Collegamento a GitHub (`utente/nome-repository`);
il pacchetto creato con `CREA_PACCHETTO.bat` lo porta già scritto.
