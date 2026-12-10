"""B34: componenti da scaricare (modelli, librerie, dizionario), controllo della scheda video e download in sottofondo.

I modelli stanno tutti nella cartella dell'app: modelli/huggingface (variabile HF_HUB_CACHE, impostata da avvio.py),
così copiando la cartella dell'app su un altro computer si porta dietro anche i modelli.
"""
from __future__ import annotations

import importlib.util
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
MODELLI = RADICE / "modelli"
HF = MODELLI / "huggingface"
DIZ = RADICE / "dati" / "dizionario_offline"
TTS = RADICE / ".tts" / "chatterbox"
GB = 1024 ** 3

URL_DIZIONARIO = "https://dumps.wikimedia.org/itwiktionary/latest/itwiktionary-latest-pages-articles.xml.bz2"


# ------------------------------------------------------------------ scheda video
def scheda_video() -> dict:
    """Nome e memoria (VRAM) della scheda video NVIDIA, se c'è."""
    exe = shutil.which("nvidia-smi")
    if not exe:
        return {"trovata": False}
    try:
        r = subprocess.run([exe, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=10, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        nome, mem = [x.strip() for x in r.stdout.strip().splitlines()[0].split(",")]
        return {"trovata": True, "nome": nome, "vram_gb": round(int(mem) / 1024, 1)}
    except Exception:
        return {"trovata": False}


def _cartella_modello(repo: str) -> Path:
    return HF / f"models--{repo.replace('/', '--')}"


def _modello_presente(repo: str, file_chiave: str) -> bool:
    for base in (HF, Path.home() / ".cache" / "huggingface" / "hub"):
        snap = base / f"models--{repo.replace('/', '--')}" / "snapshots"
        if snap.is_dir() and any((s / file_chiave).exists() for s in snap.iterdir()):
            return True
    return False


def _dimensione(p: Path) -> int:
    if not p.exists():
        return 0
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file())


# ------------------------------------------------------------------ elenco dei componenti
def componenti(vram_manuale: float | None = None) -> list[dict]:
    gpu = scheda_video()
    vram = gpu.get("vram_gb") if gpu.get("trovata") else vram_manuale
    nvidia = gpu.get("trovata") or (vram_manuale or 0) > 0
    veloce = nvidia and (vram or 0) >= 4
    el = [
        {"id": "dizionario", "nome": "📖 Dizionario offline (Wikizionario italiano)", "gb": 0.2, "consigliato": True,
         "perche": "Quando tocchi una parola che non conosci, la spiegazione arriva subito, anche senza internet.",
         "presente": (DIZ / "wikizionario.sqlite").exists()},
        {"id": "whisper-gpu-librerie", "nome": "⚡ Librerie per la scheda video NVIDIA", "gb": 2.0, "consigliato": veloce,
         "perche": "Servono per trascrivere la tua voce in un attimo usando la scheda video." + ("" if nvidia else " (Non trovo una scheda video NVIDIA: non servono.)"),
         "presente": bool(importlib.util.find_spec("nvidia.cublas")) and bool(importlib.util.find_spec("nvidia.cudnn")), "solo_nvidia": True},
        {"id": "whisper-turbo", "nome": "🎤 Riconoscimento della voce – modello grande (Whisper large-v3-turbo)", "gb": 1.6, "consigliato": veloce,
         "perche": "Trasforma in testo quello che dici quando rispondi a voce, con pochissimi errori. Consigliato con una scheda video NVIDIA da almeno 4 GB.",
         "presente": _modello_presente("mobiuslabsgmbh/faster-whisper-large-v3-turbo", "model.bin"), "repo": "mobiuslabsgmbh/faster-whisper-large-v3-turbo"},
        {"id": "whisper-small", "nome": "🎤 Riconoscimento della voce – modello leggero (Whisper small)", "gb": 0.5, "consigliato": not veloce,
         "perche": "Come il modello grande, ma funziona anche su computer senza scheda video potente (un po' più lento e con qualche errore in più).",
         "presente": _modello_presente("Systran/faster-whisper-small", "model.bin"), "repo": "Systran/faster-whisper-small"},
        {"id": "chatterbox", "nome": "🔊 Voce per creare l'audio delle lezioni (Chatterbox)", "gb": 8.0, "consigliato": False, "facoltativo": True,
         "perche": "Serve SOLO a chi prepara le lezioni e ne crea l'audio. Per studiare non serve: l'audio arriva già pronto con le lezioni. Richiede una scheda video NVIDIA da almeno 6 GB."
                   + ("" if (vram or 0) >= 6 else " (Questo computer non ce l'ha.)"),
         "presente": (TTS / "Scripts" / "python.exe").exists() and _modello_presente("ResembleAI/chatterbox", "t3_mtl23ls_v2.safetensors"),
         "repo": "ResembleAI/chatterbox"},
    ]
    for c in el:
        c["stato"] = LAVORI.get(c["id"], {}).get("stato") or ("fatto" if c["presente"] else "da-scaricare")
        c.update({k: v for k, v in LAVORI.get(c["id"], {}).items() if k in ("progresso", "messaggio")})
    return el


def riepilogo(vram_manuale: float | None = None) -> dict:
    el = componenti(vram_manuale)
    mancanti = [c for c in el if c["consigliato"] and not c["presente"]]
    libero = shutil.disk_usage(RADICE).free / GB
    return {"scheda_video": scheda_video(), "componenti": el, "da_scaricare_gb": round(sum(c["gb"] for c in mancanti), 1),
            "mancanti_consigliati": [c["id"] for c in mancanti], "spazio_libero_gb": round(libero, 1),
            "in_corso": any(v.get("stato") in ("attesa", "scarico") for v in LAVORI.values())}


# ------------------------------------------------------------------ download in sottofondo
LAVORI: dict[str, dict] = {}
_coda: list[str] = []
_lock = threading.Lock()
_thread: threading.Thread | None = None


def avvia(ids: list[str]):
    global _thread
    with _lock:
        for i in ids:
            if LAVORI.get(i, {}).get("stato") in ("attesa", "scarico"):
                continue
            LAVORI[i] = {"stato": "attesa", "progresso": 0.0, "messaggio": "In attesa…"}
            _coda.append(i)
        if not _thread or not _thread.is_alive():
            _thread = threading.Thread(target=_lavora, daemon=True)
            _thread.start()


def _lavora():
    while True:
        with _lock:
            if not _coda:
                return
            i = _coda.pop(0)
        st = LAVORI[i]
        st.update(stato="scarico", messaggio="Comincio…")
        try:
            {"dizionario": _dizionario, "whisper-gpu-librerie": _librerie_gpu, "whisper-turbo": _modello_hf, "whisper-small": _modello_hf,
             "chatterbox": _chatterbox}[i](i, st)
            st.update(stato="fatto", progresso=1.0, messaggio="Fatto ✓")
        except Exception as e:  # noqa: BLE001
            st.update(stato="errore", messaggio=f"Non riuscito: {e}")


def _segui_cartella(p: Path, atteso: int, st: dict, da: float = 0.0, a: float = 1.0, fermo: threading.Event | None = None):
    while fermo is None or not fermo.is_set():
        st["progresso"] = da + (a - da) * min(0.99, _dimensione(p) / max(1, atteso))
        time.sleep(1.5)


def _modello_hf(i: str, st: dict, repo: str | None = None, gb: float | None = None, da=0.0, a=1.0):
    from huggingface_hub import snapshot_download
    c = next(x for x in componenti() if x["id"] == i)
    repo = repo or c["repo"]
    fermo = threading.Event()
    t = threading.Thread(target=_segui_cartella, args=(_cartella_modello(repo), int((gb or c["gb"]) * GB * 0.95), st, da, a, fermo), daemon=True)
    t.start()
    st["messaggio"] = f"Scarico {repo}…"
    try:
        snapshot_download(repo, cache_dir=str(HF))
    finally:
        fermo.set()


def _pip(st: dict, python: str, *argomenti: str, messaggio: str):
    st["messaggio"] = messaggio
    r = subprocess.run([python, "-m", "pip", "install", "--disable-pip-version-check", *argomenti],
                       capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip().splitlines()[-1] if (r.stderr or r.stdout) else "pip")


def _librerie_gpu(i: str, st: dict):
    st["progresso"] = 0.1
    _pip(st, sys.executable, "-r", str(RADICE / "requirements-gpu.txt"), messaggio="Scarico le librerie NVIDIA (circa 2 GB)…")


def _dizionario(i: str, st: dict):
    DIZ.mkdir(parents=True, exist_ok=True)
    dump = DIZ / "itwiktionary-latest-pages-articles.xml.bz2"
    req = urllib.request.Request(URL_DIZIONARIO, headers={"User-Agent": "AppApprendimentoGuidato/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r, open(dump.with_suffix(".parziale"), "wb") as out:
        tot = int(r.headers.get("Content-Length") or 0) or 72_000_000
        fatto = 0
        st["messaggio"] = "Scarico il Wikizionario (72 MB)…"
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            out.write(b)
            fatto += len(b)
            st["progresso"] = 0.6 * fatto / tot
    dump.with_suffix(".parziale").replace(dump)
    st.update(messaggio="Preparo il dizionario (circa 2 minuti)…", progresso=0.62)
    r = subprocess.run([sys.executable, "-I", str(RADICE / "strumenti" / "costruisci_dizionario.py"), str(dump)],
                       capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode != 0:
        raise RuntimeError("costruzione del dizionario non riuscita")
    dump.unlink(missing_ok=True)  # serve solo per costruire il database


def _chatterbox(i: str, st: dict):
    py = TTS / "Scripts" / "python.exe"
    if not py.exists():
        st.update(messaggio="Preparo l'ambiente per la voce…", progresso=0.02)
        base = getattr(sys, "_base_executable", sys.executable)
        subprocess.run([base, "-m", "venv", str(TTS)], check=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    st["progresso"] = 0.05
    _pip(st, str(py), "torch==2.6.0", "torchaudio==2.6.0", "--index-url", "https://download.pytorch.org/whl/cu124",
         messaggio="Scarico PyTorch per la scheda video (circa 3 GB, ci vuole un po')…")
    st["progresso"] = 0.45
    _pip(st, str(py), "chatterbox-tts", "soundfile", messaggio="Scarico Chatterbox…")
    st["progresso"] = 0.6
    _modello_hf(i, st, repo="ResembleAI/chatterbox", gb=3.0, da=0.6, a=1.0)
