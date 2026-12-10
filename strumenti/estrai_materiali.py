"""Estrae in testo i materiali di una lezione (slide PDF, trascrizione DOCX, mappa concettuale) in <materia>/_estratti/.
Uso: .venv\\Scripts\\python.exe strumenti\\estrai_materiali.py "Materiale/Materie/Psicologia generale" 1 [trascrizione.zip] [mappa.pdf]
I file originali non vengono modificati."""
import re
import sys
import zipfile
from pathlib import Path

import pymupdf


def testo_pdf(pdf: Path, etichetta: str) -> str:
    d = pymupdf.open(str(pdf))
    parti = [f"# {pdf.name} ({len(d)} pagine)"]
    for i, p in enumerate(d, 1):
        parti.append(f"\n=== {etichetta} {i} ===\n{p.get_text().strip()}")
    return "\n".join(parti)


def testo_docx(dati: bytes) -> str:
    import io
    with zipfile.ZipFile(io.BytesIO(dati)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
    paragrafi = []
    for p in re.findall(r"<w:p[ >].*?</w:p>", xml, flags=re.S):
        t = "".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", p, flags=re.S))
        t = t.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"').replace("&apos;", "'")
        if t.strip():
            paragrafi.append(t.strip())
    return "\n".join(paragrafi)


def main():
    materia = Path(sys.argv[1])
    n = int(sys.argv[2])
    out = materia / "_estratti"
    out.mkdir(exist_ok=True)
    nn = f"{n:02d}"
    # slide: PDF diretto oppure dentro lo zip
    pdf = materia / f"PGE_IT_L{nn}.pdf"
    zp = materia / f"PGE_IT_L{nn}.zip"
    if not pdf.exists() and zp.exists():
        with zipfile.ZipFile(zp) as z:
            z.extractall(out / f"L{nn}_zip")
        cand = sorted((out / f"L{nn}_zip").rglob(f"*L{nn}.pdf")) or sorted((out / f"L{nn}_zip").rglob("*.pdf"))
        pdf = cand[0]
    (out / f"L{nn}_slide.txt").write_text(testo_pdf(pdf, "SLIDE"), encoding="utf-8")
    print("slide:", pdf)
    if len(sys.argv) > 3 and sys.argv[3]:
        with zipfile.ZipFile(materia / sys.argv[3]) as z:
            for nome in z.namelist():
                if nome.lower().endswith(".docx"):
                    suff = "en" if "_en" in nome.lower() else "it"
                    (out / f"L{nn}_trascrizione_{suff}.txt").write_text(testo_docx(z.read(nome)), encoding="utf-8")
                    print("trascrizione:", nome)
    if len(sys.argv) > 4 and sys.argv[4]:
        (out / f"L{nn}_mappa.txt").write_text(testo_pdf(materia / sys.argv[4], "MAPPA PAGINA"), encoding="utf-8")
        print("mappa:", sys.argv[4])


if __name__ == "__main__":
    main()
