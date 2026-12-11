"""Genera l'audio di una lezione con la voce clonata: UN file per ogni frase, con la "regia vocale".

Uso (ogni motore ha il suo ambiente Python in .tts\\):
  .tts\\chatterbox\\Scripts\\python.exe strumenti\\genera_audio.py chatterbox "corsi\\01 Psicologia generale\\lezione-01.md" [--blocchi p1,p2] [--forza]
  .tts\\qwen\\Scripts\\python.exe       strumenti\\genera_audio.py qwen       "corsi\\01 Psicologia generale\\lezione-01.md" [--blocchi p1,p2]

Risultato: corsi/<corso>/audio/<lezione>/<motore>/<id-frase>.mp3 + manifest.json
  manifest = {"motore": ..., "segmenti": {id: {file, hash, stile, velocita, pausa_dopo}}}
Gli ID delle frasi sono quelli del parser dell'app (server/lesson_parser.py), quindi coincidono con il testo a schermo.
Una frase già generata con lo stesso testo e lo stesso stile non viene rifatta (salvo --forza).

Regia vocale (TODO, sezione W): ogni frase riceve uno stile in base alla parte del paragrafo in cui si trova.
  - Chatterbox: lo stile cambia "exaggeration" (espressività) e "cfg_weight" (più basso = più lento e scandito).
  - Qwen3-TTS (modello Base, clonazione): non ha controlli di espressività, lo stile agisce su velocità e pause.
  - In entrambi i casi "velocita" e "pausa_dopo" sono applicate dal lettore dell'app.
Si può correggere a mano una frase con audio/<lezione>/regia.json: {"p1-3": {"stile": "enfasi"}, "p2-7": {"pausa_dopo": 1200}}
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

RADICE = Path(__file__).resolve().parent.parent
os.environ.setdefault("HF_HUB_CACHE", str(RADICE / "modelli" / "huggingface"))  # B34: modelli nella cartella dell'app
sys.path.insert(0, str(RADICE / "server"))
from lesson_parser import parse_file  # noqa: E402

VOCE_WAV = RADICE / "strumenti" / "voce" / "riferimento.wav"
VOCE_TXT = RADICE / "strumenti" / "voce" / "riferimento.txt"

# REGIA VOCALE DI BASE (B26). stile -> parametri.
#   exaggeration / cfg_weight: come Chatterbox genera la frase (cambiarli = rigenerare la frase);
#     exaggeration più alta = più espressiva; cfg_weight più basso = ritmo più posato.
#   velocita: moltiplicatore applicato dal lettore (0.92 = un po' più lenta); pausa_dopo: ms in più dopo la frase.
#   velocita e pausa_dopo si aggiornano nel manifest senza rigenerare l'audio.
STILI = {
    "normale":     {"exaggeration": 0.50, "cfg_weight": 0.50, "velocita": 1.00, "pausa_dopo": 0},
    "titolo":      {"exaggeration": 0.45, "cfg_weight": 0.50, "velocita": 0.92, "pausa_dopo": 900},
    "domanda":     {"exaggeration": 0.60, "cfg_weight": 0.45, "velocita": 0.96, "pausa_dopo": 700},
    "domanda_par": {"exaggeration": 0.60, "cfg_weight": 0.42, "velocita": 0.94, "pausa_dopo": 1200},
    "enfasi":      {"exaggeration": 0.68, "cfg_weight": 0.38, "velocita": 0.90, "pausa_dopo": 900},
    "definizione": {"exaggeration": 0.62, "cfg_weight": 0.42, "velocita": 0.93, "pausa_dopo": 350},
    "esempio":     {"exaggeration": 0.55, "cfg_weight": 0.50, "velocita": 1.02, "pausa_dopo": 250},
    "riassunto":   {"exaggeration": 0.45, "cfg_weight": 0.45, "velocita": 0.92, "pausa_dopo": 700},
    "calmo":       {"exaggeration": 0.40, "cfg_weight": 0.45, "velocita": 0.96, "pausa_dopo": 400},
}
# B47: se manca la voce caratterizzante di uno stile, si usa quella di uno stile simile
RIPIEGO_VOCI = {"domanda_par": "domanda", "domanda": "domanda_par", "calmo": "riassunto", "definizione": "enfasi"}
# parte del paragrafo -> stile
STILE_PARTE = {"titolo": "titolo", "domanda": "domanda_par", "risposta_breve": "enfasi", "in_breve": "riassunto",
               "esempio": "esempio", "domande": "domanda_par", "spiegazione": "normale"}
# frasi che danno una definizione o un nome: si dicono con più peso
RE_DEFINIZIONE = re.compile(r"\b(si chiama|si chiamano|vuol dire|significa|in altre parole|è detto|è detta|"
                            r"viene chiamat[oa]|il punto (chiave|importante)|ricorda)\b", re.I)
RE_ESEMPIO = re.compile(r"^(Per esempio|Ad esempio|Immagina|Pensa a|Prova a pensare|Facciamo un esempio)\b")
RE_CIFRE = re.compile(r"\d")


# ------------------------------------------------------------------ testo per la voce

UNITA = ["zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove", "dieci", "undici",
         "dodici", "tredici", "quattordici", "quindici", "sedici", "diciassette", "diciotto", "diciannove"]
DECINE = ["", "", "venti", "trenta", "quaranta", "cinquanta", "sessanta", "settanta", "ottanta", "novanta"]


def numero_in_lettere(n: int) -> str:
    if n < 20:
        return UNITA[n]
    if n < 100:
        d, u = divmod(n, 10)
        p = DECINE[d]
        if u in (1, 8):
            p = p[:-1]
        return p + (("tré" if u == 3 else UNITA[u]) if u else "")
    if n < 1000:
        c, r = divmod(n, 100)
        p = "cento" if c == 1 else UNITA[c] + "cento"
        if r and r // 10 == 8:
            p = p[:-1]
        return p + (numero_in_lettere(r) if r else "")
    if n < 1_000_000:
        m, r = divmod(n, 1000)
        p = "mille" if m == 1 else numero_in_lettere(m) + "mila"
        return p + (numero_in_lettere(r) if r else "")
    return str(n)


def per_la_voce(t: str) -> str:
    """Prepara il testo per il modello: numeri in lettere, simboli letti, niente caratteri strani."""
    t = t.replace("–", ",").replace("—", ",").replace("…", "...")
    t = re.sub(r"\s*/\s*", " o ", t)
    t = re.sub(r"\s*\((.*?)\)", r", \1,", t)         # le parentesi diventano una piccola pausa
    t = re.sub(r"\b(\d+),(\d+)\b", lambda m: f"{numero_in_lettere(int(m.group(1)))} virgola {m.group(2)}", t)
    t = re.sub(r"\b\d{1,6}\b", lambda m: numero_in_lettere(int(m.group(0))), t)
    t = t.replace('"', "").replace("«", "").replace("»", "").replace("“", "").replace("”", "")
    t = re.sub(r"\s*,\s*([,.;:!?])", r"\1", t)
    t = re.sub(r",\s*,", ",", t)
    t = re.sub(r"([!?])\s*,", r"\1", t)
    t = re.sub(r"\s+", " ", t).strip(" ,")
    if t and t[-1] not in ".!?":
        t += "."
    return t


def spezza(t: str, massimo: int = 230) -> list[str]:
    """Le frasi molto lunghe vengono divise in parti (su ; : o virgola) per non far 'sbandare' il modello."""
    if len(t) <= massimo:
        return [t]
    pezzi, cur = [], ""
    for p in re.split(r"(?<=[;:,])\s+", t):
        if cur and len(cur) + len(p) + 1 > massimo:
            pezzi.append(cur)
            cur = p
        else:
            cur = (cur + " " + p).strip()
    if cur:
        pezzi.append(cur)
    return pezzi


# ------------------------------------------------------------------ regia

def segmenti_con_stile(lezione: dict, blocchi: set[str] | None) -> list[dict]:
    out = []
    for b in lezione["blocchi"]:
        if blocchi and b["id"] not in blocchi:
            continue
        parte_di = {}
        if b["tipo"] == "paragrafo":
            for sid in re.findall(r'data-seg="([^"]+)"', b.get("titolo_html", "")):
                parte_di[sid] = "titolo"
            for k, h in b.get("parti", {}).items():
                for sid in re.findall(r'data-seg="([^"]+)"', h):
                    parte_di[sid] = k
            for q in b.get("domande", []):
                for sid in re.findall(r'data-seg="([^"]+)"', q.get("html", "")):
                    parte_di[sid] = "domande"
        html_seg = html_dei_segmenti(b)
        for s in b.get("segmenti", []):
            parte = parte_di.get(s["id"], "spiegazione")
            stile = STILE_PARTE.get(parte, "normale")
            t = s["testo"].strip()
            if stile in ("normale", "esempio") and t.endswith("?"):
                stile = "domanda"
            elif stile == "normale" and RE_DEFINIZIONE.search(t):
                stile = "definizione"   # frase che dà un nome o un significato
            rit = {}
            if stile == "normale" and 'class="kw"' in html_seg.get(s["id"], ""):
                rit["velocita"] = 0.96  # contiene una parola chiave in grassetto: solo un po' più piano
            out.append({**s, "blocco": b["id"], "parte": parte, "stile": stile, "ritocchi": rit})
    # ritocchi che non cambiano l'audio (solo velocità e pause del lettore)
    for i, s in enumerate(out):
        if RE_CIFRE.search(s["testo"]) and s["stile"] in ("normale", "definizione", "esempio"):
            s["ritocchi"]["velocita"] = 0.94          # date e numeri: un po' più piano, si capiscono meglio
        if i and RE_ESEMPIO.match(s["testo"].strip()) and out[i - 1]["blocco"] == s["blocco"]:
            prec = out[i - 1]                          # piccola attesa prima di un esempio
            prec["ritocchi"]["pausa_dopo"] = max(prec["ritocchi"].get("pausa_dopo", 0), STILI[prec["stile"]]["pausa_dopo"] + 400)
        if i + 1 < len(out) and out[i + 1]["blocco"] == s["blocco"] and out[i + 1]["parte"] != s["parte"]:
            s["ritocchi"]["pausa_dopo"] = max(s["ritocchi"].get("pausa_dopo", 0), STILI[s["stile"]]["pausa_dopo"], 500)
    return out


def html_dei_segmenti(b: dict) -> dict:
    """id della frase -> pezzo di HTML della frase (per vedere le parole chiave in grassetto)."""
    tutto = b.get("titolo_html", "") + "".join(b.get("parti", {}).values()) + b.get("html", "") \
        + "".join(q.get("html", "") for q in b.get("domande", []))
    pezzi = re.split(r'(?=data-seg=")', tutto)
    out = {}
    for p in pezzi:
        m = re.match(r'data-seg="([^"]+)"', p)
        if m:
            out[m.group(1)] = p
    return out


# ------------------------------------------------------------------ audio

def normalizza(wav: np.ndarray, sr: int) -> np.ndarray:
    """Toglie il silenzio iniziale/finale e porta tutte le frasi allo stesso volume."""
    wav = wav.astype(np.float32).flatten()
    soglia = 0.01 * (np.abs(wav).max() or 1)
    idx = np.where(np.abs(wav) > soglia)[0]
    if len(idx):
        a = max(0, idx[0] - int(0.04 * sr))
        b = min(len(wav), idx[-1] + int(0.12 * sr))
        wav = wav[a:b]
    rms = np.sqrt(np.mean(wav ** 2)) or 1e-6
    wav = wav * (10 ** (-20 / 20) / rms)          # -20 dBFS di media
    picco = np.abs(wav).max()
    if picco > 0.95:
        wav = wav * (0.95 / picco)
    n = int(0.01 * sr)                            # dissolvenze di 10 ms per evitare "clic"
    if len(wav) > 2 * n:
        wav[:n] *= np.linspace(0, 1, n)
        wav[-n:] *= np.linspace(1, 0, n)
    return wav


def salva_mp3(wav: np.ndarray, sr: int, dest: Path, lentezza: float = 1.0):
    """Salva in mp3. Con lentezza < 1 la voce viene rallentata (0.7 = 70% della velocità naturale) con Rubber Band,
    in alta qualità e senza cambiare il tono: rallentare qui, una volta sola sull'audio originale, suona molto meglio
    che rallentare nel browser (che "metallizza"); nel lettore poi si accelera, e accelerare non rovina la voce."""
    pcm = (np.clip(wav, -1, 1) * 32767).astype("<i2").tobytes()
    filtro = []
    if abs(lentezza - 1) > 0.01:
        filtro = ["-af", f"rubberband=tempo={lentezza}:pitchq=quality:formant=preserved:transients=mixed:window=standard"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "-", *filtro,
                    "-c:a", "libmp3lame", "-b:a", "64k", str(dest)], input=pcm, check=True)


def durata_plausibile(testo: str, secondi: float) -> bool:
    """Scarta le generazioni 'impazzite' (troppo lunghe o troppo corte per il testo)."""
    attesa = len(testo) / 14.0                    # circa 14 caratteri al secondo
    return 0.35 * attesa - 0.5 < secondi < 1.9 * attesa + 2.0


class MotoreChatterbox:
    nome = "chatterbox"

    def __init__(self, mezza: bool = False, voci: str | None = None):
        import torch
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS
        self.torch = torch
        self.mezza = mezza
        self.m = ChatterboxMultilingualTTS.from_pretrained(device="cuda")
        self.sr = self.m.sr
        self.m.prepare_conditionals(str(VOCE_WAV), exaggeration=0.5)
        self.base = self.m.conds
        # B47: voci caratterizzanti = una registrazione di riferimento per ogni stile (domanda.mp3, enfasi.mp3, …)
        self.voci = {}
        if voci:
            for stile in STILI:
                # accetta anche lo spazio al posto del trattino basso ("domanda par.mp3");
                # i file con altri nomi (es. "definizione NON USARE.mp3") vengono ignorati
                f = next((Path(voci) / f"{nome}{ext}" for nome in (stile, stile.replace("_", " "))
                          for ext in (".wav", ".mp3", ".flac")
                          if (Path(voci) / f"{nome}{ext}").is_file()), None)
                if f:
                    self.m.prepare_conditionals(str(f), exaggeration=0.5)
                    self.voci[stile] = self.m.conds
            for stile, simile in RIPIEGO_VOCI.items():
                if stile not in self.voci and simile in self.voci:
                    self.voci[stile] = self.voci[simile]
            print(f"voci caratterizzanti: {', '.join(sorted(self.voci)) or 'nessuna trovata'}", flush=True)
            self.m.conds = self.base
        if mezza:  # T3 in bfloat16: meno memoria (così stanno più processi sulla scheda) e calcoli più leggeri
            self.m.t3.to(torch.bfloat16)
            torch.cuda.empty_cache()

    def genera(self, testo: str, stile: dict, seme: int) -> np.ndarray:
        self.torch.manual_seed(seme)
        if self.voci:
            self.m.conds = self.voci.get(stile.get("_nome"), self.base)
        with self.torch.autocast("cuda", dtype=self.torch.bfloat16, enabled=self.mezza):
            w = self.m.generate(testo, language_id="it", exaggeration=stile["exaggeration"],
                                cfg_weight=stile["cfg_weight"], temperature=0.75)
        return w.squeeze().detach().float().cpu().numpy()


class MotoreQwen:
    nome = "qwen"

    def __init__(self, modello: str = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"):
        import torch
        from qwen_tts import Qwen3TTSModel
        self.torch = torch
        try:
            import flash_attn  # noqa: F401
            attn = "flash_attention_2"
        except ImportError:
            attn = "sdpa"
        self.m = Qwen3TTSModel.from_pretrained(modello, device_map="cuda:0", dtype=torch.bfloat16,
                                               attn_implementation=attn)
        self.prompt = self.m.create_voice_clone_prompt(ref_audio=str(VOCE_WAV),
                                                       ref_text=VOCE_TXT.read_text(encoding="utf-8").strip())
        self.sr = None

    def genera(self, testo: str, stile: dict, seme: int) -> np.ndarray:
        self.torch.manual_seed(seme)
        wavs, sr = self.m.generate_voice_clone(text=testo, language="Italian", voice_clone_prompt=self.prompt)
        self.sr = sr
        return np.asarray(wavs[0], dtype=np.float32)


def avvisa_tocco(libera: bool):
    """B1: se l'app è accesa, Whisper lascia la scheda video durante la generazione (e la riprende alla fine)."""
    import urllib.request
    try:
        cfg = json.loads((RADICE / "impostazioni_server.json").read_text(encoding="utf-8"))
    except Exception:
        cfg = {}
    porta = cfg.get("porta", 47341)
    corpo = json.dumps({"libera": libera, "motivo": "generazione dell'audio delle lezioni"}).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{porta}/api/stt/gpu", data=corpo, method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            print("App: Whisper", "sul processore durante la generazione" if libera else "di nuovo sulla scheda video",
                  "-", json.loads(r.read()).get("stato"), flush=True)
    except Exception:
        pass  # app spenta: niente da fare


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("motore", choices=["chatterbox", "qwen"])
    ap.add_argument("lezione")
    ap.add_argument("--blocchi", help="solo questi blocchi, es. intro,p1,p2")
    ap.add_argument("--forza", action="store_true")
    ap.add_argument("--modello", help="solo Qwen: nome del modello Base")
    ap.add_argument("--paralleli", type=int, default=1,
                    help="quanti processi di generazione insieme sulla scheda video (la scheda è usata solo al 20-30%%)")
    ap.add_argument("--mezza", action="store_true", help="solo Chatterbox: pesi in mezza precisione (meno memoria)")
    ap.add_argument("--voci", help="solo Chatterbox: cartella delle voci caratterizzanti (normale.mp3, domanda.mp3, …), B47")
    ap.add_argument("--versione", help="nome della cartella di uscita (predefinito: il motore; con --voci: chatterbox-voci)")
    ap.add_argument("--lavoratore", help=argparse.SUPPRESS)  # "i/N": uso interno dei processi paralleli
    ap.add_argument("--lentezza", type=float, default=0.7,
                    help="velocità della voce generata rispetto a quella naturale (0.7 = più lenta, da spiegazione)")
    a = ap.parse_args()

    file_lez = Path(a.lezione).resolve()
    lez = parse_file(file_lez)
    lid = file_lez.stem
    if a.voci and not a.versione:
        a.versione = "chatterbox-voci"
    if a.mezza and not a.versione and not a.lavoratore:
        pass  # la mezza precisione scrive nella stessa cartella: per un confronto usare --versione chatterbox-mezza
    a.nome_uscita = a.versione or a.motore
    cartella = file_lez.parent / "audio" / lid / a.nome_uscita
    cartella.mkdir(parents=True, exist_ok=True)
    f_man = cartella / "manifest.json"
    man = json.loads(f_man.read_text(encoding="utf-8")) if f_man.is_file() else {"segmenti": {}}
    man["motore"] = a.nome_uscita
    f_regia = file_lez.parent / "audio" / lid / "regia.json"
    regia = json.loads(f_regia.read_text(encoding="utf-8")) if f_regia.is_file() else {}

    blocchi = set(a.blocchi.split(",")) if a.blocchi else None
    segs = segmenti_con_stile(lez, blocchi)
    for s in segs:
        r = regia.get(s["id"], {})
        s["stile"] = r.get("stile", s["stile"])
        s["param"] = {**STILI[s["stile"]], **s.get("ritocchi", {}), **{k: v for k, v in r.items() if k != "stile"}, "_nome": s["stile"]}

    da_fare = [s for s in segs if a.forza or not (
        (v := man["segmenti"].get(s["id"])) and v.get("hash") == s["hash"] and v.get("stile") == s["stile"]
        and abs(v.get("lentezza", 1.0) - a.lentezza) < 0.01
        and all((cartella / p["file"]).is_file() for p in v.get("parti", [{"file": v.get("file", "")}])))]
    if a.lavoratore:  # processo figlio: fa solo la sua quota (frasi alternate, così finiscono insieme)
        i, n = (int(x) for x in a.lavoratore.split("/"))
        da_fare = da_fare[i::n]
        genera_tutto(a, da_fare, cartella, f_man, man, f"[{i + 1}/{n}] ")
        return
    ritoccate = 0
    if not a.lavoratore:
        for s in segs:
            v = man["segmenti"].get(s["id"])
            if s in da_fare or not v:
                continue
            nuovo = {"velocita": s["param"]["velocita"], "pausa_dopo": s["param"]["pausa_dopo"]}
            if any(v.get(k) != x for k, x in nuovo.items()):
                aggiorna_manifest(f_man, a.nome_uscita, s["id"], {**v, **nuovo}); ritoccate += 1
    print(f"{a.nome_uscita}: {len(segs)} frasi, da generare {len(da_fare)}"
          + (f", regia aggiornata su {ritoccate} senza rigenerarle" if ritoccate else ""), flush=True)
    if not da_fare:
        return

    avvisa_tocco(True)
    try:
        if a.paralleli <= 1:
            genera_tutto(a, da_fare, cartella, f_man, man)
        else:
            t0 = time.time()
            base = [x for x in sys.argv[1:] if not x.startswith("--paralleli")]
            if "--paralleli" in sys.argv:  # forma "--paralleli 2"
                k = sys.argv.index("--paralleli"); base = sys.argv[1:k] + sys.argv[k + 2:]
            figli = [subprocess.Popen([sys.executable, __file__, *base, "--lavoratore", f"{i}/{a.paralleli}"])
                     for i in range(a.paralleli)]
            codici = [p.wait() for p in figli]
            print(f"FINITO ({a.paralleli} processi) in {(time.time() - t0) / 60:.1f} min, uscite {codici}", flush=True)
    finally:
        avvisa_tocco(False)


def aggiorna_manifest(f_man: Path, motore: str, sid: str, voce: dict):
    # aggiunge una frase al manifest rileggendolo sotto lucchetto: più processi possono scriverci insieme
    import os
    lucchetto = f_man.with_suffix(".lock")
    for _ in range(600):
        try:
            fd = os.open(lucchetto, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            break
        except FileExistsError:
            if time.time() - lucchetto.stat().st_mtime > 60:  # lucchetto rimasto da un processo morto
                lucchetto.unlink(missing_ok=True)
            time.sleep(0.05)
    else:
        fd = None
    try:
        man = json.loads(f_man.read_text(encoding="utf-8")) if f_man.is_file() else {"segmenti": {}}
        man["motore"] = motore
        man.setdefault("segmenti", {})[sid] = voce
        tmp = f_man.with_suffix(".tmp")
        tmp.write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, f_man)
    finally:
        if fd is not None:
            os.close(fd)
            lucchetto.unlink(missing_ok=True)


def genera_tutto(a, da_fare, cartella, f_man, man, prefisso=""):
    t0 = time.time()
    motore = (MotoreChatterbox(a.mezza, a.voci) if a.motore == "chatterbox"
              else MotoreQwen(*([a.modello] if a.modello else [])))
    print(f"modello caricato in {time.time() - t0:.0f} s", flush=True)

    for n, s in enumerate(da_fare, 1):
        t1 = time.time()
        parti = []
        for k, pezzo in enumerate(spezza(per_la_voce(s["testo"]))):
            for tentativo in range(3):
                wav = motore.genera(pezzo, s["param"], seme=1000 + tentativo * 77)
                sr = motore.sr
                if durata_plausibile(pezzo, len(wav) / sr):
                    break
                print(f"   ! {s['id']} parte {k + 1}: durata strana ({len(wav) / sr:.1f} s), riprovo", flush=True)
            nome = f"{s['id']}.mp3" if k == 0 else f"{s['id']}_{k + 1}.mp3"
            salva_mp3(normalizza(wav, sr), sr, cartella / nome, a.lentezza)
            parti.append({"file": nome})
        voce = {"hash": s["hash"], "stile": s["stile"], "lentezza": a.lentezza, "velocita": s["param"]["velocita"],
                "pausa_dopo": s["param"]["pausa_dopo"]}
        voce.update({"file": parti[0]["file"]} if len(parti) == 1 else {"parti": parti})
        aggiorna_manifest(f_man, a.nome_uscita, s["id"], voce)
        print(f"{prefisso}[{n}/{len(da_fare)}] {s['id']} {s['stile']:8} {time.time() - t1:5.1f} s  {s['testo'][:60]}", flush=True)
    print(f"{prefisso}FINITO in {(time.time() - t0) / 60:.1f} min", flush=True)


if __name__ == "__main__":
    main()
