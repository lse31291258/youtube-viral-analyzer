@echo off
chcp 65001 >nul
cd /d "%~dp0"
title YouTube 분석기

where py >nul 2>nul
if %errorlevel%==0 (
  py -3 start.py
  goto end
)
python --version >nul 2>nul
if %errorlevel%==0 (
  python start.py
  goto end
)

echo.
echo [파이썬이 설치되어 있지 않습니다]
echo 곧 열리는 페이지에서 Download Python 버튼을 눌러 설치해 주세요.
echo 설치 첫 화면에서 "Add python.exe to PATH" 를 꼭 체크하세요.
echo 설치가 끝나면 이 파일을 다시 더블클릭하세요.
start https://www.python.org/downloads/

:end
echo.
pause
