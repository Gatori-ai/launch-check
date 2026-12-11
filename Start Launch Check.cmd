@echo off
rem Double-click to start Launch Check on Windows. It opens your latest report in your browser.
rem Keep this window open while you use the page; close it to stop.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Launch Check needs Node 20 or later. Install it from https://nodejs.org, then double-click this file again.
  pause
  exit /b 1
)
node bin\launch.mjs serve --open
pause
