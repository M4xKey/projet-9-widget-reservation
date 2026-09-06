@echo off
rem Tests du coeur du widget (aucune installation necessaire — node:test).
rem widget.test.js = formulaire/creneaux/plan de salle ; chat-widget.test.js = assistant chat.
cd /d "%~dp0"
node --test tests/widget.test.js tests/plan.test.js tests/chat-widget.test.js
if errorlevel 1 (
  echo.
  echo === ECHEC : copie la sortie dans la session Claude ===
) else (
  echo.
  echo === OK ^(23 tests^) ! Voir page-demo.html pour l'essayer en vrai ===
)
pause
