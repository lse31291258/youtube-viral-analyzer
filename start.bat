@echo off
chcp 65001 >nul
cd /d "%~dp0"
title YouTube 분석기

where node >nul 2>nul
if %errorlevel% neq 0 goto nonode

node scripts\start.mjs
echo.
pause
exit /b

:nonode
echo.
echo [Node.js가 설치되어 있지 않습니다]
echo 곧 열리는 페이지에서 LTS 라고 적힌 버튼을 눌러 설치해 주세요.
echo 설치가 끝나면 이 파일을 다시 더블클릭하세요.
start https://nodejs.org/ko/download
echo.
pause
