@echo off
chcp 65001 >nul
title Tocco - studio guidato
cd /d "%~dp0"

rem ---- trova Python ------------------------------------------------------
set "PY="
rem Python 3.12: e' la versione con cui l'app e' provata (le piu' nuove possono non avere ancora tutte le librerie)
where py >nul 2>nul && py -3.12 -c "1" >nul 2>nul && set "PY=py -3.12"
if not defined PY where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto :nopython

rem ---- primo avvio: crea l'ambiente --------------------------------------
if exist ".venv\Scripts\python.exe" goto :pacchetti
echo.
echo   Primo avvio: preparo l'app. Ci vogliono alcuni minuti, serve internet.
echo.
%PY% -m venv .venv
if errorlevel 1 goto :nopython

:pacchetti
set "VPY=.venv\Scripts\python.exe"
type requirements.txt requirements-gpu.txt > ".venv\req_nuovi.txt" 2>nul
fc /b ".venv\req_nuovi.txt" ".venv\req_installati.txt" >nul 2>nul
if not errorlevel 1 goto :avvia
echo   Installo o aggiorno i componenti dell'app...
"%VPY%" -m pip install --disable-pip-version-check -q --upgrade pip
"%VPY%" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto :errore
where nvidia-smi >nul 2>nul
if errorlevel 1 goto :fatto
echo   Trovata una scheda video NVIDIA: installo le librerie per la trascrizione veloce...
"%VPY%" -m pip install --disable-pip-version-check -r requirements-gpu.txt
:fatto
copy /y ".venv\req_nuovi.txt" ".venv\req_installati.txt" >nul

:avvia
"%VPY%" server\avvio.py
if errorlevel 1 pause
exit /b 0

:nopython
echo.
echo   Python non e' installato su questo computer.
echo   Installa Python 3.12 (non una versione piu' nuova) da https://www.python.org/downloads/release/python-31210/
echo   In fondo alla pagina scegli "Windows installer (64-bit)".
echo   Durante l'installazione spunta "Add python.exe to PATH".
echo   Poi fai di nuovo doppio clic su AVVIA.bat
echo.
start "" "https://www.python.org/downloads/release/python-31210/"
pause
exit /b 1

:errore
echo.
echo   Installazione non riuscita. Controlla la connessione a internet e riprova.
pause
exit /b 1
