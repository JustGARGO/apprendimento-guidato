"""Parser delle lezioni (Markdown con struttura fissa, vedi template/FORMATO_LEZIONE.md).

Produce un dizionario JSON con:
- meta (front-matter), titolo, numero
- blocchi: introduzione, paragrafi (con parti), riepilogo, glossario, domande d'esame
- per ogni blocco l'HTML con le frasi racchiuse in <span class="seg" data-seg="ID">
- per ogni blocco l'elenco dei segmenti {id, testo} da leggere con la voce

Lo stesso parser e' usato dallo script che genera l'audio: gli ID delle frasi coincidono.
Uso da riga di comando:  python lesson_parser.py file.md   (stampa avvisi e statistiche)
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import sys
from pathlib import Path

SEZIONI_RISERVATE = {
    "introduzione": "introduzione",
    "riepilogo della lezione": "riepilogo",
    "riepilogo": "riepilogo",
    "glossario": "glossario",
    "domande d'esame": "esame",
    "domande d’esame": "esame",
    "domande di esame": "esame",
}
PARTI_RISERVATE = {
    "domanda": "domanda",
    "risposta breve": "risposta_breve",
    "spiegazione": "spiegazione",
    "esempio": "esempio",
    "esempi": "esempio",
    "immagini": "immagini",
    "immagine": "immagini",
    "in breve": "in_breve",
    "domande": "domande",
}
ORDINE_PARTI = ["domanda", "risposta_breve", "spiegazione", "esempio", "in_breve", "domande"]

ABBREVIAZIONI = {
    "es", "ecc", "etc", "pag", "pagg", "p", "pp", "cap", "capp", "fig", "figg", "dott", "dott.ssa",
    "prof", "prof.ssa", "sig", "sig.ra", "cfr", "n", "nn", "vol", "art", "ca", "min", "max", "tab",
    "ad", "s", "ss", "sec", "secc", "op", "cit", "ed", "eds", "vs", "dr", "st", "mr", "mrs", "e.g", "i.e",
}


def testo_hash(testo: str) -> str:
    return hashlib.sha1(testo.strip().encode("utf-8")).hexdigest()[:12]


# ---------------------------------------------------------------- front-matter

def leggi_front_matter(testo: str) -> tuple[dict, str]:
    meta: dict = {}
    if testo.startswith("﻿"):
        testo = testo[1:]
    if testo.startswith("---"):
        righe = testo.splitlines()
        for i in range(1, len(righe)):
            if righe[i].strip() == "---":
                for r in righe[1:i]:
                    if ":" in r and not r.strip().startswith("#"):
                        k, v = r.split(":", 1)
                        v = v.strip().strip('"').strip("'")
                        if re.fullmatch(r"-?\d+", v):
                            meta[k.strip()] = int(v)
                        elif re.fullmatch(r"-?\d+\.\d+", v):
                            meta[k.strip()] = float(v)
                        elif v.lower() in ("true", "false"):
                            meta[k.strip()] = v.lower() == "true"
                        else:
                            meta[k.strip()] = v
                testo = "\n".join(righe[i + 1:])
                break
    return meta, testo


# ---------------------------------------------------------------- inline

class Contesto:
    """Stato condiviso durante il rendering di una lezione."""

    def __init__(self, numero_lezione):
        self.numero_lezione = numero_lezione
        self.termini: set[str] = set()
        self.slide_blocco: list[int] = []
        self.mappa_blocco: list[int] = []
        self.avvisi: list[str] = []


RE_SLIDE = re.compile(r"\^\[(\d+)(?:\s*[-–]\s*(\d+))?\]")
RE_MAPPA = re.compile(r"\^\[[Mm]\s*(\d+)\]")
RE_TERMINE = re.compile(r"\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]")


def inline_html(src: str, ctx: Contesto) -> str:
    """Converte il Markdown in linea in HTML (testo gia' diviso in frase)."""
    segnaposto: list[str] = []

    def metti(h: str) -> str:
        segnaposto.append(h)
        return f"\u0000{len(segnaposto) - 1}\u0000"

    s = src
    # codice in linea
    s = re.sub(r"`([^`]+)`", lambda m: metti(f"<code>{html.escape(m.group(1))}</code>"), s)

    # apici slide
    def slide(m):
        a = int(m.group(1))
        b = int(m.group(2)) if m.group(2) else None
        ctx.slide_blocco.extend(range(a, (b or a) + 1))
        nl = ctx.numero_lezione
        etichetta = f"{nl}.{a}" if nl is not None else f"{a}"
        if b:
            etichetta += f"–{b}"
        return metti(f'<sup class="slide" data-slide="{a}" title="Slide {a}">{etichetta}</sup>')

    s = RE_SLIDE.sub(slide, s)

    def mappa(m):
        a = int(m.group(1))
        ctx.mappa_blocco.append(a)
        return metti(f'<sup class="mappa" data-mappa="{a}" title="Mappa concettuale, pagina {a}">🗺{a}</sup>')

    s = RE_MAPPA.sub(mappa, s)

    # termini tecnici
    def termine(m):
        t = m.group(1).strip()
        d = (m.group(2) or "").strip()
        ctx.termini.add(t.lower())
        attr = f' data-def="{html.escape(d, quote=True)}"' if d else ""
        return metti(f'<span class="term" data-term="{html.escape(t, quote=True)}"{attr}>{html.escape(t)}</span>')

    s = RE_TERMINE.sub(termine, s)

    # immagini e link
    s = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"([^\"]*)\")?\)",
               lambda m: metti(f'<img src="{html.escape(m.group(2), quote=True)}" alt="{html.escape(m.group(1), quote=True)}">'), s)
    s = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)",
               lambda m: metti(f'<a href="{html.escape(m.group(2), quote=True)}" target="_blank" rel="noopener">') + m.group(1) + metti("</a>"), s)

    s = html.escape(s, quote=False)
    s = re.sub(r"\*\*(.+?)\*\*", r'<strong class="kw">\1</strong>', s)
    s = re.sub(r"__(.+?)__", r'<strong class="kw">\1</strong>', s)
    s = re.sub(r"==(.+?)==", r"<mark>\1</mark>", s)
    s = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", s)
    s = re.sub(r"(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])", r"<em>\1</em>", s)

    def rimetti(m):
        return segnaposto[int(m.group(1))]

    for _ in range(3):
        s = re.sub("\u0000(\\d+)\u0000", rimetti, s)
    return s


def testo_parlato(src: str) -> str:
    """Testo pulito da leggere con la voce."""
    s = RE_SLIDE.sub("", src)
    s = RE_MAPPA.sub("", s)
    s = RE_TERMINE.sub(lambda m: m.group(1), s)
    s = re.sub(r"!\[([^\]]*)\]\([^)]*\)", "", s)
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)
    s = re.sub(r"[*_=`]{1,2}", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\s+([.,;:!?])", r"\1", s)
    return s


def dividi_frasi(src: str) -> list[str]:
    """Divide un testo Markdown in linea in frasi (senza rompere i marcatori)."""
    src = src.strip()
    if not src:
        return []
    # proteggi i marcatori che contengono punti o spazi
    protetti: list[str] = []

    def proteggi(m):
        protetti.append(m.group(0))
        return f"\u0001{len(protetti) - 1}\u0001"

    s = re.sub(r"\^\[[^\]]*\]|\[\[[^\]]*\]\]|`[^`]*`|!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)", proteggi, src)
    frasi = []
    inizio = 0
    for m in re.finditer(r"([.!?…]+)([\"»”’)\]*_]*)(\u0001\d+\u0001)*([\"»”’)\]*_]*)\s+(?=[\"«“(\[*_]*[A-ZÀ-ÖØ-Ý0-9\u0001])", s):
        fine = m.end()
        prima = s[inizio:m.start()]
        ultima = re.search(r"([\w.]+)$", prima)
        if m.group(1) == "." and ultima:
            parola = ultima.group(1).lower().strip(".")
            if parola in ABBREVIAZIONI or (len(parola) == 1 and parola.isalpha()):
                continue
        frasi.append(s[inizio:fine].strip())
        inizio = fine
    if s[inizio:].strip():
        frasi.append(s[inizio:].strip())

    def ripristina(t):
        return re.sub("\u0001(\\d+)\u0001", lambda m: protetti[int(m.group(1))], t)

    return [ripristina(f) for f in frasi if f]


# ---------------------------------------------------------------- blocchi

class Renderer:
    """Converte righe Markdown in HTML con frasi numerate."""

    def __init__(self, ctx: Contesto, blocco_id: str):
        self.ctx = ctx
        self.bid = blocco_id
        self.segs: list[dict] = []

    def frase(self, src: str, extra_classe: str = "") -> str:
        parlato = testo_parlato(src)
        h = inline_html(src, self.ctx)
        if not parlato or not re.search(r"\w", parlato):
            return h
        sid = f"{self.bid}-{len(self.segs) + 1}"
        self.segs.append({"id": sid, "testo": parlato, "hash": testo_hash(parlato)})
        cls = "seg" + (f" {extra_classe}" if extra_classe else "")
        return f'<span class="{cls}" data-seg="{sid}">{h}</span>'

    def frasi(self, src: str) -> str:
        return " ".join(self.frase(f) for f in dividi_frasi(src))

    def titolo(self, livello: int, src: str) -> str:
        return f"<h{livello}>{self.frase(src)}</h{livello}>"

    def righe(self, righe: list[str]) -> str:
        out: list[str] = []
        i = 0
        n = len(righe)
        while i < n:
            r = righe[i]
            st = r.strip()
            if not st:
                i += 1
                continue
            # recinto di codice
            if st.startswith("```"):
                j = i + 1
                buf = []
                while j < n and not righe[j].strip().startswith("```"):
                    buf.append(righe[j])
                    j += 1
                out.append(f"<pre><code>{html.escape(chr(10).join(buf))}</code></pre>")
                i = j + 1
                continue
            # titoli interni
            m = re.match(r"^(#{3,6})\s+(.*)$", st)
            if m:
                liv = min(len(m.group(1)) + 0, 6)
                out.append(self.titolo(liv, m.group(2).strip()))
                i += 1
                continue
            if re.fullmatch(r"-{3,}|\*{3,}|_{3,}", st):
                out.append("<hr>")
                i += 1
                continue
            # tabella
            if st.startswith("|") and i + 1 < n and re.match(r"^\s*\|?\s*:?-{2,}", righe[i + 1]):
                j = i
                tab = []
                while j < n and righe[j].strip().startswith("|"):
                    tab.append(righe[j].strip())
                    j += 1
                out.append(self.tabella(tab))
                i = j
                continue
            # citazione
            if st.startswith(">"):
                j = i
                buf = []
                while j < n and righe[j].strip().startswith(">"):
                    buf.append(re.sub(r"^\s*>\s?", "", righe[j]))
                    j += 1
                out.append(f"<blockquote>{self.righe(buf)}</blockquote>")
                i = j
                continue
            # elenco
            if re.match(r"^\s*([-*+]|\d+[.)])\s+", r):
                j = i
                buf = []
                while j < n and (re.match(r"^\s*([-*+]|\d+[.)])\s+", righe[j]) or
                                 (righe[j].startswith(("  ", "\t")) and righe[j].strip())):
                    buf.append(righe[j])
                    j += 1
                out.append(self.elenco(buf))
                i = j
                continue
            # immagine da sola
            if re.fullmatch(r"!\[[^\]]*\]\([^)]*\)", st):
                out.append(f'<p class="img">{inline_html(st, self.ctx)}</p>')
                i += 1
                continue
            # paragrafo normale
            j = i
            buf = []
            while j < n and righe[j].strip() and not re.match(r"^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```)", righe[j]):
                buf.append(righe[j].strip())
                j += 1
            if not buf:
                buf = [st]
                j = i + 1
            out.append(f"<p>{self.frasi(' '.join(buf))}</p>")
            i = j
        return "\n".join(out)

    def elenco(self, righe: list[str]) -> str:
        def rientro(r):
            return len(r.replace("\t", "    ")) - len(r.replace("\t", "    ").lstrip())

        base = rientro(righe[0])
        ordinato = bool(re.match(r"^\s*\d+[.)]\s", righe[0]))
        voci: list[list[str]] = []
        for r in righe:
            if rientro(r) <= base + 1 and re.match(r"^\s*([-*+]|\d+[.)])\s+", r):
                voci.append([re.sub(r"^\s*([-*+]|\d+[.)])\s+", "", r)])
            elif voci:
                voci[-1].append(r)
        tag = "ol" if ordinato else "ul"
        parti = []
        for v in voci:
            testo = v[0]
            sotto = [x for x in v[1:]]
            corpo = self.frasi(testo)
            if sotto:
                sub = [x for x in sotto if x.strip()]
                if sub and re.match(r"^\s*([-*+]|\d+[.)])\s+", sub[0]):
                    corpo += self.elenco(sub)
                else:
                    corpo += " " + self.frasi(" ".join(x.strip() for x in sub))
            parti.append(f"<li>{corpo}</li>")
        return f"<{tag}>{''.join(parti)}</{tag}>"

    def tabella(self, righe: list[str]) -> str:
        def celle(r):
            r = r.strip().strip("|")
            return [c.strip() for c in r.split("|")]

        testa = celle(righe[0])
        corpo = [celle(r) for r in righe[2:]]
        h = "<table><thead><tr>" + "".join(f"<th>{self.frase(c)}</th>" for c in testa) + "</tr></thead><tbody>"
        for riga in corpo:
            h += "<tr>" + "".join(f"<td>{self.frase(c)}</td>" for c in riga) + "</tr>"
        return h + "</tbody></table>"


# ---------------------------------------------------------------- lezione

def _sezioni(righe: list[str], livello: int) -> list[tuple[str | None, list[str]]]:
    """Divide le righe ai titoli del livello dato. Ritorna [(titolo, righe)]."""
    pref = "#" * livello + " "
    out: list[tuple[str | None, list[str]]] = [(None, [])]
    in_codice = False
    for r in righe:
        if r.strip().startswith("```"):
            in_codice = not in_codice
        if not in_codice and r.startswith(pref):
            out.append((r[len(pref):].strip(), []))
        else:
            out[-1][1].append(r)
    return out


def _norm(t: str) -> str:
    return re.sub(r"\s+", " ", t.strip().lower().rstrip(":"))


RE_AIUTO = re.compile(r"^\s*(?:>\s*)?(?:aiuto|in parole semplici)\s*:\s*", re.I)
# B70: "1. [esame vero] Testo…" = domanda uscita davvero a un esame (l'app la evidenzia; il segno non si legge)
RE_VERA = re.compile(r"^\s*\[(?:esame vero|domanda vera d['’]esame|vera)\]\s*", re.I)


def _domande(righe: list[str], r: Renderer, prefisso: str) -> list[dict]:
    out = []
    corrente: list[str] | None = None
    voci: list[list[str]] = []
    aiuti: dict[int, str] = {}  # B67: "Aiuto: ..." sotto una domanda d'esame = la domanda in parole semplici (non letta dalla voce)
    for riga in righe:
        if re.match(r"^\s*(\d+[.)]|[-*+])\s+", riga):
            corrente = [re.sub(r"^\s*(\d+[.)]|[-*+])\s+", "", riga).strip()]
            voci.append(corrente)
        elif corrente is not None and RE_AIUTO.match(riga):
            aiuti[len(voci)] = RE_AIUTO.sub("", riga).strip()
        elif corrente is not None and riga.strip():
            corrente.append(riga.strip())
    if not voci:
        testo = " ".join(x.strip() for x in righe if x.strip())
        if testo:
            voci = [[testo]]
    for i, v in enumerate(voci, 1):
        src = " ".join(v)
        vera = bool(RE_VERA.match(src))
        src = RE_VERA.sub("", src)
        d = {
            "id": f"{prefisso}-q{i}",
            "testo": testo_parlato(src),
            "html": r.frasi(src),
        }
        if vera:
            d["vera"] = True
        if aiuti.get(i):
            d["aiuto"] = testo_parlato(aiuti[i])
            d["aiuto_html"] = inline_html(aiuti[i], r.ctx)
        out.append(d)
    return out


def _immagini(righe: list[str], ctx: Contesto) -> list[dict]:
    out = []
    for riga in righe:
        for m in re.finditer(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"([^\"]*)\")?\)", riga):
            out.append({"src": m.group(2), "alt": m.group(1), "didascalia": m.group(3) or m.group(1)})
    return out


def _glossario(righe: list[str], r: Renderer) -> list[dict]:
    gruppi = []
    for titolo, corpo in _sezioni(righe, 3):
        titolo_html = r.frase(titolo) if titolo else ""
        voci = []
        # togli intestazione e separatore delle tabelle
        pulite = []
        for k, riga in enumerate(corpo):
            if re.match(r"^\s*\|?\s*:?-{2,}", riga):
                if pulite and pulite[-1].strip().startswith("|"):
                    pulite.pop()
                continue
            pulite.append(riga)
        for riga in pulite:
            m = re.match(r"^\s*[-*+]\s+\*\*(.+?)\*\*\s*[:—–-]\s*(.+)$", riga)
            if not m:
                m = re.match(r"^\s*\|\s*\**(.+?)\**\s*\|\s*(.+?)\s*\|\s*$", riga)
            if m:
                termine = m.group(1).strip()
                definizione = m.group(2).strip()
                voci.append({
                    "termine": termine,
                    "definizione": testo_parlato(definizione),
                    "html_termine": r.frase(termine),
                    "html_definizione": r.frasi(definizione),
                })
        if voci or titolo:
            gruppi.append({"titolo": titolo or "Concetti", "titolo_html": titolo_html, "voci": voci})
    return [g for g in gruppi if g["voci"]]


def rimuovi_commenti(testo: str) -> str:
    return re.sub(r"<!--.*?-->", "", testo, flags=re.S)


# B39: fonti di ogni paragrafo, in un commento subito sotto il titolo ##:
#   <!-- fonti: trascrizione 12:30-25:10; slide 4-9; libro pp. 12-15 -->
RE_FONTI = re.compile(r"^##[ \t]+(.+?)[ \t]*\n(?:[ \t]*\n)*[ \t]*<!--\s*fonti\s*:(.*?)-->", re.M | re.S | re.I)
RE_TEMPO = r"\d{1,2}(?::\d{2}){1,2}"


def _leggi_fonti(s: str) -> dict:
    parti = [x.strip() for x in re.split(r"[;\n]", s) if x.strip()]
    d: dict = {"testo": "; ".join(parti)}
    m = re.search(rf"trascrizione\s+({RE_TEMPO})\s*[-–]\s*({RE_TEMPO})", s, re.I)
    if m:
        d["trascrizione"] = {"da": m.group(1), "a": m.group(2)}
    m = re.search(r"slide\s+(\d+)(?:\s*[-–]\s*(\d+))?", s, re.I)  # "slide 4-9" oppure "slide 4"
    if m:
        d["slide"] = {"da": int(m.group(1)), "a": int(m.group(2) or m.group(1))}
    return d


def fonti_paragrafi(corpo: str) -> dict[str, dict]:
    return {_norm(m.group(1)): _leggi_fonti(m.group(2)) for m in RE_FONTI.finditer(corpo)}


def parse_lezione(testo: str, id_lezione: str = "", nome_file: str = "") -> dict:
    meta, corpo = leggi_front_matter(testo)
    fonti = fonti_paragrafi(corpo)
    corpo = rimuovi_commenti(corpo)
    righe = corpo.splitlines()

    titolo = meta.get("titolo")
    numero = meta.get("numero")
    # titolo #
    resto = []
    for r in righe:
        m = re.match(r"^#\s+(.*)$", r)
        if m and titolo is None:
            t = m.group(1).strip()
            mm = re.match(r"^lezione\s+(\d+)\s*[-–—:.]?\s*(.*)$", t, re.I)
            if mm:
                if numero is None:
                    numero = int(mm.group(1))
                titolo = mm.group(2).strip() or t
            else:
                titolo = t
            continue
        if m:
            continue
        resto.append(r)
    if numero is None:
        mm = re.search(r"(\d+)", nome_file or id_lezione)
        numero = int(mm.group(1)) if mm else None
    if not titolo:
        titolo = f"Lezione {numero}" if numero is not None else (nome_file or id_lezione)

    ctx = Contesto(numero)
    sezioni = _sezioni(resto, 2)
    risultato = {
        "id": id_lezione,
        "numero": numero,
        "titolo": titolo,
        "meta": meta,
        "formato": "strutturato",
        "blocchi": [],
        "avvisi": ctx.avvisi,
    }

    strutturato = any(
        _norm(t) in SEZIONI_RISERVATE or any(_norm(tt or "") in PARTI_RISERVATE for tt, _ in _sezioni(c, 3))
        for t, c in sezioni if t
    )
    if not strutturato:
        risultato["formato"] = "semplice"

    n_par = 0
    for t, c in sezioni:
        if t is None:
            if any(x.strip() for x in c):
                bid = "pre"
                r = Renderer(ctx, bid)
                ctx.slide_blocco = []
                ctx.mappa_blocco = []
                risultato["blocchi"].append({"id": bid, "tipo": "testo", "titolo": "", "html": r.righe(c), "segmenti": r.segs, "slide": []})
            continue
        chiave = SEZIONI_RISERVATE.get(_norm(t))
        ctx.slide_blocco = []
        ctx.mappa_blocco = []
        if chiave == "glossario":
            r = Renderer(ctx, "glossario")
            r.frase("Glossario")
            gruppi = _glossario(c, r)
            if not gruppi:
                ctx.avvisi.append("Glossario vuoto o in un formato non riconosciuto.")
            risultato["blocchi"].append({"id": "glossario", "tipo": "glossario", "titolo": "Glossario",
                                         "gruppi": gruppi, "segmenti": r.segs, "slide": []})
            continue
        if chiave == "esame":
            r = Renderer(ctx, "esame")
            r.frase("Domande d'esame")
            dom = _domande(c, r, "esame")
            risultato["blocchi"].append({"id": "esame", "tipo": "esame", "titolo": "Domande d'esame",
                                         "domande": dom, "segmenti": r.segs, "slide": []})
            continue
        if chiave in ("introduzione", "riepilogo"):
            r = Renderer(ctx, chiave)
            titolo_html = r.frase(t)
            h = r.righe(c)
            risultato["blocchi"].append({"id": chiave, "tipo": chiave, "titolo": t, "titolo_html": titolo_html,
                                         "html": h, "segmenti": r.segs, "slide": sorted(set(ctx.slide_blocco)),
                                         "mappa": list(dict.fromkeys(ctx.mappa_blocco))})
            if _norm(t) in fonti:
                risultato["blocchi"][-1]["fonti"] = fonti[_norm(t)]
            continue
        # paragrafo
        n_par += 1
        bid = f"p{n_par}"
        r = Renderer(ctx, bid)
        titolo_html = r.frase(t)
        par = {"id": bid, "tipo": "paragrafo", "numero": n_par, "titolo": testo_parlato(t), "titolo_html": titolo_html,
               "parti": {}, "immagini": [], "domande": [], "extra_html": ""}
        sotto = _sezioni(c, 3)
        trovate = set()
        extra = []
        if risultato["formato"] == "semplice":
            par["parti"]["spiegazione"] = r.righe(c)
        else:
            # testo prima di ogni ### va nella spiegazione
            pre = sotto[0][1]
            if any(x.strip() for x in pre):
                extra.append(r.righe(pre))
            for st, sc in sotto[1:]:
                k = PARTI_RISERVATE.get(_norm(st))
                if k == "immagini":
                    par["immagini"].extend(_immagini(sc, ctx))
                    trovate.add(k)
                elif k == "domande":
                    par["domande"] = _domande(sc, r, bid)
                    trovate.add(k)
                elif k:
                    if k in par["parti"]:
                        par["parti"][k] += r.righe(sc)
                    else:
                        par["parti"][k] = r.righe(sc)
                    trovate.add(k)
                else:
                    # sotto-titolo libero: dentro la spiegazione
                    blocco = r.titolo(4, st) + r.righe(sc)
                    par["parti"]["spiegazione"] = par["parti"].get("spiegazione", "") + blocco
            for k in ("domanda", "risposta_breve", "spiegazione", "in_breve", "domande"):
                if k not in trovate and not (k == "spiegazione" and "spiegazione" in par["parti"]):
                    ctx.avvisi.append(f"Paragrafo {n_par} «{par['titolo']}»: manca la parte «{k.replace('_', ' ')}».")
            if not ctx.slide_blocco and risultato["meta"].get("pdf"):
                ctx.avvisi.append(f"Paragrafo {n_par} «{par['titolo']}»: nessun riferimento alla slide ^[n].")
        if extra:
            par["parti"]["spiegazione"] = "".join(extra) + par["parti"].get("spiegazione", "")
        # le immagini non inline nelle parti
        par["slide"] = sorted(set(ctx.slide_blocco))
        par["mappa"] = list(dict.fromkeys(ctx.mappa_blocco))
        if _norm(t) in fonti:
            par["fonti"] = fonti[_norm(t)]
        par["segmenti"] = r.segs
        risultato["blocchi"].append(par)

    if risultato["formato"] == "strutturato":
        tipi = {b["tipo"] for b in risultato["blocchi"]}
        for t, nome in (("introduzione", "Introduzione"), ("riepilogo", "Riepilogo della lezione"),
                        ("glossario", "Glossario"), ("esame", "Domande d'esame")):
            if t not in tipi:
                ctx.avvisi.append(f"Manca la sezione «{nome}».")
        # termini senza glossario
        gl = next((b for b in risultato["blocchi"] if b["tipo"] == "glossario"), None)
        if gl:
            nel_glossario = {v["termine"].lower() for g in gl["gruppi"] for v in g["voci"]}
            mancanti = sorted(t for t in ctx.termini if t not in nel_glossario)
            if mancanti:
                ctx.avvisi.append("Termini tecnici non presenti nel glossario: " + ", ".join(mancanti))

    risultato["indice"] = [{"id": b["id"], "numero": b.get("numero"), "titolo": b.get("titolo", "")}
                           for b in risultato["blocchi"] if b["tipo"] == "paragrafo"]
    parole = 0
    for b in risultato["blocchi"]:
        for s in b.get("segmenti", []):
            parole += len(s["testo"].split())
    risultato["statistiche"] = {"parole": parole, "paragrafi": n_par,
                                "frasi": sum(len(b.get("segmenti", [])) for b in risultato["blocchi"])}
    return risultato


def parse_file(percorso: Path) -> dict:
    testo = percorso.read_text(encoding="utf-8", errors="replace")
    if percorso.suffix.lower() == ".txt":
        # testo semplice: ogni riga vuota separa i paragrafi
        testo = "\n".join(testo.splitlines())
    return parse_lezione(testo, percorso.stem, percorso.name)


def testo_markdown_paragrafo(testo_file: str, numero_paragrafo: int) -> str:
    """Restituisce il Markdown pulito di un paragrafo (per i prompt)."""
    _, corpo = leggi_front_matter(testo_file)
    corpo = rimuovi_commenti(corpo)
    n = 0
    for t, c in _sezioni(corpo.splitlines(), 2):
        if t is None or SEZIONI_RISERVATE.get(_norm(t)):
            continue
        n += 1
        if n == numero_paragrafo:
            return f"## {t}\n" + "\n".join(c).strip()
    return ""


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python lesson_parser.py file.md [--json]")
        sys.exit(1)
    p = Path(sys.argv[1])
    ris = parse_file(p)
    if "--json" in sys.argv:
        print(json.dumps(ris, ensure_ascii=False, indent=1))
    else:
        print(f"Lezione {ris['numero']} – {ris['titolo']} ({ris['formato']})")
        print("Statistiche:", ris["statistiche"])
        print("Avvisi:" if ris["avvisi"] else "Nessun avviso.")
        for a in ris["avvisi"]:
            print("  -", a)
