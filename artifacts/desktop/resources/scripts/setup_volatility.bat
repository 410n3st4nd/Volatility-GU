@echo off
setlocal enabledelayedexpansion

REM =============================================================================
REM Volatility Memory Forensics – Desktop App: Volatility Setup Script (Windows)
REM =============================================================================
REM Run this script once after installing the Volatility Desktop application.
REM It will create a Python virtual environment with Volatility 3 installed.
REM
REM Prerequisites:
REM   - Python 3.8+ installed from https://python.org/downloads/
REM     (check "Add Python to PATH" during installation)
REM   - Git installed from https://git-scm.com/ (optional, for Volatility 2)
REM
REM Usage: Double-click this file or run from Command Prompt
REM =============================================================================

echo.
echo ================================================
echo   Volatility Desktop - Environment Setup
echo ================================================
echo.

REM Determine data directory
set "APP_NAME=VolatilityDesktop"
set "DATA_DIR=%APPDATA%\%APP_NAME%"
set "VENV_DIR=%DATA_DIR%\venv"

echo Data directory : %DATA_DIR%
echo Venv directory : %VENV_DIR%
echo.

REM Check Python
where python >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python not found. Install Python 3.8+ from https://python.org/downloads/
    echo Make sure to check "Add Python to PATH" during installation.
    pause
    exit /b 1
)

echo Python: 
python --version
echo.

REM Create data directory
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"

REM Create virtual environment
if exist "%VENV_DIR%" (
    echo Virtual environment already exists at %VENV_DIR%
) else (
    echo Creating virtual environment...
    python -m venv "%VENV_DIR%"
    echo Virtual environment created.
)

REM Upgrade pip
echo Upgrading pip...
"%VENV_DIR%\Scripts\pip.exe" install --upgrade pip --quiet

REM Install Volatility 3
echo.
echo Installing Volatility 3...
"%VENV_DIR%\Scripts\pip.exe" install volatility3 --quiet
echo Volatility 3 installed.

REM Install Volatility 2 Python dependencies
echo.
echo Installing Volatility 2 dependencies...
"%VENV_DIR%\Scripts\pip.exe" install pycryptodome Pillow --quiet
echo Done.

REM Clone Volatility 2 (optional)
set "VOL2_DIR=%DATA_DIR%\volatility2"
if not exist "%VOL2_DIR%" (
    echo.
    echo Checking for git...
    where git >nul 2>&1
    if not errorlevel 1 (
        echo Cloning Volatility 2 source...
        git clone --depth 1 https://github.com/volatilityfoundation/volatility.git "%VOL2_DIR%"
        echo Volatility 2 cloned.
    ) else (
        echo git not found - skipping Volatility 2 clone.
        echo To use Volatility 2, install git and re-run this script, or manually
        echo place Volatility 2 at: %VOL2_DIR%\vol.py
    )
)

REM Create symbols directory
set "SYMBOLS_DIR=%DATA_DIR%\symbols"
if not exist "%SYMBOLS_DIR%" mkdir "%SYMBOLS_DIR%"

echo.
echo Symbol packs directory: %SYMBOLS_DIR%
echo.
echo To analyze real memory dumps you will need symbol packs.
echo Download from: https://downloads.volatilityfoundation.org/volatility3/symbols/
echo Place .zip files into: %SYMBOLS_DIR%

echo.
echo ================================================
echo   Setup Complete!
echo ================================================
echo.
echo The Volatility Desktop app will automatically detect:
echo   Vol3 : %VENV_DIR%\Scripts\vol.exe
echo   Vol2 : %VOL2_DIR%\vol.py
echo.
echo Start the app and load a memory image to begin analysis.
echo.
pause
