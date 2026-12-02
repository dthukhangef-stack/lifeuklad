@echo off
setlocal
cd /d "%~dp0"

if not exist "run_pc.py" (
    echo [ERROR] Please extract the entire ZIP archive to a normal folder first!
    echo Do NOT double-click start.bat directly inside the ZIP preview window.
    pause
    exit /b 1
)

where python >nul 2>nul
if errorlevel 1 (
    where py >nul 2>nul
    if errorlevel 1 (
        echo [ERROR] Python 3.10+ not found in PATH.
        echo Download from https://www.python.org/downloads/ and check Add Python to PATH.
        pause
        exit /b 1
    )
    py "%~dp0run_pc.py"
    if errorlevel 1 pause
    exit /b 0
)

python "%~dp0run_pc.py"
if errorlevel 1 pause
