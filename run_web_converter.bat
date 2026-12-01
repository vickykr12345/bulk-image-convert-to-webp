@echo off
setlocal
title Bulk WebP Converter - Web Studio

set "PY=C:\Python314\python.exe"
if not exist "%PY%" (
  set "PY=python"
)

echo ============================================================
echo   Bulk WebP Converter - Web Studio Launcher
echo ============================================================
echo Using Python: %PY%
echo.

echo Checking Python dependencies (Pillow, Flask)...
"%PY%" -c "import PIL, flask; print('Dependencies verified: Pillow', PIL.__version__, '| Flask', flask.__version__)"
if errorlevel 1 (
  echo Missing required dependencies. Installing Pillow and Flask...
  "%PY%" -m pip install --user --upgrade Pillow flask
  if errorlevel 1 (
    echo [ERROR] Dependency installation failed. Please check your internet connection or Python path.
    pause
    exit /b 1
  )
)

echo.
echo Launching Web Application Studio...
echo Serving at: http://127.0.0.1:5000
echo Default browser will open automatically.
echo (Press Ctrl+C in this terminal window to stop the server)
echo.

"%PY%" "%~dp0web_app.py" --port 5000

echo.
pause

