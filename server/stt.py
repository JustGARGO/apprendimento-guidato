"""Trascrizione vocale locale con faster-whisper, quasi in tempo reale.

Il browser invia pezzi di audio (PCM 16 bit, 16 kHz, mono) ogni secondo.
Un unico thread di lavoro (una sola GPU) trascrive i blocchi gia' completi mentre la persona parla:
quando ci sono almeno BLOCCO_S secondi non trascritti, taglia nel punto piu' silenzioso
degli ultimi secondi e trascrive quel pezzo. Allo stop resta da trascrivere solo l'ultimo pezzo.
"""
from __future__ import annotations

import os
import sys
import threading
import time
import uuid
import wave
from datetime import datetime
from pathlib import Path

import numpy as np

SR = 16000
BLOCCO_S = 12.0        # trascrivi quando ci sono almeno 12 s non trascritti
FINESTRA_TAGLIO_S = 3.0
ANTEPRIMA_OGNI_S = 3.0
MAX_DURATA_S = 15 * 60


def _aggiungi_dll_cuda():
    """Su Windows rende visibili le DLL CUDA installate con i pacchetti pip nvidia-* o con torch."""
    if os.name != "nt":
        return
    cartelle = []
    for base in sys.path:
        p = Path(base)
        if not p.is_dir():
            continue
        nv = p / "nvidia"
        if nv.is_dir():
            for sub in nv.iterdir():
                b = sub / "bin"
                if b.is_dir():
                    cartelle.append(b)
        tl = p / "torch" / "lib"
        if tl.is_dir():
            cartelle.append(tl)
    for c in cartelle:
        try:
            os.add_dll_directory(str(c))
        except Exception:
            pass
        os.environ["PATH"] = str(c) + os.pathsep + os.environ.get("PATH", "")


class Sessione:
    def __init__(self, cartella_reg: Path, info: dict):
        self.id = uuid.uuid4().hex[:12]
        self.info = info
        self.pezzi: list[np.ndarray] = []
        self.audio = np.zeros(0, dtype=np.float32)
        self.fatto = 0              # campioni gia' trascritti
        self.testi: list[str] = []
        self.anteprima = ""
        self.ultima_anteprima = 0.0
        self.stop = False
        self.finita = False
        self.errore = None
        self.creata = time.time()
        self.lock = threading.Lock()
        self.file_wav = cartella_reg / f"{datetime.now():%Y-%m-%d_%H-%M-%S}_{self.id}.wav"

    def aggiungi(self, dati: bytes):
        a = np.frombuffer(dati, dtype=np.int16).astype(np.float32) / 32768.0
        with self.lock:
            if len(self.audio) / SR < MAX_DURATA_S:
                self.audio = np.concatenate([self.audio, a])

    def testo(self) -> str:
        t = " ".join(x.strip() for x in self.testi if x.strip())
        return t

    def stato(self) -> dict:
        return {
            "id": self.id,
            "testo": self.testo(),
            "anteprima": self.anteprima,
            "finita": self.finita,
            "errore": self.errore,
            "secondi": round(len(self.audio) / SR, 1),
            "trascritti": round(self.fatto / SR, 1),
        }

    def salva_wav(self):
        try:
            self.file_wav.parent.mkdir(parents=True, exist_ok=True)
            with wave.open(str(self.file_wav), "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(SR)
                w.writeframes((np.clip(self.audio, -1, 1) * 32767).astype(np.int16).tobytes())
        except Exception as e:  # non bloccare la trascrizione per un errore di salvataggio
            print("Errore salvataggio WAV:", e)


class Trascrittore:
    def __init__(self, cfg: dict, cartella_reg: Path):
        self.cfg = cfg
        self.cartella_reg = cartella_reg
        self.modello = None
        self.stato = "non caricato"
        self.dettagli = ""
        self.dispositivo = None
        self.gpu_occupata = ""   # B1: motivo per cui la scheda video è lasciata ad altri (es. generazione audio)
        self.sessioni: dict[str, Sessione] = {}
        self._lock_modello = threading.Lock()
        self._evento = threading.Event()
        self._thread = threading.Thread(target=self._ciclo, daemon=True)
        self._thread.start()

    # ------------------------------------------------------------ modello
    def carica(self):
        with self._lock_modello:
            if self.modello is not None or self.stato == "caricamento":
                return
            self.stato = "caricamento"
        try:
            _aggiungi_dll_cuda()
            from faster_whisper import WhisperModel  # noqa: import lento
        except Exception as e:
            self.stato = "non installato"
            self.dettagli = f"faster-whisper non disponibile: {e}"
            return
        disp = self.cfg.get("whisper_dispositivo", "auto")
        tentativi = []
        if self.gpu_occupata:
            # scheda video occupata: modello grande su processore (più lento, ma non si blocca)
            tentativi.append(("cpu", self.cfg.get("whisper_modello_cpu_occupata", "large-v3-turbo"), "int8"))
        if disp in ("auto", "cuda") and not self.gpu_occupata:
            tentativi.append(("cuda", self.cfg.get("whisper_modello", "large-v3-turbo"),
                              self.cfg.get("whisper_calcolo_gpu", "int8_float16")))
        if disp in ("auto", "cpu"):
            tentativi.append(("cpu", self.cfg.get("whisper_modello_cpu", "small"), "int8"))
        errori = []
        for device, nome, calc in tentativi:
            try:
                m = WhisperModel(nome, device=device, compute_type=calc)
                # prova veloce (verifica che le librerie CUDA funzionino davvero)
                list(m.transcribe(np.zeros(SR, dtype=np.float32), language="it")[0])
                self.modello = m
                self.dispositivo = device
                self.stato = "pronto"
                self.dettagli = f"{nome} su {device.upper()} ({calc})" + (
                    f" – scheda video occupata: {self.gpu_occupata}" if self.gpu_occupata else "")
                print(f"[Whisper] pronto: {self.dettagli}")
                return
            except Exception as e:
                errori.append(f"{device}/{nome}: {e}")
                print(f"[Whisper] non riuscito {device}/{nome}: {e}")
        self.stato = "errore"
        self.dettagli = " | ".join(errori)

    def libera_gpu(self, libera: bool, motivo: str = "generazione dell'audio"):
        """B1: con libera=True Whisper lascia la scheda video (si ricarica sul processore);
        con libera=False torna sulla scheda video. Una trascrizione in corso finisce con il modello vecchio."""
        nuovo = motivo if libera else ""
        if nuovo == self.gpu_occupata:
            return self.info()
        self.gpu_occupata = nuovo
        with self._lock_modello:
            if self.stato == "caricamento":
                return self.info()   # il caricamento in corso legge già il nuovo valore
            vecchio, self.modello = self.modello, None
            self.stato, self.dispositivo = "non caricato", None
        if vecchio is not None:
            del vecchio
            import gc
            gc.collect()
            self.carica_in_background()
        return self.info()

    def carica_in_background(self):
        threading.Thread(target=self.carica, daemon=True).start()

    def info(self) -> dict:
        return {"stato": self.stato, "dettagli": self.dettagli, "dispositivo": self.dispositivo,
                "gpu_occupata": self.gpu_occupata}

    def _trascrivi(self, audio: np.ndarray, contesto: str = "") -> str:
        m = self.modello   # copia locale: il modello può essere cambiato da libera_gpu() nel frattempo
        if m is None or len(audio) < SR * 0.3:
            return ""
        segs, _ = m.transcribe(
            audio, language="it", beam_size=self.cfg.get("whisper_beam", 5),
            vad_filter=True, condition_on_previous_text=False,
            initial_prompt=(contesto[-200:] if contesto else None),
        )
        return " ".join(s.text.strip() for s in segs).strip()

    # ------------------------------------------------------------ sessioni
    def nuova(self, info: dict) -> Sessione:
        if self.modello is None and self.stato not in ("caricamento",):
            self.carica_in_background()
        s = Sessione(self.cartella_reg, info)
        self.sessioni[s.id] = s
        # pulizia sessioni vecchie
        for k, v in list(self.sessioni.items()):
            if v.finita and time.time() - v.creata > 3600:
                del self.sessioni[k]
        return s

    def pezzo(self, sid: str, dati: bytes):
        s = self.sessioni.get(sid)
        if not s or s.stop:
            return False
        s.aggiungi(dati)
        self._evento.set()
        return True

    def ferma(self, sid: str):
        s = self.sessioni.get(sid)
        if s:
            s.stop = True
            self._evento.set()
        return s

    def _punto_taglio(self, audio: np.ndarray, inizio: int, fine: int) -> int:
        """Campione piu' silenzioso tra fine-FINESTRA e fine."""
        a = max(inizio + int(SR * (BLOCCO_S - FINESTRA_TAGLIO_S)), fine - int(SR * FINESTRA_TAGLIO_S))
        if a >= fine:
            return fine
        fin = 4800  # 300 ms
        pezzo = audio[a:fine]
        if len(pezzo) < fin:
            return fine
        n = len(pezzo) // fin
        energie = [float(np.sqrt(np.mean(pezzo[i * fin:(i + 1) * fin] ** 2))) for i in range(n)]
        i = int(np.argmin(energie))
        return a + i * fin + fin // 2

    def _ciclo(self):
        while True:
            self._evento.wait(timeout=0.5)
            self._evento.clear()
            for s in list(self.sessioni.values()):
                if s.finita:
                    continue
                try:
                    self._lavora(s)
                except Exception as e:
                    s.errore = str(e)
                    s.finita = True
                    print("[Whisper] errore:", e)

    def _lavora(self, s: Sessione):
        if self.modello is None:
            if self.stato in ("errore", "non installato"):
                s.errore = "Trascrizione non disponibile: " + self.dettagli
                if s.stop:
                    s.salva_wav()
                    s.finita = True
                return
            if s.stop and self.stato != "caricamento":
                self.carica()
            if self.modello is None:
                return
        with s.lock:
            audio = s.audio
        totale = len(audio)
        # blocchi completi
        while totale - s.fatto >= int(SR * BLOCCO_S):
            taglio = self._punto_taglio(audio, s.fatto, s.fatto + int(SR * BLOCCO_S))
            t = self._trascrivi(audio[s.fatto:taglio], s.testo())
            if t:
                s.testi.append(t)
            s.fatto = taglio
            s.anteprima = ""
        if s.stop:
            t = self._trascrivi(audio[s.fatto:totale], s.testo())
            if t:
                s.testi.append(t)
            s.fatto = totale
            s.anteprima = ""
            s.salva_wav()
            s.finita = True
            return
        # anteprima della coda (solo con GPU, e' veloce)
        if self.dispositivo == "cuda" and time.time() - s.ultima_anteprima > ANTEPRIMA_OGNI_S and totale - s.fatto > SR * 1.5:
            s.anteprima = self._trascrivi(audio[s.fatto:totale], s.testo())
            s.ultima_anteprima = time.time()
