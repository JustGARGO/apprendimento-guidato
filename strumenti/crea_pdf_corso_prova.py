"""Crea le slide e la mappa concettuale (PDF) del corso di prova. Uso: python strumenti/crea_pdf_corso_prova.py"""
from pathlib import Path
import pymupdf as fitz

BASE = Path(__file__).resolve().parent.parent / "corsi" / "00 Corso di prova"

def pdf(percorso, pagine, larg=960, alt=540, colore=(0.18, 0.44, 0.69)):
    percorso.parent.mkdir(parents=True, exist_ok=True)
    doc = fitz.open()
    for i, (titolo, righe) in enumerate(pagine, 1):
        p = doc.new_page(width=larg, height=alt)
        p.draw_rect(fitz.Rect(0, 0, larg, 90), color=colore, fill=colore)
        p.insert_text((40, 58), titolo, fontsize=30, color=(1, 1, 1), fontname="helv")
        y = 150
        for r in righe:
            p.insert_text((60, y), r, fontsize=24, fontname="helv", color=(0.1, 0.1, 0.1))
            y += 50
        p.insert_text((larg - 80, alt - 25), f"{i}", fontsize=16, fontname="helv", color=(0.5, 0.5, 0.5))
    doc.save(percorso)

pdf(BASE / "pdf" / "lezione-01.pdf", [
    ("Come si usa questa app", ["- Paragrafi: domanda, risposta breve, spiegazione", "- Esempio, immagini, in breve", "- Domande alla fine di ogni paragrafo"]),
    ("La barra della voce", ["- Play / pausa: barra spaziatrice", "- Frase prima / dopo", "- Paragrafo prima / dopo", "- Velocita' da 0,6x a 2x"]),
    ("Parole difficili", ["- Seleziona la parola", "- Premi D oppure 'Definisci'", "- Finisce nel vocabolario personale"]),
    ("Rispondere alle domande", ["- A voce con il microfono (consigliato)", "- Oppure scrivendo", "- Poi: copia il prompt di controllo"]),
])
pdf(BASE / "pdf" / "lezione-02.pdf", [
    ("La memoria quando studi", ["- Dimentichiamo in fretta", "- Ripassare al momento giusto aiuta"]),
    ("La curva dell'oblio (Ebbinghaus)", ["- Il ricordo cala veloce all'inizio", "- Poi cala sempre piu' piano"]),
    ("Ripetizione spaziata", ["- Ripasso dopo 1, 3, 7, 15, 30 giorni", "- Sbagliata? Torna domani"]),
])
# mappa concettuale: orizzontale, con riquadri collegati
doc = fitz.open()
for n, (centro, rami) in enumerate([
    ("Usare l'app", ["Voce", "Slide e mappa", "Paragrafi"]),
    ("Parole difficili", ["Definisci (D)", "Vocabolario", "Chiedi spiegazione"]),
    ("Domande", ["A voce", "Scritte", "Ripasso"]),
], 1):
    p = doc.new_page(width=792, height=612)
    c = fitz.Rect(296, 260, 496, 330)
    p.draw_rect(c, color=(0.18, 0.49, 0.31), fill=(0.87, 0.95, 0.89), width=2)
    p.insert_textbox(c + (0, 22, 0, 0), centro, fontsize=20, align=1, fontname="helv")
    for k, r in enumerate(rami):
        x = 70 + k * 240
        box = fitz.Rect(x, 450, x + 180, 510)
        p.draw_line(fitz.Point(396, 330), fitz.Point(x + 90, 450), color=(0.4, 0.4, 0.4), width=1.5)
        p.draw_rect(box, color=(0.18, 0.44, 0.69), fill=(0.9, 0.94, 0.99), width=1.5)
        p.insert_textbox(box + (0, 20, 0, 0), r, fontsize=16, align=1, fontname="helv")
    p.insert_text((30, 40), f"Mappa di riepilogo – pagina {n}", fontsize=16, fontname="helv", color=(0.4, 0.4, 0.4))
(BASE / "mappe").mkdir(exist_ok=True)
doc.save(BASE / "mappe" / "lezione-01.pdf")
print("PDF creati")
