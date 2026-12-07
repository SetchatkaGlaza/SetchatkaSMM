#!/usr/bin/env sh
# SetchatkaSMM — запуск на Linux / macOS
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then PY=python3; elif command -v python >/dev/null 2>&1; then PY=python; else
  echo "Не найден Python 3.9+. Установите его: https://www.python.org/downloads/"; exit 1; fi
exec "$PY" app.py "$@"
