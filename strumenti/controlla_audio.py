"""Controllo automatico dell'audio generato: Whisper (su CPU) ritrascrive ogni frase e la confronta col testo.
Segnala le frasi con parole saltate, ripetute o inventate (somiglianza bassa), da rigenerare.

Uso: .venv\\Scripts\\python.exe strumenti\\controlla_audio.py "corsi\\01 Psicologia generale\\lezione-01.md" chatterbox [--soglia 0.85]
Scrive audio/<lezione>/<motore>/controllo.json e stampa le frasi sospette.
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

RADICE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RADICE / "server"))
sys.path.insert(0, str(RADICE / "strumenti"))
from lesson_parser import parse_file  # noqa: E402


def normale(t: str) -> list[str]:
    t = t.lower().replace("’", "'")
    t = re.sub(r"[^\w' ]+", " ", t)
    return t.split()


def leggi_audio(f: Path) -> np.ndarray:
    out = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.int16).astype(np.float32) / 32768


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lezione")
    ap.add_argument("motore")
    ap.add_argument("--soglia", type=float, default=0.85)
    a = ap.parse_args()

    from faster_whisper import WhisperModel
    from genera_audio import per_la_voce

    f_lez = Path(a.lezione).resolve()
    lez = parse_file(f_lez)
    testi = {s["id"]: s["testo"] for b in lez["blocchi"] for s in b.get("segmenti", [])}
    cart = f_lez.parent / "audio" / f_lez.stem / a.motore
    man = json.loads((cart / "manifest.json").read_text(encoding="utf-8"))
    m = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")

    risultati, sospette = {}, []
    for sid, v in man["segmenti"].items():
        if sid not in testi:
            continue
        parti = v.get("parti") or [{"file": v["file"]}]
        audio = np.concatenate([leggi_audio(cart / p["file"]) for p in parti])
        segs, _ = m.transcribe(audio, language="it", beam_size=1, vad_filter=False)
        sentito = " ".join(s.text.strip() for s in segs)
        atteso = per_la_voce(testi[sid])
        sim = difflib.SequenceMatcher(None, normale(atteso), normale(sentito)).ratio()
        risultati[sid] = {"somiglianza": round(sim, 3), "sentito": sentito}
        if sim < a.soglia:
            sospette.append(sid)
            print(f"SOSPETTA {sid} ({sim:.2f})\n   testo:  {atteso}\n   sentito: {sentito}", flush=True)
    (cart / "controllo.json").write_text(json.dumps(risultati, ensure_ascii=False, indent=1), encoding="utf-8")
    media = sum(r["somiglianza"] for r in risultati.values()) / max(1, len(risultati))
    print(f"{a.motore}: {len(risultati)} frasi controllate, somiglianza media {media:.3f}, sospette {len(sospette)}: {', '.join(sospette)}")


if __name__ == "__main__":
    main()
