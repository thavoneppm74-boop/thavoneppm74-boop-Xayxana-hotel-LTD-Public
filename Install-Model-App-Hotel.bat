@echo off
cd /d "%~dp0"
title Model App Hotel - Auto Installer

echo ==============================================================
echo   Model App Hotel (model-apps-all-hotel)
echo   Shortcut: Model App Hotel ^| Full-Screen Desktop App Mode
echo ==============================================================
echo.

set "NODE_EXE="
where node >nul 2>nul
if not errorlevel 1 (
  set "NODE_EXE=node"
) else if exist "%ProgramFiles%\nodejs\node.exe" (
  set "PATH=%ProgramFiles%\nodejs;%APPDATA%\npm;%PATH%"
  set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
) else if exist "%ProgramFiles(x86)%\nodejs\node.exe" (
  set "PATH=%ProgramFiles(x86)%\nodejs;%APPDATA%\npm;%PATH%"
  set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
) else if exist "%LocalAppData%\Programs\nodejs\node.exe" (
  set "PATH=%LocalAppData%\Programs\nodejs;%APPDATA%\npm;%PATH%"
  set "NODE_EXE=%LocalAppData%\Programs\nodejs\node.exe"
)

if "%NODE_EXE%"=="" (
  echo [!] Node.js was not found on this computer.
  echo Please download and install Node.js LTS from https://nodejs.org/
  echo After installing Node.js, close any Chocolatey popup and run this file again.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

echo [OK] Found Node.js:
"%NODE_EXE%" -v
echo.

chcp 65001 >nul
"%NODE_EXE%" "%~dp0install-and-deploy.mjs" --target=model
if errorlevel 1 (
  echo.
  echo [!] Installation failed. Please check the error message above.
  pause
  exit /b 1
)

echo.
echo Done! You can now double-click "Model App Hotel" on your Desktop.
pause
