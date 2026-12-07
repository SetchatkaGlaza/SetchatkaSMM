@echo off
chcp 65001 >nul
title SetchatkaSMM
cd /d "%~dp0"

set "PY="
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>nul && set "PY=py -3"
if not defined PY python -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>nul && set "PY=python"

if not defined PY (
  echo.
  echo   Не найден Python 3.9 или новее.
  echo   Скачайте его бесплатно с python.org — сейчас откроется страница загрузки.
  echo   При установке ОБЯЗАТЕЛЬНО отметьте галочку "Add python.exe to PATH".
  echo   Потом запустите start.bat ещё раз.
  echo.
  start "" "https://www.python.org/downloads/"
  pause
  exit /b 1
)

%PY% app.py
if errorlevel 1 (
  echo.
  echo   Программа завершилась с ошибкой. Скопируйте текст выше и пришлите разработчику.
  pause
)
