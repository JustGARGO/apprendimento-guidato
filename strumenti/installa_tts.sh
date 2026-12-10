#!/bin/bash
# Installa i due motori di sintesi vocale locali in ambienti separati (le loro librerie sono in conflitto).
# Uso (Git Bash): bash strumenti/installa_tts.sh
set -x
cd "$(dirname "$0")/.."
PY="$(command -v py >/dev/null && echo "py -3.12" || echo python)"
mkdir -p .tts

# --- Chatterbox (Resemble AI, multilingue con l'italiano) ---
if [ ! -f .tts/chatterbox/Scripts/python.exe ]; then $PY -m venv .tts/chatterbox; fi
C=.tts/chatterbox/Scripts/python.exe
$C -m pip install -q --upgrade pip
$C -m pip install torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cu124
$C -m pip install chatterbox-tts soundfile
$C -c "import torch, chatterbox; print('CHATTERBOX_OK', torch.__version__, torch.cuda.is_available())"

# --- Qwen3-TTS (Alibaba) ---
if [ ! -f .tts/qwen/Scripts/python.exe ]; then $PY -m venv .tts/qwen; fi
Q=.tts/qwen/Scripts/python.exe
$Q -m pip install -q --upgrade pip
$Q -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
$Q -m pip install -U qwen-tts soundfile
$Q -c "import torch, qwen_tts; print('QWEN_OK', torch.__version__, torch.cuda.is_available())"
echo INSTALLAZIONE_FINITA
