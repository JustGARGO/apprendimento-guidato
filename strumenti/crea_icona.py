"""Crea web/img/tocco.ico (per il collegamento di avvio) e web/img/icona-192.png da web/img/logo.svg.
Uso: .venv\\Scripts\\python.exe strumenti\\crea_icona.py"""
import struct
from pathlib import Path

import pymupdf

RADICE = Path(__file__).resolve().parent.parent
SVG = RADICE / "web" / "img" / "logo.svg"


def png(lato: int) -> bytes:
    doc = pymupdf.open(str(SVG))
    pagina = doc[0]
    zoom = lato / pagina.rect.width
    pix = pagina.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=True)
    return pix.tobytes("png")


def scrivi_ico(destinazione: Path, lati=(16, 24, 32, 48, 64, 128, 256)):
    immagini = [png(l) for l in lati]
    testa = struct.pack("<HHH", 0, 1, len(immagini))
    voci, dati = b"", b""
    offset = 6 + 16 * len(immagini)
    for l, im in zip(lati, immagini):
        voci += struct.pack("<BBBBHHII", l % 256, l % 256, 0, 0, 1, 32, len(im), offset + len(dati))
        dati += im
    destinazione.write_bytes(testa + voci + dati)


if __name__ == "__main__":
    scrivi_ico(RADICE / "web" / "img" / "tocco.ico")
    (RADICE / "web" / "img" / "icona-192.png").write_bytes(png(192))
    (RADICE / "web" / "img" / "icona-512.png").write_bytes(png(512))
    print("Icone create in web/img/")
