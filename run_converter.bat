@echo off
setlocal
title Bulk Image to WebP Converter
set "PY=C:\Python314\python.exe"
set "SOURCE=C:\xampp\htdocs\zenvanova.com\images\to-optimize"
set "OUTPUT=C:\xampp\htdocs\zenvanova.com\images\to-optimize\image-compress"
echo Checking Python and Pillow...
"%PY%" -c "from PIL import Image; print('Pillow version:', Image.__version__)"
if errorlevel 1 (
  echo Pillow is missing for C:\Python314\python.exe
  "%PY%" -m pip install --user --upgrade Pillow
  if errorlevel 1 (
    echo Pillow installation failed.
    pause
    exit /b 1
  )
)
echo.
echo Source: %SOURCE%
echo Output: %OUTPUT%
echo Quality: 80
echo Existing WebP outputs will be overwritten. Originals are safe.
echo.
"%PY%" "%~dp0bulk_webp_converter.py" "%SOURCE%" "%OUTPUT%" --quality 80 --overwrite
echo.
pause
