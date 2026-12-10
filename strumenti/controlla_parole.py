"""Controlla il database della Palestra delle parole (cartella web/parole/, file fase-NN.json).

Uso:  .venv\\Scripts\\python.exe strumenti\\controlla_parole.py
Stampa gli errori (formato, doppioni, frasi senza il buco, parole da evitare) e alla fine "PAROLE_OK" o "PAROLE_ERRORI".
Il formato è descritto in web/parole/LEGGIMI.md.
"""
import json
import re
import sys
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
CARTELLA = RADICE / "web" / "parole"
TIPI = {"nome", "verbo", "aggettivo", "avverbio", "congiunzione", "espressione"}
PAROLE_PER_FASE = 50


def controlla() -> int:
    errori = 0
    viste: dict[str, str] = {}
    evitare = set()
    f_ev = CARTELLA / "da_evitare.txt"
    if f_ev.is_file():
        evitare = {r.strip().lower() for r in f_ev.read_text(encoding="utf-8").splitlines() if r.strip() and not r.startswith("#")}

    def err(dove, msg):
        nonlocal errori
        errori += 1
        print(f"  ✗ {dove}: {msg}")

    file = sorted(CARTELLA.glob("fase-*.json"))
    if not file:
        print("Nessun file fase-NN.json in web/parole/")
        return 1
    totale = 0
    for f in file:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except Exception as e:  # noqa: BLE001
            err(f.name, f"JSON non valido: {e}")
            continue
        n_atteso = int(re.search(r"(\d+)", f.stem).group(1))
        if d.get("fase") != n_atteso:
            err(f.name, f"campo fase = {d.get('fase')}, atteso {n_atteso}")
        parole = d.get("parole") or []
        if len(parole) != PAROLE_PER_FASE:
            err(f.name, f"{len(parole)} parole invece di {PAROLE_PER_FASE}")
        totale += len(parole)
        for p in parole:
            nome = p.get("parola", "?")
            dove = f"{f.name} · {nome}"
            k = nome.lower()
            if k in viste:
                err(dove, f"doppione (già in {viste[k]})")
            viste[k] = f.name
            if k in evitare:
                err(dove, "è nella lista da_evitare.txt (la conosce già)")
            if p.get("tipo") not in TIPI:
                err(dove, f"tipo non valido: {p.get('tipo')}")
            for c in ("definizione", "definizione2"):
                if not (p.get(c) or "").strip():
                    err(dove, f"manca {c}")
            if len(p.get("sinonimi") or []) < 2:
                err(dove, "servono almeno 2 sinonimi")
            frasi = p.get("frasi") or []
            if len(frasi) != 5:
                err(dove, f"{len(frasi)} frasi invece di 5")
            for fr in frasi:
                buchi = re.findall(r"\{([^{}]+)\}", fr)
                if len(buchi) != 1:
                    err(dove, f"la frase deve avere esattamente un {{buco}}: {fr}")
            sb = p.get("sbagliate") or []
            if len(sb) != 3:
                err(dove, f"{len(sb)} frasi sbagliate invece di 3")
            radice = k[:3]  # i verbi irregolari cambiano presto (attenersi → attiene)
            for s in sb:
                if "{" in s:
                    err(dove, f"le frasi sbagliate non hanno buchi: {s}")
                if radice not in s.lower():
                    err(dove, f"la frase sbagliata non contiene la parola: {s}")
    print(f"{len(file)} fasi, {totale} parole.")
    return errori


if __name__ == "__main__":
    n = controlla()
    print("PAROLE_OK" if n == 0 else f"PAROLE_ERRORI ({n})")
    sys.exit(1 if n else 0)
