"""B51: aggiornamenti dell'app da GitHub.

Come funziona:
  - chi sviluppa pubblica su GitHub una "release" con un numero di versione (es. v1.1.0) e le note;
  - l'app legge VERSIONE.txt (la sua versione) e chiede a GitHub qual è l'ultima release del repository
    scritto in impostazioni_server.json ("aggiornamenti_repo": "utente/nome-repository");
  - se ce n'è una più nuova, la scarica (lo zip del codice), fa un backup e sostituisce SOLO i file del programma.
    Dati personali, corsi, modelli, backup e impostazioni del server non si toccano mai.
  - al riavvio, AVVIA.bat installa da solo le eventuali nuove librerie (confronta requirements.txt).
Per un repository privato serve un token di sola lettura in "aggiornamenti_token".
"""
from __future__ import annotations

import io
import json
import re
import shutil
import time
import urllib.request
import zipfile
from datetime import datetime
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
FILE_VERSIONE = RADICE / "VERSIONE.txt"
# cartelle e file del programma: solo questi vengono sostituiti dall'aggiornamento
PROGRAMMA = ["server", "web", "strumenti", "template", "prompts", "AVVIA.bat", "CREA_PACCHETTO.bat", "README.md",
             "PROMPT_GENERAZIONE_CORSO.md", "requirements.txt", "requirements-gpu.txt", "VERSIONE.txt", ".gitignore"]
# in queste cartelle i file che non esistono più nella nuova versione vengono tolti (codice puro)
DA_RIPULIRE = ["server", "web"]
MAI = ("dati/", "corsi/", "modelli/", "backup/", "stili/", "Materiale/", ".venv/", ".tts/", "python/", "impostazioni_server.json")

_cache: dict = {}


def versione() -> str:
    return FILE_VERSIONE.read_text(encoding="utf-8").strip() if FILE_VERSIONE.is_file() else "0.0.0"


def _num(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", v)[:3]) or (0,)


def _richiesta(url: str, token: str | None, accetta="application/vnd.github+json"):
    h = {"User-Agent": "Apprendimento-Guidato-aggiornamenti", "Accept": accetta}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60)


def controlla(cfg: dict, forza: bool = False) -> dict:
    repo = (cfg.get("aggiornamenti_repo") or "").strip()
    base = {"versione": versione(), "repo": repo, "configurato": bool(repo)}
    if not repo:
        return {**base, "nuova": False, "messaggio": "Aggiornamenti non configurati."}
    if not forza and _cache.get("quando", 0) > time.time() - 6 * 3600 and _cache.get("repo") == repo:
        return {**base, **_cache["dati"]}
    try:
        with _richiesta(f"https://api.github.com/repos/{repo}/releases/latest", cfg.get("aggiornamenti_token")) as r:
            rel = json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        msg = "Nessuna versione pubblicata ancora." if "404" in str(e) else f"Non riesco a controllare gli aggiornamenti ({e})."
        return {**base, "nuova": False, "errore": True, "messaggio": msg}
    ultima = rel.get("tag_name", "").lstrip("vV")
    dati = {"ultima": ultima, "nome": rel.get("name") or ultima, "note": rel.get("body") or "",
            "data": (rel.get("published_at") or "")[:10], "zip": rel.get("zipball_url"),
            "nuova": _num(ultima) > _num(versione())}
    dati["messaggio"] = f"È disponibile la versione {ultima}." if dati["nuova"] else "Hai già l'ultima versione."
    _cache.update(quando=time.time(), repo=repo, dati=dati)
    return {**base, **dati}


def _backup_programma():
    dest = RADICE / "backup" / "versioni"
    dest.mkdir(parents=True, exist_ok=True)
    f = dest / f"{datetime.now():%Y-%m-%d_%H-%M}_versione-{versione()}.zip"
    with zipfile.ZipFile(f, "w", zipfile.ZIP_DEFLATED) as z:
        for nome in PROGRAMMA:
            p = RADICE / nome
            for x in ([p] if p.is_file() else p.rglob("*") if p.is_dir() else []):
                if x.is_file() and "__pycache__" not in x.parts:
                    z.write(x, x.relative_to(RADICE).as_posix())
    return f


def installa(cfg: dict) -> dict:
    info = controlla(cfg, forza=True)
    if not info.get("nuova") or not info.get("zip"):
        return {"ok": False, "messaggio": info.get("messaggio", "Niente da aggiornare.")}
    with _richiesta(info["zip"], cfg.get("aggiornamenti_token"), accetta="application/vnd.github+json") as r:
        dati = r.read()
    z = zipfile.ZipFile(io.BytesIO(dati))
    radice_zip = z.namelist()[0].split("/")[0] + "/"  # GitHub mette tutto in "utente-repo-abc123/"
    nuovi: dict[str, bytes] = {}
    for n in z.namelist():
        if n.endswith("/") or not n.startswith(radice_zip):
            continue
        rel = n[len(radice_zip):]
        if rel.startswith(MAI) or not any(rel == p or rel.startswith(p + "/") for p in PROGRAMMA):
            continue
        nuovi[rel] = z.read(n)
    if not any(r.startswith("server/") for r in nuovi) or "VERSIONE.txt" not in nuovi:
        return {"ok": False, "messaggio": "Il pacchetto scaricato non sembra una versione dell'app: non installo niente."}
    copia = _backup_programma()
    for rel, contenuto in nuovi.items():
        p = RADICE / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(contenuto)
    tolti = 0
    for cart in DA_RIPULIRE:
        for p in (RADICE / cart).rglob("*"):
            rel = p.relative_to(RADICE).as_posix()
            if p.is_file() and "__pycache__" not in p.parts and rel not in nuovi:
                p.unlink(); tolti += 1
    _cache.clear()
    return {"ok": True, "versione": versione(), "file": len(nuovi), "tolti": tolti, "backup": str(copia),
            "messaggio": f"Aggiornata alla versione {versione()}. Chiudi l'app e riaprila (doppio clic su AVVIA.bat) per usarla."}


if __name__ == "__main__":
    print(versione())
    shutil.disk_usage(RADICE)
