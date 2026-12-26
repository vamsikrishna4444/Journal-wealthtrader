@echo off
rem Opens the Wealth Trader Journal on this computer. Keep this window open while you use it.
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found on this computer.
  echo Install it from python.org, or upload this folder to a web host instead.
  pause
  exit /b 1
)
start "" "http://127.0.0.1:8765/"
python -m http.server 8765 --bind 127.0.0.1
