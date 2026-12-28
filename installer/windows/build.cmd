@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
set "payload=%CD%\desktop\target\release\gitpulse-desktop.exe"
if not "%~1"=="" set "payload=%~f1"
if not defined ISCC if exist "%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 7\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 7\ISCC.exe"
if not defined ISCC set "ISCC=ISCC.exe"
for /f "delims=" %%v in ('powershell.exe -NoProfile -Command "(Get-Content -Raw desktop/tauri.conf.json | ConvertFrom-Json).version"') do set "version=%%v"
if not defined version exit /b 1
"%ISCC%" /Qp "/DVersion=%version%" "/DPayload=%payload%" installer\windows\GitPulse.iss
set "result=%errorlevel%"
popd
exit /b %result%
