#!/bin/bash
# Mac용: 더블클릭하면 YouTube 분석기를 실행합니다.
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1 && python3 -c 'import sys; sys.exit(sys.version_info < (3,10))'; then
  python3 start.py
else
  echo "[파이썬 3.10 이상이 필요합니다]"
  echo "곧 열리는 페이지에서 Download Python 버튼을 눌러 설치한 뒤, 이 파일을 다시 더블클릭하세요."
  open "https://www.python.org/downloads/"
fi
echo
read -n 1 -s -r -p "아무 키나 누르면 창이 닫힙니다..."
