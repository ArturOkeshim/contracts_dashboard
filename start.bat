@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Запускаю локальный сервер...
echo Откройте в браузере: http://localhost:8080/index.html
echo Чтобы остановить — закройте это окно или нажмите Ctrl+C
python -m http.server 8080
