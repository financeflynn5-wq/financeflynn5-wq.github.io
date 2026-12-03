@echo off
REM Starts a tiny local web server for Nebula Vanguard and opens it in your browser.
cd /d "%~dp0"
start "Nebula Vanguard server" /min python -m http.server 8765 --bind 127.0.0.1
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:8765/
