"""Costruisce il dizionario offline (SQLite) dal dump del Wikizionario italiano.

Uso:
  python -I strumenti/costruisci_dizionario.py dati/dizionario_offline/itwiktionary-latest-pages-articles.xml.bz2

Crea dati/dizionario_offline/wikizionario.sqlite con una riga per parola italiana:
  parola -> JSON {tipo, definizioni, sinonimi, contrari}
Il dump si riscarica da https://dumps.wikimedia.org/itwiktionary/latest/ (circa 70 MB, aggiornato ogni mese).
"""
from __future__ import annotations

import bz2
import json
import sqlite3
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RADICE / "server"))
from dizionario import analizza_wikitext  # noqa: E402


def main():
    dump = Path(sys.argv[1]).resolve()
    out = RADICE / "dati" / "dizionario_offline" / "wikizionario.sqlite"
    tmp = out.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.execute("CREATE TABLE voci (parola TEXT PRIMARY KEY, dati TEXT NOT NULL)")
    t0 = time.time()
    pagine = voci = 0
    titolo = ns = None
    lotto = []
    with bz2.open(dump, "rb") as f:
        for _evento, el in ET.iterparse(f, events=("end",)):
            tag = el.tag.rsplit("}", 1)[-1]
            if tag == "title":
                titolo = el.text
            elif tag == "ns":
                ns = el.text
            elif tag == "text":
                wt = el.text or ""
                if ns == "0" and titolo and "{{-it-}}" in wt:
                    try:
                        ris = analizza_wikitext(wt)
                    except Exception:
                        ris = None
                    if ris:
                        lotto.append((titolo.lower(), json.dumps(ris, ensure_ascii=False)))
                        voci += 1
            elif tag == "page":
                pagine += 1
                el.clear()
                if len(lotto) >= 5000:
                    db.executemany("INSERT OR IGNORE INTO voci VALUES (?, ?)", lotto); lotto.clear()
                if pagine % 50000 == 0:
                    print(f"{pagine} pagine, {voci} voci italiane, {time.time() - t0:.0f} s", flush=True)
    db.executemany("INSERT OR IGNORE INTO voci VALUES (?, ?)", lotto)
    db.commit()
    db.execute("VACUUM")
    db.close()
    tmp.replace(out)
    print(f"FATTO: {voci} voci in {out} ({out.stat().st_size / 1e6:.1f} MB), {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
