@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Install-RapierLocal.ps1"
if errorlevel 1 (
  echo.
  echo Rapier installation did not finish. See the error above.
  pause
  exit /b 1
)
echo.
echo Done. Upload the updated Fortmodd folder to your repository.
pause
