@echo off
cd /d "%~dp0"
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
if not exist web\node_modules call npm --prefix web install
call npm --prefix web run build
if errorlevel 1 pause & exit /b 1
if exist backend\venv\Lib\site-packages\segno goto arrancar
rem Solo la primera vez se necesita internet
python -m venv backend\venv
backend\venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -r backend\requirements.txt
if errorlevel 1 pause & exit /b 1
:arrancar
backend\venv\Scripts\python.exe backend\app.py
pause
