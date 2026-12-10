@echo off
chcp 65001 >nul
title Apprendimento Guidato
cd /d "%~dp0"

rem ---- ambiente gia' pronto? (se la cartella dell'app e' stata spostata va rifatto)
if not exist ".venv\Scripts\python.exe" goto :trovapython
".venv\Scripts\python.exe" -c "1" >nul 2>nul
if not errorlevel 1 goto :pacchetti
echo   La cartella dell'app e' stata spostata: preparo di nuovo l'ambiente...
rmdir /s /q ".venv"

:trovapython
rem ---- Python privato dell'app (cartella "python" dentro l'app): non si installa nel computer,
rem ---- non cambia niente fuori da questa cartella e non chiede permessi. E' il pacchetto ufficiale
rem ---- della Python Software Foundation (Python 3.12.10, circa 15 MB).
set "PY="
if exist "python\python.exe" goto :privato
echo.
echo   Primo avvio: scarico Python 3.12 solo per l'app (circa 15 MB).
echo   Non si installa nel computer: resta dentro questa cartella.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing 'https://www.nuget.org/api/v2/package/python/3.12.10' -OutFile 'python_scaricato.zip'; Expand-Archive -Force 'python_scaricato.zip' 'python_scaricato'; Move-Item 'python_scaricato\tools' 'python'; Remove-Item -Recurse -Force 'python_scaricato', 'python_scaricato.zip'"
:privato
if exist "python\python.exe" set PY="%CD%\python\python.exe"
if defined PY goto :creaambiente

rem ---- download non riuscito: provo un Python 3.12 gia' installato nel computer
if exist "python_scaricato" rmdir /s /q "python_scaricato"
if exist "python_scaricato.zip" del /q "python_scaricato.zip"
where py >nul 2>nul && py -3.12 -c "1" >nul 2>nul && set "PY=py -3.12"
if not defined PY where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto :nopython

:creaambiente
echo.
echo   Preparo l'app. La prima volta ci vogliono alcuni minuti, serve internet.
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
rem ---- B64: icona sul desktop (una volta sola: se la cancelli non torna finche' non si rifa' l'ambiente)
if exist ".venv\collegamento_desktop.txt" goto :parti
set "CARTELLA_APP=%CD%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$c = $env:CARTELLA_APP; $d = [Environment]::GetFolderPath('Desktop'); $s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Apprendimento Guidato.lnk')); $s.TargetPath = (Join-Path $c 'AVVIA.bat'); $s.WorkingDirectory = $c; $s.IconLocation = (Join-Path $c 'web\img\tocco.ico'); $s.WindowStyle = 7; $s.Description = 'Apprendimento Guidato'; $s.Save()" >nul 2>nul
if not errorlevel 1 echo   Ho messo l'icona "Apprendimento Guidato" sul desktop: la prossima volta basta un doppio clic li'.
echo fatto> ".venv\collegamento_desktop.txt"
:parti
"%VPY%" server\avvio.py
if errorlevel 1 pause
exit /b 0

:nopython
echo.
echo   Non sono riuscito a scaricare Python (controlla la connessione a internet e riprova).
echo   Se continua a non funzionare, installalo a mano:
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
