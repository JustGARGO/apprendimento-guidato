"""Trascrizione con i tempi (B49): dall'audio di una videolezione crea un testo con [mm:ss] all'inizio di ogni frase.

Serve per i marcatori delle fonti dei paragrafi (<!-- fonti: trascrizione 12:30-18:05; slide 4-9 -->):
l'LLM che scrive le lezioni legge questo file e sa in quale minuto della videolezione si parla di ogni argomento.

Uso: .venv\\Scripts\\python.exe strumenti\\trascrivi_con_tempi.py <audio.mp3> <uscita.txt> [--modello large-v3-turbo]
"""
from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
os.environ.setdefault("HF_HUB_CACHE", str(RADICE / "modelli" / "huggingface"))


def mmss(s: float) -> str:
    s = int(s)
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60:02d}:{s % 60:02d}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("uscita")
    ap.add_argument("--modello", default="large-v3-turbo")
    a = ap.parse_args()
    sys.path.insert(0, str(RADICE / "server"))
    from stt import _aggiungi_dll_cuda  # DLL CUDA delle librerie nvidia-* (come fa il server)
    _aggiungi_dll_cuda()
    from faster_whisper import WhisperModel
    try:
        m = WhisperModel(a.modello, device="cuda", compute_type="float16")
    except Exception:  # noqa: BLE001 – senza scheda video NVIDIA
        m = WhisperModel("small", device="cpu", compute_type="int8")
    t0 = time.time()
    # decodifica con ffmpeg (16 kHz, mono): evita i problemi di versione di PyAV
    import subprocess

    import numpy as np
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", a.audio, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                         capture_output=True, check=True).stdout
    audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
    segmenti, info = m.transcribe(audio, language="it", vad_filter=True, beam_size=5)
    righe = []
    for s in segmenti:
        righe.append(f"[{mmss(s.start)}] {s.text.strip()}")
        if len(righe) % 50 == 0:
            print(f"{mmss(s.end)} / {mmss(info.duration)}", flush=True)
    Path(a.uscita).write_text(
        f"# Trascrizione con i tempi di {Path(a.audio).name} (durata {mmss(info.duration)})\n"
        "# Ogni riga comincia con il minuto:secondo in cui la frase inizia nella videolezione.\n\n" + "\n".join(righe) + "\n",
        encoding="utf-8")
    print(f"FATTO {len(righe)} frasi in {time.time() - t0:.0f} s -> {a.uscita}")


if __name__ == "__main__":
    sys.exit(main())
