"""B50: crea una copia "nuova di zecca" dell'app da dare a un'altra persona (senza dati personali).

Cosa c'è nel pacchetto:
  - il programma (server, web, strumenti, template, prompt, AVVIA.bat, requirements);
  - i corsi con le lezioni e l'audio già pronto (senza versioni di prova e senza cache);
  - il dizionario offline e i modelli di Whisper (così non deve scaricare niente; --senza-modelli per toglierli);
  - impostazioni del server con i valori di partenza.
Cosa NON c'è: profilo, nome, progressi, risposte, registrazioni, ripasso, vocabolario, tempi di studio, stili e test
del livello, backup, certificato HTTPS, i materiali grezzi (Materiale/), gli ambienti Python (.venv, .tts),
il modello di Chatterbox (serve solo per creare l'audio).

Alla prima apertura l'app parte con l'inizializzazione, come se fosse appena installata.

Uso:  .venv\\Scripts\\python.exe strumenti\\crea_pacchetto.py [--uscita CARTELLA] [--senza-modelli] [--senza-corsi]
                                                           [--con-preset] [--cartella]
  --con-preset  aggiunge i tuoi preset di impostazioni (si possono scegliere nell'inizializzazione)
  --cartella    crea una cartella invece di un file .zip
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import shutil
import sys
import zipfile
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent

PROGRAMMA = ["server", "web", "strumenti", "template", "prompts", "AVVIA.bat", "README.md",
             "requirements.txt", "requirements-gpu.txt", "VERSIONE.txt", ".gitignore"]
SALTA_NOMI = {"__pycache__", ".cache", ".pytest_cache", "qwen", "chatterbox-voci", "chatterbox-mezza", "_LAVORO.md"}
SALTA_SUFFISSI = {".pyc", ".prima", ".bak", ".lock", ".tmp", ".parziale", ".log"}
AUDIO_UFFICIALE = {"chatterbox", "elevenlabs"}
MODELLI_UTENTE = ["models--mobiuslabsgmbh--faster-whisper-large-v3-turbo", "models--Systran--faster-whisper-small"]

CONFIG_PARTENZA = {
    "porta": 47341, "porta_https": 47342, "https": True, "apri_browser": True,
    "whisper_modello": "large-v3-turbo", "whisper_modello_cpu": "small", "whisper_dispositivo": "auto",
    "whisper_calcolo_gpu": "int8_float16", "whisper_beam": 5, "whisper_precarica": True,
    "dizionario_online": True, "backup_automatico": True, "backup_da_tenere": 30, "backup_registrazioni": False,
}


def file_di(base: Path):
    """Tutti i file sotto base, saltando cache, versioni di prova e file temporanei."""
    if base.is_file():
        yield base
        return
    for p in sorted(base.rglob("*")):
        rel = p.relative_to(RADICE)
        if any(parte in SALTA_NOMI for parte in rel.parts) or p.suffix.lower() in SALTA_SUFFISSI:
            continue
        # audio delle lezioni: solo la versione ufficiale (Chatterbox), non le versioni di prova
        if "audio" in rel.parts:
            i = rel.parts.index("audio")
            if len(rel.parts) > i + 3 and rel.parts[i + 2] not in AUDIO_UFFICIALE:
                continue
        if p.is_file():
            yield p


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--uscita", default=str(RADICE.parent), help="dove mettere il pacchetto (predefinito: la cartella sopra l'app)")
    ap.add_argument("--senza-modelli", action="store_true")
    ap.add_argument("--senza-corsi", action="store_true")
    ap.add_argument("--con-preset", action="store_true")
    ap.add_argument("--cartella", action="store_true")
    a = ap.parse_args()

    elenco: list[tuple[Path, str]] = []  # (file sul disco, percorso nel pacchetto)
    for nome in PROGRAMMA:
        p = RADICE / nome
        if p.exists():
            elenco += [(f, f.relative_to(RADICE).as_posix()) for f in file_di(p)]
    if not a.senza_corsi:
        elenco += [(f, f.relative_to(RADICE).as_posix()) for f in file_di(RADICE / "corsi")]
    diz = RADICE / "dati" / "dizionario_offline" / "wikizionario.sqlite"
    if diz.is_file():
        elenco.append((diz, "dati/dizionario_offline/wikizionario.sqlite"))
    if a.con_preset and (RADICE / "dati" / "preset.json").is_file():
        elenco.append((RADICE / "dati" / "preset.json", "dati/preset.json"))
    if not a.senza_modelli:
        hf = RADICE / "modelli" / "huggingface"
        for m in MODELLI_UTENTE:
            if (hf / m).is_dir():
                elenco += [(f, f.relative_to(RADICE).as_posix()) for f in (hf / m).rglob("*") if f.is_file()]

    # controllo di sicurezza: niente dati personali
    vietati = ("dati/profilo", "dati/progresso", "dati/risposte", "dati/registrazioni", "dati/ripasso", "dati/vocabolario",
               "dati/tempo", "dati/stili", "dati/certificato", "dati/cache_dizionario", "backup/", "stili/", "Materiale/", ".venv/", ".tts/",
               "template/PROFILO_LINGUISTICO.md")  # profilo linguistico: dato personale di chi l'ha fatto
    elenco = [(f, r) for f, r in elenco if not r.startswith(vietati)]

    oggi = dt.date.today().isoformat()
    versione = (RADICE / "VERSIONE.txt").read_text(encoding="utf-8").strip() if (RADICE / "VERSIONE.txt").is_file() else ""
    nome = f"Tocco{(' ' + versione) if versione else ''} - pacchetto {oggi}"
    uscita = Path(a.uscita)
    uscita.mkdir(parents=True, exist_ok=True)
    totale = sum(f.stat().st_size for f, _ in elenco)
    print(f"{len(elenco)} file, {totale / 1024 ** 3:.2f} GB")

    # il pacchetto sa da dove arrivano gli aggiornamenti (B51)
    try:
        cfg_mia = json.loads((RADICE / "impostazioni_server.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        cfg_mia = {}
    config = json.dumps({**CONFIG_PARTENZA, "aggiornamenti_repo": cfg_mia.get("aggiornamenti_repo", ""),
                         "aggiornamenti_token": cfg_mia.get("aggiornamenti_token", "")}, ensure_ascii=False, indent=1)
    leggimi = ("TOCCO – come si installa\n\n"
               "1. Estrai questa cartella dove vuoi (per esempio in Documenti).\n"
               "2. Fai doppio clic su AVVIA.bat.\n"
               "   La prima volta installa i componenti (serve internet e Python 3.12).\n"
               "   Se Python manca: scarica Python 3.12.10 da https://www.python.org/downloads/release/python-31210/\n"
               "   (in fondo alla pagina: \"Windows installer (64-bit)\"). NON una versione più nuova (3.13, 3.14, 3.15…).\n"
               "   Durante l'installazione spunta \"Add python.exe to PATH\".\n"
               "3. Si apre il browser con l'app: segui l'inizializzazione.\n\n"
               "Per aggiornare l'app più avanti: Impostazioni → 🔄 Aggiornamenti.\n")
    if a.cartella:
        dest = uscita / nome
        if dest.exists():
            sys.exit(f"Esiste già: {dest}")
        for f, r in elenco:
            (dest / r).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, dest / r)
        (dest / "impostazioni_server.json").write_text(config, encoding="utf-8")
        (dest / "LEGGIMI.txt").write_text(leggimi, encoding="utf-8")
        print(f"FATTO: {dest}")
        return
    dest = uscita / f"{nome}.zip"
    compressi = {".mp3", ".png", ".jpg", ".pdf", ".zip", ".bin", ".safetensors", ".pt", ".sqlite"}
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for i, (f, r) in enumerate(elenco, 1):
            z.write(f, f"{nome}/{r}", compress_type=zipfile.ZIP_STORED if f.suffix.lower() in compressi else zipfile.ZIP_DEFLATED)
            if i % 500 == 0:
                print(f"  {i}/{len(elenco)}", flush=True)
        z.writestr(f"{nome}/impostazioni_server.json", config)
        z.writestr(f"{nome}/LEGGIMI.txt", leggimi)
    print(f"FATTO: {dest} ({dest.stat().st_size / 1024 ** 3:.2f} GB)")


if __name__ == "__main__":
    main()
