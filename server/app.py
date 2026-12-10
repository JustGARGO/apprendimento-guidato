"""Server locale dell'App Apprendimento Guidato (FastAPI)."""
from __future__ import annotations

import asyncio
import json
import os
import sys
import re
import shutil
import threading
import time
import zipfile
from datetime import datetime, date
from pathlib import Path
from urllib.parse import unquote

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles

from lesson_parser import parse_file, leggi_front_matter
from dizionario import Dizionario
from stt import Trascrittore

RADICE = Path(__file__).resolve().parent.parent
WEB = RADICE / "web"
CORSI = RADICE / "corsi"
DATI = RADICE / "dati"
PROMPTS = RADICE / "prompts"
CONFIG_FILE = RADICE / "impostazioni_server.json"
VERSIONE = "0.1.0"

CONFIG_PREDEFINITA = {
    # porte registrate in "WorkspaceAIAgents\Porte di rete utilizzate.txt" (47341 e 47342)
    "porta": 47341,
    "porta_https": 47342,
    "https": True,
    "apri_browser": True,
    "whisper_modello": "large-v3-turbo",
    "whisper_modello_cpu": "small",
    "whisper_dispositivo": "auto",
    "whisper_calcolo_gpu": "int8_float16",
    "whisper_beam": 5,
    "whisper_precarica": True,
    "dizionario_online": True,
    "cartella_backup": str(RADICE / "backup"),
    "backup_automatico": True,
    "backup_da_tenere": 30,
    "backup_registrazioni": False,
    "aggiornamenti_repo": "",   # B51: "utente/nome-repository" su GitHub; vuoto = aggiornamenti spenti
    "aggiornamenti_token": "",  # solo per un repository privato: token di sola lettura
}

DATI_AMMESSI = {"profilo", "preset", "progresso", "risposte", "vocabolario", "tempo", "ripasso", "stili", "palestra"}

_lock_scrittura = threading.Lock()


# ------------------------------------------------------------------ utilita'

def carica_config() -> dict:
    cfg = dict(CONFIG_PREDEFINITA)
    if CONFIG_FILE.exists():
        try:
            cfg.update(json.loads(CONFIG_FILE.read_text(encoding="utf-8")))
        except Exception as e:
            print("Attenzione: impostazioni_server.json non valido:", e)
    else:
        salva_json(CONFIG_FILE, cfg)
    # le porte si possono cambiare anche senza toccare i file
    import os
    for var, chiave in (("APPRENDIMENTO_PORT", "porta"), ("APPRENDIMENTO_PORT_HTTPS", "porta_https")):
        if os.environ.get(var, "").isdigit():
            cfg[chiave] = int(os.environ[var])
    return cfg


def salva_json(percorso: Path, dati) -> None:
    percorso.parent.mkdir(parents=True, exist_ok=True)
    tmp = percorso.with_suffix(percorso.suffix + ".tmp")
    with _lock_scrittura:
        tmp.write_text(json.dumps(dati, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(percorso)


def leggi_json(percorso: Path, predefinito=None):
    try:
        return json.loads(percorso.read_text(encoding="utf-8"))
    except Exception:
        return predefinito


def ordine_naturale(s: str):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def dentro(base: Path, p: Path) -> Path:
    p = p.resolve()
    if base.resolve() not in p.parents and p != base.resolve():
        raise HTTPException(400, "Percorso non valido")
    return p


CFG = carica_config()
DATI.mkdir(exist_ok=True)
CORSI.mkdir(exist_ok=True)
(DATI / "registrazioni").mkdir(exist_ok=True)
dizionario = Dizionario(DATI)
trascrittore = Trascrittore(CFG, DATI / "registrazioni")

app = FastAPI(title="Apprendimento Guidato", version=VERSIONE)


@app.middleware("http")
async def no_cache(request: Request, call_next):
    resp = await call_next(request)
    p = request.url.path
    if p.startswith("/api/") or p.endswith((".js", ".css", ".html")) or p == "/":
        resp.headers["Cache-Control"] = "no-store"
    return resp


# ------------------------------------------------------------------ corsi

_cache_lezioni: dict[str, tuple[float, dict]] = {}


def cartella_corso(cid: str) -> Path:
    p = dentro(CORSI, CORSI / unquote(cid))
    if not p.is_dir():
        raise HTTPException(404, "Corso non trovato")
    return p


def file_lezioni(cartella: Path) -> list[Path]:
    out = []
    for f in cartella.iterdir():
        if f.is_file() and f.suffix.lower() in (".md", ".markdown", ".txt") and not f.name.startswith(("_", ".")) \
                and f.stem.lower() not in ("readme", "leggimi"):
            out.append(f)
    return out


def info_lezione_veloce(f: Path) -> dict:
    testo = f.read_text(encoding="utf-8", errors="replace")
    meta, corpo = leggi_front_matter(testo)
    numero = meta.get("numero")
    titolo = meta.get("titolo")
    m = re.search(r"^#\s+(.*)$", corpo, re.M)
    if m and not titolo:
        t = m.group(1).strip()
        mm = re.match(r"^lezione\s+(\d+)\s*[-–—:.]?\s*(.*)$", t, re.I)
        if mm:
            numero = numero if numero is not None else int(mm.group(1))
            titolo = mm.group(2).strip() or t
        else:
            titolo = t
    if numero is None:
        mm = re.search(r"(\d+)", f.stem)
        numero = int(mm.group(1)) if mm else None
    if not titolo:
        titolo = f"Lezione {numero}" if numero is not None else f.stem
    return {"id": f.stem, "file": f.name, "numero": numero, "titolo": titolo, "meta": meta}


def icona_lezione(cartella: Path, info: dict) -> str | None:
    ic = info["meta"].get("icona")
    if ic and (cartella / ic).is_file():
        return ic
    for est in (".svg", ".png", ".jpg", ".webp"):
        c = cartella / "icone" / f"{info['id']}{est}"
        if c.is_file():
            return f"icone/{c.name}"
    return None


MOTORI_SCARTATI = {"qwen"}  # B24: provato nel beta test e scartato; i file restano su disco ma non si usano
ORDINE_MOTORI = ["chatterbox", "", "elevenlabs"]


def motori_audio(d: Path) -> list[str]:
    """Versioni dell'audio di una lezione: "" = audio/<lezione>/manifest.json, altrimenti una sottocartella per motore.
    Dal B24 l'app usa una sola voce registrata (di preferenza Chatterbox) oppure la voce del computer."""
    if not d.is_dir():
        return []
    out = [""] if (d / "manifest.json").is_file() else []
    out += [x.name for x in d.iterdir() if x.is_dir() and (x / "manifest.json").is_file() and x.name not in MOTORI_SCARTATI]
    return sorted(out, key=lambda m: ORDINE_MOTORI.index(m) if m in ORDINE_MOTORI else 99)


def elenco_lezioni(cartella: Path) -> list[dict]:
    lezioni = [info_lezione_veloce(f) for f in file_lezioni(cartella)]
    lezioni.sort(key=lambda x: (x["numero"] if x["numero"] is not None else 10 ** 6, ordine_naturale(x["file"])))
    for l in lezioni:
        l["icona"] = icona_lezione(cartella, l)
        l["minuti_stimati"] = l["meta"].get("minuti_stimati")
        l["pdf"] = l["meta"].get("pdf") if l["meta"].get("pdf") and (cartella / l["meta"]["pdf"]).is_file() else None
        if not l["pdf"]:
            for c in (cartella / "pdf" / f"{l['id']}.pdf",):
                if c.is_file():
                    l["pdf"] = f"pdf/{c.name}"
        l["audio"] = bool(motori_audio(cartella / "audio" / l["id"]))
    return lezioni


def lezione_completa(cid: str, lid: str) -> dict:
    cartella = cartella_corso(cid)
    f = None
    for x in file_lezioni(cartella):
        if x.stem == lid:
            f = x
    if not f:
        raise HTTPException(404, "Lezione non trovata")
    chiave = str(f)
    mt = f.stat().st_mtime
    if chiave in _cache_lezioni and _cache_lezioni[chiave][0] == mt:
        return _cache_lezioni[chiave][1]
    ris = parse_file(f)
    info = info_lezione_veloce(f)
    ris["icona"] = icona_lezione(cartella, info)
    pdf = ris["meta"].get("pdf")
    if not (pdf and (cartella / pdf).is_file()):
        pdf = f"pdf/{lid}.pdf" if (cartella / "pdf" / f"{lid}.pdf").is_file() else None
    ris["pdf"] = pdf
    mappa = ris["meta"].get("mappa")
    if not (mappa and (cartella / mappa).is_file()):
        mappa = f"mappe/{lid}.pdf" if (cartella / "mappe" / f"{lid}.pdf").is_file() else None
    ris["mappa"] = mappa
    _cache_lezioni[chiave] = (mt, ris)
    return ris


@app.get("/api/corsi")
def api_corsi():
    out = []
    for d in sorted(CORSI.iterdir(), key=lambda p: ordine_naturale(p.name)):
        if not d.is_dir() or d.name.startswith(("_", ".")):
            continue
        meta = leggi_json(d / "corso.json", {}) or {}
        lez = elenco_lezioni(d)
        out.append({
            "id": d.name,
            "titolo": meta.get("titolo", d.name),
            "meta": meta,
            "lezioni": [{k: l[k] for k in ("id", "numero", "titolo", "minuti_stimati")} for l in lez],
            "icona": "icona.svg" if (d / "icona.svg").is_file() else None,
        })
    return out


@app.get("/api/corsi/{cid}")
def api_corso(cid: str):
    d = cartella_corso(cid)
    meta = leggi_json(d / "corso.json", {}) or {}
    return {"id": d.name, "titolo": meta.get("titolo", d.name), "meta": meta, "lezioni": elenco_lezioni(d)}


# ------------------------------------------------------------------ B27–B29: aggiungere e rinominare corsi e lezioni

ESTENSIONI_ARCHIVI = {".zip", ".rar", ".7z"}


def nome_sicuro(t: str, massimo: int = 80) -> str:
    """Nome valido per una cartella o un file di Windows."""
    t = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", t or "").strip().strip(".")
    t = re.sub(r"\s+", " ", t)
    return t[:massimo].strip() or "Senza nome"


def prossimo_numero_corso() -> int:
    numeri = [int(m.group(1)) for d in CORSI.iterdir() if d.is_dir() and (m := re.match(r"(\d+)\s", d.name))]
    return max(numeri, default=0) + 1


@app.post("/api/corsi")
async def api_crea_corso(request: Request):
    corpo = await request.json()
    titolo = nome_sicuro(corpo.get("titolo", ""))
    if not titolo or titolo == "Senza nome":
        raise HTTPException(400, "Manca il nome del corso")
    d = CORSI / f"{prossimo_numero_corso():02d} {titolo}"
    if d.exists():
        raise HTTPException(409, "Esiste già un corso con questo nome")
    d.mkdir(parents=True)
    salva_json(d / "corso.json", {"titolo": titolo, "in_preparazione": True, "creato_il": date.today().isoformat()})
    return {"id": d.name}


def _sostituisci_corso(x, vecchio: str, nuovo: str):
    """Rinomina l'id del corso dappertutto nei dati: chiavi e valori uguali, o chiavi tipo "corso|lezione|domanda"."""
    def cambia(t):
        if t == vecchio:
            return nuovo
        if isinstance(t, str) and t.startswith(vecchio + "|"):
            return nuovo + t[len(vecchio):]
        return t
    if isinstance(x, dict):
        return {cambia(k): _sostituisci_corso(v, vecchio, nuovo) for k, v in x.items()}
    if isinstance(x, list):
        return [_sostituisci_corso(v, vecchio, nuovo) for v in x]
    return cambia(x)


@app.post("/api/corsi/{cid}/rinomina")
async def api_rinomina_corso(cid: str, request: Request):
    d = cartella_corso(cid)
    corpo = await request.json()
    titolo = nome_sicuro(corpo.get("titolo", ""))
    if titolo == "Senza nome":
        raise HTTPException(400, "Manca il nome del corso")
    m = re.match(r"(\d+)\s", d.name)
    nuovo_nome = f"{m.group(1)} {titolo}" if m else titolo
    meta = leggi_json(d / "corso.json", {}) or {}
    meta["titolo"] = titolo
    salva_json(d / "corso.json", meta)
    if nuovo_nome != d.name:
        nuova = CORSI / nuovo_nome
        if nuova.exists():
            raise HTTPException(409, "Esiste già un corso con questo nome")
        _cache_lezioni.clear()
        try:
            d.rename(nuova)
        except OSError:
            raise HTTPException(409, "Non riesco a rinominare la cartella: forse è aperta in un altro programma (Esplora file?). Chiudila e riprova.")
        with _lock_scrittura:  # i dati salvati usano il nome della cartella come id del corso
            for f in DATI.glob("*.json"):
                dati = leggi_json(f, None)
                if dati is None:
                    continue
                nuovi = _sostituisci_corso(dati, d.name, nuovo_nome)
                if nuovi != dati:
                    tmp = f.with_suffix(".tmp")
                    tmp.write_text(json.dumps(nuovi, ensure_ascii=False, indent=1), encoding="utf-8")
                    tmp.replace(f)
    return {"id": nuovo_nome, "titolo": titolo}


def _estrai_archivio(arch: Path) -> str:
    """Estrae zip (sempre) e rar/7z (con 7-Zip, se c'è) in una cartella accanto; poi toglie l'archivio."""
    dest = arch.with_suffix("")
    dest.mkdir(exist_ok=True)
    try:
        if arch.suffix.lower() == ".zip":
            with zipfile.ZipFile(arch) as z:
                for info in z.infolist():
                    bersaglio = (dest / info.filename).resolve()
                    if dest.resolve() not in bersaglio.parents and bersaglio != dest.resolve():
                        continue  # percorsi strani dentro lo zip: li salto
                    z.extract(info, dest)
        else:
            sette = shutil.which("7z") or next((str(p) for p in (Path(r"C:\Program Files\7-Zip\7z.exe"),
                                                                 Path(r"C:\Program Files (x86)\7-Zip\7z.exe")) if p.is_file()), None)
            if not sette:
                dest.rmdir()
                return "non estratto: per gli archivi .rar e .7z serve 7-Zip"
            import subprocess
            r = subprocess.run([sette, "x", "-y", f"-o{dest}", str(arch)], capture_output=True, timeout=1800)
            if r.returncode != 0:
                return "non estratto: archivio danneggiato o protetto da password"
        arch.unlink()
        n = sum(1 for x in dest.rglob("*") if x.is_file())
        return f"estratto ({n} file)"
    except Exception as e:  # noqa: BLE001
        return f"non estratto: {e}"


@app.put("/api/corsi/{cid}/materiali")
async def api_carica_materiale(cid: str, request: Request, lezione: int, nome: str, pronta: int = 0):
    """Copia un file della lezione (corpo grezzo) in materiali/lezione-NN/, mantenendo le sottocartelle indicate nel nome.
    Con pronta=1 (B42, "lezioni già pronte") i file .md diventano direttamente corsi/<corso>/lezione-NN.md."""
    d = cartella_corso(cid)
    if lezione < 1 or lezione > 999:
        raise HTTPException(400, "Numero di lezione non valido")
    pezzi = [nome_sicuro(p, 120) for p in re.split(r"[\\/]+", nome) if p.strip() and p.strip() != ".."]
    if not pezzi:
        raise HTTPException(400, "Nome del file mancante")
    if pronta and pezzi[-1].lower().endswith((".md", ".txt")):
        f = d / f"lezione-{lezione:02d}{Path(pezzi[-1]).suffix.lower()}"
        if f.exists():
            shutil.copy2(f, f.with_name(f.name + ".prima"))  # la versione precedente non si perde
        f.write_bytes(await request.body())
        _cache_lezioni.clear()
        return {"ok": True, "byte": f.stat().st_size, "esito": "lezione pronta"}
    cartella = d / "materiali" / f"lezione-{lezione:02d}"
    f = dentro(cartella, cartella.joinpath(*pezzi)) if cartella.exists() else cartella.joinpath(*pezzi)
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + ".parziale")
    byte = 0
    with tmp.open("wb") as out:
        async for pezzo in request.stream():
            out.write(pezzo)
            byte += len(pezzo)
    tmp.replace(f)
    esito = _estrai_archivio(f) if f.suffix.lower() in ESTENSIONI_ARCHIVI else "copiato"
    meta = leggi_json(d / "corso.json", {}) or {}
    if lezione > int(meta.get("lezioni_previste") or 0):
        meta["lezioni_previste"] = lezione
        salva_json(d / "corso.json", meta)
    return {"ok": True, "byte": byte, "esito": esito}


@app.get("/api/corsi/{cid}/materiali")
def api_materiali(cid: str):
    d = cartella_corso(cid) / "materiali"
    out = []
    if d.is_dir():
        for c in sorted(d.iterdir(), key=lambda p: ordine_naturale(p.name)):
            m = re.match(r"lezione-(\d+)$", c.name)
            if not (c.is_dir() and m):
                continue
            files = [x for x in c.rglob("*") if x.is_file() and not x.name.endswith(".parziale")]
            out.append({"numero": int(m.group(1)), "file": [str(x.relative_to(c)).replace("\\", "/") for x in files][:200],
                        "quanti": len(files), "byte": sum(x.stat().st_size for x in files)})
    return {"lezioni": out}


@app.get("/api/corsi/{cid}/lezioni/{lid}")
def api_lezione(cid: str, lid: str):
    return lezione_completa(cid, lid)


@app.get("/api/corsi/{cid}/lezioni/{lid}/audio")
def api_audio(cid: str, lid: str, motore: str = ""):
    d = cartella_corso(cid) / "audio" / lid
    motori = motori_audio(d)
    if not motori:
        return {"segmenti": {}, "motori": [], "motore": None, "cartella": f"audio/{lid}"}
    scelto = motore if motore in motori else motori[0]  # la voce chiesta, altrimenti la migliore (Chatterbox se c'e')
    m = leggi_json(d / scelto / "manifest.json", None) or {"segmenti": {}}
    m.update({"motori": motori, "motore": scelto, "cartella": f"audio/{lid}" + (f"/{scelto}" if scelto else "")})
    return m


@app.get("/api/corsi/{cid}/domande")
def api_domande(cid: str):
    d = cartella_corso(cid)
    out = []
    for l in elenco_lezioni(d):
        try:
            lz = lezione_completa(cid, l["id"])
        except Exception as e:
            out.append({"id": l["id"], "numero": l["numero"], "titolo": l["titolo"], "domande": [], "errore": str(e)})
            continue
        dom = []
        for b in lz["blocchi"]:
            if b["tipo"] == "paragrafo":
                for q in b.get("domande", []):
                    dom.append({"id": q["id"], "tipo": "paragrafo", "blocco": b["id"],
                                "paragrafo": f"{l['numero']}.{b['numero']}" if l["numero"] is not None else str(b["numero"]),
                                "paragrafo_titolo": b["titolo"], "testo": q["testo"]})
            elif b["tipo"] == "esame":
                for q in b.get("domande", []):
                    dom.append({"id": q["id"], "tipo": "esame", "blocco": "esame", "testo": q["testo"]})
        out.append({"id": l["id"], "numero": l["numero"], "titolo": l["titolo"], "domande": dom})
    return out


def voci_corso(cid: str | None) -> dict:
    voci: dict[str, dict] = {}
    if not cid:
        return voci
    try:
        d = cartella_corso(cid)
    except HTTPException:
        return voci
    diz = leggi_json(d / "dizionario.json", {}) or {}
    for k, v in diz.items():
        if isinstance(v, str):
            v = {"definizione": v}
        voci[k.lower()] = {"termine": k, "definizione": v.get("definizione", ""), "esempio": v.get("esempio"),
                           "fonte": "Dizionario del corso"}
    for l in elenco_lezioni(d):
        try:
            lz = lezione_completa(cid, l["id"])
        except Exception:
            continue
        for b in lz["blocchi"]:
            if b["tipo"] == "glossario":
                for g in b["gruppi"]:
                    for v in g["voci"]:
                        voci.setdefault(v["termine"].lower(), {
                            "termine": v["termine"], "definizione": v["definizione"],
                            "fonte": f"Glossario – Lezione {l['numero']}"})
    return voci


@app.get("/api/dizionario")
def api_dizionario(parola: str, corso: str | None = None):
    return dizionario.cerca(parola, voci_corso(corso), online=CFG.get("dizionario_online", True))


# ------------------------------------------------------------------ PDF -> immagine

@app.get("/api/corsi/{cid}/pdf-pagina")
def api_pdf_pagina(cid: str, file: str, pagina: int, larghezza: int = 1000):
    d = cartella_corso(cid)
    pdf = dentro(d, d / file)
    if not pdf.is_file():
        raise HTTPException(404, "PDF non trovato")
    larghezza = max(300, min(4000, larghezza))  # B46: fino a 4000 px per lo zoom
    cache = d / ".cache" / f"{pdf.stem}-p{pagina}-w{larghezza}.png"
    if not cache.is_file() or cache.stat().st_mtime < pdf.stat().st_mtime:
        try:
            import pymupdf as fitz
        except ImportError:
            import fitz  # type: ignore
        doc = fitz.open(str(pdf))
        try:
            if pagina < 1 or pagina > doc.page_count:
                raise HTTPException(404, "Pagina inesistente")
            pg = doc[pagina - 1]
            zoom = larghezza / pg.rect.width
            pix = pg.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
            cache.parent.mkdir(exist_ok=True)
            pix.save(str(cache))
        finally:
            doc.close()
    return FileResponse(cache, media_type="image/png", headers={"Cache-Control": "max-age=86400"})


@app.get("/api/corsi/{cid}/pdf-info")
def api_pdf_info(cid: str, file: str):
    d = cartella_corso(cid)
    pdf = dentro(d, d / file)
    if not pdf.is_file():
        raise HTTPException(404, "PDF non trovato")
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz  # type: ignore
    with fitz.open(str(pdf)) as doc:
        return {"pagine": doc.page_count}


# ------------------------------------------------------------------ B34: componenti da scaricare

import requisiti  # noqa: E402


# ------------------------------------------------------------------ B51: aggiornamenti da GitHub

import aggiornamenti  # noqa: E402


@app.get("/api/aggiornamenti")
def api_aggiornamenti(forza: int = 0):
    return aggiornamenti.controlla(CFG, bool(forza))


@app.post("/api/aggiornamenti/installa")
async def api_aggiornamenti_installa(request: Request):
    if not dal_computer(request):
        raise HTTPException(403, "L'aggiornamento si fa dal computer su cui gira l'app")
    crea_backup("prima dell'aggiornamento", "prima-aggiornamento")
    return await asyncio.to_thread(aggiornamenti.installa, CFG)


@app.put("/api/aggiornamenti/repo")
async def api_aggiornamenti_repo(request: Request):
    if not dal_computer(request):
        raise HTTPException(403, "Si cambia solo dal computer su cui gira l'app")
    v = (await request.json()).get("repo", "").strip()
    v = v.replace("https://github.com/", "").strip("/").removesuffix(".git")
    if v and not re.fullmatch(r"[\w.-]+/[\w.-]+", v):
        raise HTTPException(400, "Scrivi il repository come utente/nome")
    CFG["aggiornamenti_repo"] = v
    salva_json(CONFIG_FILE, CFG)
    return aggiornamenti.controlla(CFG, True)


@app.get("/api/requisiti")
def api_requisiti():
    return requisiti.riepilogo(CFG.get("vram_manuale"))


@app.post("/api/requisiti/scarica")
async def api_requisiti_scarica(request: Request):
    corpo = await request.json()
    validi = {c["id"] for c in requisiti.componenti()}
    ids = [i for i in corpo.get("ids", []) if i in validi]
    if not ids:
        raise HTTPException(400, "Niente da scaricare")
    requisiti.avvia(ids)
    return requisiti.riepilogo(CFG.get("vram_manuale"))


@app.put("/api/requisiti/vram")
async def api_requisiti_vram(request: Request):
    """Memoria della scheda video indicata a mano (se il controllo automatico non la trova). null = non lo so."""
    v = (await request.json()).get("vram_gb")
    CFG["vram_manuale"] = float(v) if v not in (None, "") else None
    salva_json(CONFIG_FILE, CFG)
    return requisiti.riepilogo(CFG.get("vram_manuale"))


# ------------------------------------------------------------------ B41/B42: stili delle lezioni e prompt per creare i corsi

STILI = RADICE / "stili"


@app.put("/api/stili/{sid}/prompt")
async def api_stile_prompt(sid: str, request: Request):
    """Salva il prompt di uno stile in stili/<id>.md (così un LLM sul computer lo può leggere)."""
    if not re.fullmatch(r"[\w-]+", sid):
        raise HTTPException(400)
    testo = (await request.body()).decode("utf-8")
    STILI.mkdir(parents=True, exist_ok=True)
    f = STILI / f"{sid}.md"
    f.write_text(testo, encoding="utf-8")
    return {"ok": True, "percorso": str(f), "relativo": f.relative_to(RADICE).as_posix()}


@app.get("/api/percorsi")
def api_percorsi(corso: str = ""):
    """Percorsi assoluti utili per i prompt destinati a un LLM che lavora sul computer."""
    d = {"app": str(RADICE), "formato": str(RADICE / "template" / "FORMATO_LEZIONE.md"),
         "esempio": str(RADICE / "template" / "lezione-esempio.md"), "generale": str(RADICE / "PROMPT_GENERAZIONE_CORSO.md"),
         "profilo_linguistico": str(RADICE / "template" / "PROFILO_LINGUISTICO.md"), "stili": str(STILI),
         "vocabolario": str(DATI / "vocabolario.json"), "genera_audio": str(RADICE / "strumenti" / "genera_audio.py")}
    if corso:
        c = dentro(CORSI, CORSI / corso)
        d.update({"corso": str(c), "materiali": str(c / "materiali")})
    return d


@app.put("/api/corsi/{cid}/prompt-avvio")
async def api_prompt_avvio(cid: str, request: Request):
    c = dentro(CORSI, CORSI / cid)
    if not c.is_dir():
        raise HTTPException(404)
    f = c / "PROMPT_AVVIO.md"
    f.write_text((await request.body()).decode("utf-8"), encoding="utf-8")
    return {"ok": True, "percorso": str(f)}


# ------------------------------------------------------------------ dati utente

@app.get("/api/dati/{nome}")
def api_dati_get(nome: str):
    if nome not in DATI_AMMESSI:
        raise HTTPException(404)
    return JSONResponse(leggi_json(DATI / f"{nome}.json", None))


@app.put("/api/dati/{nome}")
async def api_dati_put(nome: str, request: Request):
    if nome not in DATI_AMMESSI or nome == "tempo":
        raise HTTPException(404)
    dati = await request.json()
    salva_json(DATI / f"{nome}.json", dati)
    return {"ok": True}


@app.get("/api/palestra/parole")
def api_palestra_parole():
    """B68: database della Palestra delle parole (web/parole/fase-NN.json: dentro web/ così arriva anche con l’aggiornamento dalla 1.1.0), tutte le fasi in ordine."""
    fasi = []
    for f in sorted((RADICE / "web" / "parole").glob("fase-*.json")):
        try:
            fasi.append(json.loads(f.read_text(encoding="utf-8")))
        except Exception:  # noqa: BLE001
            continue
    fasi.sort(key=lambda x: x.get("fase", 0))
    return JSONResponse({"fasi": fasi})


@app.post("/api/tempo")
async def api_tempo(request: Request):
    """Somma secondi di studio attivo. Corpo: {data, corso, lezione, secondi} oppure una lista."""
    corpo = await request.body()
    try:
        voci = json.loads(corpo.decode("utf-8") or "[]")
    except Exception:
        raise HTTPException(400)
    if isinstance(voci, dict):
        voci = [voci]
    f = DATI / "tempo.json"
    with _lock_scrittura:
        t = leggi_json(f, {}) or {}
        for v in voci:
            sec = int(v.get("secondi", 0))
            if sec <= 0 or sec > 3600:
                continue
            g = v.get("data") or date.today().isoformat()
            giorno = t.setdefault(g, {"totale": 0, "corsi": {}})
            giorno["totale"] += sec
            c = v.get("corso") or "_altro"
            corso = giorno["corsi"].setdefault(c, {"totale": 0, "lezioni": {}})
            corso["totale"] += sec
            l = v.get("lezione")
            if l:
                corso["lezioni"][l] = corso["lezioni"].get(l, 0) + sec
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(t, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(f)
    return {"ok": True, "oggi": t.get(date.today().isoformat(), {}).get("totale", 0)}


# ------------------------------------------------------------------ prompt

@app.get("/api/prompts/{nome}")
def api_prompt(nome: str):
    if not re.fullmatch(r"[\w-]+", nome):
        raise HTTPException(400)
    f = PROMPTS / f"{nome}.md"
    if not f.is_file():
        raise HTTPException(404, "Prompt non trovato")
    righe = [r for r in f.read_text(encoding="utf-8").splitlines() if not r.startswith("%%")]
    return PlainTextResponse("\n".join(righe).strip() + "\n")


# ------------------------------------------------------------------ trascrizione

@app.get("/api/stt/info")
def api_stt_info():
    return trascrittore.info()


@app.post("/api/stt/carica")
def api_stt_carica():
    trascrittore.carica_in_background()
    return trascrittore.info()


@app.post("/api/stt/gpu")
async def api_stt_gpu(request: Request):
    """B1: chiamato da strumenti/genera_audio.py per lasciare la scheda video al modello vocale."""
    try:
        dati = await request.json()
    except Exception:
        dati = {}
    return trascrittore.libera_gpu(bool(dati.get("libera", True)), str(dati.get("motivo") or "generazione dell'audio"))


@app.post("/api/stt/nuova")
async def api_stt_nuova(request: Request):
    try:
        info = await request.json()
    except Exception:
        info = {}
    s = trascrittore.nuova(info or {})
    return {"id": s.id, "whisper": trascrittore.info()}


@app.post("/api/stt/{sid}/pezzo")
async def api_stt_pezzo(sid: str, request: Request):
    dati = await request.body()
    if not trascrittore.pezzo(sid, dati):
        raise HTTPException(404, "Sessione non trovata o chiusa")
    return {"ok": True}


@app.get("/api/stt/{sid}")
def api_stt_stato(sid: str):
    s = trascrittore.sessioni.get(sid)
    if not s:
        raise HTTPException(404)
    return s.stato()


@app.post("/api/stt/{sid}/stop")
def api_stt_stop(sid: str):
    s = trascrittore.ferma(sid)
    if not s:
        raise HTTPException(404)
    return s.stato()


# ------------------------------------------------------------------ backup

TIPI_BACKUP = ("manuali", "automatici")


def cartella_backup(tipo: str | None = None) -> Path:
    """B35: i backup stanno in due sottocartelle, "manuali" e "automatici"."""
    p = Path(CFG.get("cartella_backup") or (RADICE / "backup"))
    for t in TIPI_BACKUP:
        (p / t).mkdir(parents=True, exist_ok=True)
    # i backup vecchi (nella cartella principale) vanno nella sottocartella giusta
    for z in p.glob("*.zip"):
        t = "manuali" if "_manuale" in z.name else "automatici"
        try:
            z.replace(p / t / z.name)
        except Exception:
            pass
    return p / tipo if tipo else p


def _etichetta_sicura(testo: str) -> str:
    t = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", testo or "").strip().strip(".")
    return re.sub(r"\s+", " ", t)[:60]


def crea_backup(motivo: str = "manuale", etichetta: str = "") -> Path:
    tipo = "manuali" if motivo == "manuale" else "automatici"
    nome = _etichetta_sicura(etichetta) or motivo
    dest = cartella_backup(tipo) / f"{datetime.now():%Y-%m-%d_%H-%M-%S}_{nome}.zip"
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for f in DATI.rglob("*"):
            if not f.is_file() or f.suffix == ".tmp":
                continue
            rel = f.relative_to(DATI)
            if rel.parts[0] in ("certificato", "dizionario_offline"):  # il dizionario (132 MB) si riscarica
                continue
            if rel.parts[0] == "registrazioni" and not CFG.get("backup_registrazioni"):
                continue
            z.write(f, str(rel))
    # tieni solo gli ultimi N backup automatici (quelli fatti a mano non si cancellano mai da soli)
    tutti = sorted(cartella_backup("automatici").glob("*.zip"))
    for vecchio in tutti[:-int(CFG.get("backup_da_tenere", 30))]:
        try:
            vecchio.unlink()
        except Exception:
            pass
    return dest


def backup_automatico():
    if not CFG.get("backup_automatico", True):
        return
    oggi = datetime.now().strftime("%Y-%m-%d")
    if any(p.name.startswith(oggi) and "automatico" in p.name for p in cartella_backup("automatici").glob("*.zip")):
        return
    if any(DATI.glob("*.json")):
        crea_backup("automatico")


def _file_backup(tipo: str, nome: str) -> Path:
    if tipo not in TIPI_BACKUP:
        raise HTTPException(400, "Tipo di backup sconosciuto")
    c = cartella_backup(tipo)
    return dentro(c, c / nome)


@app.get("/api/backup")
def api_backup_elenco():
    c = cartella_backup()
    elenco = []
    for tipo in TIPI_BACKUP:
        for p in cartella_backup(tipo).glob("*.zip"):
            m = re.match(r"^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-\d{2}_(.*)\.zip$", p.name)
            elenco.append({"tipo": tipo, "nome": p.name, "etichetta": m.group(4) if m else p.stem,
                           "dimensione": p.stat().st_size,
                           "data": f"{m.group(1)}T{m.group(2)}:{m.group(3)}" if m else datetime.fromtimestamp(p.stat().st_mtime).isoformat()})
    elenco.sort(key=lambda x: x["nome"], reverse=True)
    return {"cartella": str(c), "backup": elenco}


@app.post("/api/backup")
async def api_backup_crea(request: Request):
    try:
        corpo = await request.json()
    except Exception:
        corpo = {}
    p = crea_backup("manuale", (corpo or {}).get("etichetta", ""))
    return {"ok": True, "nome": p.name}


@app.post("/api/backup/rinomina")
async def api_backup_rinomina(request: Request):
    corpo = await request.json()
    f = _file_backup(corpo.get("tipo", ""), corpo.get("nome", ""))
    if not f.is_file():
        raise HTTPException(404, "Backup non trovato")
    etichetta = _etichetta_sicura(corpo.get("etichetta", ""))
    if not etichetta:
        raise HTTPException(400, "Scrivi un nome")
    m = re.match(r"^(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})_", f.name)
    nuovo = f.with_name(f"{m.group(1) if m else datetime.now().strftime('%Y-%m-%d_%H-%M-%S')}_{etichetta}.zip")
    if nuovo.exists() and nuovo != f:
        raise HTTPException(400, "Esiste già un backup con questo nome")
    f.rename(nuovo)
    return {"ok": True, "nome": nuovo.name}


@app.post("/api/backup/ripristina")
async def api_backup_ripristina(request: Request):
    corpo = await request.json()
    nome = corpo.get("nome", "")
    f = _file_backup(corpo.get("tipo", "manuali"), nome)
    if not f.is_file():
        raise HTTPException(404, "Backup non trovato")
    crea_backup("prima-del-ripristino")
    with zipfile.ZipFile(f) as z:
        for n in z.namelist():
            dest = dentro(DATI, DATI / n)
            dest.parent.mkdir(parents=True, exist_ok=True)
            with z.open(n) as src, open(dest, "wb") as out:
                shutil.copyfileobj(src, out)
    return {"ok": True}


@app.put("/api/config")
async def api_config(request: Request):
    """Modifica alcune impostazioni del server (cartella backup, dizionario online, whisper)."""
    corpo = await request.json()
    ammessi = {"cartella_backup", "backup_automatico", "backup_registrazioni", "dizionario_online",
               "whisper_modello", "whisper_dispositivo", "whisper_modello_cpu"}
    for k, v in corpo.items():
        if k in ammessi:
            CFG[k] = v
    if "cartella_backup" in corpo:
        try:
            Path(CFG["cartella_backup"]).mkdir(parents=True, exist_ok=True)
        except Exception as e:
            raise HTTPException(400, f"Cartella non valida: {e}")
    salva_json(CONFIG_FILE, CFG)
    return {k: CFG[k] for k in ammessi}


# ------------------------------------------------------------------ sistema

def dal_computer(request: Request) -> bool:
    """Vero se la richiesta arriva da questo computer (non da un telefono in rete)."""
    return (request.client.host if request.client else "") in ("127.0.0.1", "::1", "localhost")


SCRIPT_SCEGLI_CARTELLA = r"""
import sys, tkinter as tk
from tkinter import filedialog
r = tk.Tk(); r.withdraw(); r.attributes("-topmost", True)
p = filedialog.askdirectory(parent=r, initialdir=sys.argv[1] if len(sys.argv) > 1 else None, title=sys.argv[2] if len(sys.argv) > 2 else "Scegli una cartella", mustexist=False)
print(p or "")
"""


SCRIPT_SCEGLI_CARTELLA_PS = (
    "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; "
    "if ($args[0]) { $d.SelectedPath = $args[0] }; $d.Description = $args[1]; $d.ShowNewFolderButton = $true; "
    "$f = New-Object System.Windows.Forms.Form -Property @{TopMost = $true}; "
    "if ($d.ShowDialog($f) -eq 'OK') { [Console]::OutputEncoding = [Text.Encoding]::UTF8; $d.SelectedPath }")


@app.post("/api/sistema/scegli-cartella")
async def api_scegli_cartella(request: Request):
    """Apre la finestra di Windows per scegliere una cartella (B35). Funziona solo dal computer stesso."""
    if not dal_computer(request):
        raise HTTPException(403, "La cartella si può scegliere solo dal computer, non da un altro dispositivo.")
    corpo = await request.json()
    import subprocess
    iniziale, titolo = corpo.get("iniziale") or "", corpo.get("titolo") or "Scegli una cartella"
    import importlib.util
    if importlib.util.find_spec("tkinter"):
        cmd = [sys.executable, "-c", SCRIPT_SCEGLI_CARTELLA, iniziale, titolo]
    else:  # B54: il Python privato dell'app non ha tkinter → finestra di Windows (PowerShell)
        cmd = ["powershell", "-NoProfile", "-STA", "-Command", SCRIPT_SCEGLI_CARTELLA_PS, iniziale, titolo]
    r = await asyncio.to_thread(subprocess.run, cmd, capture_output=True, text=True, timeout=600,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    p = (r.stdout or "").strip()
    return {"cartella": str(Path(p)) if p else ""}


def cartella_da_aprire(cosa: str) -> Path:
    if cosa == "backup":
        return cartella_backup()
    if cosa == "modelli":
        return RADICE / "modelli"
    if cosa == "app":
        return RADICE
    tipo, _, cid = cosa.partition(":")
    if tipo in ("materiali", "grezzi", "corso") and cid:
        base = dentro(CORSI, CORSI / cid)
        return base if tipo == "corso" else base / "materiali"
    raise HTTPException(400, "Cartella sconosciuta")


@app.post("/api/sistema/apri-cartella")
async def api_apri_cartella(request: Request):
    """Apre una cartella dell'app in Esplora file (solo dal computer stesso)."""
    if not dal_computer(request):
        raise HTTPException(403, "Le cartelle si possono aprire solo dal computer.")
    corpo = await request.json()
    p = cartella_da_aprire(corpo.get("cosa", ""))
    p.mkdir(parents=True, exist_ok=True)
    os.startfile(str(p))  # type: ignore[attr-defined]
    return {"ok": True, "cartella": str(p)}


def ip_principale() -> str | None:
    import socket
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # nessun pacchetto viene inviato: serve solo a sapere quale scheda di rete si usa
        ip = s.getsockname()[0]
        s.close()
        return ip if not ip.startswith("127.") else None
    except Exception:
        return None


def indirizzi_locali() -> list[str]:
    import socket
    ips = set()
    p = ip_principale()
    if p:
        ips.add(p)
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            ips.add(ip)
    except Exception:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


STATO_SERVER = {"https_attivo": False}


@app.get("/api/sistema")
def api_sistema():
    return {
        "versione": VERSIONE,
        "ips": indirizzi_locali(),
        "ip_consigliato": ip_principale(),
        "porta": CFG["porta"],
        "porta_https": CFG["porta_https"],
        "https_attivo": STATO_SERVER["https_attivo"],
        "whisper": trascrittore.info(),
        "config": {k: CFG.get(k) for k in ("cartella_backup", "backup_automatico", "backup_registrazioni",
                                           "dizionario_online", "whisper_modello", "whisper_dispositivo",
                                           "whisper_modello_cpu")},
        "oggi": date.today().isoformat(),
        "ora": datetime.now().isoformat(timespec="seconds"),
    }


# ------------------------------------------------------------------ file statici

app.mount("/corsi", StaticFiles(directory=str(CORSI)), name="corsi")


@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


app.mount("/", StaticFiles(directory=str(WEB)), name="web")
