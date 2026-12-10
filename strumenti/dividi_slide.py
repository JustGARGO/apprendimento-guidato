"""Divide un PDF di slide stampate "2 per pagina" (A4 verticale) in un PDF con UNA slide per pagina.
Così la pagina N del nuovo PDF è la slide N (la 1 è la copertina) e gli apici ^[N] coincidono con i numeri delle slide.
Uso: .venv\\Scripts\\python.exe strumenti\\dividi_slide.py <origine.pdf> <destinazione.pdf>"""
import sys

import pymupdf

# zone delle due slide su una pagina A4 (595 x 842 punti), con un piccolo margine
SOPRA = pymupdf.Rect(48, 92, 560, 384)
SOTTO = pymupdf.Rect(48, 456, 560, 748)


def dividi(origine: str, destinazione: str):
    src = pymupdf.open(origine)
    out = pymupdf.open()
    for i in range(len(src)):
        for zona in (SOPRA, SOTTO):
            # salta le zone vuote (per esempio l'ultima mezza pagina)
            if not src[i].get_text(clip=zona).strip() and not src[i].get_images():
                continue
            pag = out.new_page(width=zona.width, height=zona.height)
            pag.show_pdf_page(pag.rect, src, i, clip=zona)
    out.save(destinazione, garbage=3, deflate=True)
    print(f"{len(src)} pagine -> {len(out)} slide: {destinazione}")


if __name__ == "__main__":
    dividi(sys.argv[1], sys.argv[2])
