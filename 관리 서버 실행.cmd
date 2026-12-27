@echo off
if not exist "%~dp0server\dist\MapoKiosk.Server.exe" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\build.ps1"
  if errorlevel 1 exit /b 1
)
start "" "%~dp0server\dist\MapoKiosk.Server.exe"
