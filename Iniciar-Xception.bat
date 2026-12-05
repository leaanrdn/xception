@echo off
cd /d "%~dp0"
title Xception
where py >nul 2>nul && (py -3 xception_server.py & goto :eof)
where python >nul 2>nul && (python xception_server.py & goto :eof)
echo Falta Python 3: instalalo desde python.org (tilda "Add to PATH") y volve a abrir este archivo.
pause
