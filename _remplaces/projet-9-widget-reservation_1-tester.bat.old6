@echo off
rem Tests du coeur du widget (aucune installation necessaire — node:test).
cd /d "%~dp0"
node --test tests/widget.test.js
if errorlevel 1 (
  echo.
  echo === ECHEC : copie la sortie dans la session Claude ===
) else (
  echo.
  echo === OK ! Voir page-demo.html pour l'essayer en vrai ===
)
pause
