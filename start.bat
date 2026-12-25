@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Live Text - сервер

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js не найден. Установите его с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b
)

echo Проверяю библиотеки (при первом запуске или после обновления это может занять 1-2 минуты)...
call npm install --no-audit --no-fund

echo.
echo Запускаю сервер. Это окно не закрывайте, пока идёт урок.
echo Остановить сервер: Ctrl+C или закройте окно.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000/teacher"
call npm start
pause