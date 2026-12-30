@echo off
title OptiAlign Local Release
setlocal

set "OPTIALIGN_DIR=%~dp0"
if "%OPTIALIGN_DIR:~-1%"=="\" set "OPTIALIGN_DIR=%OPTIALIGN_DIR:~0,-1%"

if not exist "%OPTIALIGN_DIR%\scripts\launch-optialign.mjs" (
  echo [OptiAlign] Missing launcher script: "%OPTIALIGN_DIR%\scripts\launch-optialign.mjs"
  echo Ensure Launch OptiAlign.bat remains in the OptiAlign project root folder.
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [OptiAlign] Node.js was not found on PATH.
  echo Install Node.js 20+ and re-run Launch OptiAlign.bat.
  pause
  exit /b 1
)

if not exist "%OPTIALIGN_DIR%\node_modules\vite\bin\vite.js" (
  echo [OptiAlign] Frontend dependencies are not installed yet.
  echo Run "npm install" and "npm run build" in "%OPTIALIGN_DIR%" first.
  pause
  exit /b 1
)

if not exist "%OPTIALIGN_DIR%\backend\.venv\Scripts\python.exe" (
  echo [OptiAlign] Python virtual environment not found at "%OPTIALIGN_DIR%\backend\.venv".
  echo Create it with:
  echo   python -m venv backend\.venv
  echo   backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
  pause
  exit /b 1
)

cd /d "%OPTIALIGN_DIR%"
node scripts\launch-optialign.mjs
if errorlevel 1 (
  echo.
  echo [OptiAlign] Launcher exited with an error.
  pause
  exit /b 1
)
