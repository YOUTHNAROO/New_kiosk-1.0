@echo off
if not exist "%~dp0windows\dist\MapoKiosk.exe" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\build.ps1"
  if errorlevel 1 exit /b 1
)
start "" "%~dp0windows\dist\MapoKiosk.exe"
