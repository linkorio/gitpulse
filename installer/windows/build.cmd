@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
set "payload=desktop\target\release\gitpulse-desktop.exe"
if not "%~1"=="" set "payload=%~1"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:desktop\icons\icon.ico "/resource:%payload%,gitpulse-desktop.exe" /out:desktop\target\GitPulse-Setup-x64.exe installer\windows\Setup.cs
set "result=%errorlevel%"
popd
exit /b %result%
