"""Ricerca delle definizioni: glossari del corso -> cache -> Wikizionario offline (SQLite) -> Wikizionario online."""
from __future__ import annotations

import json
import re
import sqlite3
import threading
import urllib.parse
import urllib.request
from pathlib import Path

UA = "AppApprendimentoGuidato/1.0 (uso personale di studio)"
TIPI = {"sost": "sostantivo", "agg": "aggettivo", "verb": "verbo", "avv": "avverbio", "prep": "preposizione",
        "cong": "congiunzione", "pron": "pronome", "inter": "interiezione", "art": "articolo", "loc": "locuzione"}

_lock = threading.Lock()


def normalizza(parola: str) -> str:
    p = parola.strip().strip(".,;:!?\"'«»“”()[]{}").lower()
    # dell'eterogeneo -> eterogeneo
    if "'" in p or "’" in p:
        p = re.split(r"['’]", p)[-1]
    return p.strip()


def varianti(p: str) -> list[str]:
    """Possibili forme base (singolare/maschile) di una parola italiana."""
    out = [p]
    if len(p) > 3:
        if p.endswith("i"):
            out += [p[:-1] + "o", p[:-1] + "e", p[:-1] + "a"]
        if p.endswith("e"):
            out += [p[:-1] + "a", p[:-1] + "o"]
        if p.endswith("a"):
            out += [p[:-1] + "o"]
        if p.endswith("chi") or p.endswith("ghi"):
            out += [p[:-2] + "o"]
        if p.endswith("che") or p.endswith("ghe"):
            out += [p[:-2] + "a"]
    seen = []
    for x in out:
        if x not in seen:
            seen.append(x)
    return seen


def _pulisci_wiki(s: str) -> str:
    s = re.sub(r"<ref[^>]*>.*?</ref>|<ref[^>]*/>|<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"\{\{Term\|([^|}]+)[^}]*\}\}", r"(\1)", s)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]+)\]\]", r"\1", s)
    s = re.sub(r"'{2,}", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\(\s*\)", "", s).strip()
    return s


def _wikizionario_grezzo(parola: str) -> str | None:
    url = ("https://it.wiktionary.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&page="
           + urllib.parse.quote(parola))
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=6) as r:
            d = json.loads(r.read().decode("utf-8"))
    except Exception:
        return None
    if "parse" not in d:
        return None
    return d["parse"].get("wikitext")


def analizza_wikitext(wt: str) -> dict | None:
    m = re.search(r"==\s*\{\{-it-\}\}\s*==(.*?)(?=\n==\s*\{\{-[a-z]+-\}\}\s*==|\Z)", wt, re.S)
    if not m:
        return None
    sez = m.group(1)
    definizioni: list[dict] = []
    tipo = None
    tipo_corr = None
    esempi_corr: list[str] = []
    for riga in sez.splitlines():
        t = re.match(r"\{\{-(\w+)(?: form)?-\|it\}\}", riga.strip())
        if t:
            tipo_corr = TIPI.get(t.group(1), t.group(1))
            tipo = tipo or tipo_corr
            continue
        if re.match(r"\{\{-(sill|pron|etim|sin|ant|der|trad|ref|var|rel|alter|ipon|iperon|noconf|prov|quote)-", riga.strip()):
            tipo_corr = None
            continue
        if tipo_corr is None:
            continue
        if riga.startswith("#:") or riga.startswith("#*"):
            ex = _pulisci_wiki(riga[2:])
            if ex and definizioni:
                definizioni[-1].setdefault("esempi", []).append(ex)
        elif riga.startswith("#"):
            dtesto = _pulisci_wiki(riga[1:])
            if dtesto:
                definizioni.append({"tipo": tipo_corr, "testo": dtesto})
    sinonimi = []
    ms = re.search(r"\{\{-sin-\}\}(.*?)(?=\n\{\{-|\Z)", sez, re.S)
    if ms:
        sinonimi = [x.strip() for x in _pulisci_wiki(ms.group(1).replace("*", ",")).split(",") if x.strip()][:8]
    contrari = []
    ma = re.search(r"\{\{-ant-\}\}(.*?)(?=\n\{\{-|\Z)", sez, re.S)
    if ma:
        contrari = [x.strip() for x in _pulisci_wiki(ma.group(1).replace("*", ",")).split(",") if x.strip()][:6]
    if not definizioni:
        return None
    return {"tipo": tipo, "definizioni": definizioni[:6], "sinonimi": sinonimi, "contrari": contrari}


def cerca_wikizionario(parola: str, profondita: int = 0) -> dict | None:
    wt = _wikizionario_grezzo(parola)
    if not wt:
        return None
    ris = analizza_wikitext(wt)
    if not ris:
        return None
    # forma flessa: "plurale di eterogeneo" -> segui
    prima = ris["definizioni"][0]["testo"]
    mf = re.match(r"^(plurale|femminile|maschile|singolare)[^,]*? di ([\wàèéìòù]+)", prima, re.I)
    if mf and profondita == 0:
        base = mf.group(2)
        sotto = cerca_wikizionario(base, 1)
        if sotto:
            sotto["forma_di"] = base
            sotto["nota_forma"] = prima
            return sotto
    ris["lemma"] = parola
    return ris


FORMA_FLESSA = re.compile(r"^(plurale|femminile|maschile|singolare)[^,]*? di ([\wàèéìòù]+)", re.I)


class DizionarioOffline:
    """Wikizionario scaricato (dati/dizionario_offline/wikizionario.sqlite, vedi strumenti/costruisci_dizionario.py)."""

    def __init__(self, file_db: Path):
        self.file_db = file_db

    def disponibile(self) -> bool:
        return self.file_db.exists()

    def _voce(self, parola: str) -> dict | None:
        try:
            con = sqlite3.connect(f"file:{self.file_db.as_posix()}?mode=ro", uri=True)
            try:
                r = con.execute("SELECT dati FROM voci WHERE parola = ?", (parola,)).fetchone()
            finally:
                con.close()
        except sqlite3.Error:
            return None
        return json.loads(r[0]) if r else None

    def cerca(self, parola: str) -> dict | None:
        ris = self._voce(parola)
        if not ris:
            return None
        mf = FORMA_FLESSA.match(ris["definizioni"][0]["testo"])
        if mf:  # "plurale di eterogeneo" -> mostra la parola base
            sotto = self._voce(mf.group(2).lower())
            if sotto:
                return {**sotto, "lemma": mf.group(2), "forma_di": mf.group(2), "nota_forma": ris["definizioni"][0]["testo"]}
        return {**ris, "lemma": parola}


class Dizionario:
    def __init__(self, cartella_dati: Path):
        self.offline = DizionarioOffline(cartella_dati / "dizionario_offline" / "wikizionario.sqlite")
        self.cache_file = cartella_dati / "cache_dizionario.json"
        try:
            self.cache = json.loads(self.cache_file.read_text(encoding="utf-8"))
        except Exception:
            self.cache = {}

    def _salva_cache(self):
        tmp = self.cache_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.cache, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(self.cache_file)

    def cerca(self, parola: str, voci_corso: dict[str, dict], online: bool = True) -> dict:
        p = normalizza(parola)
        if not p:
            return {"trovata": False, "parola": parola}
        testo_sel = parola.strip().lower()
        # 1. glossari / dizionario del corso (anche termini di piu' parole)
        for cand in [testo_sel] + varianti(p):
            if cand in voci_corso:
                v = voci_corso[cand]
                return {"trovata": True, "parola": v.get("termine", cand), "fonte": v.get("fonte", "Glossario del corso"),
                        "definizioni": [{"tipo": None, "testo": v["definizione"],
                                         "esempi": [v["esempio"]] if v.get("esempio") else []}],
                        "sinonimi": [], "contrari": []}
        # 2. cache
        for cand in varianti(p):
            if cand in self.cache and self.cache[cand]:
                return {"trovata": True, "parola": cand, "fonte": "Wikizionario (salvato)", **self.cache[cand]}
        # 3. Wikizionario offline (funziona anche senza internet)
        if self.offline.disponibile():
            for cand in varianti(p):
                ris = self.offline.cerca(cand)
                if ris:
                    return {"trovata": True, "parola": ris.get("forma_di") or cand, "fonte": "Wikizionario (offline)", **ris}
        if not online:
            return {"trovata": False, "parola": p}
        # 4. online
        for cand in varianti(p)[:3]:
            ris = cerca_wikizionario(cand)
            if ris:
                with _lock:
                    self.cache[cand] = ris
                    self._salva_cache()
                return {"trovata": True, "parola": ris.get("forma_di") or cand, "fonte": "Wikizionario", **ris}
        return {"trovata": False, "parola": p}
