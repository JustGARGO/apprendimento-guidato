@echo off
rem Crea una copia nuova di zecca dell'app (senza dati personali) da dare a un'altra persona.
cd /d "%~dp0"
".venv\Scripts\python.exe" strumenti\crea_pacchetto.py %*
pause
