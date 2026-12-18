#!/bin/bash
# Mac용: 더블클릭하면 YouTube 분석기를 실행합니다.
cd "$(dirname "$0")"
# Finder에서 실행하면 PATH가 짧아서 Homebrew/공식 설치 경로를 추가
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if command -v node >/dev/null 2>&1; then
  node scripts/start.mjs
else
  echo "[Node.js가 설치되어 있지 않습니다]"
  echo "곧 열리는 페이지에서 LTS 라고 적힌 버튼을 눌러 설치한 뒤, 이 파일을 다시 더블클릭하세요."
  open "https://nodejs.org/ko/download"
fi
echo
read -n 1 -s -r -p "아무 키나 누르면 창이 닫힙니다..."
